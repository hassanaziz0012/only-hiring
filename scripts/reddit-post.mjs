// Gets a Reddit post ready for .claude/skills/reddit-post: fills in today's job counts, tags the links, checks the
// title, and writes the JSON file the skill uploads into Reddit's submit page. It posts nothing.
//
//   npm run -s reddit-post -- <subreddit> <text file> [--max-title 80] [--campaign remote-jobs-kenya]
//
// The text file holds "TITLE: …" and then "BODY:" with the body below it (Markdown). It can use {open}, {remote},
// {worldwide}, {restricted} and {unstated}, which become today's counts from the live site.

import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { SCAM_HIDE_THRESHOLD } from "../src/lib/site.ts";
import { cleanUtmValue, withUtm } from "../src/lib/utm.ts";

const SITE = "https://onlyhiring.hassandev.me";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { "max-title": { type: "string", default: "300" }, campaign: { type: "string" } },
});
const [subArg, file] = positionals;
if (!subArg || !file) {
  console.error("Usage: npm run -s reddit-post -- <subreddit> <text file> [--max-title N] [--campaign name]");
  process.exit(2);
}
const sub = subArg.replace(/^\/?r\//, "").replace(/\/$/, "");

// Cleared first, so a run that fails can't leave an older post's text to be uploaded.
const dir = join(homedir(), ".cache", "onlyhiring");
const out = join(dir, "reddit-post.json");
mkdirSync(dir, { recursive: true });
rmSync(out, { force: true });

const match = readFileSync(file, "utf8").replace(/\r\n/g, "\n").match(/^TITLE:[ \t]*(.+)\n+BODY:[ \t]*\n([\s\S]+)$/m);
if (!match) {
  console.error(`${file} needs a "TITLE: …" line, then a "BODY:" line with the body below it.`);
  process.exit(1);
}

const page = await fetch(`${SITE}/api/jobs`, { signal: AbortSignal.timeout(30_000) });
if (!page.ok) throw new Error(`${SITE}/api/jobs answered ${page.status}`);
const { syncedAt, jobs } = await page.json();
// What the board and /remote count: not the jobs they hide (likely scams, adult work).
const open = jobs.filter((j) => !j.expired && !j.filled && !j.adult && (j.scam?.score ?? 0) < SCAM_HIDE_THRESHOLD);
const remote = open.filter((job) => job.workMode === "remote");
const worldwide = remote.filter((job) => job.remoteScope === "worldwide").length;
const restricted = remote.filter((job) => job.remoteScope === "restricted" || job.remoteRegions.length > 0).length;
const counts = {
  open: open.length,
  remote: remote.length,
  worldwide,
  restricted,
  unstated: remote.length - worldwide - restricted,
};

const problems = [];
const fill = (text) => text.replace(/\{(\w+)\}/g, (whole, key) => (key in counts ? String(counts[key]) : whole));
const title = fill(match[1].trim());
const suffix = `-${cleanUtmValue(sub)}`;
const links = [];
const body = fill(match[2].trim()).replace(/https:\/\/onlyhiring\.hassandev\.me[^\s)\]>"]*/g, (found) => {
  const link = found.replace(/[.,;:!?]+$/, "");
  let tagged = link;
  if (!link.includes("utm_") && values.campaign)
    tagged = withUtm(link, { source: "reddit", medium: "post", campaign: values.campaign });
  const tags = new URL(tagged).searchParams;
  if (tags.get("utm_source") !== "reddit" || tags.get("utm_medium") !== "post")
    problems.push(`link isn't tagged as a Reddit post (marketing/utm-conventions.md): ${tagged}`);
  else if (!tags.get("utm_campaign")?.endsWith(suffix))
    problems.push(`utm_campaign should end in "${suffix}", so this post is counted on its own: ${tagged}`);
  links.push(tagged);
  return tagged + found.slice(link.length);
});

const maxTitle = Number(values["max-title"]);
if (!Number.isInteger(maxTitle) || maxTitle < 1) problems.push("--max-title needs a whole number");
if (title.length > maxTitle) problems.push(`title is ${title.length} characters, the limit is ${maxTitle}`);
const left = `${title}\n${body}`.match(/\{\w+\}/g);
if (left) problems.push(`unknown placeholders: ${left.join(" ")}`);
if (syncedAt && Date.now() - Date.parse(syncedAt) > 48 * 3600_000) problems.push(`job data is old (synced ${syncedAt})`);

console.log(`Counts today (synced ${syncedAt}): ${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(", ")}`);
console.log(`Title (${title.length} characters): ${title}`);
console.log(`Body: ${body.length} characters\nLinks: ${links.join(" ") || "none"}\n---\n${body}\n---`);
if (problems.length) {
  console.error(`NOT READY:\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
writeFileSync(out, JSON.stringify({ sub, title, body }));
console.log(`READY: ${out}`);
