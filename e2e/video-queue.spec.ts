// Queueing finished videos (scripts/video/mascot.mjs fill and post) against a fake Buffer and a throwaway .videos
// folder. It needs no browser, Worker or real video: any bytes will do. Videos only go to Instagram for now; YouTube
// stands in for a second platform here, to test posting to more than one.

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test as base } from "@playwright/test";

const HOUR = 36e5;
const DAY = 24 * HOUR;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
/** An hour of the day in UTC, some days from now. */
const at = (days: number, hour: number) => new Date(new Date(Date.now() + days * DAY).setUTCHours(hour, 0, 0, 0)).toISOString();
/** The next slots at these hours, the way the script counts them: at least 30 minutes from now. */
const slots = (hours: number[], count: number) =>
  Array.from({ length: count + 2 }, (_, day) => hours.map((hour) => at(day, hour)))
    .flat()
    .filter((t) => Date.parse(t) - Date.now() >= HOUR / 2)
    .slice(0, count);

type Post = { id: string; channelId: string; status: string; dueAt: string; text: string; createdAt: string };
type State = { posted?: Record<string, string>; dues?: Record<string, string>; trying?: object };
type Reply = "refuse" | "limit" | "drop";

class Fixture {
  posts: Post[] = [];
  /** What createPost does for a video, by its caption. "drop" makes the post and then hangs up. */
  replies: Record<string, Reply> = {};
  uploads = 0;
  env: Record<string, string> = {};
  delay = 0;
  root = mkdtempSync(join(tmpdir(), "onlyhiring-video-queue-"));
  private server: Server = createServer((req, res) => {
    void this.answer(req).then(([code, body]) => {
      if (code) res.writeHead(code, { "Content-Type": "application/json" }).end(JSON.stringify(body));
      else req.socket.destroy();
    });
  });

  async start() {
    mkdirSync(join(this.root, ".videos/queue"), { recursive: true });
    this.channels();
    await new Promise<void>((done) => this.server.listen(0, "127.0.0.1", done));
  }

  stop() {
    this.server.close();
    rmSync(this.root, { recursive: true, force: true });
  }

  channels(...paused: string[]) {
    writeFileSync(join(this.root, ".videos/channels.json"), JSON.stringify({ youtube: "yt", instagram: "ig", paused }));
  }

  /** An approved video, unless the state says otherwise. */
  video(name: string, state: object = {}) {
    const dir = join(this.root, ".videos/queue", name);
    mkdirSync(dir);
    writeFileSync(join(dir, "video.mp4"), `video ${name}`);
    writeFileSync(join(dir, "caption.txt"), `${name}\n\n#tag\n`);
    const video = createHash("sha256").update(`video ${name}`).digest("hex").slice(0, 16);
    writeFileSync(join(dir, "state.json"), JSON.stringify({ kind: "quiz", video, videoAt: ago(DAY), ...state }));
  }

  state = (name: string): State => JSON.parse(readFileSync(join(this.root, ".videos/queue", name, "state.json"), "utf8"));

  waiting(channelId: string, count: number, dueAt = (i: number) => at(20 + i, 12)) {
    for (let i = 0; i < count; i++)
      this.posts.push({ id: `old-${channelId}-${i}`, channelId, status: "scheduled", dueAt: dueAt(i), text: "older", createdAt: ago(DAY) });
  }

  /** The posts made for a video: channel and time. */
  made = (name: string) => this.posts.filter((p) => p.text.startsWith(`${name}\n`)).map((p) => [p.channelId, p.dueAt]);

  run(...args: string[]) {
    const url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
    const env = { ...process.env, ONLYHIRING_ROOT: this.root, ...this.env, BUFFER_API_KEY: "e2e-key", BUFFER_API_URL: url, BUFFER_UPLOAD_URL: `${url}/uploads` };
    return new Promise<{ code: number; out: string }>((done) => {
      execFile("node", ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "scripts/video/mascot.mjs", ...args], { env }, (err, stdout, stderr) => done({ code: err ? Number(err.code) : 0, out: stdout + stderr }));
    });
  }

  private async answer(req: IncomingMessage): Promise<[number, unknown]> {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    if (req.url === "/uploads") {
      this.uploads++;
      return [201, { id: `asset-${this.uploads}`, status: "ready" }];
    }
    const { query, variables } = JSON.parse(Buffer.concat(chunks).toString());
    if (query.includes("organizations")) return [200, { data: { account: { organizations: [{ id: "org", limits: { scheduledPosts: 10 } }] } } }];
    if (query.includes("channels(")) {
      const channel = (id: string, service: string) => ({ id, service, name: "onlyhiringjobs", isDisconnected: false });
      return [200, { data: { channels: [channel("ig", "instagram"), channel("yt", "youtube"), channel("other", "instagram")] } }];
    }
    if (query.includes("posts(")) {
      const { channelIds, status, createdAt } = variables.i.filter;
      const found = this.posts.filter((p) => channelIds.includes(p.channelId) && (!status || status.includes(p.status)) && (!createdAt || p.createdAt >= createdAt.start));
      // Small pages, so that counting has to follow them.
      const from = Number(variables.a ?? 0);
      const page = { edges: found.slice(from, from + 4).map((node) => ({ node })), pageInfo: { hasNextPage: found.length > from + 4, endCursor: String(from + 4) } };
      return [200, { data: { posts: page } }];
    }
    // The fake server being slow, not a test waiting.
    // eslint-disable-next-line no-restricted-syntax
    await new Promise((done) => setTimeout(done, this.delay));
    const { channelId, dueAt, text } = variables.i;
    const reply = this.replies[text.split("\n")[0]];
    const full = this.posts.filter((p) => p.channelId === channelId && p.status === "scheduled").length >= 10;
    if (reply === "refuse") return [200, { data: { createPost: { __typename: "InvalidInputError", message: "bad video" } } }];
    if (reply === "limit" || full) return [200, { data: { createPost: { __typename: "LimitReachedError", message: "limit reached" } } }];
    const id = `post-${this.posts.length}`;
    this.posts.push({ id, channelId, status: "scheduled", dueAt, text, createdAt: new Date().toISOString() });
    return reply === "drop" ? [0, null] : [200, { data: { createPost: { __typename: "PostActionSuccess", post: { id } } } }];
  }
}

const test = base.extend<{ fx: Fixture }>({
  fx: async ({}, provide) => {
    const fx = new Fixture();
    await fx.start();
    await provide(fx);
    fx.stop();
  },
});

test("fill queues approved videos on both platforms, oldest approval first, two quizzes a day", async ({ fx }) => {
  fx.video("a-second", { videoAt: ago(2 * HOUR) });
  fx.video("b-first", { videoAt: ago(3 * HOUR) });
  fx.video("c-third", { videoAt: ago(HOUR) });
  fx.video("unapproved", { video: "another-hash" });
  const [one, two, three] = slots([17, 23], 3);

  const dry = await fx.run("fill", "--dry-run");
  expect(dry.code).toBe(0);
  expect(dry.out).toContain(`would queue b-first for ${one}`);
  expect(dry.out).toContain(`would queue a-second for ${two}`);
  expect(fx.posts).toHaveLength(0);
  expect(fx.uploads).toBe(0);

  const { code, out } = await fx.run("fill");
  expect(code).toBe(0);
  expect(out).toContain("room left: youtube 7 of 10, instagram 7 of 10");
  expect(fx.made("b-first")).toEqual([["yt", one], ["ig", one]]);
  expect(fx.made("a-second")).toEqual([["yt", two], ["ig", two]]);
  expect(fx.made("c-third")).toEqual([["yt", three], ["ig", three]]);
  expect(fx.made("unapproved")).toEqual([]);
  expect(fx.uploads).toBe(3);

  // Nothing left: a second run changes nothing.
  const again = await fx.run("fill");
  expect(again.code).toBe(0);
  expect(again.out).toContain("nothing queued");
  expect(fx.posts).toHaveLength(6);
});

test("a full platform doesn't block the other, and room for some queues only those", async ({ fx }) => {
  fx.waiting("ig", 10);
  fx.waiting("yt", 9);
  fx.video("one", { videoAt: ago(2 * HOUR) });
  fx.video("two", { videoAt: ago(HOUR) });
  const { code, out } = await fx.run("fill");
  expect(code).toBe(0);
  expect(fx.made("one").map(([channel]) => channel)).toEqual(["yt"]);
  expect(fx.made("two")).toEqual([]);
  expect(out).toContain("one: no room on instagram");
  expect(out).toContain("two: no room on youtube and instagram");
  expect((await fx.run("status")).out).toMatch(/one +queued for \S+ \(youtube\); approved, waiting for room in Buffer \(instagram\)/);

  // Room again: the platform that was full gets the same time as the other one.
  fx.posts = fx.posts.filter((p) => !p.id.startsWith("old-ig"));
  expect((await fx.run("fill")).code).toBe(0);
  const [[, onYouTube], [, onInstagram]] = fx.made("one");
  expect(onInstagram).toBe(onYouTube);
  expect(fx.made("two").map(([channel]) => channel)).toEqual(["ig"]);
});

test("Buffer saying it's full in the middle of a run is not a failure", async ({ fx }) => {
  fx.video("one");
  fx.replies.one = "limit";
  const { code, out } = await fx.run("fill");
  expect(code).toBe(0);
  expect(out).toContain("one: no room on youtube and instagram");
  expect(fx.state("one").trying).toBeUndefined();
});

test("a paused platform is skipped, and catches up later without moving or sharing a slot", async ({ fx }) => {
  fx.channels("youtube");
  const [one, two, three, four] = slots([17, 23], 4);
  // Queued before each platform had its own time: one has gone out, the other two are waiting on Instagram.
  fx.video("sent", { videoAt: ago(9 * HOUR), posted: { instagram: "x" }, due: ago(5 * HOUR) });
  fx.video("soon", { videoAt: ago(8 * HOUR), posted: { instagram: "y" }, due: one });
  fx.video("new", { videoAt: ago(HOUR) });
  expect((await fx.run("fill")).code).toBe(0);
  expect(fx.made("sent")).toEqual([]);
  expect(fx.made("new")).toEqual([["ig", two]]);

  fx.channels();
  expect((await fx.run("fill")).code).toBe(0);
  // "sent" takes YouTube's first slot, so "soon" can't have the same time as on Instagram there.
  expect(fx.made("sent")).toEqual([["yt", one]]);
  expect(fx.made("soon")).toEqual([["yt", two]]);
  expect(fx.made("new")).toEqual([["ig", two], ["yt", three]]);
  expect(fx.state("soon").dues).toEqual({ instagram: one, youtube: two });
  expect(fx.state("soon").posted?.instagram).toBe("y");

  fx.video("newest");
  expect((await fx.run("fill")).code).toBe(0);
  expect(fx.made("newest")).toEqual([["yt", four], ["ig", four]]);
});

test("quizzes leave the nearest 17:00 slots to jobs videos in the works, and jobs only use those", async ({ fx }) => {
  const [first, second, third] = slots([17], 3);
  const quizSlots = slots([17, 23], 8).filter((t) => t !== first && t !== second);
  fx.video("jobs-unwritten", { kind: "jobs", video: undefined, made: ago(2 * DAY) });
  fx.video("jobs-ready", { kind: "jobs", made: ago(HOUR), open: new Date(Date.parse(first) - HOUR).toISOString(), videoAt: ago(HOUR) });
  fx.video("jobs-abandoned", { kind: "jobs", video: undefined, made: ago(4 * DAY) });
  fx.video("jobs-posted", { kind: "jobs", made: ago(DAY), posted: { instagram: "x", youtube: "z" }, due: ago(HOUR) });
  for (const n of [1, 2, 3, 4]) fx.video(`quiz-${n}`, { videoAt: ago(10 * HOUR - n) });
  const dry = await fx.run("fill", "--dry-run");
  const { code } = await fx.run("fill");
  expect(code).toBe(0);
  for (const n of [1, 2, 3, 4]) {
    expect(fx.made(`quiz-${n}`)).toEqual([["yt", quizSlots[n - 1]], ["ig", quizSlots[n - 1]]]);
    expect(dry.out).toContain(`would queue quiz-${n} for ${quizSlots[n - 1]}`);
  }
  expect([1, 2, 3, 4].map((n) => fx.made(`quiz-${n}`)[0][1])).toContain(third);
  expect(fx.made("jobs-ready")).toEqual([["yt", first], ["ig", first]]);
});

test("jobs videos go first, and quizzes leave a place for each one in the works", async ({ fx }) => {
  fx.waiting("ig", 6);
  fx.waiting("yt", 10);
  const [first] = slots([17], 1);
  const open = new Date(Date.parse(first) - HOUR).toISOString();
  // Approved last, but it goes first. Instagram then has 3 places, and 2 are for the unfinished and the unchecked one.
  fx.video("jobs-ready", { kind: "jobs", made: ago(HOUR), open, videoAt: ago(0) });
  fx.video("jobs-unwritten", { kind: "jobs", video: undefined, made: ago(2 * DAY) });
  fx.video("jobs-stale", { kind: "jobs", made: ago(DAY), videoAt: ago(HOUR) });
  fx.video("jobs-abandoned", { kind: "jobs", video: undefined, made: ago(4 * DAY) });
  fx.video("quiz-1", { videoAt: ago(9 * HOUR) });
  fx.video("quiz-2", { videoAt: ago(8 * HOUR) });

  const dry = await fx.run("fill", "--dry-run");
  expect(dry.out).toContain(`would queue jobs-ready for ${first} on instagram`);
  expect(dry.out).toContain("would queue quiz-1");
  expect(dry.out).not.toContain("would queue quiz-2");

  const { code, out } = await fx.run("fill");
  expect(code).toBe(0);
  expect(fx.made("jobs-ready")).toEqual([["ig", first]]);
  expect(fx.made("quiz-1").map(([channel]) => channel)).toEqual(["ig"]);
  expect(fx.made("quiz-2")).toEqual([]);
  expect(out).toContain("quiz-2: no room on youtube");
  expect(out).toContain("quiz-2: the room left on instagram is kept for jobs videos (jobs-stale, jobs-unwritten)");
  expect(out).toContain("room left: youtube 0 of 10, instagram 2 of 10");

  // A jobs video uses its own place, and the last one stays free for the other.
  fx.video("jobs-late", { kind: "jobs", made: ago(5 * DAY), open: new Date(Date.parse(slots([17], 2)[1]) - HOUR).toISOString() });
  expect((await fx.run("fill")).code).toBe(0);
  expect(fx.made("jobs-late")).toHaveLength(1);
  expect(fx.made("quiz-2")).toEqual([]);

  // By hand, post takes any place that's left.
  fx.channels("youtube");
  expect((await fx.run("post", "quiz-2")).code).toBe(0);
  expect(fx.made("quiz-2")).toHaveLength(1);
});

test("a jobs video whose jobs weren't checked is skipped, and the rest go on", async ({ fx }) => {
  fx.video("jobs-stale", { kind: "jobs", made: ago(HOUR), open: ago(2 * DAY), videoAt: ago(5 * HOUR) });
  fx.video("jobs-never", { kind: "jobs", made: ago(HOUR), videoAt: ago(4 * HOUR) });
  fx.video("quiz-fine");
  const { code, out } = await fx.run("fill");
  expect(code).toBe(0);
  expect(out).toMatch(/checked.*: open jobs-stale/);
  expect(out).toMatch(/checked.*: open jobs-never/);
  expect(fx.made("jobs-stale")).toEqual([]);
  expect(fx.made("quiz-fine")).toHaveLength(2);
  expect((await fx.run("status")).out).toMatch(/jobs-stale +approved, waiting for its jobs to be checked again/);
});

test("fill checks the jobs itself when the video goes out within 24 hours, and holds it back if one closed", async ({ fx }) => {
  // Fake Reddit and Sonnet: every post is up, except the ones with "gone" in their address.
  const program = (name: string, code: string) => {
    writeFileSync(join(fx.root, name), `#!/usr/bin/env node\nconst fs = require("node:fs"), a = process.argv;\n${code}\n`);
    chmodSync(join(fx.root, name), 0o755);
    return join(fx.root, name);
  };
  mkdirSync(join(fx.root, "skill"));
  writeFileSync(join(fx.root, "skill/PROMPTS.md"), "## open\n{{posts}}\n");
  fx.env = {
    ONLYHIRING_VIDEO_SKILL: join(fx.root, "skill"),
    PHANTOM_BIN: program("phantom", `console.log(JSON.stringify({ title: "Job", author: "a", body: a[5].includes("gone") ? "[removed]" : "Help wanted.", top_comments: [] }));`),
    BROWSERLLM_BIN: program("browserllm", `fs.writeFileSync(a[a.indexOf("-o") + 1], JSON.stringify(["a", "b", "c"].map((id) => ({ id, open: true, why: "" }))));`),
  };
  const jobs = (name: string, state: object, ...urls: string[]) => {
    fx.video(name, { kind: "jobs", made: ago(HOUR), ...state });
    writeFileSync(join(fx.root, ".videos/queue", name, "brief.json"), JSON.stringify({ kind: "jobs", jobs: urls.map((url, i) => ({ id: "abc"[i], url })) }));
  };
  const [first, second] = slots([17], 2);

  jobs("jobs-closed", { videoAt: ago(3 * HOUR) }, "https://x/ok", "https://x/gone");
  expect((await fx.run("fill", "--dry-run")).out).toContain("A real fill does it");
  const closed = await fx.run("fill");
  expect(closed.code).toBe(1);
  expect(closed.out).toContain("b: gone from Reddit or closed");
  expect(fx.made("jobs-closed")).toEqual([]);
  rmSync(join(fx.root, ".videos/queue/jobs-closed"), { recursive: true });

  // The next one is over 24 hours away, so it's too early to check that one.
  jobs("jobs-now", { videoAt: ago(2 * HOUR) }, "https://x/ok", "https://x/ok2");
  jobs("jobs-later", { videoAt: ago(HOUR) }, "https://x/ok", "https://x/ok2");
  const { code, out } = await fx.run("fill");
  expect(code).toBe(0);
  expect(out).toContain("jobs-now: all 2 jobs are open");
  expect(new Set(fx.made("jobs-now").map(([, due]) => due))).toEqual(new Set([first]));
  expect(out).toContain(`it would go out ${second}. Its jobs get checked once that's under 24 hours away`);
  expect(fx.made("jobs-later")).toEqual([]);
});

test("one failure doesn't stop the others, and the run exits with 1", async ({ fx }) => {
  fx.video("one", { videoAt: ago(3 * HOUR) });
  fx.video("two", { videoAt: ago(2 * HOUR) });
  fx.video("three", { videoAt: ago(HOUR) });
  fx.replies.two = "refuse";
  const { code, out } = await fx.run("fill");
  expect(code).toBe(1);
  expect(out).toContain("two: youtube: bad video; instagram: bad video");
  const [first, second] = slots([17, 23], 2);
  expect(fx.made("one")[0][1]).toBe(first);
  expect(fx.made("three")[0][1]).toBe(second);
});

test("a post Buffer made without answering isn't made twice", async ({ fx }) => {
  fx.channels("youtube");
  fx.video("one");
  fx.replies.one = "drop";
  expect((await fx.run("fill")).code).toBe(1);
  expect(fx.made("one")).toHaveLength(1);
  expect(fx.state("one").posted).toBeUndefined();

  // Found even when the queue is full by now.
  fx.waiting("ig", 9);
  fx.replies = {};
  const { code, out } = await fx.run("fill");
  expect(code).toBe(0);
  expect(out).toContain("one: already in Buffer");
  expect(fx.made("one")).toHaveLength(1);
  expect(fx.state("one").posted?.instagram).toBe("post-0");
  expect(fx.state("one").trying).toBeUndefined();
});

test("two runs at once queue each video once, and a killed run doesn't leave the lock behind", async ({ fx }) => {
  fx.delay = 1500;
  fx.video("one");
  const runs = await Promise.all([fx.run("fill"), fx.run("fill")]);
  expect(runs.map((r) => r.code)).toEqual([0, 0]);
  expect(runs.filter((r) => r.out.includes("another run is queueing"))).toHaveLength(1);
  expect(fx.made("one")).toHaveLength(2);

  fx.video("two");
  const killed = execFile("node", ["-e", `require("net").createServer().listen("\\0onlyhiring-video-${createHash("sha256").update(fx.root).digest("hex").slice(0, 16)}", () => console.log("held"))`]);
  await new Promise((done) => killed.stdout?.once("data", done));
  expect((await fx.run("fill")).out).toContain("another run is queueing");
  await new Promise((done) => {
    killed.once("exit", done);
    killed.kill("SIGKILL");
  });
  expect((await fx.run("fill")).code).toBe(0);
  expect(fx.made("two")).toHaveLength(2);
});

test("post queues one video, and refuses it unapproved or a second time", async ({ fx }) => {
  fx.video("one");
  fx.video("draft", { video: "another-hash" });
  expect((await fx.run("post", "one", "--dry-run")).out).toContain("#tag");
  expect(fx.posts).toHaveLength(0);
  expect((await fx.run("post", "one")).code).toBe(0);
  expect(fx.made("one")).toHaveLength(2);
  const again = await fx.run("post", "one");
  expect([again.code, again.out.trim()]).toEqual([1, "already posted"]);
  const draft = await fx.run("post", "draft");
  expect(draft.code).toBe(1);
  expect(draft.out).toContain("isn't approved");
});
