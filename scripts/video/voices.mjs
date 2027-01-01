// Word timings for a script, and joining the mascot's take with the recruiter's take. Gemini can't put her designed voice and a
// second one in the same request, so each speaker is recorded on their own and the lines are cut together here.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

export const RATE = 24000;
export const THEM_VOICE = "Charon"; // one of Gemini's own voices, for the recruiter

export const caption = (b) => b.cap ?? b.say.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

/** Gives each caption word its time from what was heard. Words heard differently share the time between their neighbours. */
export function timed(want, got) {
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

export function wavFile(samples, rate) {
  const head = Buffer.alloc(44), size = samples.length * 2;
  head.write("RIFF", 0); head.writeUInt32LE(36 + size, 4); head.write("WAVEfmt ", 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write("data", 36); head.writeUInt32LE(size, 40);
  return Buffer.concat([head, Buffer.from(samples.buffer, samples.byteOffset, size)]);
}

/** A take as samples, with the time of every word in it. words.json sits next to the wav (align.py). */
function load(wav) {
  const pcm = execFileSync("ffmpeg", ["-loglevel", "error", "-i", wav, "-ac", "1", "-ar", String(RATE), "-f", "s16le", "-"], { maxBuffer: 1e9 });
  return { samples: new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2), words: JSON.parse(readFileSync(wav.replace(/\.wav$/, ".words.json"), "utf8")) };
}
const loudness = ({ samples, words }) => {
  let sum = 0, n = 0;
  for (const w of words) for (let i = Math.round(w.s * RATE); i < Math.min(samples.length, w.e * RATE); i++, n++) sum += samples[i] ** 2;
  return Math.sqrt(sum / (n || 1));
};

/**
 * Writes out.wav and out.words.json: the beats in order, each cut from its speaker's take. Beats with who "them" are the
 * recruiter's. Each take must hold only this story's lines.
 */
export function splice(beats, meWav, themWav, out) {
  const takes = { me: load(meWav), them: load(themWav) };
  const gain = loudness(takes.me) / (loudness(takes.them) || 1);
  for (const [who, take] of Object.entries(takes)) {
    const mine = beats.filter((b) => (b.who ?? "me") === who).map((b) => caption(b).split(/\s+/));
    const times = timed(mine.flat(), take.words);
    let n = 0;
    take.beats = mine.map((words) => times.slice(n, (n += words.length)));
  }
  // Beats in a row by one speaker stay in one piece, so nothing is cut in the middle of a breath.
  const runs = [], next = { me: 0, them: 0 };
  for (const b of beats) {
    const who = b.who ?? "me";
    if (runs.at(-1)?.who !== who) runs.push({ who, words: [] });
    runs.at(-1).words.push(...takes[who].beats[next[who]++]);
  }
  const pieces = [], words = [];
  let at = 0;
  for (const { who, words: run } of runs) {
    const { samples, words: heard } = takes[who];
    const before = Math.max(0, ...heard.filter((w) => w.e <= run[0].s + 0.01).map((w) => w.e)), after = Math.min(samples.length / RATE, ...heard.filter((w) => w.s >= run.at(-1).e - 0.01).map((w) => w.s));
    const from = Math.max(before, run[0].s - 0.08), to = Math.min(after, run.at(-1).e + 0.15);
    const piece = Int16Array.from(samples.slice(Math.round(from * RATE), Math.round(to * RATE)), (v) => (who === "them" ? Math.max(-32768, Math.min(32767, v * gain)) : v));
    for (let i = 0, fade = Math.min(120, piece.length >> 1); i < fade; i++) { piece[i] *= i / fade; piece[piece.length - 1 - i] *= i / fade; }
    words.push(...run.map((w) => ({ w: w.w, s: +(w.s - from + at).toFixed(3), e: +(w.e - from + at).toFixed(3) })));
    pieces.push(piece);
    at += piece.length / RATE;
  }
  const joined = new Int16Array(pieces.reduce((n, p) => n + p.length, 0));
  pieces.reduce((i, p) => (joined.set(p, i), i + p.length), 0);
  writeFileSync(out, wavFile(joined, RATE));
  writeFileSync(out.replace(/\.wav$/, ".words.json"), JSON.stringify(words));
}
