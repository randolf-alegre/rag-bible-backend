-- Voyage voyage-4-lite defaults to 1024 dimensions. No embeddings have been stored yet.

DROP INDEX "passage_embedding_hnsw_idx";

ALTER TABLE "passage"
  ALTER COLUMN "embedding" TYPE extensions.vector(1024);

CREATE INDEX "passage_embedding_hnsw_idx"
  ON "passage" USING hnsw ("embedding" extensions.vector_cosine_ops);

UPDATE "passage"
SET "embedding_model" = 'voyage-4-lite'
WHERE "embedding_model" = 'text-embedding-3-small'
  AND "embedding" IS NULL;
