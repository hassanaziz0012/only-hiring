import { defineConfig, devices } from "@playwright/test";
import { BASE_URL } from "./e2e/env";

// The e2e tests: npm run test:e2e. Needs Docker, for the local accounts database. See e2e/setup.ts.
export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/setup.ts",
  // The setup builds the site, which takes a minute or two.
  globalTimeout: 15 * 60 * 1000,
  timeout: 60 * 1000,
  expect: { timeout: 10 * 1000 },
  fullyParallel: true,
  // CI has the runner to itself: a worker per core. Elsewhere Playwright's default, half the cores.
  workers: process.env.CI ? "100%" : undefined,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], channel: process.env.PLAYWRIGHT_CHANNEL } }],
});
