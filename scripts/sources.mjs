// Prints which channels send visitors and signups, from the accounts database's traffic_source table (db/schema.sql):
// visits that arrived through a tagged link (?utm_source=…, src/lib/utm.ts) and the accounts, newsletter signups and
// country channel votes that followed in the same browser session. Days are UTC. Read-only.
//
//   npm run sources                        # the last 30 days, per source and medium
//   npm run sources -- --days 7
//   npm run sources -- --campaigns         # one row per campaign too (which post, email or launch)
//   npm run sources -- --daily             # day by day, per source
//   npm run sources -- --json
//
// Untagged traffic (search, direct, links nobody tagged) isn't here; Google Analytics has it, under Reports,
// Acquisition, Traffic acquisition. `npm run activity` prints the same per-source totals above its users.
// The tags per channel are in marketing/utm-conventions.md. Reads DATABASE_URL from the environment or .env.local.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { neon } from "@neondatabase/serverless";

const ROOT = join(import.meta.dirname, "..");

export function databaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  try {
    const env = readFileSync(join(ROOT, ".env.local"), "utf8");
    return env.match(/^DATABASE_URL=["']?([^"'\n]+)/m)?.[1];
  } catch {
    return undefined;
  }
}

const COLUMNS = ["visits", "accounts", "newsletter", "channel votes"];

/** Totals per source and medium (and campaign, with campaigns) over the last `days` UTC days, most visits first. */
export async function sourceTotals(sql, { days = 30, campaigns = false } = {}) {
  const group = campaigns ? "source, medium, campaign" : "source, medium";
  return sql.query(
    `SELECT ${group},
            sum(visits)::int AS visits, sum(accounts)::int AS accounts,
            sum(newsletter_signups)::int AS newsletter, sum(channel_signups)::int AS channel
       FROM traffic_source
      WHERE day > (now() AT TIME ZONE 'UTC')::date - $1::int
      GROUP BY ${group}
      ORDER BY visits DESC, sum(accounts + newsletter_signups + channel_signups) DESC, ${group}`,
    [days],
  );
}

const label = (r) => [r.source, r.medium || "(no medium)", r.campaign].filter((x) => x !== undefined && x !== "").join(" / ");

/** The totals as a table, with a total row. */
export function formatTotals(rows, days) {
  if (rows.length === 0) return `No tagged visits in the last ${days} days.`;
  const width = Math.max(24, ...rows.map((r) => label(r).length + 2));
  const line = (name, cells) => `  ${name.padEnd(width)}${cells.map((c, i) => String(c).padStart(COLUMNS[i].length + 3)).join("")}`;
  const sum = (key) => rows.reduce((t, r) => t + r[key], 0);
  return [
    `Tagged visits and the signups that followed, last ${days} days (UTC):`,
    line("source / medium", COLUMNS),
    ...rows.map((r) => line(label(r), [r.visits, r.accounts, r.newsletter, r.channel])),
    line("total", [sum("visits"), sum("accounts"), sum("newsletter"), sum("channel")]),
  ].join("\n");
}

async function main() {
  const arg = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined);
  const days = Math.max(1, Number.parseInt(arg("--days") ?? "30", 10) || 30);
  const url = databaseUrl();
  if (!url) {
    console.error("Set DATABASE_URL, or put it in .env.local.");
    process.exit(1);
  }
  const sql = neon(url);

  if (process.argv.includes("--daily")) {
    const rows = await sql.query(
      `SELECT to_char(day, 'YYYY-MM-DD') AS day, source, sum(visits)::int AS visits, sum(accounts)::int AS accounts,
              sum(newsletter_signups)::int AS newsletter, sum(channel_signups)::int AS channel
         FROM traffic_source WHERE day > (now() AT TIME ZONE 'UTC')::date - $1::int
        GROUP BY day, source ORDER BY day DESC, visits DESC`,
      [days],
    );
    if (process.argv.includes("--json")) return console.log(JSON.stringify(rows, null, 2));
    if (rows.length === 0) return console.log(`No tagged visits in the last ${days} days.`);
    console.log(`  ${"day".padEnd(12)}${"source".padEnd(20)}${COLUMNS.map((c) => c.padStart(c.length + 3)).join("")}`);
    for (const r of rows) {
      console.log(`  ${r.day.padEnd(12)}${r.source.padEnd(20)}${[r.visits, r.accounts, r.newsletter, r.channel].map((c, i) => String(c).padStart(COLUMNS[i].length + 3)).join("")}`);
    }
    return;
  }

  const rows = await sourceTotals(sql, { days, campaigns: process.argv.includes("--campaigns") });
  if (process.argv.includes("--json")) return console.log(JSON.stringify(rows, null, 2));
  console.log(formatTotals(rows, days));
  console.log("\nUntagged traffic (search, direct) is in Google Analytics: Reports, Acquisition, Traffic acquisition.");
}

if (import.meta.main) await main();
