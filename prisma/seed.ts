import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaPg } from "@prisma/adapter-pg";
import dotenv from "dotenv";
import pg from "pg";
import { encodeDatabaseUrl } from "./databaseUrl.js";
import { PrismaClient } from "../src/generated/prisma/client.js";

const TRANSLATION = "KJV";
const EMBEDDING_MODEL = "voyage-4-lite";
const WINDOW_VERSES = 5;
const WINDOW_STRIDE = 3;
const BATCH_SIZE = 500;

type BibleBook = {
  name: string;
  chapters: string[][];
};

type VerseSeed = {
  translation: string;
  bookNumber: number;
  bookName: string;
  chapter: number;
  verse: number;
  reference: string;
  text: string;
};

type PassageSeed = {
  translation: string;
  bookNumber: number;
  bookName: string;
  startChapter: number;
  startVerse: number;
  endChapter: number;
  endVerse: number;
  reference: string;
  content: string;
  tokenCount: number;
  embeddingModel: string;
};

dotenv.config({ path: ".env.local" });
dotenv.config({ path: ".env", override: true });

const directUrl = process.env.DIRECT_URL;
if (!directUrl) throw new Error("DIRECT_URL is not set");

const pool = new pg.Pool({
  connectionString: encodeDatabaseUrl(directUrl),
  max: 1,
  ssl: { rejectUnauthorized: false },
});
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

async function main() {
  const sourcePath = path.join(
    path.dirname(fileURLToPath(import.meta.url)),
    "../data/en_kjv.json",
  );
  const books = JSON.parse(await readFile(sourcePath, "utf8")) as BibleBook[];
  const verses = buildVerses(books);
  const passages = buildPassages(verses);

  console.log(`Seeding ${verses.length} ${TRANSLATION} verses and ${passages.length} passages`);

  const insertedVerses = await insertInBatches(verses, (batch) =>
    prisma.verse.createMany({ data: batch, skipDuplicates: true }),
  );
  const insertedPassages = await insertInBatches(passages, (batch) =>
    prisma.passage.createMany({ data: batch, skipDuplicates: true }),
  );

  const [verseCount, passageCount, john] = await Promise.all([
    prisma.verse.count({ where: { translation: TRANSLATION } }),
    prisma.passage.count({
      where: { translation: TRANSLATION, embeddingModel: EMBEDDING_MODEL },
    }),
    prisma.verse.findFirst({
      where: { translation: TRANSLATION, bookName: "John", chapter: 3, verse: 16 },
    }),
  ]);

  console.log(
    `Inserted ${insertedVerses} verses and ${insertedPassages} passages. Database now has ${verseCount} verses and ${passageCount} passages.`,
  );
  console.log(`John 3:16: ${john?.text ?? "missing"}`);
}

function buildVerses(books: BibleBook[]): VerseSeed[] {
  return books.flatMap((book, bookIndex) =>
    book.chapters.flatMap((chapter, chapterIndex) =>
      chapter.map((text, verseIndex) => {
        const verseText = text.trim();
        if (!verseText) {
          throw new Error(`Empty verse in ${book.name} ${chapterIndex + 1}:${verseIndex + 1}`);
        }

        return {
          translation: TRANSLATION,
          bookNumber: bookIndex + 1,
          bookName: book.name,
          chapter: chapterIndex + 1,
          verse: verseIndex + 1,
          reference: `${book.name} ${chapterIndex + 1}:${verseIndex + 1}`,
          text: verseText,
        };
      }),
    ),
  );
}

function buildPassages(verses: VerseSeed[]): PassageSeed[] {
  const chapters = new Map<string, VerseSeed[]>();

  for (const verse of verses) {
    const key = `${verse.bookNumber}:${verse.chapter}`;
    const chapter = chapters.get(key) ?? [];
    chapter.push(verse);
    chapters.set(key, chapter);
  }

  return [...chapters.values()].flatMap((chapter) =>
    windowsFor(chapter).map((window) => {
      const first = window[0];
      const last = window[window.length - 1];
      if (!first || !last) throw new Error("Encountered an empty passage window");

      const reference =
        first.verse === last.verse
          ? first.reference
          : `${first.bookName} ${first.chapter}:${first.verse}-${last.verse}`;
      const content = [
        reference,
        ...window.map((verse) => `${verse.verse} ${verse.text}`),
      ].join("\n");

      return {
        translation: first.translation,
        bookNumber: first.bookNumber,
        bookName: first.bookName,
        startChapter: first.chapter,
        startVerse: first.verse,
        endChapter: last.chapter,
        endVerse: last.verse,
        reference,
        content,
        tokenCount: Math.ceil(content.length / 4),
        embeddingModel: EMBEDDING_MODEL,
      };
    }),
  );
}

function windowsFor(verses: VerseSeed[]): VerseSeed[][] {
  if (verses.length <= WINDOW_VERSES) return [verses];

  const windows: VerseSeed[][] = [];
  for (let start = 0; start < verses.length; start += WINDOW_STRIDE) {
    const end = Math.min(start + WINDOW_VERSES, verses.length);
    windows.push(verses.slice(start, end));
    if (end === verses.length) break;
  }
  return windows;
}

async function insertInBatches<T>(
  rows: T[],
  insert: (batch: T[]) => Promise<{ count: number }>,
) {
  let inserted = 0;
  for (let index = 0; index < rows.length; index += BATCH_SIZE) {
    const batch = rows.slice(index, index + BATCH_SIZE);
    const result = await insert(batch);
    inserted += result.count;
    console.log(`${Math.min(index + batch.length, rows.length)} / ${rows.length}`);
  }
  return inserted;
}

try {
  await main();
} finally {
  await prisma.$disconnect();
  await pool.end();
}
