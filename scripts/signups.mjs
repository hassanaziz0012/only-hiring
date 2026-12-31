// Prints how many people who asked for the weekly email confirmed it, from the accounts database's newsletter_signup
// table (db/schema.sql), week by week, and what the 3-day reminder added. Days are UTC. Read-only.
//
//   npm run signups                # the last 12 weeks
//   npm run signups -- --weeks 4
//   npm run signups -- --json
//
// A row is one inbox, counted in the week it first signed up. Unsubscribes are in Resend.

import { neon } from "@neondatabase/serverless";
import { databaseUrl } from "./database-url.mjs";

const at = process.argv.indexOf("--weeks");
const weeks = at < 0 ? 12 : Number(process.argv[at + 1]);
if (!Number.isInteger(weeks) || weeks < 1) {
  console.error("--weeks must be a whole number above 0.");
  process.exit(1);
}
const url = databaseUrl();
if (!url) {
  console.error("Set DATABASE_URL, or put it in .env.local.");
  process.exit(1);
}

const rows = await neon(url).query(
  `SELECT to_char(date_trunc('week', signed_up_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS week,
          count(*)::int AS signups,
          count(confirmed_at)::int AS confirmed,
          count(reminded_at)::int AS reminded,
          count(*) FILTER (WHERE confirmed_at > reminded_at)::int AS after_reminder
     FROM newsletter_signup
    WHERE signed_up_at >= date_trunc('week', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' - make_interval(weeks => $1 - 1)
    GROUP BY 1 ORDER BY 1 DESC`,
  [weeks],
);

if (process.argv.includes("--json")) console.log(JSON.stringify(rows, null, 2));
else if (rows.length === 0) console.log("No signups in that time.");
else {
  const line = (cells) => `  ${String(cells[0]).padEnd(12)}${cells.slice(1).map((c) => String(c).padStart(16)).join("")}`;
  const row = (name, r) => line([name, r.signups, r.confirmed, `${Math.round((100 * r.confirmed) / r.signups)}%`, r.reminded, r.after_reminder]);
  const total = { signups: 0, confirmed: 0, reminded: 0, after_reminder: 0 };
  for (const r of rows) for (const key of Object.keys(total)) total[key] += r[key];
  console.log(line(["week of", "signed up", "confirmed", "rate", "reminded", "after reminder"]));
  for (const r of rows) console.log(row(r.week, r));
  console.log(row("total", total));
}
