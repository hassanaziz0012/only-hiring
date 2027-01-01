// The parts of the videos that need a model. Sonnet does the thinking in claude.ai, through browserllm and the browser
// profiles that are logged in to it, so none of it uses Claude Code. The prompts are in the mascot-video skill's folder.
import { execFile, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

// Scheduled runs don't always have ~/.local/bin in their PATH.
const program = (name) => (existsSync(join(homedir(), ".local/bin", name)) ? join(homedir(), ".local/bin", name) : name);
const BIN = process.env.BROWSERLLM_BIN ?? program("browserllm"), PHANTOM = process.env.PHANTOM_BIN ?? program("phantom"), MODEL = "sonnet-5.6";
// Each profile has its own 5-hour limit. The pipeline, the cold emails and others use p9222, so that one is the last resort here.
const PROFILES = ["p9225", "p9224", "p9223", "p9222"], spent = new Set();
const LIMITED = 75, LOGGED_OUT = 77;

/** Asks Sonnet, moving on to the next profile when one is used up or logged out. */
function ask(prompt, { images = [], json = true, effort = "high" } = {}) {
  const tmp = mkdtempSync(join(tmpdir(), "onlyhiring-ask-")), file = join(tmp, "prompt.txt"), out = join(tmp, "answer.txt");
  try {
    writeFileSync(file, prompt);
    for (const profile of PROFILES.filter((p) => !spent.has(p))) {
      const args = ["-P", "claude", "-m", MODEL, "-e", effort, "--profile", profile, "-p", file, "-o", out, ...(json ? ["--output-json"] : []), ...images.flatMap((i) => ["-i", i])];
      const r = spawnSync(BIN, args, { encoding: "utf8", timeout: 10 * 6e4 });
      if (r.status === 0 && existsSync(out)) { const text = readFileSync(out, "utf8").trim(); return json ? JSON.parse(text) : text; }
      const said = (r.stderr?.trim() || r.stdout?.trim() || r.error?.message || "no answer").slice(-600);
      if (r.status !== LIMITED && r.status !== LOGGED_OUT) throw new Error(`browserllm failed on ${profile}: ${said}`);
      spent.add(profile);
      console.error(`${profile} ${r.status === LIMITED ? `is out of messages, and ${said.match(/resets at [^\n]*/)?.[0] ?? "didn't say until when"}` : "is logged out of Claude"}`);
    }
    throw new Error("no browser profile can ask Claude right now. Wait for one to reset, or log one in: browserllm autologin --profile p9225");
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

const tag = (name, x) => `<${name}>\n${typeof x === "string" ? x.trim() : JSON.stringify(x, null, 1)}\n</${name}>`;

/** The questions, filled in from the skill's folder. */
export function sonnet(skill) {
  const need = (p) => (existsSync(p) ? readFileSync(p, "utf8") : (() => { throw new Error(`missing: ${p}`); })());
  const prompts = Object.fromEntries(need(join(skill, "PROMPTS.md")).split(/^## /m).slice(1).map((s) => [s.slice(0, s.indexOf("\n")).trim(), s.slice(s.indexOf("\n")).trim()]));
  // One pass, so filled-in text that has braces in it is left alone.
  const fill = (name, values = {}) => prompts[name].replace(/\{\{(\w+)\}\}/g, (_, k) => values[k] ?? fill(k));
  const writing = () => tag("how_to_write_these", need(join(skill, "WRITING.md")));
  const voice = join(homedir(), ".claude/skills/write-like-hassan");
  const lesson = (facts, approved) => fill("lesson", {
    writing: writing(),
    voice: ["SKILL.md", "references/voice.md", "references/examples/youtube-script.md"].map((f) => tag("write_like_hassan", need(join(voice, f)))).join("\n"),
    approved: tag("scripts_hassan_approved", approved.map((a) => tag(a.kind, a.text)).join("\n")),
    facts: tag("facts_for_this_video", facts),
  });
  return {
    shortlist: (jobs) => ask(fill("shortlist", { jobs: tag("jobs", jobs) })),
    choose: (posts) => ask(fill("choose", { posts: tag("posts", posts) })),
    stillOpen: (posts) => ask(fill("open", { posts: tag("posts", posts) }), { effort: "medium" }),
    /** Two questions, because one didn't sound like him: 3 drafts from different angles, then an edit of the best one. */
    story(facts, approved, sample) {
      const base = lesson(facts, approved), drafts = ask(fill("drafts", { lesson: base }), { json: false });
      return ask(fill("edit", { lesson: base, drafts: tag("drafts", drafts), sample: sample ? tag("an_approved_story_json", sample) : "" }));
    },
    repair: (facts, story, problems) => ask(fill("repair", { writing: writing(), facts: tag("facts", facts), story: tag("story_json", story), problems: tag("problems", problems) })),
    revise: (facts, approved, story, note) => ask(fill("revise", { lesson: lesson(facts, approved), story: tag("story_json", story), hassan_says: tag("hassan_says", note) })),
    look: (image, story) => ask(fill("look", { story: tag("story_json", story) }), { images: [image], effort: "medium" }),
    ideas: (count, real, known) => ask(fill("ideas", { count: String(count), real_suspicious_posts: tag("real_suspicious_posts", real), already_made: tag("already_made", known) })),
  };
}

/** A post as it is on Reddit now, read the way the pipeline does. */
export async function livePost({ id, url }) {
  const { out, err } = await new Promise((ok) => execFile(PHANTOM, ["research", "reddit", "post", url, "--json"], { timeout: 9e4, maxBuffer: 1e7 }, (e, stdout, stderr) => ok({ out: stdout, err: e && (stderr || e.message) })));
  let p;
  try { p = JSON.parse(out.slice(out.indexOf("{"))); } catch { /* said below */ }
  // A page that couldn't be read says nothing about the job.
  if (!p || typeof p.title !== "string") throw new Error(`couldn't read ${url}: ${String(err ?? out).trim().slice(-300)}`);
  const text = (p.body ?? "").trim(), gone = /^\[(removed|deleted)\]/.test(text) || p.author === "[deleted]" || /\b(filled|closed|hired)\b/i.test(p.flair ?? "");
  return { id, gone, title: p.title, flair: p.flair ?? "", text, comments: (p.top_comments ?? []).map((c) => `${c.author}${c.author === p.author ? " (posted the job)" : ""}: ${String(c.body ?? c.text ?? "").slice(0, 300)}`) };
}
