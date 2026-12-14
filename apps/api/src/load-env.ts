// Side-effect module: loads the repo-root .env. Must be imported FIRST (before
// any module that reads process.env at import time). __dirname is apps/api/src
// (ts) or apps/api/dist (built) — both 3 levels below the repo root.
import { config } from "dotenv";
import { resolve } from "node:path";

config({ path: resolve(__dirname, "../../../.env") });

// Under tests, use a SEPARATE database so the suite never touches real/dev data.
// Set TEST_DATABASE_URL in .env; it overrides DATABASE_URL when NODE_ENV=test.
if (process.env.NODE_ENV === "test" && process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
}
