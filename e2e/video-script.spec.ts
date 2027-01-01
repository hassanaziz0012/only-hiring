// What `approve DIR script` accepts (the format rules in scripts/video/mascot.mjs), and which folder a name or a path
// means, against a throwaway .videos folder. It needs no browser, Worker, Claude or voice.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

const say = (text: string, pose = "neutral", more: object = {}) => ({ say: text, pose, ...more });
const flag = (num: number) => ({ scene: "#8a1823", show: [{ num, card: "A red flag" }] });
const quiz = () => ({
  title: "A new boss asks you to pay first",
  label: "Made-up example",
  caption: "A made-up post that asks you to pay before you start.",
  beats: [
    say("Pay for your training kit first.", "excited", { who: "them", scene: "#0d1410" }),
    say("Before I have done any work at all?", "smug"),
    say("It is refunded after your very first week.", "neutral", { who: "them" }),
    say("So I am the one paying to get this job?", "unimpressed"),
    say("You pay before you are ever paid.", "shocked", flag(1)),
    say("And the chat moves somewhere else entirely.", "sincere", flag(2)),
    say("Send this to someone who is job hunting.", "wave", { scene: "#1f6b3a", show: [{ button: "Send this to a job hunter" }] }),
  ],
});

let root: string;
test.beforeEach(() => { root = mkdtempSync(join(tmpdir(), "onlyhiring-video-script-")); });
test.afterEach(() => rmSync(root, { recursive: true, force: true }));

function video(at: string, story: object) {
  const dir = join(root, at);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "state.json"), JSON.stringify({ kind: "quiz" }));
  writeFileSync(join(dir, "brief.json"), JSON.stringify({ kind: "quiz", quiz: { title: "Helper", pay: "a fee", lines: [], flags: [] } }));
  writeFileSync(join(dir, "story.json"), JSON.stringify(story));
  return dir;
}
const approve = (name: string) => {
  const r = spawnSync(process.execPath, ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "scripts/video/mascot.mjs", "approve", name, "script"], { env: { ...process.env, ONLYHIRING_ROOT: root, HOME: root }, encoding: "utf8" });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
};
const approved = (dir: string) => "script" in JSON.parse(readFileSync(join(dir, "state.json"), "utf8"));

test("a short quiz with a title, an exchange, numbered flags and a send line is approved", () => {
  const dir = video(".videos/queue/quiz", quiz());
  expect(approve("quiz").out).toContain("script approved");
  expect(approved(dir)).toBe(true);
});

test("each part of the format is required", () => {
  const good = quiz();
  const cases: [object, string][] = [
    [{ ...good, title: undefined }, '"title" is needed'],
    [{ ...good, label: undefined }, '"label": "Made-up example"'],
    [{ ...good, caption: "A post that asks you to pay." }, "must say the post is made up"],
    [{ ...good, beats: good.beats.map((b) => ({ ...b, who: undefined })) }, "a quiz is an exchange"],
    [{ ...good, beats: good.beats.map((b, i) => (i === 5 ? { ...b, ...flag(3) } : b)) }, "count 1, 2, 3 in order"],
    [{ ...good, beats: [say("Here is a very long first sentence about a job post today.", "smug", { scene: "#0d1410" }), ...good.beats] }, "8 at most"],
    [{ ...good, beats: [say("Look at this. It is a thing that I saw today.", "smug", { scene: "#0d1410" }), ...good.beats] }, "comes too late"],
    [{ ...good, beats: [...good.beats.slice(0, -1), say("The link is in the bio.", "wave")] }, 'ask to "send this"'],
  ];
  for (const [story, message] of cases) {
    const dir = video(".videos/queue/quiz", story), r = approve("quiz");
    expect(r.out).toContain(message);
    expect(r.code).toBe(3);
    expect(approved(dir)).toBe(false);
  }
});

test("a path means that folder, even when the queue has one with the same name", () => {
  const queued = video(".videos/queue/quiz", quiz()), copy = video("copy/quiz", quiz());
  expect(approve(copy).code).toBe(0);
  expect(approved(copy)).toBe(true);
  expect(approved(queued)).toBe(false);
  const missing = approve(join(root, "nowhere/quiz"));
  expect(missing.out).toContain("no such video");
  expect(existsSync(join(root, "nowhere"))).toBe(false);
});
