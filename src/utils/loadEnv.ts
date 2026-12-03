import dotenv from "dotenv";
import { encodeDatabaseUrl } from "./databaseUrl.js";

dotenv.config({ path: ".env.local" });
dotenv.config({ path: ".env", override: true });

for (const key of ["DATABASE_URL", "DIRECT_URL"]) {
  const value = process.env[key];
  if (value) process.env[key] = encodeDatabaseUrl(value);
}
