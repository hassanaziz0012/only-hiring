// The scam-quiz video told as a story: one continuous voice take, with pictures that react to its words.
//   node scripts/video/story.mjs take.wav take.words.json out-dir name [--stills]
// words.json comes from align.py. Without --story, it makes the data-entry scam video, whose scenes are in story.html.
//   ... --story story.json    any other video. One beat per phrase: say (spoken), cap (caption, if written differently),
//                             pose, scene (background colour, starts a new scene), show (pieces to add), hit (shake)
//   node scripts/video/story.mjs --script story.json    prints the text for gemini_tts.py
import { execFileSync, spawn } from "node:child_process";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
const FPS = 30, here = dirname(fileURLToPath(import.meta.url)), root = join(here, "../..");
const [wav, wordsPath, dir, name] = process.argv.slice(2), stills = process.argv.includes("--stills");
const TEXT = "So this job pays $45 an hour, and it's a TOTAL scam. | Okay okay, look. | Data entry, work from home, no experience, start today. | I mean, that sounds amazing, right? | But then you have to buy a $30 training kit first. | Wait, WHAT? | You're paying THEM? | Oh, and it gets better! | Message me on Telegram to begin. | Yeah, no. | Nope. | Bye. | Seriously though, | if a job wants your money before you've made any? | Close the tab.";
if (process.argv[2] === "--script") {
  console.log(JSON.parse(await readFile(process.argv[3], "utf8")).beats.map((b) => b.say).join(" "));
  process.exit();
}
const story = process.argv.includes("--story") ? JSON.parse(await readFile(process.argv[process.argv.indexOf("--story") + 1], "utf8")) : null;
const heard = JSON.parse(await readFile(wordsPath, "utf8"));
const sentences = story ? story.beats.map((b) => (b.cap ?? b.say.replace(/<[^>]*>|\.\.\./g, " ")).trim().split(/\s+/)) : TEXT.split("|").map((s) => s.trim().split(/\s+/));
const flat = sentences.flat();
if (!story && flat.length !== heard.length) throw new Error(`the take has ${heard.length} words, the script ${flat.length}: check the words file`);
const words = story ? timed(flat, heard) : flat.map((w, i) => ({ ...heard[i], w }));
const at = (w, n = 0) => words.filter((x) => x.w.toLowerCase().replace(/[^a-z0-9$']/g, "") === w)[n].s;
const cues = story ? {} : { pays45: at("$45"), hour: at("hour"), scam: at("scam"), okay: at("okay") - 0.1, data: at("data"), work: at("work"), noexp: at("no"), start: at("start"), amazing: at("amazing"), but: at("but"), thirty: at("$30"), wait: at("wait") + 0.0, what: at("what"), you: at("you're") - 0.05, oh: at("oh") - 0.1, message: at("message"), no: at("no", 1), nope: at("nope"), bye: at("bye"), seriously: at("seriously"), if: at("if"), close: at("close") };
let k = 0;
const caps = [];
for (const s of sentences) {
  let cur = null;
  for (let j = 0; j < s.length; j++, k++) {
    const w = { ...words[k], w: words[k].w.replace(/[,.!]+$/, "") };
    if (!cur || cur.words.length >= 3 || cur.words.map((x) => x.w).join(" ").length + w.w.length > 15) caps.push((cur = { s: w.s, words: [] }));
    cur.words.push(w); cur.e = w.e;
  }
}
if (story) {
  let n = 0;
  for (const [i, b] of story.beats.entries()) { b.s = words[n].s; n += sentences[i].length; }
}
const m = words.findIndex((w) => w.w === "Message");
const pics = {};
for (const f of await readdir(join(here, "mascot"))) if (f.endsWith(".webp")) pics[f.slice(0, -5)] = `data:image/webp;base64,${(await readFile(join(here, "mascot", f))).toString("base64")}`;
const data = { pics, ...lips(wav), cues, caps, beats: story?.beats, msg: words.slice(m, m + 6), voiceEnd: words.at(-1).e };
const font = await Promise.all(["400", "700"].map(async (w) => `@font-face{font-family:P;font-weight:${w};src:url(data:font/ttf;base64,${(await readFile(join(root, `src/app/fonts/PilcrowRounded-${w}.ttf`))).toString("base64")})}`));
const html = (await readFile(join(here, "story.html"), "utf8")).replace("/*FONT*/", () => font.join("")).replace("/*DATA*/0", () => JSON.stringify(data));
const browser = await chromium.launch({ channel: "chrome" });
const open = async () => { const p = await browser.newPage({ viewport: { width: 1080, height: 1920 } }); p.setDefaultTimeout(180000); await p.setContent(html); await p.waitForFunction("window.ready"); return p; };
const first = await open(), meta = await first.evaluate("window.meta");
const shot = async (p, t, path, bare = false) => { await p.evaluate(([x, b]) => window.seek(x, b), [t, bare]); await p.screenshot({ path, type: "jpeg", quality: 92 }); };
const frames = join(dir, `${name}-frames`);
await mkdir(frames, { recursive: true });
if (stills) {
  const c = cues, ts = story ? [...story.beats.map((b, i) => ((story.beats[i + 1]?.s ?? meta.duration) - 0.12)), meta.duration - 0.3] : [1.4, c.scam + 0.3, c.amazing + 0.2, c.thirty + 0.7, c.what + 0.3, c.you + 0.6, c.message + 1, c.bye + 0.3, c.if + 1.5, c.close + 0.5, meta.duration - 0.8];
  for (const [i, t] of ts.entries()) await shot(first, t, join(frames, `${String(i).padStart(2, "0")}.jpg`));
} else {
  const total = Math.round(meta.duration * FPS);
  let f = 0;
  const pages = [first, await open(), await open()];
  await Promise.all(pages.map(async (p) => { for (let i = f++; i < total; i = f++) await shot(p, i / FPS, join(frames, `${String(i).padStart(5, "0")}.jpg`)); }));
  await shot(first, story ? story.beats[(story.cover ?? 0) + 1].s - 0.15 : cues.scam + 0.4, join(dir, `${name}-cover.jpg`), true);
  const beat = join(frames, "beat.wav");
  await writeFile(beat, soundtrack(meta));
  await run("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", join(frames, "%05d.jpg"), "-i", wav, "-i", beat, "-filter_complex", `[1]aresample=44100,loudnorm=I=-15,apad,asplit[v][sc];[2]volume=0.22[b];[b][sc]sidechaincompress=threshold=0.02:ratio=6:attack=10:release=250[d];[v][d]amix=inputs=2:normalize=0,alimiter=limit=0.9,atrim=0:${meta.duration}[a]`, "-map", "0:v", "-map", "[a]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-ar", "44100", "-movflags", "+faststart", join(dir, `${name}.mp4`)]);
  await rm(frames, { recursive: true, force: true });
}
await browser.close();
/** How loud the voice is in each frame (0 to 1), and whether her mouth is open, so it moves with the real audio. */
function lips(path) {
  const pcm = execFileSync("ffmpeg", ["-loglevel", "error", "-i", path, "-ac", "1", "-ar", "15360", "-f", "s16le", "-"], { maxBuffer: 1e9 }), step = 15360 / FPS;
  const rms = Array.from({ length: Math.floor(pcm.length / 2 / step) }, (_, f) => { let s = 0; for (let i = 0; i < step; i++) s += pcm.readInt16LE((f * step + i) * 2) ** 2; return Math.sqrt(s / step); });
  const top = [...rms].sort((a, b) => a - b)[Math.floor(rms.length * 0.95)], loud = rms.map((v) => Math.min(1, v / top)), mouth = [];
  // Drawn on twos, like TV anime: open on the louder part of each syllable.
  for (let f = 0; f < loud.length; f += 2) {
    const near = loud.slice(Math.max(0, f - 5), f + 7), mean = near.reduce((a, b) => a + b, 0) / near.length, v = Math.max(loud[f], loud[f + 1] ?? 0);
    const open = v > 0.14 && v > mean * 0.95 && !(mouth[f - 1] && mouth[f - 3] && mouth[f - 5]);
    mouth.push(open, open);
  }
  return { mouth, loud: loud.map((v) => Math.round(v * 100) / 100) };
}
/** Gives each caption word its time from what was heard. Words heard differently share the time between their neighbours. */
function timed(want, got) {
  const norm = (w) => w.toLowerCase().replace(/[^a-z0-9$]/g, ""), A = want.map(norm), B = got.map((g) => norm(g.w));
  const L = Array.from({ length: A.length + 1 }, () => new Array(B.length + 1).fill(0));
  for (let i = A.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const at = new Array(A.length);
  for (let i = 0, j = 0; i < A.length && j < B.length; ) A[i] === B[j] ? (at[i++] = j++) : L[i + 1][j] >= L[i][j + 1] ? i++ : j++;
  const found = at.filter((x) => x !== undefined).length;
  if (found < A.length * 0.75) throw new Error(`only ${found} of ${A.length} caption words were heard in the take: is it the right one?`);
  const out = [];
  for (let i = 0; i < A.length; ) {
    if (at[i] !== undefined) { out.push({ ...got[at[i]], w: want[i++] }); continue; }
    let n = i;
    while (n < A.length && at[n] === undefined) n++;
    const from = i ? at[i - 1] + 1 : 0, to = n < A.length ? at[n] : got.length;
    const s = from < to ? got[from].s : (out.at(-1)?.e ?? 0), e = Math.max(s, from < to ? got[to - 1].e : (got[to]?.s ?? s));
    for (let k = i; k < n; k++) out.push({ w: want[k], s: s + ((e - s) * (k - i)) / (n - i), e: s + ((e - s) * (k - i + 1)) / (n - i) });
    i = n;
  }
  return out;
}
function run(cmd, args) { return new Promise((ok, fail) => spawn(cmd, args, { stdio: "inherit" }).on("exit", (c) => (c ? fail(new Error(`${cmd} exited ${c}`)) : ok()))); }
/** A bouncy beat with a whoosh at each cut and a thump at each hit, made here so no one else's music is in it. */
function soundtrack({ duration, cuts, hits }) {
  const R = 44100, n = Math.round(duration * R), x = new Float32Array(n), beat = 60 / 118;
  const add = (t0, len, f) => { for (let i = 0, s = Math.round(t0 * R); i < len * R && s + i < n; i++) if (s + i >= 0) x[s + i] += f(i / R); };
  const note = (t0, hz, len, v) => add(t0, len, (t) => Math.sin(2 * Math.PI * hz * t) * v * Math.exp((-5 * t) / len) * Math.min(1, t * 300));
  const chords = [[261.6, 329.6, 392], [220, 261.6, 329.6], [174.6, 220, 261.6], [196, 246.9, 293.7]];
  for (let b = 0; b * beat < duration; b++) {
    const c = chords[Math.floor(b / 4) % 4];
    add(b * beat, 0.2, (t) => Math.sin(2 * Math.PI * (52 * t + 3.2 * (1 - Math.exp(-t * 32)))) * 0.4 * Math.exp(-t * 18));
    if (b % 2) add(b * beat, 0.09, (t) => (Math.random() * 2 - 1) * 0.13 * Math.exp(-t * 45));
    note(b * beat, c[b % 3] * 2, 0.35, 0.1);
    note((b + 0.5) * beat, c[(b + 2) % 3] * 2, 0.3, 0.09);
  }
  for (const c of cuts) add(c - 0.12, 0.24, (t) => (Math.random() * 2 - 1) * 0.35 * Math.sin((Math.PI * t) / 0.24) ** 2);
  for (const h of hits) add(h, 0.4, (t) => Math.sin(2 * Math.PI * (45 * t + 5 * (1 - Math.exp(-t * 22)))) * 0.95 * Math.exp(-t * 11));
  const buf = Buffer.alloc(44 + n * 2);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write("WAVEfmt ", 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(R, 24); buf.writeUInt32LE(R * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write("data", 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.tanh(x[i]) * Math.min(1, (n - i) / (R * 0.5)) * 32000), 44 + i * 2);
  return buf;
}
