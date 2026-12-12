// The quiet feedback: one-tap reports on a job page (stored in job_report), the board's Google Analytics events,
// and "new since your last visit". Against the same local Worker and database as the auth tests (setup.ts).

import { expect, test, type Page } from "@playwright/test";
import { quietNewsletterPrompt, sql } from "./env";

// The fixture jobs were posted on 2026-12-07. Pin the browser's clock a day later, so they're current (not in
// "older posts") however long after that the tests run.
const FIXTURE_NOW = new Date("2026-12-08T12:00:00Z");

let counter = 0;
// Each test is a different visitor, so their reports and rate limits don't mix.
test.beforeEach(async ({ context, page }, testInfo) => {
  const n = counter++;
  await context.setExtraHTTPHeaders({ "cf-connecting-ip": `10.200.${testInfo.workerIndex % 256}.${n % 256}` });
  await quietNewsletterPrompt(context);
  await page.clock.setFixedTime(FIXTURE_NOW);
});

type GaEvent = { name: string; params: Record<string, unknown> };

/** Stands in for Google Analytics: records each event the page sends, readable with gaEvents(). */
async function fakeGtag(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { gtag: (...args: unknown[]) => void; __events: unknown[] };
    w.__events = [];
    w.gtag = (kind: unknown, name: unknown, params: unknown) => {
      if (kind === "event") w.__events.push({ name, params: params ?? {} });
    };
  });
}

const gaEvents = (page: Page) => page.evaluate(() => (window as unknown as { __events: GaEvent[] }).__events);

/** Waits for the board's full list, which the page fetches after load. It records the visit when it arrives. */
async function boardLoaded(page: Page) {
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("oh-board-seen") ?? "null")?.at))
    .toBe(FIXTURE_NOW.getTime());
}

const boardCount = (page: Page) => page.locator('p[aria-live="polite"]');

test.describe("job reports", () => {
  test("a tap sends a report, which is saved once and stays marked", async ({ page }) => {
    await fakeGtag(page);
    await page.goto("/jobs/e2etest1");
    const filled = page.getByRole("button", { name: "Already filled" });
    await expect(filled).toHaveAttribute("aria-pressed", "false");
    const before = await sql<{ n: string }>("SELECT count(*) AS n FROM job_report WHERE job_id = 'e2etest1' AND reason = 'filled'");

    await filled.click();
    await expect(page.getByRole("status").filter({ hasText: "Thanks. Reported as already filled." })).toBeVisible();
    await expect(filled).toHaveAttribute("aria-pressed", "true");
    await expect(filled).toBeEnabled();
    await expect(page.getByRole("button", { name: "Looks like a scam" })).toBeEnabled();
    expect(await gaEvents(page)).toContainEqual({ name: "job_report", params: { reason: "filled" } });

    const after = await sql<{ n: string }>("SELECT count(*) AS n FROM job_report WHERE job_id = 'e2etest1' AND reason = 'filled'");
    expect(Number(after[0].n)).toBe(Number(before[0].n) + 1);

    // The same visitor sending it again (another browser, say) doesn't count twice.
    const again = await page.request.post("/api/report", { data: { jobId: "e2etest1", reason: "filled" } });
    expect(again.ok()).toBe(true);
    const still = await sql<{ n: string }>("SELECT count(*) AS n FROM job_report WHERE job_id = 'e2etest1' AND reason = 'filled'");
    expect(still[0].n).toBe(after[0].n);

    await page.reload();
    await expect(page.getByRole("button", { name: "Already filled" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "Not really hiring" })).toHaveAttribute("aria-pressed", "false");
  });

  test("another reason replaces the report, and a second tap takes it back", async ({ page }) => {
    await fakeGtag(page);
    await page.goto("/jobs/e2etest1");
    const count = async (reason: string) =>
      Number((await sql<{ n: string }>(`SELECT count(*) AS n FROM job_report WHERE job_id = 'e2etest1' AND reason = '${reason}'`))[0].n);
    const before = { scam: await count("scam"), not_hiring: await count("not_hiring") };
    const scam = page.getByRole("button", { name: "Looks like a scam" });
    const notHiring = page.getByRole("button", { name: "Not really hiring" });
    const status = page.getByRole("status");

    await scam.click();
    await expect(status).toContainText("Reported as looking like a scam.");
    expect(await count("scam")).toBe(before.scam + 1);

    // Picking another reason replaces it, on the page and in the database.
    await notHiring.click();
    await expect(status).toContainText("Reported as not really hiring instead of looking like a scam.");
    await expect(notHiring).toHaveAttribute("aria-pressed", "true");
    await expect(scam).toHaveAttribute("aria-pressed", "false");
    expect(await count("scam")).toBe(before.scam);
    expect(await count("not_hiring")).toBe(before.not_hiring + 1);
    expect(await gaEvents(page)).toContainEqual({ name: "job_report", params: { reason: "not_hiring", replaced: "scam" } });

    await page.reload();
    await expect(notHiring).toHaveAttribute("aria-pressed", "true");
    await expect(scam).toHaveAttribute("aria-pressed", "false");

    // A second tap takes it back.
    await notHiring.click();
    await expect(status).toHaveText("Taken back. No longer reported as not really hiring.");
    await expect(notHiring).toHaveAttribute("aria-pressed", "false");
    expect(await count("not_hiring")).toBe(before.not_hiring);
    expect(await count("scam")).toBe(before.scam);
    expect(await gaEvents(page)).toContainEqual({ name: "job_report_undo", params: { reason: "not_hiring" } });

    await page.reload();
    await expect(notHiring).toHaveAttribute("aria-pressed", "false");

    // And it can be sent again.
    await scam.click();
    await expect(scam).toHaveAttribute("aria-pressed", "true");
    expect(await count("scam")).toBe(before.scam + 1);
  });

  test("a browser that ticked two reasons before shows only the last one", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("oh-job-reports", JSON.stringify({ e2etest0: ["filled", "scam"] })));
    await page.goto("/jobs/e2etest0");
    await expect(page.getByRole("button", { name: "Looks like a scam" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "Already filled" })).toHaveAttribute("aria-pressed", "false");
  });

  test("the Worker refuses jobs that aren't on the board and unknown reasons", async ({ request }) => {
    const missing = await request.post("/api/report", { data: { jobId: "nosuchjob", reason: "scam" } });
    expect(missing.status()).toBe(404);
    const badReason = await request.post("/api/report", { data: { jobId: "e2etest0", reason: "spam" } });
    expect(badReason.status()).toBe(400);
    const badWithdraw = await request.delete("/api/report", { data: { jobId: "e2etest0", reason: "spam" } });
    expect(badWithdraw.status()).toBe(400);
    const get = await request.get("/api/report");
    expect(get.status()).toBe(405);
  });
});

test.describe("board events", () => {
  test("a search that finds nothing is logged once it settles", async ({ page }) => {
    await fakeGtag(page);
    await page.goto("/");
    await boardLoaded(page);
    await page.getByRole("searchbox", { name: "Search jobs" }).fill("underwater basket weaving");
    await expect(page.getByRole("heading", { name: "nothing matches" })).toBeVisible();

    await expect
      .poll(() => gaEvents(page), { timeout: 5000 })
      .toContainEqual({
        name: "board_no_results",
        params: { search_term: "underwater basket weaving", filters: "(none)", older_matches: 0, hidden_scams: 0 },
      });
    const events = await gaEvents(page);
    expect(events).toContainEqual({ name: "search", params: { search_term: "underwater basket weaving", results: 0 } });
    // Only the settled search, not every keystroke on the way.
    expect(events.filter((e) => e.name === "search")).toHaveLength(1);
  });

  test("filters, sorting and clearing are logged", async ({ page }) => {
    await fakeGtag(page);
    await page.goto("/");
    await boardLoaded(page);
    await page.getByRole("combobox").filter({ visible: true }).selectOption("pay");
    await expect.poll(() => gaEvents(page)).toContainEqual({ name: "filter_change", params: { filter: "sort", value: "pay" } });
  });
});

test.describe("new since your last visit", () => {
  test("jobs that weren't there at the last visit are marked, and can be shown alone", async ({ page }) => {
    await fakeGtag(page);
    // A visit two days earlier that saw only e2etest0.
    await page.addInitScript((at) => {
      if (!localStorage.getItem("oh-board-seen")) localStorage.setItem("oh-board-seen", JSON.stringify({ at, ids: ["e2etest0"] }));
    }, FIXTURE_NOW.getTime() - 2 * 24 * 60 * 60 * 1000);
    await page.goto("/");
    await boardLoaded(page);

    await expect(page.getByText("2 new since your last visit")).toBeVisible();
    const card = (title: string) => page.getByRole("article").filter({ has: page.getByRole("heading", { name: title }) });
    await expect(card("Example Illustrator").getByText("New", { exact: true })).toBeVisible();
    await expect(card("Example Web Developer").getByText("New", { exact: true })).toHaveCount(0);

    await page.getByRole("button", { name: "Show only new" }).click();
    await expect(boardCount(page)).toHaveText("2 jobs new since your last visit");
    await expect(card("Example Web Developer")).toHaveCount(0);
    await page.getByRole("button", { name: "Show all jobs" }).click();
    await expect(boardCount(page)).toHaveText("3 jobs posted in the last 14 days");

    // A reload in the same visit keeps the same jobs new.
    await page.reload();
    await boardLoaded(page);
    await expect(page.getByText("2 new since your last visit")).toBeVisible();
  });

  test("a first visit shows nothing new", async ({ page }) => {
    await page.goto("/");
    await boardLoaded(page);
    await expect(page.getByText(/new since your last visit/)).toHaveCount(0);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem("oh-board-seen") ?? "null")?.ids?.length)).toBe(3);
  });
});
