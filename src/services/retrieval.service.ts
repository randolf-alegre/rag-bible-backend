import { getPool } from "../utils/db.js";

export interface RetrievedPassage {
  reference: string;
  content: string;
  similarity: number;
}

type MatchRow = {
  reference: string;
  content: string;
  similarity: number | string;
};

export async function matchPassages(
  embedding: number[],
  options: {
    matchCount: number;
    translation: string;
    embeddingModel: string;
  },
): Promise<RetrievedPassage[]> {
  const result = await getPool().query<MatchRow>(
    `SELECT reference, content, similarity
     FROM match_passage($1::extensions.vector, $2, $3, $4)`,
    [
      `[${embedding.join(",")}]`,
      options.matchCount,
      options.translation,
      options.embeddingModel,
    ],
  );

  return result.rows.map((row) => ({
    reference: row.reference,
    content: row.content,
    similarity: Number(row.similarity),
  }));
}

export async function passagesByReference(
  references: string[],
  options: {
    translation: string;
    embeddingModel: string;
  },
): Promise<Array<{ reference: string; content: string }>> {
  if (references.length === 0) return [];

  const result = await getPool().query<{ reference: string; content: string }>(
    `SELECT reference, content
     FROM passage
     WHERE translation = $1
       AND embedding_model = $2
       AND reference = ANY($3::text[])`,
    [options.translation, options.embeddingModel, references],
  );
  const byReference = new Map(result.rows.map((row) => [row.reference, row.content]));

  return references.flatMap((reference) => {
    const content = byReference.get(reference);
    return content ? [{ reference, content }] : [];
  });
}
