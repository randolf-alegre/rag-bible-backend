import dotenv from "dotenv";
import pg from "pg";
import { encodeDatabaseUrl } from "./databaseUrl.js";
import {
  EmbeddingRequestError,
  embedDocuments,
} from "../src/services/embedding.service.js";

const EMBEDDING_MODEL = "voyage-4-lite";
const CANDIDATE_LIMIT = 80;
const MAX_BATCH_TOKENS = 3_000;
const MAX_REQUESTS_PER_MINUTE = 3;
const MAX_TOKENS_PER_MINUTE = 9_000;

dotenv.config({ path: ".env.local" });
dotenv.config({ path: ".env", override: true });

const directUrl = process.env.DIRECT_URL;
const apiKey = process.env.VOYAGE_API_KEY;
if (!directUrl) throw new Error("DIRECT_URL is not set");
if (!apiKey) throw new Error("VOYAGE_API_KEY is not set");
const voyageKey = apiKey;

const pool = new pg.Pool({
  connectionString: encodeDatabaseUrl(directUrl),
  max: 1,
  keepAlive: true,
  connectionTimeoutMillis: 15_000,
  idleTimeoutMillis: 10_000,
  ssl: { rejectUnauthorized: false },
});
pool.on("error", (error) => {
  console.log(`Database connection dropped (${error.message}). The pool will reconnect.`);
});

const recentRequests: Array<{ at: number; tokens: number }> = [];

async function main() {
  const pending = await pool.query<{ count: string }>(
    `SELECT count(*)::text AS count
     FROM passage
     WHERE embedding IS NULL
       AND embedding_model = $1`,
    [EMBEDDING_MODEL],
  );
  const total = Number(pending.rows[0]?.count ?? 0);
  console.log(
    `Embedding ${total} passages with ${EMBEDDING_MODEL} at the reduced limit of ${MAX_REQUESTS_PER_MINUTE} requests and ${MAX_TOKENS_PER_MINUTE} tokens per minute`,
  );

  let completed = 0;
  while (true) {
    try {
      const candidates = await pool.query<{ id: string; content: string }>(
        `SELECT id::text, content
         FROM passage
         WHERE embedding IS NULL
           AND embedding_model = $1
         ORDER BY id
         LIMIT $2`,
        [EMBEDDING_MODEL, CANDIDATE_LIMIT],
      );
      if (candidates.rows.length === 0) break;

      const batch = takeBatch(candidates.rows);
      const tokens = batch.reduce((sum, row) => sum + estimateTokens(row.content), 0);
      await waitForCapacity(tokens);
      const embeddings = await embedWithRetry(batch.map((row) => row.content));
      await storeEmbeddings(batch, embeddings);

      completed += batch.length;
      console.log(`${completed} / ${total}`);
    } catch (error) {
      if (!isConnectionError(error)) throw error;
      console.log("Database connection dropped. Retrying in 5s");
      await sleep(5_000);
    }
  }
}

function takeBatch(rows: Array<{ id: string; content: string }>) {
  const batch = [];
  let tokens = 0;
  for (const row of rows) {
    const rowTokens = estimateTokens(row.content);
    if (batch.length > 0 && tokens + rowTokens > MAX_BATCH_TOKENS) break;
    batch.push(row);
    tokens += rowTokens;
  }
  return batch;
}

function estimateTokens(text: string) {
  return Math.ceil(text.length / 4);
}

async function waitForCapacity(tokens: number) {
  while (true) {
    const now = Date.now();
    while (
      recentRequests.length > 0 &&
      recentRequests[0] !== undefined &&
      now - recentRequests[0].at >= 60_000
    ) {
      recentRequests.shift();
    }
    const usedTokens = recentRequests.reduce((sum, request) => sum + request.tokens, 0);
    if (
      recentRequests.length < MAX_REQUESTS_PER_MINUTE &&
      usedTokens + tokens <= MAX_TOKENS_PER_MINUTE
    ) {
      recentRequests.push({ at: now, tokens });
      return;
    }
    const oldest = recentRequests[0]?.at ?? now;
    await sleep(Math.max(1_000, 60_000 - (now - oldest) + 250));
  }
}

async function storeEmbeddings(
  rows: Array<{ id: string; content: string }>,
  embeddings: number[][],
) {
  const client = await pool.connect();
  let connectionError: Error | undefined;
  const onConnectionError = (error: Error) => {
    connectionError = error;
  };
  client.on("error", onConnectionError);
  try {
    await client.query("BEGIN");
    for (let index = 0; index < rows.length; index += 1) {
      const row = rows[index];
      const embedding = embeddings[index];
      if (!row || !embedding) throw new Error("Embedding batch length mismatch");
      await client.query(
        `UPDATE passage
         SET embedding = $1::extensions.vector
         WHERE id = $2::bigint`,
        [`[${embedding.join(",")}]`, row.id],
      );
    }
    await client.query("COMMIT");
  } catch (error) {
    if (!connectionError) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // The connection is already unusable.
      }
    }
    throw connectionError ?? error;
  } finally {
    client.removeListener("error", onConnectionError);
    client.release(connectionError);
  }
}

async function embedWithRetry(texts: string[]) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    try {
      return await embedDocuments(texts, voyageKey);
    } catch (error) {
      const status = error instanceof EmbeddingRequestError ? error.status : undefined;
      const retryable =
        status === 429 ||
        (status !== undefined && status >= 500) ||
        isNetworkError(error);
      if (!retryable || attempt === 7) throw error;
      const waitMs = status === 429 ? 60_000 : 1_000 * 2 ** attempt;
      const reason = status ?? "network timeout";
      console.log(`Voyage returned ${reason}. Retrying in ${waitMs / 1000}s`);
      await sleep(waitMs);
    }
  }
  throw new Error("Embedding retries exhausted");
}

function isConnectionError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const code = "code" in error ? String(error.code) : "";
  return (
    code === "ECONNRESET" ||
    code === "ECONNREFUSED" ||
    code === "EPIPE" ||
    code === "57P01" ||
    error.message.includes("Connection terminated") ||
    error.message.includes("timeout exceeded when trying to connect")
  );
}

function isNetworkError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (error.message === "fetch failed") return true;
  const cause = "cause" in error ? error.cause : undefined;
  return (
    cause instanceof Error &&
    (cause.name === "HeadersTimeoutError" || cause.message.includes("Timeout"))
  );
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

try {
  await main();
} finally {
  await pool.end();
}
