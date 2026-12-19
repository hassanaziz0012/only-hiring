// Makes one vertical video (1080×1920, 30 fps) for TikTok, Reels and Shorts, plus its caption. No AI, no network.
//   node scripts/video/make.mjs jobs            five remote jobs from the last 7 days of data/jobs.json
//   node scripts/video/make.mjs quiz            "Would you apply?", the next scenario in quiz.json
//   ... --stills                                only a contact-sheet frame per scene, for checking the layout
// Writes to .videos/<date>-<kind>/. What was used is kept in .videos/used.json so days don't repeat.
import { execFile, spawn } from "node:child_process";
import { copyFile, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const FPS = 30;
const WORKERS = 4;
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../..");
const kind = process.argv[2];
const stills = process.argv.includes("--stills");
if (!["jobs", "quiz"].includes(kind)) throw new Error("usage: make.mjs jobs|quiz [--stills]");

const outRoot = join(root, ".videos");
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

function pickJobs(rows, reported) {
  const newest = Math.max(...rows.map((j) => Date.parse(j.posted_at)));
  if (Date.now() - newest > 3 * 864e5) throw new Error("data/jobs.json is over 3 days old: sync it first");
  const adult = /nsfw|adult|onlyfans|erotic|fetish|18\+/i;
  const pool = rows
    .filter((j) => j.work_mode === "remote" && newest - Date.parse(j.posted_at) < 7 * 864e5 && (j.scam_score ?? 1) < 0.3)
    .filter((j) => !/filled|closed|hired/i.test(`${j.flair} ${j.reddit_title}`) && !adult.test(`${j.flair} ${j.reddit_title} ${j.summary}`))
    .filter((j) => !used.jobs.includes(j.id) && !reported.includes(j.id))
    .map((j) => ({ ...pay(j), id: j.id, who: who(j), sub: j.subreddit, role: j.role_category, at: j.posted_at, title: title(j.job_title ?? ""), scope: j.remote_scope }))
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
let data, caption, ids;
if (kind === "jobs") {
  const rows = JSON.parse(await readFile(join(root, "data/jobs.json"), "utf8"));
  const jobs = pickJobs(rows.jobs ?? rows, await reportedJobs());
  ids = jobs.map((j) => j.id);
  data = { kind, jobs, hook: "5 remote jobs posted on Reddit this week", sub: "With the pay, and who can apply." };
  caption = `5 remote jobs posted on Reddit this week\n\n${jobs.map((j, i) => `${i + 1}. ${j.title}, ${j.pay} ${j.per} (${j.who[0].toLowerCase()}${j.who.slice(1)})`).join("\n")}\n\n#remotejobs #remotework #workfromhome #onlinejobs #freelance`;
} else {
  const all = JSON.parse(await readFile(join(here, "quiz.json"), "utf8"));
  const quiz = all.find((q) => !used.quiz.includes(q.id)) ?? all.find((q) => q.id === used.quiz[0]);
  ids = [quiz.id];
  data = { kind, quiz };
  caption = `Would you apply to this one? Count the red flags before the timer runs out.\n\n#jobscam #remotejobs #onlinejobs #scamalert #workfromhome`;
}

const font = await Promise.all([["400", "400"], ["700", "700"]].map(async ([w]) => `@font-face{font-family:P;font-weight:${w};src:url(data:font/ttf;base64,${(await readFile(join(root, `src/app/fonts/PilcrowRounded-${w}.ttf`))).toString("base64")})}`));
const html = (await readFile(join(here, "template.html"), "utf8")).replace("/*FONT*/", () => font.join("")).replace("/*DATA*/0", () => JSON.stringify(data).replace(/</g, "\\u003c"));

const dir = join(outRoot, `${new Date().toISOString().slice(0, 10)}-${kind}`);
const frames = join(dir, "frames");
await rm(frames, { recursive: true, force: true });
await mkdir(frames, { recursive: true });

const browser = await chromium.launch({ channel: "chrome" });
const open = async () => {
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
  await page.setContent(html);
  await page.waitForFunction("window.ready");
  return page;
};
const first = await open();
const meta = await first.evaluate("window.meta");
const shot = async (page, t, path) => {
  await page.evaluate((x) => window.seek(x), t);
  await page.screenshot({ path, type: "jpeg", quality: 93 });
};
if (stills) {
  for (const i of meta.cuts.keys()) await shot(first, (meta.cuts[i + 1] ?? meta.duration) - 0.05, join(dir, `scene-${i}.jpg`));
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
  await writeFile(join(dir, "audio.wav"), soundtrack(meta));
  await run("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", join(frames, "%05d.jpg"), "-i", join(dir, "audio.wav"), "-c:v", "libx264", "-preset", "fast", "-crf", "19", "-vf", "format=yuv420p", "-c:a", "aac", "-b:a", "160k", "-shortest", "-movflags", "+faststart", join(dir, `${kind}.mp4`)]);
  await shot(first, kind === "jobs" ? 2 : 3, join(dir, "cover.jpg"));
  await writeFile(join(dir, "caption.txt"), `${caption}\n\nBio link: ${LINK}/${kind === "quiz" ? "scam-checker" : "remote"}?${tag}\n`);
  used[kind] = [...used[kind].filter((x) => !ids.includes(x)), ...ids].slice(kind === "quiz" ? -50 : -300);
  await writeFile(usedPath, JSON.stringify(used));
  await rm(join(dir, "audio.wav"));
}
await browser.close();
await rm(frames, { recursive: true, force: true });
console.log(dir);

function run(cmd, args) {
  return new Promise((ok, fail) => spawn(cmd, args, { stdio: "inherit" }).on("exit", (c) => (c ? fail(new Error(`${cmd} exited ${c}`)) : ok())));
}

/** A quiet beat with a pop at each cut, made here so no one else's music is in it. Swap in a trending sound in the app. */
function soundtrack({ duration, cuts, kind }) {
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
  if (kind === "quiz") for (const t of [4, 5, 6]) note(t, 990, 0.18, 0.28);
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
