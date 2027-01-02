// Makes and posts the mascot videos, one step per command. Everything is plain code except two things: the thinking, which
// Sonnet does through browserllm (sonnet.mjs), and the voice (Gemini). A step refuses to run until the one before it is done and approved.
//   write jobs|quiz            does everything up to a script that's ready for approval: new, the jobs, story.json, check, and a look at the preview
//   write DIR [--note="..."]   picks up where that stopped, or changes the script the way the note says
//   new jobs|quiz              makes a folder with brief.json: the facts, and the jobs to choose from
//   pick DIR ID ID ID          jobs only: keeps the chosen jobs, and saves each post as it is on Reddit now
//   check DIR                  checks story.json: format, length, wording, that every number is in the facts, and that it fits the screen
//   script DIR...              prints the scripts the way they're spoken, for approval
//   approve DIR script|video   records the owner's yes. Editing the file afterwards cancels it
//   record DIR                 speaks the script and checks the recording word by word
//   render DIR                 draws the video, checks it, and writes the cover and the caption
//   look DIR                   has Sonnet look over the finished video's contact sheet
//   open DIR [--seen]          jobs only: checks on Reddit that every job is still open (needed within 24 h of posting). --seen: you checked
//   ideas [N]                  has Sonnet add made-up scam posts to .videos/quiz.json, for when quiz.json runs out
//   post DIR [--dry-run]       queues it on Instagram through Buffer, in the next free slot
//   fill [--dry-run]           does that for every approved video, jobs first, then oldest approval first, as far as Buffer has room (runs daily in maestro)
//   status                     lists every video and what it's waiting for
// Videos live in .videos/queue/ of the main checkout. ONLYHIRING_ROOT points somewhere else.
import { execFile, execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isAdultText } from "../../src/lib/adult.ts";
import { livePost, sonnet } from "./sonnet.mjs";
import { THEM_VOICE, caption, splice } from "./voices.mjs";

const here = dirname(fileURLToPath(import.meta.url)), repo = join(here, "../..");
const root = process.env.ONLYHIRING_ROOT ?? dirname(execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: repo, encoding: "utf8" }).trim());
const videos = join(root, ".videos"), queue = join(videos, "queue"), cache = process.env.ONLYHIRING_VIDEO_CACHE ?? join(homedir(), ".cache/onlyhiring-video");
const SLOTS = { jobs: [17], quiz: [17, 23] }; // UTC hours each kind can go out: noon and 6pm in New York (winter), 10pm and 4am in Pakistan
const API = process.env.BUFFER_API_URL ?? "https://api.buffer.com", UPLOADS = process.env.BUFFER_UPLOAD_URL ?? "https://uploads.buffer.com/uploads"; // the tests point these at a fake
const DAY = 24 * 36e5, TTS_A_DAY = 10; // Gemini's free tier. The day starts at midnight in California
const POSES = ["neutral", "smug", "excited", "shocked", "unimpressed", "sincere", "wave"];
const PIECES = { head: 45, huge: 22, card: 45, line: 40, hot: 26, stamp: 28, button: 28 }; // the longest text that still looks right
const COLOURS = ["#0d1410", "#c3edce", "#ffd84a", "#1f6b3a", "#8a1823", "#d5202f"];

const read = (p, or) => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : or);
const write = (p, x) => { writeFileSync(`${p}.${process.pid}`, `${JSON.stringify(x, null, 2)}\n`); renameSync(`${p}.${process.pid}`, p); }; // never leaves half a file
class Stop extends Error {}
class Faults extends Stop {} // something wrong in story.json, which Sonnet can fix. Exits with 3
const die = (m) => { throw new Stop(m); };
const hash = (p) => (existsSync(p) ? createHash("sha256").update(readFileSync(p)).digest("hex").slice(0, 16) : null);
const folders = () => (existsSync(queue) ? readdirSync(queue).filter((d) => existsSync(join(queue, d, "state.json"))).sort() : []);
// A bare name means the one in the queue. A path means that folder, even when the queue has one with the same name.
const at = (d) => [/[/\\]|^\.\.?$/.test(d) ? resolve(d) : join(queue, d), resolve(d)].find((dir) => existsSync(join(dir, "state.json"))) ?? die(`no such video: ${d}`);
const state = (dir, change) => { const p = join(dir, "state.json"), s = { ...read(p, {}), ...change }; if (change) write(p, s); return s; };
const approved = (dir, what) => { const s = state(dir), f = join(dir, what === "script" ? "story.json" : "video.mp4"); return !!s[what] && s[what] === hash(f); };
const run = (cmd, args, env = {}) => { const r = spawnSync(cmd, args, { stdio: ["ignore", "inherit", "inherit"], env: { ...process.env, ...env } }); if (r.error || r.status !== 0) die(`${basename(cmd)} ${basename(args.at(-1) ?? "")} failed${r.error ? `: ${r.error.message}` : r.signal ? ` (${r.signal})` : ""}`); };

const [cmd, ...args] = process.argv.slice(2), flags = args.filter((a) => a.startsWith("--")), rest = args.filter((a) => !a.startsWith("--"));
const commands = { write: script, look, ideas, new: make, pick, check: (d) => { check(at(d)); preview(at(d)); console.log("OK"); }, script: (...ds) => ds.forEach((d) => print(at(d))), approve, record, render, open, post, fill, status };

/* ---------- writing ---------- */

const ask = () => sonnet(process.env.ONLYHIRING_VIDEO_SKILL ?? join(root, ".claude/skills/mascot-video"));
const scenarios = () => [...read(join(here, "quiz.json")), ...read(join(videos, "quiz.json"), [])];
const facts = (dir) => { const b = read(join(dir, "brief.json")); return b.quiz ?? b.jobs.map((j) => ({ ...j, summary: undefined, post: readFileSync(join(dir, "posts", `${j.id}.txt`), "utf8") })); };

/** Scripts that got a yes, newest last, to show how they should sound. */
function examples(dir) {
  const yes = folders().map((d) => join(queue, d)).filter((d) => d !== dir && state(d).script && existsSync(join(d, "story.json"))).sort((a, b) => Date.parse(state(a).made ?? 0) - Date.parse(state(b).made ?? 0)).slice(-16);
  const same = yes.filter((d) => state(d).kind === state(dir).kind);
  if (!same.length) die("there's no approved script of this kind to learn from");
  // Older approved scripts still show how he talks, but only one in today's format is shown as a story.json to copy.
  const sample = same.map((d) => read(join(d, "story.json"))).filter((s) => s.title).at(-1);
  return { approved: yes.map((d) => ({ kind: state(d).kind, text: spoken(read(join(d, "story.json"))) })), sample };
}

async function script(what) {
  let dir = what === "jobs" || what === "quiz" ? null : at(what ?? die("write jobs|quiz|DIR"));
  if (what === "quiz" && !scenarios().some((q) => !usedIds().has(q.id))) await ideas(5);
  if (!dir) dir = join(queue, await make(what));
  if (approved(dir, "video")) die("this video is already approved");
  if (state(dir).kind === "jobs" && !read(join(dir, "brief.json")).jobs) await findJobs(dir);
  const file = join(dir, "story.json"), note = flags.find((f) => f.startsWith("--note="))?.slice(7), old = read(file);
  if (note && !old) die("there's no script to change yet");
  if (note) write(file, ask().revise(facts(dir), examples(dir).approved, old, note));
  else if (!old) { const { approved: yes, sample } = examples(dir); write(file, ask().story(facts(dir), yes, sample)); }
  // The checker runs as its own command, so Sonnet reads the same lines a person would.
  let looked = false;
  for (let go = 1; ; go++) {
    const r = spawnSync(process.execPath, [...process.execArgv, fileURLToPath(import.meta.url), "check", dir], { encoding: "utf8" }), said = `${r.stdout}${r.stderr}`.trim();
    if (r.status !== 0 && r.status !== 3) die(`the check itself failed, so the script may be fine:\n${said}`);
    let problems = r.status === 0 ? null : said;
    if (!problems && !looked) {
      looked = true;
      const seen = ask().look(join(dir, "preview.jpg"), read(file));
      if (!seen.ok) problems = `Seen on the preview:\n- ${seen.problems.join("\n- ")}`;
    }
    if (!problems) break;
    console.error(`fixing (${go}): ${problems}`);
    if (go === 4) die(`still not right after 3 fixes: change ${file} by hand, or run: write ${basename(dir)} --note="..."`);
    write(file, ask().repair(facts(dir), read(file), problems));
  }
  print(dir);
}

/** Sonnet chooses from the full posts the pipeline saved, then again from how the best ones look on Reddit now, because many are gone within days. */
async function findJobs(dir) {
  const { candidates: jobs } = read(join(dir, "brief.json")), saved = new Map(read(process.env.ONLYHIRING_POSTS ?? join(root, "../only-hiring-pipeline/posts.json"), []).map((p) => [p.id, p]));
  const full = jobs.map((j) => ({ ...j, post: saved.get(j.id)?.body?.slice(0, 2500), comments: saved.get(j.id)?.comments?.map((c) => String(c.body).slice(0, 200)).slice(0, 6) }));
  const live = [];
  for (const id of ask().shortlist(full).slice(0, 6)) {
    const job = jobs.find((j) => j.id === id);
    if (!job) continue;
    const post = await livePost(job);
    if (post.gone) console.error(`${id} is gone from Reddit`);
    else if (post.text.replace(/\[Crosspost:[^\]]*\]/, "").length < 100) console.error(`${id} says too little: it's only a title or a link`);
    else live.push({ ...job, ...post });
  }
  const { ids, why: reason } = live.length < 2 ? { ids: [], why: "most of them are gone" } : ask().choose(live);
  if (ids.length < 2) { rmSync(dir, { recursive: true }); die(`fewer than 2 good jobs today (${reason}): make a second quiz instead`); }
  console.error(`chose ${ids.join(", ")}: ${reason}`);
  keep(dir, ids.slice(0, 3), live);
}

function look(d) {
  const dir = at(d), sheet = join(dir, "sheet.jpg");
  if (!existsSync(sheet)) die("render it first");
  const seen = ask().look(sheet, read(join(dir, "story.json")));
  console.log(seen.ok ? "Sonnet sees nothing wrong" : `Sonnet sees:\n- ${seen.problems.join("\n- ")}`);
}

function ideas(n = 5) {
  const rows = read(join(root, "data/jobs.json")) ?? die("no data/jobs.json"), known = scenarios(), file = join(videos, "quiz.json");
  const real = (rows.jobs ?? rows).filter((j) => j.scam_score >= 0.6 && j.red_flags?.length).sort((a, b) => b.posted_at.localeCompare(a.posted_at)).slice(0, 40).map((j) => ({ title: j.reddit_title, pay: j.pay_raw, text: j.body_excerpt, red_flags: j.red_flags }));
  const text = (x) => typeof x === "string" && x.trim(), three = (x) => Array.isArray(x) && x.length === 3 && x.every(text);
  const good = ask().ideas(+n, real, known).filter((q) => /^[a-z]+(-[a-z]+)+$/.test(q.id) && !known.some((k) => k.id === q.id) && text(q.title) && /\d/.test(q.pay) && three(q.lines) && three(q.flags));
  if (!good.length) die("none of Sonnet's ideas had the right format: try again");
  write(file, [...read(file, []), ...good.map(({ id, title, pay, lines, flags }) => ({ id, title, pay, lines, flags }))]);
  console.log(`added ${good.map((q) => q.id).join(", ")}`);
}

/* ---------- facts ---------- */

function usedIds() {
  const old = read(join(videos, "used.json"), { jobs: [], quiz: [] });
  return new Set([...old.jobs, ...old.quiz, ...folders().flatMap((d) => state(join(queue, d)).ids ?? [])]);
}

async function make(kind) {
  const day = new Date().toISOString().slice(0, 10), used = usedIds();
  let brief, name, ids = [];
  if (kind === "jobs") {
    const jobs = await candidates(used);
    if (jobs.length < 3) die(`only ${jobs.length} suitable jobs: make a quiz instead`);
    brief = { kind, candidates: jobs };
    name = `${day}-jobs`;
  } else if (kind === "quiz") {
    const quiz = scenarios().find((q) => !used.has(q.id));
    if (!quiz) die('every scenario has been used: run "ideas"');
    brief = { kind, quiz };
    ids = [quiz.id];
    name = `quiz-${quiz.id}`;
  } else die("new jobs|quiz");
  let dir = join(queue, name);
  for (let n = 2; existsSync(dir); n++) dir = join(queue, `${name}-${n}`);
  mkdirSync(join(dir, "posts"), { recursive: true });
  write(join(dir, "brief.json"), brief);
  state(dir, { kind, ids, made: new Date().toISOString() });
  console.log(basename(dir));
  if (kind === "quiz") console.log(JSON.stringify(brief.quiz, null, 1));
  else if (cmd === "new") for (const j of brief.candidates) console.log(`${j.id} | ${j.posted} | r/${j.sub} | ${j.pay} | ${j.who} | ${j.title} | ${j.summary}`);
  return basename(dir);
}

/** Remote jobs from the last 4 days that are paid, not suspicious, not reported by readers and not in a video already. Worldwide first. */
async function candidates(used) {
  const file = read(join(root, "data/jobs.json")) ?? die("no data/jobs.json"), rows = file.jobs ?? file;
  const newest = Math.max(...rows.map((j) => Date.parse(j.posted_at)));
  if (Date.now() - newest > 3 * 864e5) die("data/jobs.json is over 3 days old: sync it first");
  const reported = await new Promise((ok) => execFile("npm", ["run", "-s", "reports", "--", "--json"], { cwd: root, timeout: 20000 }, (err, out) => { if (err) console.error("reader reports unavailable: reported jobs not filtered out"); ok(err ? "" : out); }));
  const gone = /filled|closed|\bhired\b/i, rank = { worldwide: 0, restricted: 2 };
  return rows
    .filter((j) => j.work_mode === "remote" && newest - Date.parse(j.posted_at) < 4 * 864e5 && (j.scam_score ?? 1) < 0.3 && !j.red_flags?.length)
    .filter((j) => /\d/.test(j.pay_raw ?? "") && !/commission/i.test(j.pay_raw) && !used.has(j.id) && !reported.includes(j.id))
    .filter((j) => { const t = `${j.flair} ${j.reddit_title} ${j.summary}`; return !isAdultText(t) && !gone.test(`${j.flair} ${j.reddit_title}`); })
    .sort((a, b) => (rank[a.remote_scope] ?? 1) - (rank[b.remote_scope] ?? 1) || b.posted_at.localeCompare(a.posted_at))
    .slice(0, 30)
    .map((j) => ({ id: j.id, posted: j.posted_at.slice(0, 10), sub: j.subreddit, title: j.reddit_title, pay: j.pay_raw, who: j.remote_scope === "worldwide" ? "worldwide" : j.remote_scope === "restricted" ? `only ${(j.remote_regions ?? []).join(", ")}` : "countries not stated", summary: j.summary, url: j.reddit_url }));
}

async function pick(d, ...ids) {
  const dir = at(d), { candidates = [] } = read(join(dir, "brief.json")), live = [];
  for (const id of ids) live.push(await livePost(candidates.find((j) => j.id === id) ?? die(`${id} isn't in brief.json`)));
  const gone = live.filter((p) => p.gone).map((p) => p.id);
  if (gone.length) die(`gone from Reddit or closed: ${gone.join(", ")}`);
  keep(dir, ids, live);
}

/** Saves the chosen jobs, with the post but not its comments: numbers in comments aren't facts. */
function keep(dir, ids, live) {
  const brief = read(join(dir, "brief.json")), jobs = ids.map((id) => brief.candidates.find((j) => j.id === id) ?? die(`${id} isn't in brief.json`));
  if (jobs.length < 2 || jobs.length > 3) die("pick 2 or 3 jobs");
  mkdirSync(join(dir, "posts"), { recursive: true });
  for (const p of live) if (ids.includes(p.id)) writeFileSync(join(dir, "posts", `${p.id}.txt`), `${p.title}\n\n${p.text}\n`);
  write(join(dir, "brief.json"), { ...brief, jobs });
  state(dir, { ids });
}

/* ---------- script ---------- */

const SMALL = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const CALENDAR = [7, 12, 24, 52, 60, 100]; // days, months, hours, weeks, minutes, and cents or percent
const numbers = (s) => (s.replace(/(\d),(?=\d{3})/g, "$1").match(/\d+(\.\d+)?/g) ?? []).map(Number);
const shown = (b) => (b.show ?? []).flatMap((x) => [...Object.keys(PIECES).map((k) => x[k]), x.pay]).filter(Boolean);
const words = (s) => s.split(/\s+/).filter(Boolean).length;

function check(dir) {
  const s = state(dir), brief = read(join(dir, "brief.json"), {}), story = read(join(dir, "story.json")) ?? die(`${basename(dir)} has no story.json yet`), bad = [];
  const beats = story.beats ?? [];
  if (!beats.length) throw new Faults("story.json has no beats");
  beats.forEach((b, i) => {
    const n = `beat ${i + 1}: `;
    if (!b.say) return bad.push(`${n}nothing to say`);
    if (!POSES.includes(b.pose)) bad.push(`${n}pose must be one of ${POSES.join(", ")}`);
    if (b.scene && !COLOURS.includes(b.scene)) bad.push(`${n}scene must be one of ${COLOURS.join(", ")}`);
    if (!i && !b.scene) bad.push(`${n}the first beat needs a scene`);
    if (/[\d$%]/.test(b.say)) bad.push(`${n}spell numbers out in "say", and put the digits in "cap"`);
    if (!b.cap && b.say.toLowerCase().split(/[^a-z]+/).some((w) => SMALL.indexOf(w) > 1 || w in TENS || /^(hundred|thousand)$/.test(w))) bad.push(`${n}has a number, so it needs a "cap" with digits`);
    if (b.who !== undefined && b.who !== "them") bad.push(`${n}"who" can only be "them"`);
    if (b.who === "them" && s.kind !== "quiz") bad.push(`${n}only a quiz has a recruiter`);
    if (b.who === "them" && caption(b).length > 60) bad.push(`${n}a chat bubble is over 60 characters`);
    for (const x of b.show ?? []) {
      if (x.num !== undefined) {
        if (!Number.isInteger(x.num) || !x.card || x.card.length > PIECES.card || (x.pay?.length ?? 0) > PIECES.card) bad.push(`${n}a numbered card needs "num", and "card" and "pay" of up to ${PIECES.card} characters`);
        continue;
      }
      const k = Object.keys(PIECES).find((p) => x[p]);
      if (!k) bad.push(`${n}unknown piece ${JSON.stringify(x)}`);
      else if (x[k].length > PIECES[k]) bad.push(`${n}"${x[k]}" is over ${PIECES[k]} characters`);
      if (k === "card" && !x.pay) bad.push(`${n}a card needs "pay"`);
    }
  });
  if (story.label !== undefined && (typeof story.label !== "string" || !story.label || story.label.length > 30)) bad.push('"label" must be up to 30 characters, such as "Made-up example"');
  // The numbered cards: one for each job, or for each red flag.
  const nums = beats.flatMap((b) => (b.show ?? []).filter((x) => x.num !== undefined).map((x) => x.num));
  if (nums.some((x, i) => x !== i + 1)) bad.push(`the numbered cards must count 1, 2, 3 in order, not ${nums.join(", ")}`);
  if (s.kind === "jobs" && brief.jobs && nums.length !== brief.jobs.length) bad.push(`each job needs its own numbered card: ${brief.jobs.length} jobs, ${nums.length} cards`);
  if (s.kind === "quiz") {
    if (nums.length < 2 || nums.length > 3) bad.push("a quiz needs 2 or 3 numbered red flag cards");
    if (beats.filter((b) => b.who === "them").length < 2) bad.push('a quiz is an exchange: at least 2 beats with "who": "them"');
    if (story.label !== "Made-up example") bad.push('a quiz needs "label": "Made-up example"');
    if (!/made[ -]up/i.test(story.caption ?? "")) bad.push('a quiz\'s "caption" must say the post is made up');
  }
  // The first job or scam message has to be there within about 3 seconds.
  const first = beats.findIndex((b) => b.who === "them" || (b.show ?? []).some((x) => x.num === 1));
  if (first > 0 && words(beats.slice(0, first).map(caption).join(" ")) > 9) bad.push(`beat ${first + 1}: the first ${s.kind === "jobs" ? "job" : "message"} comes too late, at most 9 words before it`);
  const opening = caption(beats[0]).split(/(?<=[.?!])\s/)[0];
  if (words(opening) > 8) bad.push(`the first sentence is ${words(opening)} words: 8 at most`);
  const title = typeof story.title === "string" ? story.title : "";
  if (words(title) < 3 || title.length > 52) bad.push('"title" is needed: a sentence of 3 words or more and up to 52 characters, with a count or a scene');
  // Numbers: each one must be in the facts, or be the answer of a sum in "math" made of numbers that are (or in CALENDAR). A quiz can also list numbers it made up for an example in "examples".
  if (s.kind === "jobs" && !brief.jobs && !s.adopted) bad.push("pick the jobs first");
  const posts = (brief.jobs ?? []).map((j) => { const p = join(dir, "posts", `${j.id}.txt`); if (!existsSync(p) || statSync(p).size < 100) bad.push(`posts/${j.id}.txt is missing: save the full post`); return existsSync(p) ? readFileSync(p, "utf8") : ""; });
  const known = new Set(numbers([...posts, ...(brief.jobs ?? []).flatMap((j) => [j.title, j.pay]), ...(brief.quiz ? [brief.quiz.title, brief.quiz.pay, ...brief.quiz.lines, ...brief.quiz.flags] : [])].join(" ")));
  if (s.kind === "quiz") for (const n of story.examples ?? []) known.add(n);
  for (const n of [nums.length, brief.jobs?.length]) if (n) known.add(n); // "3 gigs", "2 red flags"
  for (const m of story.math ?? []) {
    const p = m.match(/^([\d.]+) ?([-+*/]) ?([\d.]+) ?= ?([\d.]+)$/);
    if (!p) { bad.push(`math "${m}" must look like "100 / 20 = 5"`); continue; }
    const [a, b, c] = [+p[1], +p[3], +p[4]], real = { "+": a + b, "-": a - b, "*": a * b, "/": a / b }[p[2]];
    if (![a, b].every((x) => known.has(x) || CALENDAR.includes(x))) bad.push(`math "${m}" uses a number that isn't in the facts`);
    if (Math.abs(real - c) > Math.max(0.5, real * 0.03)) bad.push(`math "${m}" is wrong: it's ${+real.toFixed(2)}`);
    for (const x of [a, b, c, Math.round(c), ...(c < 1 ? [Math.round(c * 100)] : [])]) known.add(x); // "about 17", and cents
  }
  if (!s.adopted) beats.forEach((b, i) => { for (const n of numbers([caption(b), ...shown(b), i ? "" : `${story.label ?? ""} ${title}`].join(" "))) if (!known.has(n)) bad.push(`beat ${i + 1}: ${n} isn't in the facts or in "math": add the sum, or say it without the number`); });
  if (beats.length < 6 || beats.length > 14) bad.push(`${beats.length} beats: aim for 8 to 11`);
  const text = beats.map(caption).join(" "), count = words(text);
  if (count < 40 || count > 90) bad.push(`${count} words: aim for 55 to 75`);
  if (!/\bsend (this|it)\b/i.test(beats.at(-1).say ?? "") || beats.at(-1).pose !== "wave" || beats.at(-1).who) bad.push('the last beat must wave and ask to "send this" to someone');
  if (!story.caption || story.caption.length > 300 || /https?:|#/.test(story.caption)) bad.push('"caption" is needed: up to 300 characters, no links or hashtags (they\'re added)');
  const voice = join(homedir(), ".claude/skills/write-like-hassan/scripts/check.sh"), draft = join(dir, "draft.txt");
  writeFileSync(draft, `${text}\n\n${story.caption ?? ""}\n`);
  if (existsSync(voice)) { const r = spawnSync("bash", [voice, draft], { encoding: "utf8" }); if (r.status !== 0 || /WARN/.test(r.stdout ?? "")) console.log((r.stdout ?? "").trim()); if (r.status !== 0) bad.push("the wording breaks a hard rule (above)"); }
  if (bad.length) throw new Faults(`${basename(dir)}:\n- ${bad.join("\n- ")}`);
}

/** Draws every scene with stand-in timing, so a crowded screen shows up before anything is approved or recorded. */
function preview(dir) {
  const out = join(dir, "preview"), step = 0.3;
  mkdirSync(out, { recursive: true });
  const words = read(join(dir, "story.json")).beats.map(caption).join(" ").split(/\s+/).map((w, i) => ({ w, s: +(i * step).toFixed(2), e: +((i + 1) * step - 0.02).toFixed(2) }));
  write(join(out, "words.json"), words);
  run("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono", "-t", String(words.length * step + 1), join(out, "silence.wav")]);
  run("node", [join(here, "story.mjs"), join(out, "silence.wav"), join(out, "words.json"), out, "still", join(dir, "story.json"), "--stills"]);
  run("ffmpeg", ["-y", "-loglevel", "error", "-i", join(out, "still-frames", "%02d.jpg"), "-vf", "scale=270:-1,tile=7x3", "-frames:v", "1", join(dir, "preview.jpg")]);
  rmSync(out, { recursive: true });
  console.log(join(dir, "preview.jpg"));
}

function spoken(story) {
  const out = [];
  for (const b of story.beats) { if (b.scene) out.push([]); out.at(-1).push(b.who === "them" ? `[Recruiter] ${caption(b)}` : caption(b)); }
  return `${story.title ? `Title: ${story.title}\n\n` : ""}${out.map((p) => p.join(" ")).join("\n\n")}`;
}

function print(dir) {
  const story = read(join(dir, "story.json")) ?? die("no story.json yet");
  console.log(`## ${basename(dir)}\n\n${spoken(story)}\n\nPost text: ${story.caption}\n`);
}

function approve(d, what) {
  const dir = at(d);
  if (what === "script") check(dir);
  else if (what !== "video") die("approve DIR script|video");
  const h = hash(join(dir, what === "script" ? "story.json" : "video.mp4")) ?? die("nothing to approve yet");
  state(dir, { [what]: h, ...(what === "video" && { videoAt: new Date().toISOString() }) });
  console.log(`${basename(dir)}: ${what} approved`);
}

/* ---------- video ---------- */

function record(d) {
  const dir = at(d);
  if (!approved(dir, "script")) die("the script isn't approved, or it changed since");
  const story = read(join(dir, "story.json")), lines = (who) => story.beats.filter((b) => b.who === who);
  const theirs = lines("them");
  // The recruiter has their own voice, and Gemini can't put it in one request with hers: a quiz takes two recordings.
  let left = take(dir, theirs.length ? { wav: "me.wav", txt: "script.txt", beats: lines(undefined) } : { wav: "take.wav", txt: "script.txt", beats: story.beats });
  if (theirs.length) {
    left = take(dir, { wav: "them.wav", txt: "them.txt", beats: theirs, voice: THEM_VOICE });
    splice(story.beats, join(dir, "me.wav"), join(dir, "them.wav"), join(dir, "take.wav"));
  }
  state(dir, { recorded: hash(join(dir, "story.json")) });
  console.log(`${basename(dir)}: recorded, ${left} recordings left today`);
}

/** One speaker's lines in one take, checked word by word. Returns how many recordings are left today. */
function take(dir, { wav: name, txt: script, beats, voice }) {
  const log = join(videos, "tts-log.json"), day = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
  const wav = join(dir, name), txt = join(dir, script), say = `${beats.map((b) => b.say).join(voice ? " <short pause> " : " ")}\n`;
  // A take of these same words that failed the check gets checked again first (--new skips this): recordings are scarce.
  const again = !flags.includes("--new") && existsSync(wav) && existsSync(txt) && readFileSync(txt, "utf8") === say && statSync(wav).mtimeMs > statSync(txt).mtimeMs;
  if (!again) writeFileSync(txt, say);
  for (let go = again ? 0 : 1; go <= 2; go++) {
    const n = read(log, {})[day] ?? 0;
    if (go) {
      if (n >= TTS_A_DAY) die(`all ${TTS_A_DAY} free recordings are used today: they come back at midnight in California`);
      write(log, { [day]: n + 1 });
      // GEMINI_API_KEY_1 is the only key her voice works with.
      run("secrets", ["run", "-e", "GEMINI_API_KEY=GEMINI_API_KEY_1", "--", "python3", join(here, "gemini_tts.py"), txt, wav, ...(voice ? [voice] : [])]);
    }
    run(join(cache, "venv/bin/python"), [join(here, "align.py"), wav], { HF_HOME: join(cache, "hf") });
    const wrong = misheard(beats.map(caption).join(" "), read(wav.replace(/wav$/, "words.json")).map((w) => w.w).join(" "));
    if (!wrong) return TTS_A_DAY - n - (go ? 1 : 0);
    console.error(`${name}, take ${go}: ${wrong}`);
  }
  die(`two takes went wrong: listen to ${name}, and reword the part it trips on`);
}

/** Compares what the recording says with the script. Similar-sounding words are fine, but a wrong number or missing words aren't. */
function misheard(want, got) {
  const norm = (s) => s.toLowerCase().replace(/(\d),(?=\d{3})/g, "$1").replace(/-/g, " ").replace(/[^a-z0-9. ]/g, "").split(/\s+/).map((w) => w.replace(/\.+$/, "").replace(/\.00$/, "")).filter(Boolean).map((w) => w.replace(/^(\d+)(st|nd|rd|th)$/, "$1").replace(/^([\d.]+)k$/, (_, n) => String(n * 1000))) // "January 8" is read "8th", and "100K" is heard as 100,000
    .map((w) => (SMALL.includes(w) ? String(SMALL.indexOf(w)) : w in TENS ? String(TENS[w]) : w))
    // "3 thousand" is the same number as "3000", and "a hundred" as "100".
    .reduce((out, w) => { const by = { hundred: 100, thousand: 1000 }[w]; if (by && /^\d+$/.test(out.at(-1))) out.push(String(out.pop() * by)); else out.push(by ? String(by) : w); return out; }, [])
    // "one and a half" is the same number as "1.5".
    .join(" ").replace(/\b(\d+) and a half\b/g, "$1.5").split(" ");
  const a = norm(want);
  // The transcriber writes a spoken "eight" as "ate" or "aid".
  const b = norm(got).map((w) => (a.includes("8") && (w === "ate" || w === "aid") ? "8" : w));
  const L = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  // "one" is as often a word as a number, so it doesn't count.
  const nums = (x) => x.filter((w) => /\d/.test(w) && w !== "1").join(" ");
  if (nums(a) !== nums(b)) return `numbers differ. Script: ${nums(a)}. Heard: ${nums(b)}`;
  return L[0][0] < a.length * 0.9 || b.length > a.length * 1.1 ? `only ${L[0][0]} of ${a.length} words match. Heard: ${got}` : null;
}

function render(d) {
  const dir = at(d), s = state(dir), story = join(dir, "story.json");
  if (!approved(dir, "script") || s.recorded !== hash(story)) die("record the approved script first");
  run("node", [join(here, "story.mjs"), join(dir, "take.wav"), join(dir, "take.words.json"), dir, "video", story]);
  const mp4 = join(dir, "video.mp4"), info = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_name,width,height,duration", "-of", "json", mp4], { encoding: "utf8" })).streams;
  const loud = +[...spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", mp4, "-af", "ebur128", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1e8 }).stderr.matchAll(/I:\s+(-[\d.]+) LUFS/g)].at(-1)?.[1];
  const v = info.find((x) => x.width), a = info.find((x) => x.codec_name === "aac"), length = +v?.duration;
  if (v?.width !== 1080 || v.height !== 1920 || !a) die("the video has the wrong size, or no sound");
  if (length < 12 || length > 40) die(`${length.toFixed(0)} seconds: it should be 15 to 35`);
  if (!(loud > -19 && loud < -12)) die(`loudness is ${loud} LUFS: it should be around -15`);
  state(dir, { coverAt: 0 }); // the first frame has the whole hook on it, so it's the thumbnail
  // One picture of the whole video, for a quick look before it's sent for approval.
  run("ffmpeg", ["-y", "-loglevel", "error", "-i", mp4, "-vf", `fps=${24 / length},scale=216:-1,tile=8x3`, "-frames:v", "1", join(dir, "sheet.jpg")]);
  const tags = s.kind === "quiz" ? "#jobscam #remotejobs #onlinejobs #scamalert #workfromhome" : "#remotejobs #remotework #workfromhome #onlinejobs #freelance";
  writeFileSync(join(dir, "caption.txt"), `${read(story).caption}\n\n${tags}\n`);
  console.log(`${basename(dir)}: ${length.toFixed(0)} seconds, ${loud} LUFS\n${mp4}\n${join(dir, "sheet.jpg")}`);
}

/* ---------- posting ---------- */

async function open(d) {
  const dir = at(d), jobs = read(join(dir, "brief.json"), {}).jobs ?? die("this video has no jobs to check");
  if (!flags.includes("--seen")) {
    const live = [];
    for (const j of jobs) live.push(await livePost(j));
    const up = live.filter((p) => !p.gone), says = up.length ? ask().stillOpen(up) : [];
    const closed = [...live.filter((p) => p.gone).map((p) => `${p.id}: gone from Reddit or closed`), ...up.filter((p) => says.find((x) => x.id === p.id)?.open !== true).map((p) => `${p.id}: ${says.find((x) => x.id === p.id)?.why ?? "no answer about it"}`)];
    if (closed.length) { state(dir, { open: undefined }); die(`this video can't go out:\n- ${closed.join("\n- ")}`); }
  }
  state(dir, { open: new Date().toISOString() });
  console.log(`${basename(dir)}: all ${jobs.length} jobs are open`);
}

async function post(d) {
  const dir = at(d), dry = flags.includes("--dry-run");
  needsYes(dir);
  if (!dry && !(await lock())) die("another run is queueing videos right now: try again in a minute");
  const { channels, paused, lost } = await account();
  if (lost.length) die(`not connected in Buffer: ${lost.join(", ")}`);
  if (paused.length) console.log(`paused, so not posting there: ${paused.join(", ")}`);
  const todo = await missing(dir, channels, dry);
  if (!todo.length) die("already posted");
  const { full } = await send(dir, todo, dry);
  if (dry) console.log(`\n${postText(dir)}`);
  if (full.length) die(`Buffer has no room on ${full.join(" and ")}. "fill" queues it there once it does`);
}

/** Queues every approved video that's still missing somewhere, as far as there's room. Jobs go first because they go stale, and quizzes leave a place free for each jobs video in the works. Full, paused and unchecked jobs are normal. Only real failures exit with 1. */
async function fill() {
  const dry = flags.includes("--dry-run"), waiting = [], failed = [];
  if (!dry && !(await lock())) return console.log("another run is queueing videos right now, so this one has nothing to do");
  const { channels, paused, lost } = await account(), before = channels.map((c) => `${c.service} ${c.waiting}`);
  if (lost.length) failed.push(`not connected in Buffer: ${lost.join(", ")}`);
  let queued = 0;
  for (const dir of folders().map((d) => join(queue, d)).filter((dir) => approved(dir, "video")).sort((a, b) => isJobs(b) - isJobs(a) || approvedAt(a) - approvedAt(b))) {
    try {
      const todo = await missing(dir, channels, dry), keep = isJobs(dir) ? 0 : jobsInWorks().length;
      const room = todo.filter((c) => c.room > keep), full = todo.filter((c) => c.room <= 0).map((c) => c.service), kept = todo.filter((c) => c.room > 0 && c.room <= keep);
      if (room.length) {
        const r = await send(dir, room, dry);
        full.push(...r.full);
        if (r.full.length < room.length) queued++;
      }
      if (full.length) waiting.push(`${basename(dir)}: no room on ${full.join(" and ")}`);
      if (kept.length) waiting.push(`${basename(dir)}: the room left on ${kept.map((c) => c.service).join(" and ")} is kept for jobs videos (${jobsInWorks().map((d) => basename(d)).join(", ")})`);
    } catch (e) {
      (e.unchecked ? waiting : failed).push(`${basename(dir)}: ${why(e)}`);
    }
  }
  if (!queued) console.log("nothing queued");
  if (waiting.length) console.log(`\nstill waiting:\n- ${waiting.join("\n- ")}`);
  console.log(`\nwaiting in Buffer before this run: ${before.join(", ") || "no channels"}`);
  console.log(`room left${dry ? " after it" : ""}: ${[...channels.map((c) => `${c.service} ${Math.max(0, c.room)} of ${c.limit}`), ...paused.map((p) => `${p} paused`)].join(", ")}`);
  if (failed.length) die(`\nfailed:\n- ${failed.join("\n- ")}`);
}

/** Queues one video on these channels, at the same time on all of them. Returns the ones Buffer said are full. */
async function send(dir, todo, dry) {
  needsYes(dir);
  const s = state(dir), due = slot(s, todo);
  if (s.kind === "jobs" && !(Date.parse(due) - Date.parse(s.open ?? 0) < DAY)) {
    const early = Date.parse(due) - Date.now() >= DAY;
    if (early || dry || !read(join(dir, "brief.json"))?.jobs) throw Object.assign(new Stop(`it would go out ${due}. ${early ? "Its jobs get checked once that's under 24 hours away: the daily run does it, or run" : "Its jobs have to be checked first. A real fill does it, or run"}: open ${basename(dir)}`), { unchecked: true });
    await open(dir); // stops here, as a failure, when a job has closed
  }
  const text = postText(dir), file = readFileSync(join(dir, "video.mp4")), b64 = (x) => Buffer.from(x).toString("base64"), full = [], failed = [];
  if (dry) {
    for (const c of todo) { c.taken.add(due); c.room--; }
    planned.add(dir);
    console.log(`would queue ${basename(dir)} for ${due} on ${todo.map((c) => `${c.service} (${c.name})`).join(" and ")}`);
    return { full };
  }
  const up = await fetch(UPLOADS, { method: "POST", signal: AbortSignal.timeout(5 * 6e4), headers: { Authorization: `Bearer ${process.env.BUFFER_API_KEY}`, "Tus-Resumable": "1.0.0", "Content-Type": "application/offset+octet-stream", "Upload-Length": String(file.length), "Upload-Metadata": `filename ${b64(`${basename(dir)}.mp4`)},organizationId ${b64(todo[0].org)}` }, body: file });
  const asset = up.status === 201 ? await up.json() : die(`upload failed: ${up.status} ${(await up.text()).slice(0, 300)}`);
  if (asset.status !== "ready") die(`the upload isn't ready: ${asset.status}`);
  const cover = Math.round((s.coverAt ?? 3.5) * 1000);
  // Her voice and the art are AI-made, and Instagram wants to be told.
  const metadata = { instagram: { instagram: { type: "reel", shouldShareToFeed: true, isAiGenerated: true } } };
  for (const c of todo) {
    const input = { text, channelId: c.id, schedulingType: "automatic", mode: "customScheduled", dueAt: due, aiAssisted: true, metadata: metadata[c.service], assets: [{ video: { id: asset.id, metadata: { thumbnailOffset: cover } } }] };
    // Written down before asking: if there's no answer, the post may still have been made, so missing() looks for it next time.
    state(dir, { trying: { ...state(dir).trying, [c.service]: { at: new Date().toISOString(), text } } });
    c.taken.add(due);
    c.room--;
    let r;
    try {
      r = (await buffer("mutation($i:CreatePostInput!){createPost(input:$i){__typename ... on PostActionSuccess{post{id}} ... on MutationError{message}}}", { i: input })).createPost;
    } catch (e) { failed.push(`${c.service}: ${why(e)}`); continue; }
    // Saved after each one, so running it again never posts twice.
    if (r.post) { settle(dir, c.service, r.post.id, due); console.log(`${basename(dir)}: queued for ${due} on ${c.service}`); continue; }
    // After an "unexpected" error the post may exist, so the note above stays.
    if (r.__typename !== "UnexpectedError") { settle(dir, c.service); c.taken.delete(due); c.room++; }
    if (r.__typename === "LimitReachedError") { c.room = 0; full.push(c.service); } else failed.push(`${c.service}: ${r.message}`);
  }
  if (failed.length) die([...failed, ...full.map((f) => `${f}: no room`)].join("; "));
  return { full };
}

const planned = new Set(); // what a dry run would have queued by now
const isJobs = (dir) => state(dir).kind === "jobs";
/** Jobs videos that aren't posted yet. Each keeps a time slot and a place in Buffer from the quizzes. After 3 days it counts as abandoned. */
const jobsInWorks = () => folders().map((d) => join(queue, d)).filter((d) => { const j = state(d); return j.kind === "jobs" && !j.posted && !planned.has(d) && Date.now() - Date.parse(j.made) < 3 * 864e5; });
const needsYes = (dir) => approved(dir, "video") || die("the video isn't approved, or it changed since");
const postText = (dir) => readFileSync(join(dir, "caption.txt"), "utf8").trim();
const why = (e) => (e.cause ? `${e.message} (${e.cause.code ?? e.cause.message})` : e.message);
/** Videos approved before the time was recorded count from when they were rendered. */
const approvedAt = (dir) => Date.parse(state(dir).videoAt ?? "") || statSync(join(dir, "video.mp4")).mtimeMs;
/** When a video goes out on each platform. Older ones have a single "due" for all of them. */
const dues = (s) => Object.fromEntries(Object.keys(s.posted ?? {}).map((p) => [p, s.dues?.[p] ?? s.due]));

/** Saves the answer for one platform: the post, or that there is none. */
function settle(dir, service, id, due) {
  const s = state(dir), trying = { ...s.trying };
  delete trying[service];
  state(dir, { trying: Object.keys(trying).length ? trying : undefined, ...(id && { posted: { ...s.posted, [service]: id }, dues: { ...dues(s), [service]: due } }) });
}

/** The channels a video still has to go to. When an earlier run never got Buffer's answer, this looks whether the post was made. */
async function missing(dir, channels, dry) {
  const { posted = {}, trying = {} } = state(dir), todo = [], flat = (x) => x.replace(/\s+/g, " ").trim();
  for (const c of channels.filter((c) => !posted[c.service])) {
    const t = trying[c.service], since = t && new Date(Date.parse(t.at) - 10 * 6e4).toISOString();
    const found = t && (await posts(c, { createdAt: { start: since } })).find((p) => p.status !== "draft" && flat(p.text) === flat(t.text));
    if (!found) todo.push(c);
    else console.log(`${basename(dir)}: already in Buffer for ${found.dueAt} on ${c.service}, from a run that was cut off`);
    if (t && !dry) settle(dir, c.service, found?.id, found && new Date(found.dueAt ?? t.at).toISOString());
  }
  return todo;
}

/** The channels to post to, with the times taken and the room left on each. */
async function account() {
  if (!process.env.BUFFER_API_KEY) die(`run it as: secrets run -e BUFFER_API_KEY=ONLYHIRING_BUFFER_KEY -- npm run video -- ${cmd}`);
  const all = [];
  for (const o of (await buffer("{account{organizations{id limits{scheduledPosts}}}}")).account.organizations) for (const c of (await buffer("query($i:ChannelsInput!){channels(input:$i){id name service isDisconnected}}", { i: { organizationId: o.id } })).channels) all.push({ ...c, org: o.id, limit: o.limits.scheduledPosts });
  // The account also has channels from other projects, so only the ones named here are ever posted to.
  // "paused": ["instagram"] in that file holds a platform back. Once it's removed, fill catches that platform up.
  const { paused = [], ...mine } = read(join(videos, "channels.json")) ?? die(`write the channels to post to in ${join(videos, "channels.json")}, as {"instagram": "id"}. Found: ${all.map((c) => `${c.service} ${c.name} ${c.id}`).join(", ")}`);
  const channels = [], lost = [];
  for (const [service, id] of Object.entries(mine).filter(([service]) => !paused.includes(service))) {
    const c = all.find((c) => c.id === id && c.service === service && !c.isDisconnected);
    if (!c) { lost.push(service); continue; }
    // The plan's limit (10 when free) is per channel. Drafts and sent posts don't count. Don't add "needs_approval": those are drafts, and with it in the list Buffer returns nothing at all.
    const now = await posts(c, { status: ["scheduled", "sending"] });
    const taken = new Set([...now.filter((p) => p.dueAt).map((p) => new Date(p.dueAt).toISOString()), ...folders().map((d) => dues(state(join(queue, d)))[service])]);
    channels.push({ ...c, waiting: now.length, room: c.limit - now.length, taken });
  }
  return { channels, paused, lost };
}

async function posts(c, filter) {
  const out = [];
  for (let after = null; ; ) {
    const { edges, pageInfo } = (await buffer("query($i:PostsInput!,$a:String){posts(input:$i,first:50,after:$a){edges{node{id status dueAt text}} pageInfo{hasNextPage endCursor}}}", { i: { organizationId: c.org, filter: { channelIds: [c.id], ...filter } }, a: after })).posts;
    out.push(...(edges ?? []).map((e) => e.node));
    if (!pageInfo.hasNextPage) return out;
    after = pageInfo.endCursor;
  }
}

/** When a video goes out: the same time as on a platform where it's already queued, or else the next slot that's free on all these channels, at least 30 minutes from now. */
function slot(s, channels) {
  const free = (t) => !channels.some((c) => c.taken.has(t)), held = new Set();
  function* next(hours) {
    for (const t = new Date(); ; t.setUTCDate(t.getUTCDate() + 1)) for (const h of hours) {
      const x = new Date(t).setUTCHours(h, 0, 0, 0), iso = new Date(x).toISOString();
      if (x - Date.now() >= 30 * 6e4 && free(iso) && !held.has(iso)) yield iso;
    }
  }
  // Every jobs video in the works keeps the nearest jobs slot free for itself, one each.
  if (s.kind !== "jobs") {
    const slots = next(SLOTS.jobs);
    jobsInWorks().forEach(() => held.add(slots.next().value));
  }
  return Object.values(dues(s)).find((t) => Date.parse(t) - Date.now() > 5 * 6e4 && free(t) && !held.has(t)) ?? next(SLOTS[s.kind]).next().value;
}

/** One run at a time. The lock is a socket without a file, so Linux drops it the moment the run ends, even in a crash. */
const lock = () => new Promise((ok, no) => {
  const s = createServer().once("error", (e) => (e.code === "EADDRINUSE" ? ok(false) : no(e)));
  s.listen(`\0onlyhiring-video-${createHash("sha256").update(resolve(root)).digest("hex").slice(0, 16)}`, () => { s.unref(); ok(true); });
});

async function buffer(query, variables = {}) {
  const r = await fetch(API, { method: "POST", signal: AbortSignal.timeout(6e4), headers: { Authorization: `Bearer ${process.env.BUFFER_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ query, variables }) });
  const j = await r.json().catch(() => ({}));
  return j.data && !j.errors ? j.data : die(`Buffer ${r.status}: ${JSON.stringify(j.errors ?? j).slice(0, 400)}`);
}

function status() {
  const { paused = [], ...mine } = read(join(videos, "channels.json"), {}), on = Object.keys(mine).filter((p) => !paused.includes(p));
  for (const d of folders()) {
    const dir = join(queue, d), s = state(dir), has = (f) => existsSync(join(dir, f));
    const times = Object.entries(dues(s)), left = approved(dir, "video") ? on.filter((p) => !s.posted?.[p]) : [];
    const parts = [...new Set(times.map(([, t]) => t))].map((t) => `queued for ${t} (${times.filter((x) => x[1] === t).map((x) => x[0]).join(", ")})`);
    if (left.length) parts.push(`${s.kind === "jobs" && !(Date.now() - Date.parse(s.open ?? 0) < 24 * 36e5) ? "approved, waiting for its jobs to be checked again" : "approved, waiting for room in Buffer"} (${left.join(", ")})`);
    const next = parts.length ? parts.join("; ") : approved(dir, "video") ? "approved, but no platform is on" : has("video.mp4") && (s.adopted || s.recorded === hash(join(dir, "story.json"))) ? "waiting for a yes on the video" : approved(dir, "script") ? (s.recorded === hash(join(dir, "story.json")) ? "to render" : "to record") : has("story.json") ? "waiting for a yes on the script" : "to write";
    console.log(`${d.padEnd(28)} ${next}`);
  }
  const day = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
  console.log(`\n${TTS_A_DAY - (read(join(videos, "tts-log.json"), {})[day] ?? 0)} recordings left today, ${scenarios().filter((q) => !usedIds().has(q.id)).length} unused quiz scenarios`);
}

try {
  if (!commands[cmd]) die(readFileSync(fileURLToPath(import.meta.url), "utf8").split("\nimport")[0].replace(/^\/\/ ?/gm, ""));
  await commands[cmd](...rest);
} catch (e) {
  console.error(e instanceof Stop ? e.message : e);
  process.exitCode = e instanceof Faults ? 3 : 1;
}
