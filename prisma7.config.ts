import dotenv from "dotenv";
import { defineConfig, env } from "prisma/config";
import { encodeDatabaseUrl } from "./prisma/databaseUrl.js";

dotenv.config({ path: ".env.local" });
dotenv.config({ path: ".env", override: true });

for (const key of ["DATABASE_URL", "DIRECT_URL"]) {
  const value = process.env[key];
  if (value) process.env[key] = encodeDatabaseUrl(value);
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: env("DIRECT_URL"),
  },
});
