// The accounts database's address, for the scripts that only read it: DATABASE_URL from the environment or .env.local.

import { readFileSync } from "node:fs";
import { join } from "node:path";

export function databaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  try {
    const env = readFileSync(join(import.meta.dirname, "..", ".env.local"), "utf8");
    return env.match(/^DATABASE_URL=["']?([^"'\n]+)/m)?.[1];
  } catch {
    return undefined;
  }
}
