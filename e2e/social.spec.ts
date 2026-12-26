// New jobs to Telegram and Bluesky (worker/social.ts): the Worker's cron, triggered here at chosen times, against
// a fake Telegram and Bluesky this file runs (social-fakes.ts). Which jobs go out, that none goes out twice, the
// first-run and per-run caps, the daily summary, and a Telegram rate limit. The fixture jobs for it are the
// e2esocial* ones in fixtures/jobs.json, posted on 10 to 12 November 2026.

import { createServer, type IncomingMessage, type Server } from "node:http";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { BASE_URL, sql } from "./env";
import { FAKE_SOCIAL_PORT, SOCIAL } from "./social-fakes";

// The tests share the fakes and the social_post table, so they run one after another.
test.describe.configure({ mode: "serial" });

const at = (iso: string) => Date.parse(iso);
/** The runs' clock. The jobs posted in the 48 hours before it are e2esocial01 to e2esocial10. */
const T = at("2026-11-12T10:15:00Z");

/** Every job the channels may post, oldest first. The e2esocialx* jobs each break one rule and must never go out. */
const ELIGIBLE = Array.from({ length: 10 }, (_, i) => `e2esocial${String(i + 1).padStart(2, "0")}`);
const LONG_TITLE_JOB = "e2esocial10";

type Call = { path: string; body: Record<string, unknown>; auth: string | null; status: number };

// ---- The fakes ----

const calls: Call[] = [];
/** sendMessage answers 429 once this many messages have been accepted. Null: never. */
let telegramLimitAfter: number | null = null;
/** How the fakes answer a post about the job with this ID, instead of accepting it. `raw` is a body that isn't JSON. */
type Fault = { status: number; json?: unknown; raw?: string };
const faults = new Map<string, Fault>();
let messageId = 0;
let postId = 0;
let server: Server;

function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => (data += chunk));
    req.on("end", () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch (error) {
        reject(error);
      }
    });
  });
}

function answer(path: string, body: Record<string, unknown>, auth: string | null): Fault {
  const text = String((body.record as { text?: string } | undefined)?.text ?? body.text ?? "");
  const fault = faults.get(text.match(/\/jobs\/([a-z0-9]+)/)?.[1] ?? "");
  if (fault) return fault;
  if (path === `/telegram/bot${SOCIAL.TELEGRAM_BOT_TOKEN}/sendMessage`) {
    const accepted = calls.filter((c) => c.path === path && c.status === 200).length;
    if (telegramLimitAfter !== null && accepted >= telegramLimitAfter) {
      return { status: 429, json: { ok: false, error_code: 429, description: "Too Many Requests: retry after 30", parameters: { retry_after: 30 } } };
    }
    return { status: 200, json: { ok: true, result: { message_id: ++messageId, chat: { username: SOCIAL.TELEGRAM_CHANNEL.slice(1) } } } };
  }
  if (path === "/bluesky/xrpc/com.atproto.server.createSession") {
    if (body.identifier !== SOCIAL.BLUESKY_HANDLE || body.password !== SOCIAL.BLUESKY_APP_PASSWORD) {
      return { status: 401, json: { error: "AuthenticationRequired", message: "Invalid identifier or password" } };
    }
    return { status: 200, json: { accessJwt: "e2e-access-jwt", refreshJwt: "e2e-refresh-jwt", did: "did:plc:e2e", handle: SOCIAL.BLUESKY_HANDLE } };
  }
  if (path === "/bluesky/xrpc/com.atproto.repo.createRecord") {
    if (auth !== "Bearer e2e-access-jwt" || body.repo !== "did:plc:e2e") return { status: 401, json: { error: "AuthenticationRequired" } };
    return { status: 200, json: { uri: `at://did:plc:e2e/app.bsky.feed.post/e2e${++postId}`, cid: "e2e-cid" } };
  }
  return { status: 404, json: { error: `The fake doesn't know ${path}` } };
}

test.beforeAll(async () => {
  server = createServer(async (req, res) => {
    const path = new URL(req.url ?? "/", "http://fake").pathname;
    const body = req.method === "POST" ? await readBody(req).catch(() => ({})) : {};
    const auth = req.headers.authorization ?? null;
    const { status, json, raw } = answer(path, body, auth);
    calls.push({ path, body, auth, status });
    res.writeHead(status, { "Content-Type": "application/json" }).end(raw ?? JSON.stringify(json));
  });
  await new Promise<void>((resolve) => server.listen(FAKE_SOCIAL_PORT, "127.0.0.1", resolve));
});

test.afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test.beforeEach(async () => {
  calls.length = 0;
  telegramLimitAfter = null;
  faults.clear();
  await sql("DELETE FROM social_post");
});

// ---- Helpers ----

/** Runs the Worker's cron as Cloudflare would at `time`, and waits for it to finish. */
async function runCron(request: APIRequestContext, time: number) {
  const res = await request.get(`/cdn-cgi/local/scheduled?cron=${encodeURIComponent("*/30 * * * *")}&time=${time}&format=json`);
  expect(res.status(), await res.text()).toBe(200);
  expect((await res.json()).outcome).toBe("ok");
}

/** Takes the calls the Worker made since the last take. */
function take(): Call[] {
  return calls.splice(0, calls.length);
}

const SEND = `/telegram/bot${SOCIAL.TELEGRAM_BOT_TOKEN}/sendMessage`;
const CREATE = "/bluesky/xrpc/com.atproto.repo.createRecord";
const SESSION = "/bluesky/xrpc/com.atproto.server.createSession";

const jobLink = (id: string) => `${BASE_URL}/jobs/${id}`;
/** The address with the UTM tags the posts carry (src/lib/utm.ts). */
const tagged = (url: string, source: string, campaign: string) => `${url}?utm_source=${source}&utm_medium=social&utm_campaign=${campaign}`;
const jobIdIn = (text: string) => text.match(/\/jobs\/([a-z0-9]+)/)?.[1] ?? null;

type BlueskyRecord = {
  $type: string;
  text: string;
  createdAt: string;
  langs: string[];
  facets: { index: { byteStart: number; byteEnd: number }; features: { $type: string; uri?: string; tag?: string }[] }[];
  embed?: { $type: string; external: { uri: string; title: string; description: string } };
};

const telegramTexts = (batch: Call[]) => batch.filter((c) => c.path === SEND && c.status === 200).map((c) => String(c.body.text));
const blueskyRecords = (batch: Call[]) => batch.filter((c) => c.path === CREATE && c.status === 200).map((c) => c.body.record as BlueskyRecord);
const telegramJobs = (batch: Call[]) => telegramTexts(batch).map(jobIdIn);
const blueskyJobs = (batch: Call[]) => blueskyRecords(batch).map((r) => jobIdIn(r.text));

const graphemes = (s: string) => [...new Intl.Segmenter("en", { granularity: "grapheme" }).segment(s)].length;
/** The text a facet covers: its offsets count UTF-8 bytes. */
const facetText = (text: string, f: { index: { byteStart: number; byteEnd: number } }) =>
  Buffer.from(text, "utf8").subarray(f.index.byteStart, f.index.byteEnd).toString("utf8");

async function rows(channel: string) {
  return sql<{ job_id: string; remote_id: string | null }>("SELECT job_id, remote_id FROM social_post WHERE channel = $1 ORDER BY job_id COLLATE \"C\"", [channel]);
}

/** Marks the channels as having run before, so the first-run cap doesn't apply. */
async function seed(ids: string[] = ["e2eseed"]) {
  for (const channel of ["telegram", "bluesky"]) {
    await sql("INSERT INTO social_post (job_id, channel, remote_id) SELECT unnest($1::text[]), $2, 'seed'", [ids, channel]);
  }
}

// ---- Tests ----

test("the first run posts only the 3 newest eligible jobs, and a second run nothing", async ({ request }) => {
  await runCron(request, T);
  const first = take();

  expect(telegramJobs(first)).toEqual(["e2esocial08", "e2esocial09", "e2esocial10"]);
  expect(blueskyJobs(first)).toEqual(["e2esocial08", "e2esocial09", "e2esocial10"]);
  // One Bluesky session for the run, not one per post.
  expect(first.filter((c) => c.path === SESSION)).toHaveLength(1);

  // The Telegram message, as sent.
  const send = first.find((c) => c.path === SEND)!;
  expect(send.body).toMatchObject({ chat_id: SOCIAL.TELEGRAM_CHANNEL, disable_notification: false });
  expect(send.body.parse_mode).toBeUndefined();
  expect(send.body.text).toBe(
    ["Voice actor for a short animated ad", "$250 per project · Remote, open worldwide", "From r/forhire", `Details and the original post: ${tagged(jobLink("e2esocial08"), "telegram", "job-alert")}`].join("\n"),
  );
  expect(telegramTexts(first)[1]).toBe(
    ["Café menu and résumé designer", "€120 per project · Remote, open worldwide", "Design · from r/DesignJobs", `Details and the original post: ${tagged(jobLink("e2esocial09"), "telegram", "job-alert")}`].join("\n"),
  );

  // The older eligible jobs are recorded as skipped (no remote ID), so they never go out later either.
  for (const channel of ["telegram", "bluesky"]) {
    const recorded = await rows(channel);
    expect(recorded.map((r) => r.job_id)).toEqual(ELIGIBLE);
    expect(recorded.filter((r) => r.remote_id !== null).map((r) => r.job_id)).toEqual(["e2esocial08", "e2esocial09", "e2esocial10"]);
  }
  expect((await rows("bluesky")).find((r) => r.job_id === "e2esocial10")?.remote_id).toMatch(/^at:\/\/did:plc:e2e\/app\.bsky\.feed\.post\//);

  await runCron(request, T);
  await runCron(request, T + 30 * 60 * 1000);
  expect(take()).toEqual([]);
});

test("later runs post at most 5 a channel, oldest first, only eligible jobs, each once", async ({ request }) => {
  await seed();

  await runCron(request, T);
  const first = take();
  expect(telegramJobs(first)).toEqual(ELIGIBLE.slice(0, 5));
  expect(blueskyJobs(first)).toEqual(ELIGIBLE.slice(0, 5));

  await runCron(request, T);
  const second = take();
  expect(telegramJobs(second)).toEqual(ELIGIBLE.slice(5));
  expect(blueskyJobs(second)).toEqual(ELIGIBLE.slice(5));

  await runCron(request, T);
  expect(take()).toEqual([]);

  // Everything that went out, across the runs: every eligible job once, and nothing else.
  const records = [...blueskyRecords(first), ...blueskyRecords(second)];
  expect([...telegramJobs(first), ...telegramJobs(second)].sort()).toEqual(ELIGIBLE);
  expect(records.map((r) => jobIdIn(r.text)).sort()).toEqual(ELIGIBLE);

  for (const record of records) {
    const id = jobIdIn(record.text)!;
    expect(record.$type).toBe("app.bsky.feed.post");
    expect(record.langs).toEqual(["en"]);
    expect(Number.isNaN(Date.parse(record.createdAt))).toBe(false);
    expect(graphemes(record.text)).toBeLessThan(300);
    expect(record.text).toMatch(/^Remote, open worldwide: /);
    expect(record.text).toContain(`\n${jobLink(id)}\n#remotejobs #hiring`);

    const links = record.facets.filter((f) => f.features[0].$type === "app.bsky.richtext.facet#link");
    expect(links).toHaveLength(1);
    // The post shows the clean address and links to the tagged one.
    expect(links[0].features[0].uri).toBe(tagged(jobLink(id), "bluesky", "job-alert"));
    expect(facetText(record.text, links[0])).toBe(jobLink(id));
    const tags = record.facets.filter((f) => f.features[0].$type === "app.bsky.richtext.facet#tag");
    expect(tags.length).toBeGreaterThanOrEqual(2);
    for (const tag of tags) expect(facetText(record.text, tag)).toBe(`#${tag.features[0].tag}`);

    expect(record.embed?.$type).toBe("app.bsky.embed.external");
    expect(record.embed?.external.uri).toBe(tagged(jobLink(id), "bluesky", "job-alert"));
    expect(record.embed?.external.title.length).toBeGreaterThan(0);
  }

  const cafe = records.find((r) => jobIdIn(r.text) === "e2esocial09")!;
  expect(cafe.text).toBe(`Remote, open worldwide: Café menu and résumé designer, €120 per project (r/DesignJobs)\n${jobLink("e2esocial09")}\n#remotejobs #hiring #design`);
  // A title too long is cut at a word, with an ellipsis: Bluesky's 300-character limit is for the whole post,
  // Telegram's posts cut titles at 200.
  const long = records.find((r) => jobIdIn(r.text) === LONG_TITLE_JOB)!;
  expect(long.text).toMatch(/^Remote, open worldwide: Full-stack developer to rebuild [^\n]*…, \$30–\$45\/hr \(r\/forhire\)\n/);
  expect(long.text).toContain("#webdev");
  expect(telegramTexts(second).find((t) => jobIdIn(t) === LONG_TITLE_JOB)).toMatch(/^Full-stack developer [^\n]{150,}for the front…\n\$30–\$45\/hr · Remote, open worldwide\n/);
});

test("the daily summary goes out once, in the 13:00 UTC run", async ({ request }) => {
  // Every eligible job already posted, so the summary is all that's new.
  await seed(ELIGIBLE);

  // Not in other hours.
  await runCron(request, at("2026-11-12T12:30:00Z"));
  expect(take()).toEqual([]);

  await runCron(request, at("2026-11-12T13:00:00Z"));
  const batch = take();
  const [telegram] = telegramTexts(batch);
  expect(telegramTexts(batch)).toHaveLength(1);
  expect(telegram).toMatch(/^Today on Only Hiring: 15 remote jobs open worldwide, 16 remote jobs in all\.\n/);
  expect(telegram).toContain("\nNew since yesterday:\n- Full-stack developer");
  expect(telegram).toContain("\n- Café menu and résumé designer, €120 per project\n- Voice actor for a short animated ad, $250 per project\n");
  expect(telegram).toMatch(/\nFilter by role and country: http:\/\/localhost:8788\/remote\?utm_source=telegram&utm_medium=social&utm_campaign=daily-summary$/);

  const [bsky] = blueskyRecords(batch);
  expect(blueskyRecords(batch)).toHaveLength(1);
  expect(graphemes(bsky.text)).toBeLessThan(300);
  expect(bsky.text).toMatch(/^Today on Only Hiring: 15 remote jobs open worldwide, 16 remote jobs in all\./);
  // The same three jobs, newest first, their titles cut to fit the 300-character post.
  expect(bsky.text).toMatch(/\nNew since yesterday:\n- Full-stack developer[^\n]*…, \$30–\$45\/hr\n- Café menu and résumé designer, €120 per project\n- Voice actor[^\n]*, \$250 per project\n/);
  expect(bsky.facets).toHaveLength(1);
  expect(facetText(bsky.text, bsky.facets[0])).toBe(`${BASE_URL}/remote`);
  expect(bsky.facets[0].features[0].uri).toBe(tagged(`${BASE_URL}/remote`, "bluesky", "daily-summary"));

  for (const channel of ["telegram", "bluesky"]) {
    expect((await rows(channel)).find((r) => r.job_id === "summary-2026-11-12")?.remote_id).toBeTruthy();
  }

  await runCron(request, at("2026-11-12T13:30:00Z"));
  expect(take()).toEqual([]);
});

test("a Telegram rate limit stops Telegram for the run, not Bluesky", async ({ request }) => {
  await seed();
  telegramLimitAfter = 1;

  await runCron(request, T);
  const batch = take();
  // One accepted, one answered 429, and no more tries this run.
  expect(batch.filter((c) => c.path === SEND).map((c) => c.status)).toEqual([200, 429]);
  expect(telegramJobs(batch)).toEqual(ELIGIBLE.slice(0, 1));
  expect(blueskyJobs(batch)).toEqual(ELIGIBLE.slice(0, 5));
  // The job that met the 429 isn't recorded, so the next run posts it.
  expect((await rows("telegram")).map((r) => r.job_id)).toEqual(["e2eseed", ELIGIBLE[0]]);

  telegramLimitAfter = null;
  await runCron(request, T);
  const next = take();
  expect(telegramJobs(next)).toEqual(ELIGIBLE.slice(1, 6));
  expect(blueskyJobs(next)).toEqual(ELIGIBLE.slice(5, 10));
});

test("a rejected job is passed over for good, and the other jobs and the summary still go out", async ({ request }) => {
  // e2esocial02 is the oldest job still under 48 hours old at 13:00, so it's tried first.
  const bad = ELIGIBLE[1];
  await seed(ELIGIBLE.filter((id) => ![bad, ELIGIBLE[2]].includes(id)));
  faults.set(bad, { status: 400, json: { ok: false, error_code: 400, description: "Bad Request: message is invalid", error: "InvalidRequest" } });

  await runCron(request, at("2026-11-12T13:00:00Z"));
  const batch = take();
  for (const path of [SEND, CREATE]) expect(batch.filter((c) => c.path === path).map((c) => c.status)).toEqual([400, 200, 200]);
  expect(telegramTexts(batch)[1]).toMatch(/^Today on Only Hiring: /);
  expect(blueskyRecords(batch)[1].text).toMatch(/^Today on Only Hiring: /);
  for (const channel of ["telegram", "bluesky"]) {
    expect((await rows(channel)).find((r) => r.job_id === bad)).toEqual({ job_id: bad, remote_id: null });
  }

  // Not tried again, though the fake would accept it now.
  faults.clear();
  await runCron(request, at("2026-11-12T13:30:00Z"));
  expect(take()).toEqual([]);
});

test("a server error leaves the job for the next run, without stopping the others", async ({ request }) => {
  await seed(ELIGIBLE.slice(3));
  faults.set(ELIGIBLE[0], { status: 500, json: { ok: false, error: "InternalServerError" } });

  await runCron(request, T);
  const batch = take();
  expect(telegramJobs(batch)).toEqual(ELIGIBLE.slice(1, 3));
  expect(blueskyJobs(batch)).toEqual(ELIGIBLE.slice(1, 3));
  expect((await rows("telegram")).map((r) => r.job_id)).not.toContain(ELIGIBLE[0]);

  faults.clear();
  await runCron(request, T);
  const next = take();
  expect(telegramJobs(next)).toEqual(ELIGIBLE.slice(0, 1));
  expect(blueskyJobs(next)).toEqual(ELIGIBLE.slice(0, 1));
});

test("an accepted post with an unreadable answer isn't posted again", async ({ request }) => {
  await seed(ELIGIBLE.slice(1));
  faults.set(ELIGIBLE[0], { status: 200, raw: "<html>not JSON" });

  await runCron(request, T);
  take();
  for (const channel of ["telegram", "bluesky"]) expect((await rows(channel)).map((r) => r.job_id)).toContain(ELIGIBLE[0]);
  await runCron(request, T);
  expect(take()).toEqual([]);
});

test("refused credentials stop a channel at its first job, and nothing is written off", async ({ request }) => {
  await seed();
  faults.set(ELIGIBLE[0], { status: 401, json: { ok: false, error_code: 401, description: "Unauthorized", error: "AuthenticationRequired" } });

  await runCron(request, T);
  const batch = take();
  for (const path of [SEND, CREATE]) expect(batch.filter((c) => c.path === path).map((c) => c.status)).toEqual([401]);
  for (const channel of ["telegram", "bluesky"]) expect((await rows(channel)).map((r) => r.job_id)).toEqual(["e2eseed"]);
});

test("once a day, expired sign-ins are deleted with their IP addresses", async ({ request }) => {
  const id = `cleanup-${Date.now()}`;
  await sql(`INSERT INTO "user" (id, name, email, "emailVerified") VALUES ($1, 'e2e', $2, false)`, [id, `${id}@example.com`]);
  for (const [name, days] of [["old", -1], ["current", 30]] as const) {
    await sql(
      `INSERT INTO session (id, token, "userId", "ipAddress", "expiresAt", "updatedAt") VALUES ($1, $1, $2, '10.0.0.1', now() + make_interval(days => $3::int), now())`,
      [`${id}-${name}`, id, days],
    );
  }
  const left = async () => (await sql<{ id: string }>(`SELECT id FROM session WHERE "userId" = $1 ORDER BY id`, [id])).map((row) => row.id);
  // The real time's date, so that nothing newer than now counts as expired.
  const at = (hour: number) => new Date(new Date().setUTCHours(hour, 0, 0, 0)).getTime();
  await runCron(request, at(5));
  expect(await left()).toEqual([`${id}-current`, `${id}-old`]);
  await runCron(request, at(4));
  expect(await left()).toEqual([`${id}-current`]);
});
