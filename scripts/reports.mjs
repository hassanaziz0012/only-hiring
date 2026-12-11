// Prints the one-tap job reports ("Already filled", "Not really hiring", "Looks like a scam") from the accounts
// database, most-reported jobs first, with each job's title from data/jobs.json. Read-only.
//
//   npm run reports              # the last 30 days
//   npm run reports -- --days 7
//   npm run reports -- --json    # machine-readable, e.g. for the pipeline
//
// Reads DATABASE_URL from the environment or .env.local.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { neon } from "@neondatabase/serverless";

const ROOT = join(import.meta.dirname, "..");
const arg = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined);
const DAYS = Number(arg("--days") ?? 30);
const JSON_OUT = process.argv.includes("--json");
const SITE = "https://onlyhiring.hassandev.me";

function databaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  try {
    const env = readFileSync(join(ROOT, ".env.local"), "utf8");
    return env.match(/^DATABASE_URL=["']?([^"'\n]+)/m)?.[1];
  } catch {
    return undefined;
  }
}

const url = databaseUrl();
if (!url) {
  console.error("Set DATABASE_URL, or put it in .env.local.");
  process.exit(1);
}
if (!Number.isFinite(DAYS) || DAYS <= 0) {
  console.error("--days must be a positive number.");
  process.exit(1);
}

const sql = neon(url);
const rows = await sql.query(
  `SELECT job_id,
          count(*) FILTER (WHERE reason = 'filled')::int AS filled,
          count(*) FILTER (WHERE reason = 'not_hiring')::int AS not_hiring,
          count(*) FILTER (WHERE reason = 'scam')::int AS scam,
          max(created_at) AS last_report
     FROM job_report
    WHERE created_at > now() - make_interval(days => $1)
    GROUP BY job_id
    ORDER BY count(*) DESC, max(created_at) DESC`,
  [DAYS],
);

let titles = new Map();
try {
  const { jobs } = JSON.parse(readFileSync(join(ROOT, "data/jobs.json"), "utf8"));
  titles = new Map(jobs.map((j) => [j.id, `${j.job_title} (r/${j.subreddit})`]));
} catch {}

const result = rows.map((r) => ({ ...r, title: titles.get(r.job_id) ?? null, url: `${SITE}/jobs/${r.job_id}` }));

if (JSON_OUT) {
  console.log(JSON.stringify(result, null, 2));
} else if (result.length === 0) {
  console.log(`No job reports in the last ${DAYS} days.`);
} else {
  const totals = result.reduce((t, r) => ({ filled: t.filled + r.filled, not_hiring: t.not_hiring + r.not_hiring, scam: t.scam + r.scam }), { filled: 0, not_hiring: 0, scam: 0 });
  console.log(`Job reports, last ${DAYS} days: ${result.length} jobs. Filled ${totals.filled}, not hiring ${totals.not_hiring}, scam ${totals.scam}.\n`);
  for (const r of result) {
    const counts = [r.filled && `filled ×${r.filled}`, r.not_hiring && `not hiring ×${r.not_hiring}`, r.scam && `scam ×${r.scam}`].filter(Boolean).join(", ");
    console.log(`${counts.padEnd(36)} ${r.title ?? "(no longer on the board)"}\n${"".padEnd(36)} ${r.url}`);
  }
}
