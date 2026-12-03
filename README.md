# Bible RAG API

Node.js and TypeScript API that answers questions from the King James Version. It retrieves the closest passages with Voyage embeddings, writes the answer with OpenAI, and reuses a stored answer when the same question is asked again.

## Requirements

- Node.js 20 or newer
- A Postgres database with the `vector` extension (Supabase works)
- A [Voyage](https://www.voyageai.com/) API key
- An [OpenAI](https://platform.openai.com/) API key

## Setup

```bash
npm install
cp .env.example .env
```

Fill in `.env`. Do not commit that file.

| Variable | Used for |
| --- | --- |
| `DATABASE_URL` | API runtime. Supabase transaction pooler, port `6543`. |
| `DIRECT_URL` | Prisma migrations, seed, and embedding backfill. Session pooler, port `5432`. |
| `VOYAGE_API_KEY` | Query and passage embeddings (`voyage-4-lite`, 1024 dimensions). |
| `OPENAI_API_KEY` | Answer generation. Defaults to `gpt-4o-mini`. |

`OPENAI_MODEL` and `OPENAI_BASE_URL` are optional.

Apply the schema, load the KJV text, then embed any passages that do not have a vector yet:

```bash
npx prisma migrate deploy --config prisma7.config.ts
npm run db:seed
npm run db:embed
```

Seeding and embedding are safe to run again. Seed skips rows that already exist, and the embed script only fills passages whose embedding is null.

## Run

```bash
npm run dev
```

The local server listens on `http://localhost:3000`. `npm test` runs the repeat-question and rate-limit tests. `npm run build` compiles to `dist/`.

## Endpoints

### `GET /health`

```json
{ "status": "ok", "timestamp": "2026-12-04T00:00:00.000Z" }
```

### `POST /questions`

Body:

```json
{ "question": "What is the role of a wife in marriage?" }
```

A question is required and must be 500 characters or fewer. The response is the answer and, when the passages address the question, those passages:

```json
{
  "answer": "...",
  "passages": [
    { "reference": "Ephesians 5:22-26", "content": "...", "similarity": 0.36 }
  ]
}
```

If the retrieved passages do not answer the question, the response is only:

```json
{
  "answer": "I dont know yet. The Bible might be silent on this topic. Perhaps you can rephrase the question to understand it by our AI agent"
}
```

An answered question is stored. Asking it again returns the stored answer and does not call Voyage or OpenAI. A repeated question that was not answered is tried again.

Limit: 3 requests per minute per IP. A limited request returns `429` and `{ "message": "Too many requests" }`.

### `GET /questions`

Returns the 50 most asked answered questions:

```json
{ "questions": ["What is the role of a wife in marriage?"] }
```

Limit: 10 requests per minute per IP, counted separately from `POST /questions`.

## Deploy

Vercel loads `src/app.ts`, which default-exports the Express app. Set `DATABASE_URL`, `DIRECT_URL`, `VOYAGE_API_KEY`, and `OPENAI_API_KEY` in the Vercel project. `/health` does not use them. `/questions` does.

The live API is [https://bible-backend-one.vercel.app](https://bible-backend-one.vercel.app).
