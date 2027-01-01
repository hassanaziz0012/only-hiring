// The questions the videos ask Sonnet (scripts/video/sonnet.mjs), against a fake browserllm and phantom and a throwaway
// .videos folder. It needs no browser, Worker, Claude or Reddit. Drawing and recording aren't covered.

import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test as base } from "@playwright/test";

const idea = (id: string, pay = "$20/hr") => ({ id, title: "[HIRING] Helper", pay, lines: ["One.", "Two.", "Three."], flags: ["One", "Two", "Three"] });
const job = (id: string) => ({ id, title: `[Hiring] ${id}`, pay: "$20", url: `https://www.reddit.com/r/forhire/comments/${id}/x/` });

class Fixture {
  root = mkdtempSync(join(tmpdir(), "onlyhiring-video-sonnet-"));
  path = (...p: string[]) => join(this.root, ...p);

  constructor() {
    for (const d of [".videos/queue", "data", "skill", "live"]) mkdirSync(this.path(d), { recursive: true });
    writeFileSync(this.path("skill/PROMPTS.md"), "intro\n\n## data\nOnly data.\n\n## ideas\n{{data}} {{count}} {{real_suspicious_posts}} {{already_made}}\n\n## open\n{{data}} {{posts}}\n");
    writeFileSync(this.path("data/jobs.json"), JSON.stringify([{ scam_score: 0.9, red_flags: ["asks for money"], posted_at: "2026-12-30", reddit_title: "{{count}} odd", body_excerpt: "text" }]));
    // Exits the way browserllm does: 75 when a profile is out of messages, 77 when it's logged out.
    this.program("browserllm", `const a = process.argv, get = (f) => a[a.indexOf(f) + 1], profile = get("--profile"), exits = JSON.parse(process.env.EXITS ?? "{}");
fs.appendFileSync(process.env.ROOT + "/asked", profile + "\\n");
if (exits[profile]) { console.error("[!] It resets at 16:10 (in about 4.0 h)."); process.exit(exits[profile]); }
fs.copyFileSync(get("-p"), process.env.ROOT + "/prompt");
fs.writeFileSync(get("-o"), process.env.ANSWER);`);
    this.program("phantom", `const id = process.argv[5].split("/comments/")[1].split("/")[0], file = process.env.ROOT + "/live/" + id;
if (!fs.existsSync(file)) { console.error("blocked"); process.exit(1); }
console.log(fs.readFileSync(file, "utf8"));`);
  }

  private program(name: string, code: string) {
    writeFileSync(this.path(name), `#!/usr/bin/env node\nconst fs = require("node:fs");\n${code}\n`);
    chmodSync(this.path(name), 0o755);
  }

  live = (id: string, post: object = {}) => writeFileSync(this.path("live", id), JSON.stringify({ title: id, body: "We need help.", author: "a", top_comments: [], ...post }));
  lines = (file: string) => readFileSync(this.path(file), "utf8").trim().split("\n");

  jobsVideo(...ids: string[]) {
    mkdirSync(this.path(".videos/queue/jobs"), { recursive: true });
    writeFileSync(this.path(".videos/queue/jobs/state.json"), JSON.stringify({ kind: "jobs", ids, open: "2026-01-01T00:00:00.000Z" }));
    writeFileSync(this.path(".videos/queue/jobs/brief.json"), JSON.stringify({ kind: "jobs", jobs: ids.map(job) }));
  }
  opened = (): string | undefined => JSON.parse(readFileSync(this.path(".videos/queue/jobs/state.json"), "utf8")).open;

  run(answer: unknown, args: string[], exits: Record<string, number> = {}) {
    const env = { ...process.env, ROOT: this.root, ONLYHIRING_ROOT: this.root, ONLYHIRING_VIDEO_SKILL: this.path("skill"), BROWSERLLM_BIN: this.path("browserllm"), PHANTOM_BIN: this.path("phantom"), ANSWER: JSON.stringify(answer), EXITS: JSON.stringify(exits) };
    const r = spawnSync(process.execPath, ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "scripts/video/mascot.mjs", ...args], { env, encoding: "utf8" });
    return { code: r.status, out: `${r.stdout}${r.stderr}` };
  }
}

const test = base.extend<{ fx: Fixture }>({
  fx: async ({}, provide) => {
    const fx = new Fixture();
    await provide(fx);
    rmSync(fx.root, { recursive: true, force: true });
  },
});

test("a used-up or logged-out profile is skipped, and the next one answers", async ({ fx }) => {
  const r = fx.run([idea("new-trick")], ["ideas", "1"], { p9225: 75, p9224: 77 });
  expect(r.out).toContain("p9225 is out of messages, and resets at 16:10");
  expect(r.out).toContain("p9224 is logged out of Claude");
  expect(r.out).toContain("added new-trick");
  expect(r.code).toBe(0);
  expect(fx.lines("asked")).toEqual(["p9225", "p9224", "p9223"]);
});

test("with no profile left it stops, and saves nothing", async ({ fx }) => {
  const r = fx.run([idea("new-trick")], ["ideas", "1"], { p9225: 75, p9224: 75, p9223: 75, p9222: 75 });
  expect(r.code).toBe(1);
  expect(r.out).toContain("no browser profile can ask Claude right now");
  expect(existsSync(fx.path(".videos/quiz.json"))).toBe(false);
});

test("only ideas in the right format are kept, and braces in a post aren't filled in", async ({ fx }) => {
  const r = fx.run([idea("good-one"), idea("Bad Id"), idea("no-number", "a lot"), idea("views-pay"), { ...idea("two-lines"), lines: ["One.", "Two."] }], ["ideas", "7"]);
  expect(r.out).toContain("added good-one\n");
  expect(JSON.parse(readFileSync(fx.path(".videos/quiz.json"), "utf8"))).toEqual([idea("good-one")]);
  expect(readFileSync(fx.path("prompt"), "utf8")).toMatch(/^Only data\. 7 [^]*\{\{count\}\} odd/);
});

test("a jobs video is open only when Reddit has every post and Sonnet says each is open", async ({ fx }) => {
  fx.jobsVideo("aaa", "bbb");
  fx.live("aaa");
  fx.live("bbb");
  expect(fx.run([{ id: "aaa", open: true, why: "" }, { id: "bbb", open: true, why: "" }], ["open", "jobs"]).out).toContain("all 2 jobs are open");
  expect(Date.parse(fx.opened()!)).toBeGreaterThan(Date.now() - 60_000);

  const filled = fx.run([{ id: "aaa", open: true, why: "" }, { id: "bbb", open: false, why: "filled in the comments" }], ["open", "jobs"]);
  expect(filled.code).toBe(1);
  expect(filled.out).toContain("bbb: filled in the comments");
  expect(fx.opened()).toBeUndefined();

  // Sonnet forgetting one isn't a yes, and a removed post needs no question.
  expect(fx.run([{ id: "aaa", open: true, why: "" }], ["open", "jobs"]).out).toContain("bbb: no answer about it");
  fx.live("bbb", { body: "[removed]" });
  expect(fx.run([{ id: "aaa", open: true, why: "" }], ["open", "jobs"]).out).toContain("bbb: gone from Reddit or closed");
});

test("Reddit not answering leaves the last check as it was", async ({ fx }) => {
  fx.jobsVideo("aaa", "bbb");
  fx.live("aaa");
  const r = fx.run([], ["open", "jobs"]);
  expect(r.code).toBe(1);
  expect(r.out).toContain("couldn't read https://www.reddit.com/r/forhire/comments/bbb/x/: blocked");
  expect(fx.opened()).toBe("2026-01-01T00:00:00.000Z");
});
