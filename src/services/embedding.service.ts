const MODEL = "voyage-4-lite";
const DIMENSIONS = 1024;
const ENDPOINT = "https://api.voyageai.com/v1/embeddings";

type EmbeddingResponse = {
  data: Array<{
    embedding: number[];
    index: number;
  }>;
};

export class EmbeddingRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "EmbeddingRequestError";
  }
}

export async function embedDocuments(texts: string[], apiKey: string) {
  return embed(texts, "document", apiKey);
}

export async function embedQuery(text: string, apiKey: string) {
  const [embedding] = await embed([text], "query", apiKey);
  if (!embedding) throw new Error("Voyage returned no query embedding");
  return embedding;
}

async function embed(
  texts: string[],
  inputType: "document" | "query",
  apiKey: string,
) {
  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      input: texts,
      model: MODEL,
      input_type: inputType,
      output_dimension: DIMENSIONS,
    }),
  });

  if (!response.ok) {
    const detail = (await response.text()).slice(0, 300);
    throw new EmbeddingRequestError(
      `Voyage embeddings failed (${response.status}): ${detail}`,
      response.status,
    );
  }

  const payload = (await response.json()) as EmbeddingResponse;
  const embeddings = [...payload.data]
    .sort((left, right) => left.index - right.index)
    .map((item) => item.embedding);

  if (embeddings.length !== texts.length) {
    throw new Error(
      `Voyage returned ${embeddings.length} embeddings for ${texts.length} inputs`,
    );
  }

  for (const embedding of embeddings) {
    if (embedding.length !== DIMENSIONS) {
      throw new Error(
        `Expected ${DIMENSIONS} dimensions, received ${embedding.length}`,
      );
    }
  }

  return embeddings;
}
