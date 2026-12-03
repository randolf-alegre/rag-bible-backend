import type { QuestionAnswer } from "../models/question.model.js";
import { embedQuery } from "./embedding.service.js";
import { recordAskedQuestion, reuseAnsweredQuestion } from "./faq.service.js";
import { generateAnswer } from "./generation.service.js";
import { matchPassages, passagesByReference } from "./retrieval.service.js";

export interface AnswerDependencies {
  reuseAnsweredQuestion: typeof reuseAnsweredQuestion;
  passagesByReference: typeof passagesByReference;
  embedQuery: typeof embedQuery;
  matchPassages: typeof matchPassages;
  generateAnswer: typeof generateAnswer;
  recordAskedQuestion: typeof recordAskedQuestion;
  readVoyageApiKey: () => string | undefined;
}

const defaultDependencies: AnswerDependencies = {
  reuseAnsweredQuestion,
  passagesByReference,
  embedQuery,
  matchPassages,
  generateAnswer,
  recordAskedQuestion,
  readVoyageApiKey: () => process.env.VOYAGE_API_KEY,
};

const UNKNOWN_ANSWER =
  "I dont know yet. The Bible might be silent on this topic. Perhaps you can rephrase the question to understand it by our AI agent";
const MATCH_COUNT = 5;
const TRANSLATION = "KJV";
const EMBEDDING_MODEL = "voyage-4-lite";

export async function answerQuestion(
  question: string,
  dependencies: AnswerDependencies = defaultDependencies,
): Promise<QuestionAnswer> {
  const saved = await dependencies.reuseAnsweredQuestion(question);
  if (saved) {
    const passages = await dependencies.passagesByReference(saved.citations, {
      translation: TRANSLATION,
      embeddingModel: EMBEDDING_MODEL,
    });
    return { answer: saved.answer, passages, reused: true };
  }

  const apiKey = dependencies.readVoyageApiKey();
  if (!apiKey) throw new Error("VOYAGE_API_KEY is not set");

  const embedding = await dependencies.embedQuery(question, apiKey);
  const passages = await dependencies.matchPassages(embedding, {
    matchCount: MATCH_COUNT,
    translation: TRANSLATION,
    embeddingModel: EMBEDDING_MODEL,
  });

  if (passages.length === 0) {
    await dependencies.recordAskedQuestion({
      question,
      answer: UNKNOWN_ANSWER,
      answered: false,
      citations: [],
    });
    return { answer: UNKNOWN_ANSWER };
  }

  const answer = await dependencies.generateAnswer(question, passages, UNKNOWN_ANSWER);
  if (isUnknownAnswer(answer)) {
    await dependencies.recordAskedQuestion({
      question,
      answer: UNKNOWN_ANSWER,
      answered: false,
      citations: [],
    });
    return { answer: UNKNOWN_ANSWER };
  }

  await dependencies.recordAskedQuestion({
    question,
    answer,
    answered: true,
    citations: passages.map((passage) => passage.reference),
  });

  return { answer, passages };
}

function isUnknownAnswer(answer: string) {
  const normalized = answer.trim().replace(/^["']|["']$/g, "");
  return normalized.toLowerCase().startsWith("i dont know yet");
}
