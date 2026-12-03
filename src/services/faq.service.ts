import { getPool } from "../utils/db.js";

const TOP_QUESTION_LIMIT = 50;

export function normalizeQuestion(question: string) {
  const normalized = question.trim().toLowerCase().replace(/\s+/g, " ").replace(/\?+$/g, "");
  return normalized.length > 0 ? normalized : question.trim().toLowerCase();
}

export async function reuseAnsweredQuestion(question: string) {
  const result = await getPool().query<{ answer: string; citations: string[] | null }>(
    `UPDATE question
     SET ask_count = ask_count + 1,
         last_asked_at = CURRENT_TIMESTAMP,
         updated_at = CURRENT_TIMESTAMP
     WHERE normalized_question = $1
       AND answered
     RETURNING answer, citations`,
    [normalizeQuestion(question)],
  );
  const row = result.rows[0];
  if (!row) return null;

  return {
    answer: row.answer,
    citations: row.citations ?? [],
  };
}

export async function recordAskedQuestion(input: {
  question: string;
  answer: string;
  answered: boolean;
  citations: string[];
}) {
  await getPool().query(
    `INSERT INTO question (
       question,
       normalized_question,
       answer,
       answered,
       citations,
       ask_count,
       last_asked_at
     )
     VALUES ($1, $2, $3, $4, $5::text[], 1, CURRENT_TIMESTAMP)
     ON CONFLICT (normalized_question)
     DO UPDATE SET
       question = EXCLUDED.question,
       answer = EXCLUDED.answer,
       answered = EXCLUDED.answered,
       citations = EXCLUDED.citations,
       ask_count = question.ask_count + 1,
       last_asked_at = CURRENT_TIMESTAMP,
       updated_at = CURRENT_TIMESTAMP`,
    [
      input.question.trim(),
      normalizeQuestion(input.question),
      input.answer,
      input.answered,
      input.citations,
    ],
  );
}

export async function listTopQuestions(): Promise<string[]> {
  const result = await getPool().query<{ question: string }>(
    `SELECT question
     FROM question
     WHERE answered
     ORDER BY ask_count DESC, last_asked_at DESC
     LIMIT $1`,
    [TOP_QUESTION_LIMIT],
  );

  return result.rows.map((row) => row.question);
}
