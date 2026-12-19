// Makes one vertical video (1080×1920, 30 fps) for TikTok, Reels and Shorts, plus its caption. No AI, no network.
//   node scripts/video/make.mjs jobs            five remote jobs from the last 7 days of data/jobs.json
//   node scripts/video/make.mjs quiz            "Would you apply?", the next scenario in quiz.json
//   ... --stills                                only a contact-sheet frame per scene, for checking the layout
//   ... --replay                                the same jobs / quiz scenario as the last video of this kind (used.json is left alone)
//   ... --out NAME                              folder name under .videos/ instead of <date>-<kind>
// Needs the Kokoro voice (see "Daily videos" in the README). Writes to .videos/<date>-<kind>/. What was used is kept in
// .videos/used.json so days don't repeat. ONLYHIRING_ROOT points at a checkout that has data/ and .videos/ (for git worktrees).
import { execFile, spawn } from "node:child_process";
import { copyFile, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { join, dirname } from "node:path";
import { homedir } from "node:os";
import { jobsScript, quizScript, chunks } from "./speech.mjs";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const FPS = 30;
const WORKERS = 4;
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../..");
const kind = process.argv[2];
const stills = process.argv.includes("--stills");
const replay = process.argv.includes("--replay");
const outName = process.argv.includes("--out") ? process.argv[process.argv.indexOf("--out") + 1] : null;
const VOICE = "af_heart";
const SPEED = 1.2;
const cache = process.env.ONLYHIRING_VIDEO_CACHE ?? join(homedir(), ".cache/onlyhiring-video");
if (!["jobs", "quiz"].includes(kind)) throw new Error("usage: make.mjs jobs|quiz [--stills]");

const dataRoot = process.env.ONLYHIRING_ROOT ?? root;
const outRoot = join(dataRoot, ".videos");
const usedPath = join(outRoot, "used.json");
const used = await readFile(usedPath, "utf8").then(JSON.parse, () => ({ jobs: [], quiz: [] }));
const LINK = "https://onlyhiring.hassandev.me";

const PER = { hourly: "per hour", daily: "per day", weekly: "per week", monthly: "per month", yearly: "per year", fixed_project: "for the project" };
const SYMBOL = { USD: "$", EUR: "€", GBP: "£" };
const short = (n) => (n >= 10000 ? `${+(n / 1000).toFixed(1)}k` : n.toLocaleString("en-US"));

function pay(j) {
  const s = SYMBOL[j.pay_currency];
  if (!s || !PER[j.pay_type] || !(j.pay_min ?? j.pay_max)) return null;
  const [a, b] = [j.pay_min ?? j.pay_max, j.pay_max ?? j.pay_min];
  // Amounts nobody should build a video around: token tasks, and rates too high to be taken at face value.
  const hourly = { hourly: 1, daily: 8, weekly: 40, monthly: 160, yearly: 1920 }[j.pay_type];
  if (hourly ? b / hourly > 200 || a / hourly < 3 : b < 50) return null;
  return { pay: a === b ? `${s}${short(a)}` : `${s}${short(a)}–${short(b)}`, per: j.pay_min == null ? `${PER[j.pay_type]}, at most` : j.pay_max == null ? `${PER[j.pay_type]} and up` : PER[j.pay_type] };
}

function who(j) {
  if (j.remote_scope === "worldwide") return "Open worldwide";
  if (/^outside /i.test(j.remote_regions?.[0] ?? "")) return `Open to anyone o${j.remote_regions[0].slice(1)}`;
  if (j.remote_scope === "restricted" && j.remote_regions?.length && j.remote_regions.length <= 3) return `Open to: ${j.remote_regions.join(", ")}`;
  return j.remote_scope ? null : "Country not stated: ask first";
}

/** Some posts hire for ten roles at once ("AI / Full Stack Engineer / ..."): use the first that's a whole job title. */
function title(s) {
  return s.length <= 45 ? s : (s.split(" / ").find((p) => p.includes(" ")) ?? s);
}

/** Jobs readers reported in the last 30 days. Without the database (or offline) the video is made without this check. */
function reportedJobs() {
  return new Promise((ok) =>
    execFile("npm", ["run", "-s", "reports", "--", "--json"], { cwd: root, timeout: 20000 }, (err, out) => {
      if (err) console.warn("reports unavailable: reader-reported jobs not filtered out");
      ok(err ? "" : out);
    }),
  );
}

const card = (j) => ({ ...pay(j), id: j.id, who: who(j), sub: j.subreddit, role: j.role_category, at: j.posted_at, title: title(j.job_title ?? ""), scope: j.remote_scope });

function pickJobs(rows, reported) {
  const newest = Math.max(...rows.map((j) => Date.parse(j.posted_at)));
  if (Date.now() - newest > 3 * 864e5) throw new Error("data/jobs.json is over 3 days old: sync it first");
  const adult = /nsfw|adult|onlyfans|erotic|fetish|18\+/i;
  const pool = rows
    .filter((j) => j.work_mode === "remote" && newest - Date.parse(j.posted_at) < 7 * 864e5 && (j.scam_score ?? 1) < 0.3)
    .filter((j) => !/filled|closed|hired/i.test(`${j.flair} ${j.reddit_title}`) && !adult.test(`${j.flair} ${j.reddit_title} ${j.summary}`))
    .filter((j) => !used.jobs.includes(j.id) && !reported.includes(j.id))
    .map(card)
    .filter((j) => j.pay && j.who && j.title && j.title.length <= 60);
  const rank = { worldwide: 0, restricted: 1 };
  pool.sort((a, b) => (rank[a.scope] ?? 2) - (rank[b.scope] ?? 2) || b.at.localeCompare(a.at));
  const picked = [];
  for (const limit of [1, 2, 5]) // mix roles first, then allow repeats if the week is thin
    for (const j of pool) if (picked.length < 5 && !picked.includes(j) && picked.filter((p) => p.role === j.role).length < limit) picked.push(j);
  if (picked.length < 5) throw new Error(`only ${picked.length} suitable jobs: skip today`);
  return picked;
}

const tag = `utm_source=tiktok&utm_medium=video&utm_campaign=${kind}`;
let data, caption, ids, all, raw;
if (kind === "jobs") {
  const rows = JSON.parse(await readFile(join(dataRoot, "data/jobs.json"), "utf8"));
  all = rows.jobs ?? rows;
  const jobs = replay ? used.jobs.slice(-5).map((id) => card(all.find((j) => j.id === id))) : pickJobs(all, await reportedJobs());
  raw = jobs.map((c) => all.find((j) => j.id === c.id));
  ids = jobs.map((j) => j.id);
  data = { kind, jobs, hook: "5 remote jobs posted on Reddit this week", sub: "With the pay, and who can apply." };
  caption = `5 remote jobs posted on Reddit this week\n\n${jobs.map((j, i) => `${i + 1}. ${j.title}, ${j.pay} ${j.per} (${j.who[0].toLowerCase()}${j.who.slice(1)})`).join("\n")}\n\n#remotejobs #remotework #workfromhome #onlinejobs #freelance`;
} else {
  const all = JSON.parse(await readFile(join(here, "quiz.json"), "utf8"));
  const quiz = replay ? all.find((q) => q.id === used.quiz.at(-1)) : (all.find((q) => !used.quiz.includes(q.id)) ?? all.find((q) => q.id === used.quiz[0]));
  ids = [quiz.id];
  data = { kind, quiz };
  caption = `Would you apply to this one? Count the red flags before the timer runs out.\n\n#jobscam #remotejobs #onlinejobs #scamalert #workfromhome`;
}

// The voice. Each scene speaks its lines in turn; the scene lasts as long as they do, so picture and speech stay together.
const script = kind === "jobs" ? jobsScript(data.jobs, raw) : quizScript(data.quiz);
const dir = join(outRoot, outName ?? `${new Date().toISOString().slice(0, 10)}-${kind}`);
const frames = join(dir, "frames");
await rm(frames, { recursive: true, force: true });
await mkdir(frames, { recursive: true });
const speech = await speak(script.flat());
if (process.env.DEBUG_TIMING) console.error(speech.map((s) => s.length.toFixed(2)).join(" "));
const LEAD = (i) => (i ? 0.3 : 0.1); // the next scene slides in over 0.45 s; the first has nothing to wait for
const GAP = 0.25; // between two lines of one scene
const END = 0.2; // after the last line of a scene
const COUNT = 3; // the quiz's seconds to guess
let at = 0, k = 0;
const durs = [], lines = [];
script.forEach((scene, i) => {
  let t = LEAD(i);
  scene.forEach((_, j) => {
    const s = speech[k++];
    lines.push({ file: s.file, start: at + t, words: s.words.map((w) => ({ ...w, s: w.s + at + t, e: w.e + at + t })), rel: t });
    t += s.length + (j < scene.length - 1 ? GAP : 0);
  });
  if (kind === "quiz" && i === 0) data.cd = t + GAP; // the countdown starts after the post has been read out
  t = kind === "quiz" && i === 0 ? data.cd + COUNT + 0.2 : t + (i === script.length - 1 ? 0.6 : kind === "quiz" ? 1.1 : END);
  durs.push(+t.toFixed(2));
  at += t;
});
data.durs = durs;
data.caps = chunks(lines.map((l) => l.words));
if (kind === "quiz") data.flagAt = lines.slice(2, 2 + data.quiz.flags.length).map((l) => +(l.rel - 0.05).toFixed(2)); // line 1 is "Three red flags.", then one line per flag

const font = await Promise.all([["400", "400"], ["700", "700"]].map(async ([w]) => `@font-face{font-family:P;font-weight:${w};src:url(data:font/ttf;base64,${(await readFile(join(root, `src/app/fonts/PilcrowRounded-${w}.ttf`))).toString("base64")})}`));
const html = (await readFile(join(here, "template.html"), "utf8")).replace("/*FONT*/", () => font.join("")).replace("/*DATA*/0", () => JSON.stringify(data).replace(/</g, "\\u003c"));

const browser = await chromium.launch({ channel: "chrome" });
const open = async () => {
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
  await page.setContent(html);
  await page.waitForFunction("window.ready");
  return page;
};
const first = await open();
const meta = await first.evaluate("window.meta");
const shot = async (page, t, path, bare = false) => {
  await page.evaluate(([x, b]) => window.seek(x, b), [t, bare]);
  await page.screenshot({ path, type: "jpeg", quality: 93 });
};
if (stills) {
  for (const i of meta.cuts.keys()) await shot(first, meta.cuts[i] + 1.6, join(dir, `scene-${i}.jpg`));
  await rm(join(dir, "voice"), { recursive: true, force: true });
} else {
  const total = Math.round(meta.duration * FPS);
  // Most frames repeat the one before (nothing moves once a scene has landed), so draw each distinct one once.
  const states = await first.evaluate(([n, fps]) => Array.from({ length: n }, (_, f) => window.state(f / fps)), [total, FPS]);
  const file = (f) => join(frames, `${String(f).padStart(5, "0")}.jpg`);
  const firstWith = new Map();
  states.forEach((s, f) => firstWith.has(s) || firstWith.set(s, f));
  const todo = [...firstWith.values()];
  const pages = [first, ...(await Promise.all(Array.from({ length: WORKERS - 1 }, open)))];
  await Promise.all(pages.map(async (page) => {
    for (let f = todo.shift(); f !== undefined; f = todo.shift()) await shot(page, f / FPS, file(f));
  }));
  await Promise.all(states.map((s, f) => firstWith.get(s) !== f && copyFile(file(firstWith.get(s)), file(f))));
  await writeFile(join(dir, "beat.wav"), soundtrack({ ...meta, beeps: kind === "quiz" ? [0, 1, 2].map((x) => data.cd + x) : [] }));
  // The voice at each line's start, then the beat under it: quiet, and ducked further while someone is talking. Loudness is set once at the end.
  const inputs = lines.flatMap((l) => ["-i", l.file]);
  const voice = lines.map((l, i) => `[${i + 2}]aresample=44100,adelay=${Math.round(l.start * 1000)}:all=1[v${i}]`).join(";");
  const mix = `${voice};${lines.map((_, i) => `[v${i}]`).join("")}amix=inputs=${lines.length}:normalize=0:duration=longest,asplit[vo][sc];[1]volume=0.16[beat];[beat][sc]sidechaincompress=threshold=0.01:ratio=12:attack=15:release=400[duck];[vo][duck]amix=inputs=2:normalize=0:duration=longest,loudnorm=I=-15:TP=-1.5:LRA=8,atrim=0:${meta.duration}[a]`;
  await run("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", join(frames, "%05d.jpg"), "-i", join(dir, "beat.wav"), ...inputs, "-filter_complex", mix, "-map", "0:v", "-map", "[a]", "-c:v", "libx264", "-preset", "fast", "-crf", "19", "-vf", "format=yuv420p", "-c:a", "aac", "-b:a", "160k", "-ar", "44100", "-shortest", "-movflags", "+faststart", join(dir, `${kind}.mp4`)]);
  await shot(first, kind === "jobs" ? meta.cuts[1] - 0.1 : meta.cuts[1] - 0.1, join(dir, "cover.jpg"), true);
  await writeFile(join(dir, "caption.txt"), `${caption}\n\nBio link: ${LINK}/${kind === "quiz" ? "scam-checker" : "remote"}?${tag}\n`);
  if (!replay) {
    used[kind] = [...used[kind].filter((x) => !ids.includes(x)), ...ids].slice(kind === "quiz" ? -50 : -300);
    await writeFile(usedPath, JSON.stringify(used));
  }
  await rm(join(dir, "beat.wav"));
  await writeFile(join(dir, "script.txt"), `${script.map((s) => s.join("\n")).join("\n\n")}\n`);
}
await browser.close();
await rm(dirname(lines[0].file), { recursive: true, force: true });
await rm(frames, { recursive: true, force: true });
console.log(dir);

/** Speaks the lines with Kokoro (scripts/video/tts.py). Returns each line's wav, length and word timings. */
async function speak(texts) {
  const out = join(cache, "voice", `${kind}-${process.pid}`);
  await mkdir(out, { recursive: true });
  await writeFile(join(out, "job.json"), JSON.stringify({ out, voice: VOICE, speed: SPEED, lines: texts }));
  await run(join(cache, "venv/bin/python"), [join(here, "tts.py"), join(out, "job.json")], { HF_HOME: join(cache, "hf"), ONLYHIRING_VIDEO_CACHE: cache, PYTHONWARNINGS: "ignore" }, "ignore");
  const words = JSON.parse(await readFile(join(out, "words.json"), "utf8"));
  return Promise.all(texts.map(async (_, i) => {
    const file = join(out, `line-${i}.wav`);
    return { file, words: words[i], length: ((await readFile(file)).length - 44) / 2 / 24000 };
  }));
}

function run(cmd, args, env = {}, stderr = "inherit") {
  return new Promise((ok, fail) => spawn(cmd, args, { stdio: ["inherit", "inherit", stderr], env: { ...process.env, ...env } }).on("exit", (c) => (c ? fail(new Error(`${cmd} exited ${c}`)) : ok())));
}

/** A quiet beat with a pop at each cut, made here so no one else's music is in it. Swap in a trending sound in the app. */
function soundtrack({ duration, cuts, kind, beeps }) {
  const rate = 44100, n = Math.round(duration * rate), x = new Float32Array(n);
  const note = (at, freq, len, vol, fall = 0) => {
    for (let i = 0, s = Math.round(at * rate); i < len * rate && s + i < n; i++) {
      const t = i / rate;
      if (s + i >= 0) x[s + i] += Math.sin(2 * Math.PI * (freq * t + (fall * (1 - Math.exp(-t * 30))) / 30)) * vol * Math.exp((-t * 5) / len) * Math.min(1, t * 400);
    }
  };
  const beat = 60 / 100, chord = [[220, 261.6, 329.6], [174.6, 220, 261.6], [196, 246.9, 293.7], [164.8, 196, 246.9]];
  for (let b = 0; b * beat < duration; b++) {
    note(b * beat, 50, 0.25, 0.34, 110);
    const c = chord[Math.floor(b / 4) % 4];
    note(b * beat, c[b % 3] * 2, 0.5, 0.08);
    note((b + 0.5) * beat, c[(b + 1) % 3] * 2, 0.4, 0.06);
  }
  for (const c of cuts) note(c + 0.02, 620, 0.12, 0.25, 500);
  for (const t of beeps) note(t, 990, 0.18, 0.28);
  const buf = Buffer.alloc(44 + n * 2);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write("WAVEfmt ", 8); buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write("data", 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const fade = Math.min(1, (n - i) / (rate * 0.6));
    buf.writeInt16LE(Math.round(Math.tanh(x[i]) * fade * 32000), 44 + i * 2);
  }
  return buf;
}
