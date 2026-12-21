// Opening a job from the board and applying from its page: the page shows that job's own title, pay and summary,
// and its Reddit button points at that post in a new tab (the address is checked, never opened: no real Reddit here).
// Also a filled job's warning and the not-found page for an ID that isn't on the board. The sample jobs
// (sample-jobs.ts) are dated relative to the setup, so they're on the board.

import { expect, test, type Page } from "@playwright/test";
import { quietNewsletterPrompt, visitorIp } from "./env";
import { SAMPLE_JOBS, sampleJobs } from "./sample-jobs";
import { formatPay } from "../src/lib/format";

let counter = 0;

test.beforeEach(async ({ context }, testInfo) => {
  const n = counter++;
  await context.setExtraHTTPHeaders({ "cf-connecting-ip": visitorIp(5, testInfo.workerIndex, n) });
  await quietNewsletterPrompt(context);
});

type SampleJob = {
  id: string;
  job_title: string;
  summary: string;
  reddit_url: string;
  pay_type: string | null;
  pay_min: number | null;
  pay_max: number | null;
  pay_currency: string | null;
  pay_raw: string | null;
};
const sample = sampleJobs(new Date()) as unknown as SampleJob[];
const job = (id: string): SampleJob => {
  const found = sample.find((j) => j.id === id);
  if (!found) throw new Error(`No sample job ${id}`);
  return found;
};

const safeRemote = job(SAMPLE_JOBS.safeRemote.id);
const filled = job(SAMPLE_JOBS.filled.id);

/** The pay as the page shows it, from the job's own numbers (the app's formatting, not a hardcoded string). */
const payText = formatPay({
  payType: safeRemote.pay_type,
  payMin: safeRemote.pay_min,
  payMax: safeRemote.pay_max,
  payCurrency: safeRemote.pay_currency,
  payRaw: safeRemote.pay_raw,
}).text;

const searchBox = (page: Page) => page.getByRole("searchbox", { name: "Search jobs" });
const jobTitle = (page: Page) => page.getByRole("heading", { level: 1 });

test("a job on the board opens its own page, with its title, pay and summary", async ({ page }) => {
  await page.goto("/");
  await expect(searchBox(page)).toBeVisible();

  const link = page.getByRole("link", { name: safeRemote.job_title, exact: true });
  await expect(link).toBeVisible();
  await link.click();

  // The page for that job, not the board or another job.
  await expect(page).toHaveURL(new RegExp(`/jobs/${safeRemote.id}/?$`));
  await expect(jobTitle(page)).toHaveText(safeRemote.job_title);
  await expect(page.getByText(payText, { exact: true })).toBeVisible();
  await expect(page.getByText(safeRemote.summary, { exact: true })).toBeVisible();
});

test("View on Reddit has the job's exact post address and opens in a new tab", async ({ page }) => {
  await page.goto(`/jobs/${safeRemote.id}`);
  await expect(jobTitle(page)).toHaveText(safeRemote.job_title);

  const reddit = page.getByRole("complementary", { name: "Apply" }).getByRole("link", { name: /View on Reddit/ });
  await expect(reddit).toHaveAttribute("href", safeRemote.reddit_url);
  await expect(reddit).toHaveAttribute("target", "_blank");
  // A post in a subreddit, not the subreddit itself or some other post: the sample address is unique to this job.
  expect(new URL(safeRemote.reddit_url).pathname).toMatch(/^\/r\/\w+\/comments\/[^/]+\/.+/);
  expect(sample.filter((j) => j.id !== safeRemote.id).map((j) => j.reddit_url)).not.toContain(safeRemote.reddit_url);
});

test("a filled job says it's probably no longer open", async ({ page }) => {
  await page.goto(`/jobs/${filled.id}`);

  await expect(jobTitle(page)).toHaveText(filled.job_title);
  await expect(page.getByText("The poster marked this as filled or closed.")).toBeVisible();
  await expect(page.getByText(/It is probably no longer open\./)).toBeVisible();
});

test("a job that doesn't exist returns a 404 and shows the not-found page", async ({ page }) => {
  const response = await page.goto("/jobs/this-job-was-never-on-the-board");
  expect(response?.status()).toBe(404);

  await expect(page.getByRole("heading", { level: 1, name: "not listed" })).toBeVisible();
  await expect(page.getByText(/This page isn't on the board\./)).toBeVisible();
});
