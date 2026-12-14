import { defineConfig, devices } from "@playwright/test";

// Browser E2E against a RUNNING stack (web :5173 + api :3001 + Postgres/Redis).
// Run with: pnpm --filter @shl/web test:e2e  (after `docker compose up -d` + servers).
export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:5173",
    headless: true,
    trace: "on-first-retry",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
