// Protecting people from scams: a likely scam stays off the board by default, the board says posts are hidden, and
// showing them reveals it with a warning. Its own page carries the warning and every red flag, and it's left out of
// the feed, the sitemap and a default MCP search_jobs call while a safe job is in all three. The sample jobs
// (sample-jobs.ts) are dated relative to the setup, so the likely scam is among the board's open jobs.

import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { quietNewsletterPrompt, visitorIp } from "./env";
import { SAMPLE_JOBS, sampleJobs } from "./sample-jobs";

let counter = 0;

test.beforeEach(async ({ context }, testInfo) => {
  const n = counter++;
  await context.setExtraHTTPHeaders({ "cf-connecting-ip": visitorIp(8, testInfo.workerIndex, n) });
  await quietNewsletterPrompt(context);
});

type SampleJob = { id: string; job_title: string; red_flags: string[] };
const sample = sampleJobs(new Date()) as unknown as SampleJob[];
const job = (id: string): SampleJob => {
  const found = sample.find((j) => j.id === id);
  if (!found) throw new Error(`No sample job ${id}`);
  return found;
};

const safeRemote = job(SAMPLE_JOBS.safeRemote.id);
const likelyScam = job(SAMPLE_JOBS.likelyScam.id);

const searchBox = (page: Page) => page.getByRole("searchbox", { name: "Search jobs" });
const jobLink = (page: Page, title: string) => page.getByRole("link", { name: title, exact: true });
const card = (page: Page, title: string) => page.getByRole("article", { name: title, exact: true });
/** The note under the list saying how many posts were hidden as likely scams. */
const scamNote = (page: Page) => page.getByText(/hidden as likely scams/).first();

/** Opens the homepage and waits for the board's own list, which arrives after /api/board and brings the scam note. */
async function openBoard(page: Page) {
  await page.goto("/");
  await expect(searchBox(page)).toBeVisible();
  await expect(scamNote(page)).toBeVisible();
}

type RpcMessage = { result?: unknown; error?: { message: string } };

/** The JSON-RPC answer in a response body, whether it came as plain JSON or as an SSE frame (Streamable HTTP). */
function rpcMessage(body: string): RpcMessage {
  const frames = body
    .split("\n")
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trim());
  const messages = (frames.length ? frames : [body]).map((text) => JSON.parse(text) as RpcMessage);
  const answer = messages.find((message) => message.result !== undefined || message.error !== undefined);
  if (!answer) throw new Error(`No JSON-RPC result in: ${body.slice(0, 200)}`);
  return answer;
}

/** search_jobs over the MCP server at /mcp, with no filters, as an assistant would call it. Returns its text. */
async function searchJobs(request: APIRequestContext): Promise<string> {
  const headers = { accept: "application/json, text/event-stream", "content-type": "application/json" };
  const init = await request.post("/mcp", {
    headers,
    data: {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "e2e", version: "1.0.0" } },
    },
  });
  expect(init.ok()).toBeTruthy();
  const session = init.headers()["mcp-session-id"];
  const sessionHeaders = session ? { ...headers, "mcp-session-id": session } : headers;
  await request.post("/mcp", { headers: sessionHeaders, data: { jsonrpc: "2.0", method: "notifications/initialized" } });

  const call = await request.post("/mcp", {
    headers: sessionHeaders,
    data: { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "search_jobs", arguments: {} } },
  });
  expect(call.ok()).toBeTruthy();
  const answer = rpcMessage(await call.text());
  expect(answer.error).toBeUndefined();
  const result = answer.result as { content: { type: string; text: string }[] };
  return result.content.map((part) => part.text).join("\n");
}

test("the likely scam isn't on the board by default, and a note says posts are hidden", async ({ page }) => {
  await openBoard(page);

  await expect(jobLink(page, safeRemote.job_title)).toBeVisible();
  await expect(jobLink(page, likelyScam.job_title)).toBeHidden();
  await expect(scamNote(page)).toContainText("hidden as likely scams");
});

test("choosing to show likely scams reveals it, labelled Likely scam", async ({ page }) => {
  await openBoard(page);
  await expect(jobLink(page, likelyScam.job_title)).toBeHidden();

  await page.getByRole("button", { name: /^Show (it|them)$/ }).click();

  await expect(jobLink(page, likelyScam.job_title)).toBeVisible();
  await expect(card(page, likelyScam.job_title)).toContainText("Likely scam");
  // The safe job is still listed beside it.
  await expect(jobLink(page, safeRemote.job_title)).toBeVisible();
});

test("its own page shows the warning and every red flag", async ({ page }) => {
  await page.goto(`/jobs/${likelyScam.id}`);

  await expect(page.getByRole("heading", { level: 1 })).toHaveText(likelyScam.job_title);
  const warning = page.getByRole("region", { name: "Likely scam" });
  await expect(warning).toBeVisible();
  await expect(warning).toContainText("hidden from the main list by default");
  expect(likelyScam.red_flags.length).toBeGreaterThan(0);
  for (const flag of likelyScam.red_flags) {
    await expect(warning.getByText(flag, { exact: true })).toBeVisible();
  }
});

test("the feed, sitemap and a default MCP search leave it out and keep a safe job", async ({ request }) => {
  const feed = await request.get("/feed.xml");
  expect(feed.status()).toBe(200);
  const feedBody = await feed.text();
  expect(feedBody).toContain(`/jobs/${safeRemote.id}`);
  expect(feedBody).toContain(safeRemote.job_title);
  expect(feedBody).not.toContain(`/jobs/${likelyScam.id}`);
  expect(feedBody).not.toContain(likelyScam.job_title);

  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.status()).toBe(200);
  const sitemapBody = await sitemap.text();
  expect(sitemapBody).toContain(`/jobs/${safeRemote.id}`);
  expect(sitemapBody).not.toContain(`/jobs/${likelyScam.id}`);

  const results = await searchJobs(request);
  expect(results).toContain(safeRemote.job_title);
  expect(results).not.toContain(likelyScam.job_title);
});
