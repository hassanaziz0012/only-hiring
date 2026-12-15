// Prints how signed-in users use the site, from the accounts database's user_activity table (db/schema.sql): for
// each user, when they last signed in and were last seen, and their sign-ins, visits, page views and active time
// today, over the last 7 days and over the last 30. Days are UTC. Read-only. Above them, the visits and signups per
// tagged channel (utm_source) over the last 30 days, from traffic_source (scripts/sources.mjs).
//
//   npm run activity                       # users seen in the last 30 days, most active first
//   npm run activity -- --all              # every user, including those not seen in 30 days
//   npm run activity -- --user someone@example.com   # one user, day by day for the last 30 days
//   npm run activity -- --json             # machine-readable
//
// Sign-ins are counted from 11 December 2026. Before that, "last sign-in" falls back to the newest session still
// in the database. Reads DATABASE_URL from the environment or .env.local.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { neon } from "@neondatabase/serverless";
import { formatTotals, sourceTotals } from "./sources.mjs";

const ROOT = join(import.meta.dirname, "..");
const arg = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined);
const USER = arg("--user");
const ALL = process.argv.includes("--all");
const JSON_OUT = process.argv.includes("--json");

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
const sql = neon(url);

const window = (days) => `day > (now() AT TIME ZONE 'UTC')::date - ${days}`;
const sums = (days, as) => `
  coalesce(sum(a.sign_ins) FILTER (WHERE ${window(days)}), 0)::int AS ${as}_sign_ins,
  coalesce(sum(a.visits) FILTER (WHERE ${window(days)}), 0)::int AS ${as}_visits,
  coalesce(sum(a.page_views) FILTER (WHERE ${window(days)}), 0)::int AS ${as}_page_views,
  coalesce(sum(a.active_seconds) FILTER (WHERE ${window(days)}), 0)::int AS ${as}_active_seconds,
  count(*) FILTER (WHERE ${window(days)} AND (a.visits > 0 OR a.sign_ins > 0 OR a.active_seconds > 0))::int AS ${as}_days`;

const users = await sql.query(
  `SELECT u.id, u.email, u.name, u."createdAt" AS created_at,
          greatest(max(a.last_sign_in_at), (SELECT max(s."createdAt") FROM session s WHERE s."userId" = u.id)) AS last_sign_in,
          max(a.last_seen_at) AS last_seen,
          ${sums(1, "today")},
          ${sums(7, "week")},
          ${sums(30, "month")},
          coalesce(max(a.sign_ins) FILTER (WHERE ${window(30)}), 0)::int AS month_max_sign_ins
     FROM "user" u
     LEFT JOIN user_activity a ON a.user_id = u.id
    WHERE ($1::text IS NULL OR lower(u.email) = lower($1))
    GROUP BY u.id
    ORDER BY month_active_seconds DESC, month_page_views DESC, last_seen DESC NULLS LAST, u."createdAt" DESC`,
  [USER ?? null],
);

const shown = USER || ALL ? users : users.filter((u) => u.month_days > 0 || u.month_sign_ins > 0);

let days = [];
if (USER && users[0]) {
  days = await sql.query(
    `SELECT to_char(day, 'YYYY-MM-DD') AS day, sign_ins, visits, page_views, active_seconds, last_sign_in_at, last_seen_at
       FROM user_activity WHERE user_id = $1 AND ${window(30)} ORDER BY day DESC`,
    [users[0].id],
  );
}

if (JSON_OUT) {
  console.log(JSON.stringify(USER ? { user: users[0] ?? null, days } : shown, null, 2));
  process.exit(0);
}

function duration(seconds) {
  if (!seconds) return "0m";
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  return h ? `${h}h ${m}m` : m ? `${m}m` : `${seconds}s`;
}

function when(value) {
  if (!value) return "never";
  const date = new Date(value);
  const ago = (Date.now() - date.getTime()) / 1000;
  const rel =
    ago < 60 ? "just now" : ago < 3600 ? `${Math.floor(ago / 60)}m ago` : ago < 86400 ? `${Math.floor(ago / 3600)}h ago` : `${Math.floor(ago / 86400)}d ago`;
  return `${date.toISOString().slice(0, 16).replace("T", " ")} UTC (${rel})`;
}

const row = (label, cells, width = 9) => `  ${label.padEnd(width)}${cells.map((c, i) => String(c).padStart(i === cells.length - 1 ? 10 : 9)).join("")}`;
const HEADER = row("", ["sign-ins", "visits", "pages", "active"]);

// Which channels sent visitors and signups (traffic_source; `npm run sources` for campaigns and days).
if (!USER) console.log(`${formatTotals(await sourceTotals(sql, { days: 30 }), 30)}\n  More: npm run sources -- --campaigns\n`);

if (USER && !users[0]) {
  console.log(`No user with the email ${USER}.`);
  process.exit(1);
}
if (shown.length === 0) {
  console.log("No signed-in activity in the last 30 days. (--all lists every user.)");
  process.exit(0);
}

const totals = shown.reduce(
  (t, u) => ({ today: t.today + (u.today_days > 0 ? 1 : 0), week: t.week + (u.week_days > 0 ? 1 : 0), month: t.month + (u.month_days > 0 ? 1 : 0) }),
  { today: 0, week: 0, month: 0 },
);
if (!USER) console.log(`Signed-in users active today: ${totals.today}, last 7 days: ${totals.week}, last 30 days: ${totals.month}. Days are UTC.\n`);

for (const u of shown) {
  const perDay = u.month_days ? (u.month_sign_ins / u.month_days).toFixed(1) : "0";
  console.log(`${u.email}${u.name ? ` (${u.name})` : ""}`);
  console.log(`  last sign-in ${when(u.last_sign_in)}`);
  console.log(`  last seen    ${when(u.last_seen)}`);
  console.log(HEADER);
  console.log(row("today", [u.today_sign_ins, u.today_visits, u.today_page_views, duration(u.today_active_seconds)]));
  console.log(row("7 days", [u.week_sign_ins, u.week_visits, u.week_page_views, duration(u.week_active_seconds)]));
  console.log(row("30 days", [u.month_sign_ins, u.month_visits, u.month_page_views, duration(u.month_active_seconds)]));
  console.log(`  active on ${u.month_days} of the last 30 days; sign-ins per active day ${perDay}, most in one day ${u.month_max_sign_ins}`);
  console.log("");
}

if (USER) {
  if (days.length === 0) console.log("No activity in the last 30 days.");
  else {
    console.log(row("day", ["sign-ins", "visits", "pages", "active"], 11));
    for (const d of days) console.log(row(d.day, [d.sign_ins, d.visits, d.page_views, duration(d.active_seconds)], 11));
  }
}
