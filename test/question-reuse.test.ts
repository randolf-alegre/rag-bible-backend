import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { normalizeQuestion } from "../src/services/faq.service.js";
import {
  answerQuestion,
  type AnswerDependencies,
} from "../src/services/question.service.js";

type SavedQuestion = {
  answer: string;
  answered: boolean;
  citations: string[];
};

function createDependencies() {
  const saved = new Map<string, SavedQuestion>();
  const calls = { voyage: 0, openAi: 0 };

  const dependencies: AnswerDependencies = {
    readVoyageApiKey: () => "test-key",
    reuseAnsweredQuestion: async (question) => {
      const row = saved.get(normalizeQuestion(question));
      if (!row?.answered) return null;
      return { answer: row.answer, citations: row.citations };
    },
    passagesByReference: async (references) =>
      references.map((reference) => ({
        reference,
        content: `${reference}\nSaved passage text.`,
      })),
    embedQuery: async () => {
      calls.voyage += 1;
      return [0.1, 0.2];
    },
    matchPassages: async () => [
      {
        reference: "Ephesians 5:22-26",
        content: "Ephesians 5:22-26\nWives, submit yourselves unto your own husbands.",
        similarity: 0.36,
      },
    ],
    generateAnswer: async () => {
      calls.openAi += 1;
      return "A wife submits to her husband (Ephesians 5:22-26).";
    },
    recordAskedQuestion: async (input) => {
      saved.set(normalizeQuestion(input.question), {
        answer: input.answer,
        answered: input.answered,
        citations: input.citations,
      });
    },
  };

  return { calls, dependencies };
}

describe("repeated questions", () => {
  it("calls Voyage and OpenAI once, then reuses the saved answer", async () => {
    const { calls, dependencies } = createDependencies();
    const first = await answerQuestion(
      "What is the role of a wife in marriage?",
      dependencies,
    );
    const repeated = await answerQuestion(
      "  what is the role of a wife in marriage? ",
      dependencies,
    );

    assert.equal(calls.voyage, 1);
    assert.equal(calls.openAi, 1);
    assert.equal(first.reused, undefined);
    assert.equal(repeated.reused, true);
    assert.equal(repeated.answer, first.answer);
    assert.deepEqual(
      repeated.passages?.map((passage) => passage.reference),
      ["Ephesians 5:22-26"],
    );
  });

  it("calls Voyage and OpenAI again when the saved result was not an answer", async () => {
    const { calls, dependencies } = createDependencies();
    dependencies.generateAnswer = async () => {
      calls.openAi += 1;
      return "I dont know yet. The Bible might be silent on this topic.";
    };

    await answerQuestion("What is the capital of France?", dependencies);
    await answerQuestion("what is the capital of france?", dependencies);

    assert.equal(calls.voyage, 2);
    assert.equal(calls.openAi, 2);
  });
});
