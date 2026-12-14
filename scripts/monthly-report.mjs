// Writes one month's Reddit hiring report into src/lib/monthly-reports.json, which the /stats/YYYY-MM page and its
// chart, `npm run newsletter -- --monthly` and the Worker's monthly social post all read. The file is committed: it
// holds counts and sentences only (no titles or usernames), and a month's figures stay put even as deleted posts
// later leave data/jobs.json.
//
//   npm run monthly-report                      # the latest complete month in data/jobs.json
//   npm run monthly-report -- --month 2026-11
//   npm run monthly-report -- --announce        # also let the Worker's cron post it to Telegram and Bluesky
//
// Then commit the file and deploy. Options: --no-reports (don't ask the database about job reports).

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const OUT = join(ROOT, "src/lib/monthly-reports.json");
const argv = process.argv.slice(2);
const arg = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined);

// Kept in step by hand with SCAM_WARN_THRESHOLD (src/lib/site.ts) and ROLE_LABELS (src/lib/labels.ts).
const SCAM_WARN_THRESHOLD = 0.4;
const ROLE_LABELS = {
  software_engineering: "Software engineering",
  web_development: "Web development",
  mobile_development: "Mobile development",
  data_ml_ai: "Data, ML & AI",
  devops_it: "DevOps & IT",
  qa_testing: "QA & testing",
  game_development: "Game development",
  design: "Design",
  art_illustration: "Art & illustration",
  video_animation: "Video & animation",
  audio_music_voice: "Audio, music & voice",
  writing_content: "Writing & content",
  marketing_seo: "Marketing & SEO",
  sales_business_development: "Sales & business development",
  virtual_assistant_admin: "Virtual assistant & admin",
  customer_support: "Customer support",
  finance_accounting: "Finance & accounting",
  education_tutoring: "Education & tutoring",
};
/** Fewer than this and a median or a share of reports says nothing. */
const MIN_SAMPLE = 20;
const MIN_REPORTED = 10;
const DAY_MS = 86_400_000;

function fail(message) {
  console.error(message);
  process.exit(1);
}
const read = (file) => JSON.parse(readFileSync(join(ROOT, file), "utf8"));
const num = (n) => n.toLocaleString("en-GB");
const pct = (part, whole) => (part <= 0 ? "0%" : (part / whole) * 100 < 1 ? "<1%" : `${Math.round((part / whole) * 100)}%`);
const dollars = (n) => `$${n.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;

const data = read("data/jobs.json");
const synced = Date.parse(data.synced_at);
if (!Number.isFinite(synced)) fail("data/jobs.json has no synced_at.");

const previous = new Date(synced);
previous.setUTCDate(0);
const month = arg("--month") ?? previous.toISOString().slice(0, 7);
if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) fail("--month must look like 2026-11.");
const start = Date.parse(`${month}-01T00:00:00Z`);
const end = Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 1);
if (end > synced) fail(`${month} isn't over yet in data/jobs.json.`);

const jobs = data.jobs.filter((j) => j.posted_at?.startsWith(month));
if (jobs.length < MIN_SAMPLE) fail(`Only ${jobs.length} jobs from ${month}, too few for a report.`);

const monthName = new Date(start).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" });
const total = jobs.length;
const count = (test) => jobs.filter(test).length;

const withPay = count((j) => j.pay_min != null || j.pay_max != null);
const remote = count((j) => j.work_mode === "remote");
const worldwide = count((j) => j.work_mode === "remote" && j.remote_scope === "worldwide");
const warned = count((j) => (j.scam_score ?? 0) >= SCAM_WARN_THRESHOLD);

const tally = (keys) => {
  const counts = new Map();
  for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
};
const roles = tally(jobs.map((j) => j.role_category).filter((r) => ROLE_LABELS[r])).map(([key, n]) => ({ label: ROLE_LABELS[key], n }));

/** The median US-dollar pay of one pay type (the midpoint of each stated range), or null with too few jobs. */
function median(type) {
  const values = jobs
    .filter((j) => j.pay_type === type && j.pay_currency === "USD" && (j.pay_min != null || j.pay_max != null))
    .map((j) => ((j.pay_min ?? j.pay_max) + (j.pay_max ?? j.pay_min)) / 2)
    .sort((a, b) => a - b);
  if (values.length < MIN_SAMPLE) return null;
  const mid = values.length >> 1;
  return { n: values.length, value: values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2 };
}

const facts = [`${num(total)} hiring posts from ${monthName} are in the count, from ${new Set(jobs.map((j) => j.subreddit)).size} subreddits.`];
if (remote) {
  facts.push(`${num(remote)} of them (${pct(remote, total)}) were remote, but only ${num(worldwide)} said anyone, anywhere can apply.`);
}
if (roles.length > 1) {
  facts.push(
    `${roles[0].label} was asked for most, with ${num(roles[0].n)} posts, ahead of ${roles[1].label.toLowerCase()} with ${num(roles[1].n)}.`,
  );
}
const hourly = median("hourly");
const fixed = median("fixed_project");
if (hourly && fixed) {
  facts.push(
    `Where pay was in US dollars, the median was ${dollars(hourly.value)} an hour (${num(hourly.n)} posts) and ${dollars(fixed.value)} for a fixed-price project (${num(fixed.n)} posts).`,
  );
}
facts.push(`${num(warned)} posts (${pct(warned, total)}) got a scam warning or were hidden as likely scams.`);

// What visitors reported about this month's jobs ("Already filled" and so on), when there's enough to mention.
if (!argv.includes("--no-reports")) {
  try {
    const days = String(Math.ceil((Date.now() - start) / DAY_MS));
    const out = execFileSync(process.execPath, [join(ROOT, "scripts/reports.mjs"), "--json", "--days", days], { encoding: "utf8" });
    const ids = new Set(jobs.map((j) => j.id));
    const reported = JSON.parse(out).filter((r) => ids.has(r.job_id)).length;
    if (reported >= MIN_REPORTED) facts.push(`Readers reported ${num(reported)} of those posts as filled, not really hiring or a scam.`);
    else console.log(`${reported} jobs from ${month} have reader reports, too few to mention.`);
  } catch (error) {
    console.warn(`Couldn't read the job reports, so they're left out: ${error.message.split("\n")[0]}`);
  }
}

const subs = read("data/subreddit-stats.json").subreddits;
const sum = (key) => subs.reduce((total, s) => total + (s[key] ?? 0), 0);

const reports = existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")) : [];
const old = reports.find((r) => r.month === month);
const report = {
  month,
  title: `${monthName} ${month.slice(0, 4)}`,
  generatedAt: new Date(synced).toISOString(),
  /** The Worker's cron posts the report to Telegram and Bluesky only when this is true. */
  announce: argv.includes("--announce") || (old?.announce ?? false),
  jobs: total,
  headline: { value: pct(total - withPay, total), text: `of ${monthName}'s hiring posts on Reddit didn't say what they pay` },
  facts,
  roles: roles.slice(0, 6),
  /** Every post graded so far, not only this month's: the pipeline keeps no monthly figures of these. */
  allTime: { read: sum("graded"), hiring: sum("hiring") },
};

writeFileSync(OUT, `${JSON.stringify([...reports.filter((r) => r.month !== month), report].sort((a, b) => b.month.localeCompare(a.month)), null, 2)}\n`);
console.log(`${report.title}: ${report.headline.value} ${report.headline.text}.`);
for (const fact of report.facts) console.log(`- ${fact}`);
console.log(`Wrote ${OUT}. Commit it and deploy to publish ${"/stats/"}${month}.`);
