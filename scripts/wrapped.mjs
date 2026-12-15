// Snapshots "Reddit Hiring Wrapped" for one year into src/lib/wrapped-<year>.json, which /wrapped/<year>, its share
// cards and its images all read. The file is committed, so the page is static and its figures stay put. It holds
// counts only: no post text, titles or usernames.
//
//   npm run wrapped                       # this year
//   npm run wrapped -- --year 2026
//   npm run wrapped -- --no-reports       # don't ask the accounts database about readers' job reports
//
// Sources, as for /stats (src/lib/stats.ts):
// - the pipeline's posts.json (POSTS_FILE, default ../only-hiring-pipeline/posts.json): every post it has graded,
//   hiring or not, including the ones since deleted from Reddit. Only it can say what share of posts were hiring.
// - the accounts database (DATABASE_URL, from the environment or .env.local): readers' one-tap job reports.
//
// Counting follows the pipeline's site_stats.py: reposts and crossposts (duplicate_of) count once, and posts set aside
// as clearly not hiring (prefiltered) count as read but not hiring. Thresholds match src/lib/site.ts.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { neon } from "@neondatabase/serverless";

const ROOT = join(import.meta.dirname, "..");
const argv = process.argv.slice(2);
const arg = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined);
const YEAR = Number(arg("--year") ?? new Date().getUTCFullYear());
const POSTS_FILE = process.env.POSTS_FILE || join(homedir(), "Desktop/programming/only-hiring-pipeline/posts.json");
const OUT = join(ROOT, `src/lib/wrapped-${YEAR}.json`);

// Kept in step by hand with src/lib/site.ts, src/lib/stats.ts and src/lib/labels.ts, as in monthly-report.mjs.
const SCAM_CLEAN = 0.2;
const SCAM_WARN = 0.4;
const SCAM_HIDE = 0.6;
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
/** Fewer hiring posts than this and a subreddit stays out of the rankings: a few posts make any rate look extreme. */
const MIN_SUB_HIRING = 40;
/** Fewer than this and a median says nothing. */
const MIN_PAY_SAMPLE = 20;
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// The usual scripts behind a hiring post that got a scam warning, matched on the grader's red flags (free text).
// A post can follow more than one. Ordered as the page explains them; the page sorts by count.
const SCRIPTS = [
  {
    key: "faceless",
    label: "The faceless recruiter",
    text: "No company named, few details, and \"DM me\" or WhatsApp to learn more",
    rx: /no (company|employer|business|named)|not (named|disclosed|provided|substantiated)|unnamed|undisclosed|identity|anonymous|unverified|\bdm\b|direct message|private (message|chat|contact)|whatsapp|telegram|withheld|until (contacted|interview|private|after)|vague (contact|employer)|generic gmail/i,
  },
  {
    key: "vague",
    label: "The job with no job in it",
    text: "Vague about the actual work: no duties, deliverables or scope",
    rx: /vague|no (details|concrete|specific|role|task|clear|described)|few details|unclear|image-only|unfilled|placeholder|missing job description|unspecified/i,
  },
  {
    key: "free_work",
    label: "The free test that's real work",
    text: "Unpaid samples, trials, contests or \"test projects\" before any pay",
    rx: /unpaid|free (labor|labour|work|writing)|sample|prototype|spec-work|contest|challenge|prize|test (project|task)|trial|before (hiring|approval|payment|pay|any)|qc approval|equity|co-founder/i,
  },
  {
    key: "low_pay",
    label: "Pay far below the work",
    text: "A budget that doesn't cover the hours or the skills asked for",
    rx: /low (pay|budget|per|fixed|hourly|effective|compensation|monthly|one-time|flat)|pay (seems|is) (very )?(low|less|off)|less than|budget (very|is) low|extremely low/i,
  },
  {
    key: "too_good",
    label: "Too good to be true",
    text: "High pay for easy work that needs no experience",
    rx: /(very|unusually|extremely) high|unrealistic|too good|easy (pay|money)|no-experience|no experience|7 figures|seems unusually/i,
  },
  {
    key: "accounts",
    label: "Rent us your account or ID",
    text: "Asks for your accounts, logins, ID documents or bank details",
    rx: /\baccounts?\b|credential|login|kyc|photo id|utility bill|bank (statement|details)|issuing bank|authentication code|karma|nominee director|personal details|screenshot of inbox|gmail inbox/i,
  },
  {
    key: "money",
    label: "Move money for us",
    text: "Handling payments, crypto, forex or transfers on their behalf",
    rx: /payment processing|handling payments|transactions|western union|forex|deposit|crypto|usdt|bank transfer|logistics channels/i,
  },
  {
    key: "commission",
    label: "Commission only",
    text: "No base pay: you earn only if you sell or recruit",
    rx: /commission|revenue.?shar|recruitment-based|sales target|subscriber conversions/i,
  },
];

function fail(message) {
  console.error(message);
  process.exit(1);
}

function databaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  try {
    return readFileSync(join(ROOT, ".env.local"), "utf8").match(/^DATABASE_URL=["']?([^"'\n]+)/m)?.[1];
  } catch {
    return undefined;
  }
}

const tally = (keys) => {
  const counts = new Map();
  for (const key of keys) if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([label, n]) => ({ label, n }));
};
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const midpoint = (e) => {
  const lo = e.pay_min ?? e.pay_max;
  const hi = e.pay_max ?? e.pay_min;
  return lo == null || hi == null ? null : (Number(lo) + Number(hi)) / 2;
};

if (!existsSync(POSTS_FILE)) fail(`${POSTS_FILE} isn't there. Set POSTS_FILE to the pipeline's posts.json.`);
const all = JSON.parse(readFileSync(POSTS_FILE, "utf8"));
if (!Array.isArray(all)) fail(`${POSTS_FILE} isn't a list of posts.`);

const isGraded = (p) => p.enrichment && typeof p.enrichment === "object" && p.enrichment.post_type;
const posts = all.filter(
  (p) => p.subreddit && !p.duplicate_of && (isGraded(p) || p.prefiltered) && p.published?.startsWith(String(YEAR)),
);
if (posts.length < 500) fail(`Only ${posts.length} posts from ${YEAR} in ${POSTS_FILE}, too few for Wrapped.`);

const published = posts.map((p) => p.published).sort();
const hiring = posts.filter((p) => isGraded(p) && p.enrichment.is_job_post);
const notHiring = posts.filter((p) => !(isGraded(p) && p.enrichment.is_job_post));
const typeOf = (p) => (isGraded(p) ? p.enrichment.post_type : "prefiltered");
const postTypes = tally(notHiring.map(typeOf));

const score = (p) => p.enrichment.scam_score ?? 0;
const warned = hiring.filter((p) => score(p) >= SCAM_WARN);
const likely = hiring.filter((p) => score(p) >= SCAM_HIDE);
const clean = hiring.filter((p) => score(p) <= SCAM_CLEAN);
const removedByReddit = hiring.filter((p) => p.deleted?.reason === "reddit");
const removedWarned = removedByReddit.filter((p) => score(p) >= SCAM_WARN);

// Scam scripts: of the warned posts, how many follow each one.
const flagsOf = (p) => (p.enrichment.red_flags ?? []).join(" | ");
const scripts = SCRIPTS.map(({ key, label, text, rx }) => ({ key, label, text, n: warned.filter((p) => rx.test(flagsOf(p))).length }))
  .sort((a, b) => b.n - a.n);
const unmatched = warned.filter((p) => !SCRIPTS.some(({ rx }) => rx.test(flagsOf(p)))).length;

// Remote work. Posts graded before the grader recorded remote_scope can't say whether they're open worldwide, so the
// shares are out of the posts that were graded with it.
const scoped = hiring.filter((p) => "remote_scope" in p.enrichment);
const remote = scoped.filter((p) => p.enrichment.work_mode === "remote");
const worldwide = remote.filter((p) => p.enrichment.remote_scope === "worldwide");
const restricted = remote.filter((p) => p.enrichment.remote_scope === "restricted");
const regions = tally(restricted.flatMap((p) => [...new Set(p.enrichment.remote_regions ?? [])]));

const roles = tally(hiring.map((p) => ROLE_LABELS[p.enrichment.role_category]));

// Skills: grouped case-insensitively under their most common spelling, languages left out (as /stats does).
const languageNames = new Set(hiring.flatMap((p) => (p.enrichment.language_requirements ?? []).map((l) => String(l.language ?? l).toLowerCase())));
const skillGroups = new Map();
for (const p of hiring) {
  const seen = new Set();
  for (const skill of p.enrichment.skills ?? []) {
    const key = String(skill).toLowerCase().trim();
    if (!key || languageNames.has(key) || seen.has(key)) continue;
    seen.add(key);
    const group = skillGroups.get(key) ?? { n: 0, spellings: new Map() };
    group.n += 1;
    group.spellings.set(skill, (group.spellings.get(skill) ?? 0) + 1);
    skillGroups.set(key, group);
  }
}
const skills = [...skillGroups.values()]
  .map(({ n, spellings }) => ({ label: [...spellings].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0], n }))
  .sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));

// Pay, in US dollars, at each stated range's midpoint.
const payStated = hiring.filter((p) => midpoint(p.enrichment) != null);
const usd = (type) => payStated.filter((p) => p.enrichment.pay_currency === "USD" && p.enrichment.pay_type === type).map((p) => midpoint(p.enrichment));
const payMedian = (type) => {
  const values = usd(type);
  return values.length >= MIN_PAY_SAMPLE ? { n: values.length, value: Math.round(median(values) * 100) / 100 } : null;
};

// Hiring posts by weekday (UTC), as an average per day: from the day regular collection started to the day before the
// newest post (a whole day), since the window doesn't hold the same number of each weekday.
const firstDay = Date.parse(`${published.map((d) => d.slice(0, 7)).find((m, _, months) => months.filter((x) => x === m).length >= 100)}-01T00:00:00Z`);
const lastDay = Date.parse(`${published.at(-1).slice(0, 10)}T00:00:00Z`);
const dayCounts = WEEKDAYS.map((label) => ({ label, n: 0, days: 0, perDay: 0 }));
for (let t = firstDay; t < lastDay; t += 86_400_000) dayCounts[new Date(t).getUTCDay()].days += 1;
for (const p of hiring) {
  const t = Date.parse(p.published);
  if (t >= firstDay && t < lastDay) dayCounts[new Date(t).getUTCDay()].n += 1;
}
for (const d of dayCounts) d.perDay = d.days ? Math.round((d.n / d.days) * 10) / 10 : 0;

// Per subreddit.
const bySub = new Map();
for (const p of posts) {
  const s = bySub.get(p.subreddit) ?? { name: p.subreddit, read: 0, hiring: 0, warned: 0, likely: 0, hourly: [], fixed: [] };
  bySub.set(p.subreddit, s);
  s.read += 1;
  if (!(isGraded(p) && p.enrichment.is_job_post)) continue;
  s.hiring += 1;
  s.warned += score(p) >= SCAM_WARN;
  s.likely += score(p) >= SCAM_HIDE;
  const pay = midpoint(p.enrichment);
  if (pay != null && p.enrichment.pay_currency === "USD") {
    if (p.enrichment.pay_type === "hourly") s.hourly.push(pay);
    if (p.enrichment.pay_type === "fixed_project") s.fixed.push(pay);
  }
}
const subreddits = [...bySub.values()]
  .map((s) => ({
    name: s.name,
    read: s.read,
    hiring: s.hiring,
    warned: s.warned,
    likely: s.likely,
    hourly: s.hourly.length >= MIN_PAY_SAMPLE ? { n: s.hourly.length, median: median(s.hourly) } : null,
    fixed: s.fixed.length >= MIN_PAY_SAMPLE ? { n: s.fixed.length, median: median(s.fixed) } : null,
  }))
  .sort((a, b) => b.hiring - a.hiring || a.name.localeCompare(b.name));

// Readers' one-tap reports on this year's hiring posts.
let reports = null;
if (!argv.includes("--no-reports")) {
  const url = databaseUrl();
  if (!url) console.warn("No DATABASE_URL, so readers' job reports are left out.");
  else {
    try {
      const sql = neon(url);
      const ids = hiring.map((p) => p.id);
      const [row] = await sql.query(
        `SELECT count(DISTINCT job_id)::int AS jobs,
                count(*)::int AS total,
                count(*) FILTER (WHERE reason = 'scam')::int AS scam,
                count(*) FILTER (WHERE reason = 'filled')::int AS filled,
                count(*) FILTER (WHERE reason = 'not_hiring')::int AS not_hiring,
                count(DISTINCT job_id) FILTER (WHERE reason = 'scam')::int AS scam_jobs
           FROM job_report WHERE job_id = ANY($1::text[])`,
        [ids],
      );
      reports = row;
    } catch (error) {
      console.warn(`Couldn't read the job reports, so they're left out: ${error.message.split("\n")[0]}`);
    }
  }
}

const wrapped = {
  year: YEAR,
  generatedAt: new Date().toISOString(),
  /** The oldest and newest post counted. A handful of posts are older than the day collection started. */
  firstPost: published[0],
  lastPost: published.at(-1),
  /** When regular collection started: the first month with 100 or more posts. */
  collectingSince: tally(published.map((d) => d.slice(0, 7))).sort((a, b) => a.label.localeCompare(b.label)).find((m) => m.n >= 100)?.label ?? null,
  thresholds: { clean: SCAM_CLEAN, warn: SCAM_WARN, hide: SCAM_HIDE, minSubHiring: MIN_SUB_HIRING, minPaySample: MIN_PAY_SAMPLE },
  read: posts.length,
  subredditCount: bySub.size,
  hiring: hiring.length,
  postTypes,
  scam: {
    clean: clean.length,
    warned: warned.length,
    likely: likely.length,
    removedByReddit: removedByReddit.length,
    removedWarned: removedWarned.length,
    scripts,
    unmatched,
  },
  remote: { graded: scoped.length, remote: remote.length, worldwide: worldwide.length, restricted: restricted.length, regions: regions.slice(0, 10) },
  roles: roles.slice(0, 10),
  skills: skills.slice(0, 12),
  pay: {
    stated: payStated.length,
    hourly: payMedian("hourly"),
    fixed: payMedian("fixed_project"),
    monthly: payMedian("monthly"),
  },
  weekdays: dayCounts,
  tests: (() => {
    const asked = hiring.filter((p) => "test_task" in p.enrichment);
    const withTest = asked.filter((p) => p.enrichment.test_task);
    return { graded: asked.length, withTest: withTest.length, kinds: tally(withTest.map((p) => p.enrichment.test_task)) };
  })(),
  subreddits,
  reports,
};

writeFileSync(OUT, `${JSON.stringify(wrapped, null, 2)}\n`);
console.log(`Wrapped ${YEAR}: ${wrapped.read} posts read from ${wrapped.subredditCount} subreddits, ${wrapped.hiring} hiring.`);
console.log(`Scam warnings: ${warned.length}; top script: ${scripts[0].label} (${scripts[0].n}); unmatched ${unmatched}.`);
console.log(`Remote: ${remote.length} of ${scoped.length}, worldwide ${worldwide.length}.`);
console.log(`Reports: ${JSON.stringify(reports)}`);
console.log(`Wrote ${OUT}. Commit it and deploy to publish /wrapped/${YEAR}.`);
