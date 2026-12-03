import type { RetrievedPassage } from "./retrieval.service.js";

const DEFAULT_MODEL = "gpt-4o-mini";
const DEFAULT_BASE_URL = "https://api.openai.com/v1";

type ChatResponse = {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
};

export class GenerationRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "GenerationRequestError";
  }
}

export async function generateAnswer(
  question: string,
  passages: RetrievedPassage[],
  unknownAnswer: string,
) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("OPENAI_API_KEY is not set");

  const model = process.env.OPENAI_MODEL || DEFAULT_MODEL;
  const baseUrl = (process.env.OPENAI_BASE_URL || DEFAULT_BASE_URL).replace(/\/$/, "");
  const context = passages
    .map((passage) => `${passage.reference}\n${passage.content}`)
    .join("\n\n");

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      messages: [
        {
          role: "system",
          content: [
            "You answer questions about the Bible using only the King James passages provided.",
            "If those passages do not answer the question, reply with exactly this sentence and nothing else:",
            unknownAnswer,
            "When they do answer it, write a short answer in everyday language.",
            "Base every claim on the passages and name the references you used.",
            "Do not add facts from outside the passages.",
          ].join("\n"),
        },
        {
          role: "user",
          content: `Question:\n${question}\n\nPassages:\n${context}`,
        },
      ],
    }),
  });

  if (!response.ok) {
    const detail = (await response.text()).slice(0, 300);
    throw new GenerationRequestError(
      `Answer generation failed (${response.status}): ${detail}`,
      response.status,
    );
  }

  const payload = (await response.json()) as ChatResponse;
  const answer = payload.choices?.[0]?.message?.content?.trim();
  if (!answer) throw new Error("The model returned an empty answer");
  return answer;
}
