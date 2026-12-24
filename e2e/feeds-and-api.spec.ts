// What people read without opening the site: the RSS feed (whole and filtered), the JSON API (/api/jobs and
// /api/jobs/<id>) and the MCP server at /mcp that AI assistants use. The sample jobs (sample-jobs.ts) are dated
// relative to the setup, so they're current. Links are compared by path: the static files are built with the live
// site's address.

import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { quietNewsletterPrompt, uniqueEmail, visitorIp } from "./env";
import { SAMPLE_JOBS, sampleJobs } from "./sample-jobs";

let counter = 0;

test.beforeEach(async ({ context }, testInfo) => {
  const n = counter++;
  await context.setExtraHTTPHeaders({ "cf-connecting-ip": visitorIp(15, testInfo.workerIndex, n) });
  await quietNewsletterPrompt(context);
});

type SampleJob = { id: string; job_title: string; reddit_url: string };
const sample = sampleJobs(new Date()) as unknown as SampleJob[];
const job = (id: string): SampleJob => {
  const found = sample.find((j) => j.id === id);
  if (!found) throw new Error(`No sample job ${id}`);
  return found;
};

/** Remote web development. */
const safeRemote = job(SAMPLE_JOBS.safeRemote.id);
/** Web development, but hybrid. */
const safeWebHybrid = job(SAMPLE_JOBS.safeWebHybrid.id);
/** Hybrid design. */
const safeHybrid = job(SAMPLE_JOBS.safeHybrid.id);

/**
 * Fetches a feed and parses it with the browser's XML parser, which rejects anything malformed. Checks it's RSS 2.0
 * with a titled channel, and returns each item's job path (from its guid) and title.
 */
async function readFeed(page: Page, path: string) {
  const response = await page.request.get(path);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("application/rss+xml");
  const feed = await page.evaluate((xml) => {
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    const text = (parent: Element | null, tag: string) => parent?.querySelector(`:scope > ${tag}`)?.textContent ?? "";
    const channel = doc.querySelector("rss > channel");
    return {
      errors: doc.getElementsByTagName("parsererror").length,
      root: doc.documentElement.nodeName,
      version: doc.documentElement.getAttribute("version"),
      channel: ["title", "link", "description"].map((tag) => text(channel, tag)),
      items: Array.from(doc.querySelectorAll("rss > channel > item"), (item) => ({
        guid: text(item, "guid"),
        link: text(item, "link"),
        title: text(item, "title"),
      })),
    };
  }, await response.text());

  expect(feed.errors).toBe(0);
  expect(feed.root).toBe("rss");
  expect(feed.version).toBe("2.0");
  for (const value of feed.channel) expect(value).not.toBe("");
  return feed.items.map((item) => {
    const jobPath = new URL(item.guid).pathname;
    expect(new URL(item.link).pathname).toBe(jobPath);
    return { path: jobPath, title: item.title };
  });
}

test("the feed is valid RSS and lists a detailed sample job", async ({ page }) => {
  const items = await readFeed(page, "/feed.xml");

  const item = items.find((i) => i.path === `/jobs/${safeRemote.id}`);
  expect(item?.title).toContain(safeRemote.job_title);
});

test("a filtered feed lists matching jobs and leaves out the others", async ({ page }) => {
  // All three are in the whole feed, so only the filters can leave one out.
  const all = (await readFeed(page, "/feed.xml")).map((i) => i.path);
  for (const j of [safeRemote, safeWebHybrid, safeHybrid]) expect(all).toContain(`/jobs/${j.id}`);

  const filtered = (await readFeed(page, "/feed.xml?role=web_development&mode=remote")).map((i) => i.path);

  expect(filtered).toContain(`/jobs/${safeRemote.id}`);
  expect(filtered).not.toContain(`/jobs/${safeWebHybrid.id}`);
  expect(filtered).not.toContain(`/jobs/${safeHybrid.id}`);
});

test("the JSON API lists a job, returns it by ID and answers 404 for an unknown ID", async ({ page }) => {
  const list = await page.request.get("/api/jobs");
  expect(list.status()).toBe(200);
  const { jobs } = (await list.json()) as { jobs: { id: string; title: string; redditUrl: string }[] };
  expect(jobs.find((j) => j.id === safeRemote.id)).toMatchObject({
    title: safeRemote.job_title,
    redditUrl: safeRemote.reddit_url,
  });

  const one = await page.request.get(`/api/jobs/${safeRemote.id}`);
  expect(one.status()).toBe(200);
  expect(await one.json()).toMatchObject({
    id: safeRemote.id,
    title: safeRemote.job_title,
    redditUrl: safeRemote.reddit_url,
  });

  const unknown = await page.request.get("/api/jobs/nosuchjob");
  expect(unknown.status()).toBe(404);
});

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

/** Connects to the MCP server at /mcp as an assistant would, and returns a function that calls a tool for its text. */
async function connectMcp(request: APIRequestContext) {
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

  let id = 1;
  return async (name: string, args: Record<string, unknown>, isError = false): Promise<string> => {
    const call = await request.post("/mcp", {
      headers: sessionHeaders,
      data: { jsonrpc: "2.0", id: ++id, method: "tools/call", params: { name, arguments: args } },
    });
    expect(call.ok()).toBeTruthy();
    const answer = rpcMessage(await call.text());
    expect(answer.error).toBeUndefined();
    const result = answer.result as { content: { type: string; text: string }[]; isError?: boolean };
    expect(result.isError ?? false).toBe(isError);
    return result.content.map((part) => part.text).join("\n");
  };
}

test("an assistant can find a job through MCP and open it with its Reddit link", async ({ page }) => {
  const callTool = await connectMcp(page.request);

  const results = await callTool("search_jobs", { query: safeRemote.job_title });
  expect(results).toContain(safeRemote.job_title);
  expect(results).toContain(`ID ${safeRemote.id}`);
  expect(results).not.toContain(safeHybrid.job_title);

  const opened = await callTool("get_job", { id: safeRemote.id });
  expect(opened).toContain(`# ${safeRemote.job_title}`);
  expect(opened).toContain(`Apply on Reddit: ${safeRemote.reddit_url}`);
});

// Nonsense that bots send: each is a plain "not found" or is ignored, never a server error.

test("IDs that name what every object inherits, and malformed paths, find no job", async ({ page }) => {
  for (const id of ["constructor", "__proto__", "toString", "valueof", "%", "%E0%A4%A"]) {
    const res = await page.request.get(`/api/jobs/${id}`);
    expect(res.status(), id).toBe(404);
    expect((await res.json()).error, id).toBe("No job with this ID is on the board.");
  }
  const report = await page.request.post("/api/report", { data: { jobId: "constructor", reason: "filled" } });
  expect(report.status()).toBe(404);

  const callTool = await connectMcp(page.request);
  expect(await callTool("get_job", { id: "constructor" }, true)).toContain("Post constructor isn't on");
});

test("a malformed tracking cookie doesn't fail a signup", async ({ page }) => {
  const res = await page.request.post("/api/subscribe", { data: { email: uniqueEmail("bad-cookie") }, headers: { cookie: "oh_utm=%" } });
  expect(res.status()).toBe(200);
});
