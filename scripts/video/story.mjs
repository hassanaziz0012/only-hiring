// Draws one mascot video from a story file and a voice take. Usually run through mascot.mjs, which does the whole job.
//   node scripts/video/story.mjs take.wav take.words.json out-dir name story.json [--stills]
// words.json comes from align.py. The story file has one beat per phrase: say (spoken), cap (caption, if written differently),
// pose, scene (background colour, starts a new scene), show (pieces to add), hit (shake). "cover" is the last beat of the hook:
// the first scene's pieces up to that beat are all on screen from frame 0, which is also the cover. "label" (optional) is a
// small tag, such as "Made-up example", that stays on screen the whole time.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
const FPS = 30, RATE = 24000, GAP = 0.25, TAIL = 0.3, LEAD = 0.05, here = dirname(fileURLToPath(import.meta.url)), root = join(here, "../..");
const [wav, wordsPath, dir, name, storyPath] = process.argv.slice(2), stills = process.argv.includes("--stills");
const story = JSON.parse(await readFile(storyPath, "utf8"));
const frames = join(dir, `${name}-frames`);
await rm(frames, { recursive: true, force: true });
await mkdir(frames, { recursive: true });
let heard = JSON.parse(await readFile(wordsPath, "utf8")), voice = wav, end;
// Long pauses and the dead end of the take are cut before anything is timed, so captions, mouth and poses follow the cut audio.
// A preview's take is all silence, so it stays as it is.
if (!stills) ({ voice, heard, end } = await tighten(wav, heard, join(frames, "voice.wav")));
const sentences = story.beats.map((b) => (b.cap ?? b.say.replace(/<[^>]*>|\.\.\./g, " ")).trim().split(/\s+/));
const words = timed(sentences.flat(), heard);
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
let n = 0;
for (const [i, b] of story.beats.entries()) { b.s = words[n].s; n += sentences[i].length; }
const pics = {};
for (const f of await readdir(join(here, "mascot"))) if (f.endsWith(".webp")) pics[f.slice(0, -5)] = `data:image/webp;base64,${(await readFile(join(here, "mascot", f))).toString("base64")}`;
const voiceEnd = end ?? words.at(-1).e;
const data = { pics, ...lips(voice), caps, beats: story.beats, cover: story.cover ?? 0, label: story.label, voiceEnd, duration: voiceEnd + TAIL };
const font = await Promise.all(["400", "700"].map(async (w) => `@font-face{font-family:P;font-weight:${w};src:url(data:font/ttf;base64,${(await readFile(join(root, `src/app/fonts/PilcrowRounded-${w}.ttf`))).toString("base64")})}`));
const html = (await readFile(join(here, "story.html"), "utf8")).replace("/*FONT*/", () => font.join("")).replace("/*DATA*/0", () => JSON.stringify(data));
const browser = await chromium.launch({ channel: "chrome" });
const open = async () => { const p = await browser.newPage({ viewport: { width: 1080, height: 1920 } }); p.setDefaultTimeout(180000); await p.setContent(html); await p.waitForFunction("window.ready"); return p; };
const first = await open(), meta = await first.evaluate("window.meta");
const full = await first.evaluate("window.tooFull");
if (full.length) { await browser.close(); throw new Error(`too much on screen, cut or shorten: ${full.join(" / ")}`); }
const shot = async (p, t, path) => { await p.evaluate((x) => window.seek(x), t); await p.screenshot({ path, type: "jpeg", quality: 92 }); };
if (stills) {
  const ts = [...story.beats.map((b, i) => ((story.beats[i + 1]?.s ?? meta.duration) - 0.12)), meta.duration - 0.3];
  for (const [i, t] of ts.entries()) await shot(first, t, join(frames, `${String(i).padStart(2, "0")}.jpg`));
} else {
  const total = Math.round(meta.duration * FPS);
  let f = 0;
  const pages = [first, await open(), await open()];
  await Promise.all(pages.map(async (p) => { for (let i = f++; i < total; i = f++) await shot(p, i / FPS, join(frames, `${String(i).padStart(5, "0")}.jpg`)); }));
  await shot(first, 0, join(dir, `${name}-cover.jpg`));
  const beat = join(frames, "beat.wav");
  await writeFile(beat, soundtrack(meta));
  await run("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", join(frames, "%05d.jpg"), "-i", voice, "-i", beat, "-filter_complex", `[1]aresample=44100,loudnorm=I=-15,apad,asplit[v][sc];[2]volume=0.22[b];[b][sc]sidechaincompress=threshold=0.02:ratio=6:attack=10:release=250[d];[v][d]amix=inputs=2:normalize=0,alimiter=limit=0.9,atrim=0:${meta.duration}[a]`, "-map", "0:v", "-map", "[a]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-ar", "44100", "-movflags", "+faststart", join(dir, `${name}.mp4`)]);
  await rm(frames, { recursive: true, force: true });
}
await browser.close();
/** Cuts every pause down to GAP seconds, the start to LEAD and the end to TAIL, and moves the word times to match. */
async function tighten(path, got, out) {
  const pcm = execFileSync("ffmpeg", ["-loglevel", "error", "-i", path, "-ac", "1", "-ar", String(RATE), "-f", "s16le", "-"], { maxBuffer: 1e9 });
  const samples = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2), length = samples.length / RATE;
  const log = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", path, "-af", "silencedetect=n=-38dB:d=0.02", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1e8 }).stderr;
  const [starts, ends] = ["start", "end"].map((k) => [...log.matchAll(new RegExp(`silence_${k}: (-?[\\d.]+)`, "g"))].map((x) => +x[1]));
  const cuts = [];
  let end = length;
  starts.forEach((a, i) => {
    const b = ends[i] ?? length;
    if (b > length - 0.02) end = Math.max(0, a); // the silence the take ends on
    else if (a < 0.01) { if (b > LEAD) cuts.push([0, b - LEAD]); }
    else if (b - a > GAP) cuts.push([a + GAP / 2, b - GAP / 2]);
  });
  const move = (t) => cuts.reduce((x, [a, b]) => x - Math.max(0, Math.min(t, b) - a), Math.min(t, end));
  const kept = [];
  let from = 0;
  for (const [a, b] of [...cuts, [end, length]]) {
    const piece = samples.slice(Math.round(from * RATE), Math.round(a * RATE)), fade = Math.min(120, piece.length >> 1); // 5 ms, so a join doesn't click
    for (let i = 0; i < fade; i++) { piece[i] *= i / fade; piece[piece.length - 1 - i] *= i / fade; }
    kept.push(piece);
    from = b;
  }
  const joined = new Int16Array(kept.reduce((n, p) => n + p.length, 0));
  kept.reduce((at, p) => (joined.set(p, at), at + p.length), 0);
  await writeFile(out, wavFile(joined, RATE));
  return { voice: out, heard: got.map((w) => ({ ...w, s: move(w.s), e: move(w.e) })), end: move(end) };
}
function wavFile(samples, rate) {
  const head = Buffer.alloc(44), size = samples.length * 2;
  head.write("RIFF", 0); head.writeUInt32LE(36 + size, 4); head.write("WAVEfmt ", 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write("data", 36); head.writeUInt32LE(size, 40);
  return Buffer.concat([head, Buffer.from(samples.buffer, samples.byteOffset, size)]);
}
/** How loud the voice is in each frame (0 to 1), and whether her mouth is open, so it moves with the real audio. */
function lips(path) {
  const pcm = execFileSync("ffmpeg", ["-loglevel", "error", "-i", path, "-ac", "1", "-ar", "15360", "-f", "s16le", "-"], { maxBuffer: 1e9 }), step = 15360 / FPS;
  const rms = Array.from({ length: Math.floor(pcm.length / 2 / step) }, (_, f) => { let s = 0; for (let i = 0; i < step; i++) s += pcm.readInt16LE((f * step + i) * 2) ** 2; return Math.sqrt(s / step); });
  const top = [...rms].sort((a, b) => a - b)[Math.floor(rms.length * 0.95)] || 1, loud = rms.map((v) => Math.min(1, v / top)), mouth = [];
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
  for (let i = 0, j = 0; i < A.length && j < B.length; )
    if (A[i] === B[j]) at[i++] = j++;
    else if (L[i + 1][j] >= L[i][j + 1]) i++;
    else j++;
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
function run(cmd, args) { return new Promise((ok, fail) => spawn(cmd, args, { stdio: "inherit" }).on("error", fail).on("exit", (c, signal) => (c === 0 ? ok() : fail(new Error(`${cmd} ${signal ? `was killed by ${signal}` : `exited ${c}`}`))))); }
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
  const pcm = new Int16Array(n);
  for (let i = 0; i < n; i++) pcm[i] = Math.round(Math.tanh(x[i]) * Math.min(1, (n - i) / (R * 0.5)) * 32000);
  return wavFile(pcm, R);
}
