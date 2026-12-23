// Builds the weekly email from data/jobs.json and sends it as a Resend broadcast to the newsletter's segment, the
// list of subscribers that Resend keeps (nothing about subscribers is in our database). Signups and confirm links are
// in the Worker (worker/newsletter.ts); unsubscribing is Resend's own link and List-Unsubscribe headers.
//
//   npm run newsletter                              # a dry run: writes the email to .newsletter/ and sends nothing
//   npm run newsletter -- --to you@example.com      # sends one test copy to that address (Resend's emails API), no one else
//   npm run newsletter -- --send                    # creates the week's broadcast and sends it to the segment
//   npm run newsletter -- --setup                   # once: creates the segment in Resend and prints its ID
//   npm run newsletter -- --monthly                 # the monthly hiring report instead (also takes --to or --send)
//
// --monthly sends the newest report in src/lib/monthly-reports.json (--month 2026-11 for another), written by
// scripts/monthly-report.mjs. Its page must be live first, since the email shows its chart.
//
// Options: --days 7 (how far back "new" goes), --data <file> (instead of data/jobs.json), --out <dir> (where a dry
// run writes, .newsletter/ by default), --now <ISO time> (pretend it's then, to try it on older data), --force (with
// --send: send even though this week's broadcast went out already).
//
// The email has the new substantive jobs (the same rule as isSubstantive() in src/lib/jobs.ts: pay stated, a real
// description, no scam warning, not filled) posted in the last --days: remote jobs open worldwide first, then the
// best-paid of the rest, then counts by role and a link to /stats. Every job links to its page on the site.
//
// --send names the broadcast after the ISO week ("Only Hiring weekly 2026-W50") and first looks for one of that name
// already sent to the segment, so a rerun in the same week sends nothing (Resend's broadcasts take no idempotency
// key). Its unsubscribe link is Resend's {{{RESEND_UNSUBSCRIBE_URL}}}, and Resend adds the List-Unsubscribe and
// List-Unsubscribe-Post headers, so mail apps can show a one-click Unsubscribe; either marks the contact unsubscribed,
// and Resend leaves it out of later broadcasts. With no new jobs, nothing is sent.
//
// Reads RESEND_API_KEY, RESEND_NEWSLETTER_SEGMENT_ID and NEWSLETTER_FROM (default "Only Hiring
// <newsletter@hassandev.me>") from the environment or .env.local. A dry run needs none of them and calls no API.
// RESEND_API_URL points the script at another server (the tests' fake Resend).

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { isAdultText } from "../src/lib/adult.ts";
import { withUtm } from "../src/lib/utm.ts";

const ROOT = join(import.meta.dirname, "..");
const argv = process.argv.slice(2);
const arg = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined);

const SEND = argv.includes("--send");
const SETUP = argv.includes("--setup");
const FORCE = argv.includes("--force");
const MONTHLY = argv.includes("--monthly");
const TO = arg("--to");
const DAYS = Number(arg("--days") ?? 7);
const DATA = resolve(arg("--data") ?? join(ROOT, "data/jobs.json"));
const OUT = resolve(arg("--out") ?? join(ROOT, ".newsletter"));
const NOW = arg("--now") ? Date.parse(arg("--now")) : Date.now();

// The site's own values, kept in step by hand: SITE_NAME and PRODUCTION_URL in src/lib/site.ts, the paths in
// src/lib/newsletter.ts and src/lib/stats.ts, SCAM_WARN_THRESHOLD, and isSubstantive() in src/lib/jobs.ts.
const SITE_NAME = "Only Hiring";
const SITE = (process.env.SITE_URL || "https://onlyhiring.hassandev.me").replace(/\/$/, "");
const DEFAULT_FROM = `${SITE_NAME} <newsletter@hassandev.me>`;
const SCAM_WARN_THRESHOLD = 0.4;
const SUBSTANTIVE_BODY_WORDS = 50;
const THIN_WORDS = 50;

/** Jobs per section. The rest are a link away. */
const SECTION_CAP = 10;
/** The Resend segment's name, made by --setup. */
const SEGMENT_NAME = `${SITE_NAME} weekly jobs digest`;
/** Resend's placeholder for each contact's own unsubscribe link, in a broadcast. */
const RESEND_UNSUBSCRIBE = "{{{RESEND_UNSUBSCRIBE_URL}}}";
const DAY_MS = 86_400_000;

function fail(message) {
  console.error(message);
  process.exit(1);
}

if ([SEND, Boolean(TO), SETUP].filter(Boolean).length > 1) fail("Use one of --send, --to and --setup.");
if (FORCE && !SEND) fail("--force only goes with --send.");
if (arg("--month") && !MONTHLY) fail("--month only goes with --monthly.");
if (TO && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(TO)) fail("--to needs an email address.");
if (!Number.isFinite(DAYS) || DAYS <= 0) fail("--days must be a positive number.");
if (!Number.isFinite(NOW)) fail("--now must be a date, e.g. 2026-12-12T09:00:00Z.");

let dotEnv = null;
function env(name) {
  if (process.env[name]) return process.env[name];
  dotEnv ??= (() => {
    try {
      return readFileSync(join(ROOT, ".env.local"), "utf8");
    } catch {
      return "";
    }
  })();
  return dotEnv.match(new RegExp(`^${name}=["']?([^"'\\n]+)`, "m"))?.[1];
}

// ---------------------------------------------------------------------------------------------------------------
// The jobs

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
  other: "Other",
};
const EMPLOYMENT_LABELS = {
  full_time: "Full-time",
  part_time: "Part-time",
  contract: "Contract",
  freelance_project: "Freelance project",
  internship: "Internship",
};
const PAY_TYPE_LABELS = { commission_only: "Commission only", equity_or_revenue_share: "Equity / revenue share" };
const PAY_SUFFIX = {
  hourly: "/hr",
  daily: "/day",
  weekly: "/wk",
  monthly: "/mo",
  yearly: "/yr",
  fixed_project: " per project",
  per_unit: " each",
};
/**
 * Rates outside this range, per hour in US dollars, aren't ranked: they're almost always a misread pay period
 * ("$90,000 an hour") or a typo, and would top the list.
 */
const PLAUSIBLE_HOURLY = [3, 300];
/** Hours in each pay period, to compare rates: 8-hour days, 40-hour weeks. */
const HOURS_PER = { hourly: 1, daily: 8, weekly: 40, monthly: 173, yearly: 2080 };
const WORK_MODE_LABELS = { remote: "Remote", hybrid: "Hybrid", onsite: "On-site" };

const text = (v) => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const num = (v) => (v == null || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null);
const words = (s) => (s ? s.split(/\s+/).filter(Boolean).length : 0);

function parse(row) {
  const id = text(row.id);
  if (!id || !/^[a-z0-9]{1,16}$/.test(id)) return null;
  let payMin = num(row.pay_min);
  let payMax = num(row.pay_max);
  if (payMin != null && payMax != null && payMin > payMax) [payMin, payMax] = [payMax, payMin];
  const posted = Date.parse(row.posted_at ?? "");
  const redditTitle = text(row.reddit_title) ?? "";
  return {
    id,
    subreddit: (text(row.subreddit) ?? "unknown").replace(/^\/?r\//i, ""),
    redditTitle,
    flair: text(row.flair),
    title: text(row.job_title) ?? (redditTitle || "Untitled post"),
    summary: text(row.summary) ?? "",
    bodyWords: words(text(row.body_excerpt)),
    postedAt: Number.isNaN(posted) ? null : posted,
    role: text(row.role_category),
    employment: text(row.employment_type),
    payType: text(row.pay_type),
    payMin,
    payMax,
    payCurrency: text(row.pay_currency)?.toUpperCase() ?? null,
    payRaw: text(row.pay_raw),
    workMode: text(row.work_mode),
    location: text(row.location),
    remoteScope: text(row.remote_scope),
    remoteRegions: Array.isArray(row.remote_regions) ? row.remote_regions.map(text).filter(Boolean) : [],
    scamScore: num(row.scam_score),
    skills: Array.isArray(row.skills) ? row.skills.map(text).filter(Boolean) : [],
  };
}

const FILLED = /\b(filled|closed|hired|taken)\b/i;
const FILLED_TITLE = /\[\s*(filled|closed|hired)\s*\]|\b(position|role|job) (is |has been )?(filled|closed)\b/i;

const isFilled = (j) => (j.flair != null && FILLED.test(j.flair)) || FILLED_TITLE.test(j.redditTitle);
const isNsfw = (j) => [j.title, j.redditTitle, j.summary, ...j.skills].some(isAdultText);
const hasStatedPay = (j) => j.payMin != null || j.payMax != null || j.payRaw != null;
const isThin = (j) => j.bodyWords === 0 || words(j.summary) + j.bodyWords < THIN_WORDS;
const isSubstantive = (j) =>
  !isThin(j) &&
  hasStatedPay(j) &&
  j.bodyWords >= SUBSTANTIVE_BODY_WORDS &&
  !(j.scamScore != null && j.scamScore >= SCAM_WARN_THRESHOLD) &&
  !isFilled(j);

function money(amount, currency) {
  const whole = Number.isInteger(amount);
  const opts =
    amount >= 10_000
      ? { notation: "compact", minimumFractionDigits: 0, maximumFractionDigits: 1 }
      : { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 };
  if (currency) {
    try {
      return new Intl.NumberFormat("en-US", { ...opts, style: "currency", currency }).format(amount);
    } catch {
      return `${new Intl.NumberFormat("en-US", opts).format(amount)} ${currency}`;
    }
  }
  return new Intl.NumberFormat("en-US", opts).format(amount);
}

/** As formatPay() in src/lib/format.ts shows it. */
function payText(j) {
  if (PAY_TYPE_LABELS[j.payType]) return PAY_TYPE_LABELS[j.payType];
  if (j.payMin == null && j.payMax == null) return j.payRaw ? `Pay: ${j.payRaw.slice(0, 60)}` : "Pay not stated";
  const amount =
    j.payMin != null && j.payMax != null
      ? j.payMin === j.payMax
        ? money(j.payMin, j.payCurrency)
        : `${money(j.payMin, j.payCurrency)}–${money(j.payMax, j.payCurrency)}`
      : j.payMin != null
        ? `from ${money(j.payMin, j.payCurrency)}`
        : `up to ${money(j.payMax, j.payCurrency)}`;
  return amount + (j.payType ? (PAY_SUFFIX[j.payType] ?? "") : "");
}

/** The midpoint of a US-dollar rate, per hour, or null when it can't be compared (other currencies, fixed prices). */
function hourlyUsd(j) {
  if (j.payCurrency !== "USD" || !(j.payType in HOURS_PER)) return null;
  const lo = j.payMin ?? j.payMax;
  const hi = j.payMax ?? j.payMin;
  if (lo == null || hi == null) return null;
  const hourly = (lo + hi) / 2 / HOURS_PER[j.payType];
  return hourly >= PLAUSIBLE_HOURLY[0] && hourly <= PLAUSIBLE_HOURLY[1] ? hourly : null;
}

/** "Remote (worldwide)", "Remote (US, Canada)", "On-site, Berlin", as workModeText() and locationText() do. */
function whereText(j) {
  const mode = WORK_MODE_LABELS[j.workMode] ?? j.workMode;
  if (j.workMode === "remote") {
    if (j.remoteScope === "worldwide") return "Remote (worldwide)";
    if (j.remoteRegions.length) {
      const shown = j.remoteRegions.slice(0, 3);
      const more = j.remoteRegions.length - shown.length;
      return `Remote (${shown.join(", ")}${more > 0 ? ` +${more}` : ""})`;
    }
  }
  // "Remote; eligible countries not specified" already names the mode, so don't print "Remote, Remote; …"
  if (mode && j.location?.toLowerCase().startsWith(mode.toLowerCase())) return j.location;
  return [mode, j.location].filter(Boolean).join(", ") || null;
}

const truncate = (s, max) => (s.length <= max ? s : `${s.slice(0, max - 1).replace(/\s+\S*$/, "")}…`);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
// Every link to the site carries UTM tags (src/lib/utm.ts, marketing/utm-conventions.md), so the visits each email
// sends show up under its own campaign: weekly-YYYY-MM-DD (the day it's sent) or monthly-report-YYYY-MM.
const WEEKLY_CAMPAIGN = `weekly-${new Date(NOW).toISOString().slice(0, 10)}`;
const emailLink = (url, campaign = WEEKLY_CAMPAIGN) => withUtm(url, { source: "newsletter", medium: "email", campaign });
const jobUrl = (j) => emailLink(`${SITE}/jobs/${j.id}`);

function buildDigest(jobs) {
  const since = NOW - DAYS * DAY_MS;
  const week = jobs
    .filter((j) => j.postedAt != null && j.postedAt > since && j.postedAt <= NOW && isSubstantive(j) && !isNsfw(j))
    .sort((a, b) => b.postedAt - a.postedAt);

  const worldwideAll = week.filter((j) => j.workMode === "remote" && j.remoteScope === "worldwide");
  const worldwide = worldwideAll.slice(0, SECTION_CAP);
  const shown = new Set(worldwide.map((j) => j.id));
  const paidAll = week
    .filter((j) => !shown.has(j.id) && hourlyUsd(j) != null)
    .sort((a, b) => hourlyUsd(b) - hourlyUsd(a) || b.postedAt - a.postedAt);
  const paid = paidAll.slice(0, SECTION_CAP);

  const roleCounts = new Map();
  for (const j of week) {
    const key = j.role && ROLE_LABELS[j.role] ? j.role : "other";
    roleCounts.set(key, (roleCounts.get(key) ?? 0) + 1);
  }
  const roles = [...roleCounts].sort((a, b) => b[1] - a[1] || ROLE_LABELS[a[0]].localeCompare(ROLE_LABELS[b[0]]));

  const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
  const range = `${dateFmt.format(new Date(since))} to ${dateFmt.format(new Date(NOW))}`;
  const subject =
    worldwideAll.length > 0
      ? `${plural(week.length, "new job")} this week, ${worldwideAll.length} open worldwide`
      : `${plural(week.length, "new job")} from Reddit this week`;

  return { week, worldwide, worldwideAll, paid, paidAll, roles, range, subject };
}

// ---------------------------------------------------------------------------------------------------------------
// The email

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function jobFacts(j) {
  return [`r/${j.subreddit}`, whereText(j), EMPLOYMENT_LABELS[j.employment]].filter(Boolean).join(" · ");
}

// Colours from src/app/globals.css: the light theme's ink, muted, accent and mint, plus the dark theme's deep green
// that the site's header band uses.
const C = {
  ink: "#0a0a0a",
  muted: "#565656",
  accent: "#1f6b3a",
  mint: "#c3edce",
  line: "#dfdfdf",
  bg: "#ececec",
  page: "#f8f8f8",
  card: "#ffffff",
};
// The site's font is Pilcrow Rounded; email clients mostly can't load it, so fall back to rounded system fonts.
const FONT = "'Pilcrow Rounded',Nunito,ui-rounded,'Arial Rounded MT Bold','Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const LOGO = `${SITE}/email/logo.png`;

/** "[ text ]" with the brackets in a colour of their own, the way the site's wordmark and headings tag words. */
const bracketed = (text, colour) =>
  `<span style="color:${colour};font-weight:400">[</span>&nbsp;${text}&nbsp;<span style="color:${colour};font-weight:400">]</span>`;

function htmlJobs(list) {
  return list
    .map(
      (j) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;margin:0 0 12px;background-color:${C.card};border:2px solid ${C.line};border-radius:14px">
<tr><td style="padding:16px 18px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td style="color:${C.muted};font-size:13px;vertical-align:top">r/${esc(j.subreddit)}</td>
<td style="text-align:right;vertical-align:top;white-space:nowrap"><span style="display:inline-block;background:${C.mint};color:${C.ink};font-size:13px;font-weight:700;padding:2px 10px;border-radius:999px">${esc(payText(j))}</span></td>
</tr></table>
<a href="${esc(jobUrl(j))}" style="display:block;margin-top:6px;color:${C.ink};font-size:18px;line-height:1.3;font-weight:700;text-decoration:none">${esc(j.title)}</a>
<div style="margin-top:4px;color:${C.muted};font-size:14px">${esc([whereText(j), EMPLOYMENT_LABELS[j.employment]].filter(Boolean).join(" · "))}</div>
${j.summary ? `<div style="margin-top:8px;color:${C.ink};font-size:15px;line-height:1.5">${esc(truncate(j.summary, 220))}</div>` : ""}
<a href="${esc(jobUrl(j))}" style="display:inline-block;margin-top:10px;color:${C.accent};font-size:14px;font-weight:700">See the job &rarr;</a>
</td></tr></table>`,
    )
    .join("\n");
}

function htmlSection(title, intro, list, more) {
  if (list.length === 0) return "";
  return `<h2 style="margin:36px 0 4px;font-size:24px;line-height:1.2;font-weight:700;color:${C.ink};text-transform:lowercase;letter-spacing:-0.02em">${bracketed(esc(title), C.accent)}</h2>
<p style="margin:0 0 14px;color:${C.muted};font-size:14px">${intro}</p>
${htmlJobs(list)}
${more ? `<p style="margin:4px 0 0;color:${C.ink};font-size:15px">${more}</p>` : ""}`;
}

/** The HTML, with UNSUBSCRIBE_URL at the end where each subscriber's own link goes (see withUnsubscribe). */
function renderHtml(d) {
  const link = (href, label, colour = C.accent) => `<a href="${esc(href)}" style="color:${colour};font-weight:700">${esc(label)}</a>`;
  const preheader = `${plural(d.week.length, "new hiring post")} from Reddit, scam-checked.${d.worldwideAll.length ? ` ${d.worldwideAll.length} open to anyone, anywhere.` : ""}`;
  const stat = (n, label) =>
    `<td style="padding:0 8px 0 0;vertical-align:top"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td bgcolor="${C.mint}" style="background-color:${C.mint};border-radius:12px;padding:10px 14px"><div style="color:${C.accent};font-size:22px;font-weight:700;line-height:1.1">${n}</div><div style="color:${C.ink};font-size:12px;margin-top:2px">${esc(label)}</div></td></tr></table></td>`;
  const roles = d.roles
    .map(
      ([key, n]) =>
        `<a href="${esc(emailLink(`${SITE}/?role=${key}#jobs`))}" style="display:inline-block;margin:0 6px 8px 0;padding:6px 12px;background:${C.card};border:2px solid ${C.line};border-radius:999px;color:${C.ink};font-size:14px;text-decoration:none">${esc(ROLE_LABELS[key])} <span style="color:${C.muted}">${n}</span></a>`,
    )
    .join("");
  return `<!doctype html>
<html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"><title>${esc(d.subject)}</title></head>
<body style="margin:0;padding:0;background:${C.bg};color:${C.ink};font-family:${FONT};font-size:16px;line-height:1.5">
<span style="display:none;max-height:0;overflow:hidden">${esc(preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${C.bg}" style="background-color:${C.bg}"><tr><td align="center" style="padding:24px 12px 40px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px">

<tr><td bgcolor="${C.card}" style="background-color:${C.card};border-radius:20px 20px 0 0;border-bottom:2px solid ${C.line};padding:22px 24px 28px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td style="vertical-align:middle"><a href="${esc(emailLink(SITE))}" style="text-decoration:none;color:${C.ink}"><img src="${LOGO}" width="32" height="32" alt="" style="vertical-align:middle;border:0;border-radius:8px"> <span style="vertical-align:middle;font-size:19px;font-weight:700;letter-spacing:-0.04em;color:${C.ink}">only ${bracketed("hiring", C.accent)}</span></a></td>
<td style="text-align:right;vertical-align:middle;color:${C.muted};font-size:13px">weekly · ${esc(d.range)}</td>
</tr></table>
<h1 style="margin:28px 0 10px;color:${C.ink};font-size:40px;line-height:1;font-weight:700;letter-spacing:-0.03em;text-transform:lowercase">${esc(plural(d.week.length, "new job"))} from reddit this week.</h1>
<p style="margin:0 0 20px;color:${C.muted};font-size:16px">Read each post on Reddit before you reply, and never pay anyone to get a job.</p>
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
${stat(d.worldwideAll.length, "open worldwide")}${stat(d.paidAll.length, "with comparable pay")}${stat(d.roles.length, d.roles.length === 1 ? "role" : "roles")}
</tr></table>
</td></tr>

<tr><td bgcolor="${C.page}" style="background-color:${C.page};padding:4px 20px 28px">
${htmlSection(
  "Remote, open worldwide",
  "Anyone, anywhere can apply. Newest first.",
  d.worldwide,
  d.worldwideAll.length > d.worldwide.length
    ? `${d.worldwideAll.length - d.worldwide.length} more on the ${link(emailLink(`${SITE}/remote`), "remote jobs page")}.`
    : "",
)}
${htmlSection(
  "Best paid",
  "Hourly to yearly rates in US dollars, compared per hour at 40 hours a week. Fixed prices and non-US currencies aren't ranked here.",
  d.paid,
  "",
)}
${
  roles
    ? `<h2 style="margin:36px 0 12px;font-size:24px;line-height:1.2;font-weight:700;color:${C.ink};text-transform:lowercase;letter-spacing:-0.02em">${bracketed("new jobs by role", C.accent)}</h2>
<div>${roles}</div>`
    : ""
}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:28px 0 0"><tr><td bgcolor="${C.accent}" style="background-color:${C.accent};border-radius:12px">
<a href="${esc(emailLink(SITE))}" style="display:inline-block;padding:14px 22px;color:#ffffff;font-size:16px;font-weight:700;text-decoration:none">See every job on the board</a>
</td></tr></table>
<p style="margin:14px 0 0;color:${C.ink};font-size:15px">${link(emailLink(`${SITE}/stats`), "More numbers on the stats page")}</p>
</td></tr>

<tr><td bgcolor="${C.card}" style="background-color:${C.card};border-radius:0 0 20px 20px;border-top:2px solid ${C.line};padding:20px 24px;color:${C.muted};font-size:13px;line-height:1.5">
You're getting this because you signed up for the ${esc(SITE_NAME)} weekly email at ${link(emailLink(`${SITE}/newsletter`), SITE.replace(/^https?:\/\//, ""), C.accent)}. One email a week.
<a href="UNSUBSCRIBE_URL" style="color:${C.muted}">Unsubscribe</a>. ${esc(SITE_NAME)} isn't affiliated with Reddit.
</td></tr>

</table>
</td></tr></table>
</body></html>`;
}

function renderText(d) {
  const lines = [
    `${plural(d.week.length, "new job")} from Reddit this week`,
    "",
    "Read each post on Reddit before you reply, and never pay anyone to get a job.",
  ];
  const section = (title, intro, list, more) => {
    if (list.length === 0) return;
    lines.push("", "", title.toUpperCase(), intro);
    for (const j of list) {
      lines.push("", j.title, `${payText(j)} · ${jobFacts(j)}`);
      if (j.summary) lines.push(truncate(j.summary, 220));
      lines.push(jobUrl(j));
    }
    if (more) lines.push("", more);
  };
  section(
    "Remote, open worldwide",
    "Anyone, anywhere can apply. Newest first.",
    d.worldwide,
    d.worldwideAll.length > d.worldwide.length ? `${d.worldwideAll.length - d.worldwide.length} more: ${emailLink(`${SITE}/remote`)}` : "",
  );
  section(
    "Best paid",
    "Hourly to yearly rates in US dollars, compared per hour at 40 hours a week. Fixed prices and non-US currencies aren't ranked here.",
    d.paid,
    "",
  );
  if (d.roles.length) {
    lines.push("", "", "NEW JOBS BY ROLE");
    for (const [key, n] of d.roles) lines.push(`${ROLE_LABELS[key]}: ${n}`);
  }
  lines.push(
    "",
    "",
    `Every job: ${emailLink(SITE)}`,
    `More numbers on the stats page: ${emailLink(`${SITE}/stats`)}`,
    "",
    "--",
    `You're getting this because you signed up for the ${SITE_NAME} weekly email at ${emailLink(`${SITE}/newsletter`)}. One email a week.`,
    "Unsubscribe: UNSUBSCRIBE_URL",
  );
  return lines.join("\n");
}

/** The monthly report's email: its headline figure, its chart and its facts, as on /stats/YYYY-MM. */
function renderMonthly(r) {
  const page = `${SITE}/stats/${r.month}`;
  const pageLink = emailLink(page, `monthly-report-${r.month}`);
  const headline = `${r.headline.value} ${r.headline.text}`;
  const why = `You're getting this because you signed up for the ${SITE_NAME} weekly email. Once a month we also send these numbers.`;
  const html = `<!doctype html>
<html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"><title>${esc(headline)}</title></head>
<body style="margin:0;padding:0;background:${C.bg};color:${C.ink};font-family:${FONT};font-size:16px;line-height:1.5">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${C.bg}" style="background-color:${C.bg}"><tr><td align="center" style="padding:24px 12px 40px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px">
<tr><td bgcolor="${C.card}" style="background-color:${C.card};border-radius:20px;padding:24px">
<a href="${esc(emailLink(SITE, `monthly-report-${r.month}`))}" style="text-decoration:none;color:${C.ink}"><img src="${LOGO}" width="32" height="32" alt="" style="vertical-align:middle;border:0;border-radius:8px"> <span style="vertical-align:middle;font-size:19px;font-weight:700">only ${bracketed("hiring", C.accent)}</span></a>
<h1 style="margin:24px 0 16px;font-size:30px;line-height:1.15">${esc(headline)}.</h1>
<a href="${esc(pageLink)}"><img src="${esc(page)}/chart.png" width="552" alt="${esc(`Most asked-for roles in ${r.title}: ${r.roles.map((x) => `${x.label} ${x.n}`).join(", ")}`)}" style="display:block;width:100%;height:auto;border:0;border-radius:12px"></a>
${r.facts.map((f) => `<p style="margin:16px 0 0;padding-top:16px;border-top:2px solid ${C.line}">${esc(f)}</p>`).join("\n")}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0 0"><tr><td bgcolor="${C.accent}" style="background-color:${C.accent};border-radius:12px">
<a href="${esc(pageLink)}" style="display:inline-block;padding:14px 22px;color:#ffffff;font-weight:700;text-decoration:none">See the ${esc(r.title)} report</a>
</td></tr></table>
<p style="margin:24px 0 0;color:${C.muted};font-size:13px">${esc(why)} <a href="UNSUBSCRIBE_URL" style="color:${C.muted}">Unsubscribe</a>. ${esc(SITE_NAME)} isn't affiliated with Reddit.</p>
</td></tr></table>
</td></tr></table>
</body></html>`;
  const txt = [`${headline}.`, "", ...r.facts.flatMap((f) => [f, ""]), `The ${r.title} report: ${pageLink}`, "", "--", why, "Unsubscribe: UNSUBSCRIBE_URL"].join("\n");
  return { html, txt, subject: `${r.title}: ${headline}` };
}

/** The page that explains how to unsubscribe, for copies that aren't broadcasts (a test copy, the dry run's files). */
const UNSUBSCRIBE_PAGE = `${SITE}/newsletter/unsubscribe`;

/**
 * The email with its unsubscribe link in place. Braces from the posts are made harmless first, since Resend reads
 * {{{…}}} in a broadcast as a placeholder; the template itself has none.
 */
function withUnsubscribe(html, txt, link) {
  // The footer's is the last UNSUBSCRIBE_URL: a post could contain the word too.
  const atLast = (s, value) => {
    const i = s.lastIndexOf("UNSUBSCRIBE_URL");
    return s.slice(0, i) + value + s.slice(i + "UNSUBSCRIBE_URL".length);
  };
  return {
    html: atLast(html.replaceAll("{", "&#123;").replaceAll("}", "&#125;"), link === RESEND_UNSUBSCRIBE ? link : esc(link)),
    text: atLast(txt.replace(/\{(?=\{)/g, "{\u200b").replace(/\}(?=\})/g, "}\u200b"), link),
  };
}

const from = () => env("NEWSLETTER_FROM") || DEFAULT_FROM;
const API = (env("RESEND_API_URL") || "https://api.resend.com").replace(/\/$/, "");

/** A Resend API call. Waits and tries again when it's rate-limited (429), as its retry-after header says. */
async function resend(method, path, body) {
  const key = env("RESEND_API_KEY");
  if (!key) fail("Set RESEND_API_KEY, or put it in .env.local.");
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`${API}${path}`, {
      method,
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "User-Agent": "onlyhiring-newsletter/1.0" },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    if (res.status === 429 && attempt < 4) {
      const wait = Math.min(Number(res.headers.get("retry-after")) || attempt, 30);
      await new Promise((r) => setTimeout(r, wait * 1000));
      continue;
    }
    if (!res.ok) throw new Error(`Resend answered ${method} ${path} with ${res.status}: ${await res.text().catch(() => "")}`);
    return res.json();
  }
}

/** Every item of a paginated Resend list (limit/after, up to 100 a page). */
async function listAll(path) {
  const items = [];
  let after = null;
  for (let page = 0; page < 50; page++) {
    const list = await resend("GET", `${path}?limit=100${after ? `&after=${encodeURIComponent(after)}` : ""}`);
    items.push(...(list.data ?? []));
    if (!list.has_more || !list.data?.length) break;
    after = list.data.at(-1).id;
  }
  return items;
}

/** "2026-W50": the ISO week of a time, which names that week's broadcast. */
function isoWeek(time) {
  const t = new Date(time);
  // The week's Thursday decides its year.
  const thursday = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate() + 4 - (t.getUTCDay() || 7)));
  const year = thursday.getUTCFullYear();
  const week = Math.ceil(((thursday.getTime() - Date.UTC(year, 0, 1)) / DAY_MS + 1) / 7);
  return `${year}-W${String(week).padStart(2, "0")}`;
}

async function setup() {
  const existing = (await listAll("/segments")).find((s) => s.name === SEGMENT_NAME);
  const id = existing?.id ?? (await resend("POST", "/segments", { name: SEGMENT_NAME })).id;
  console.log(`${existing ? "The segment exists already" : "Created the segment"}: "${SEGMENT_NAME}", ID ${id}`);
  console.log("");
  console.log("Give it to the Worker, and to this script:");
  console.log("  npx wrangler secret put RESEND_NEWSLETTER_SEGMENT_ID   # paste the ID");
  console.log(`  echo 'RESEND_NEWSLETTER_SEGMENT_ID=${id}' >> .env.local`);
}

// ---------------------------------------------------------------------------------------------------------------

if (SETUP) {
  await setup();
  process.exit(0);
}

/** What to send, with the broadcast's name, which a rerun looks for so nothing goes out twice. */
function monthly() {
  const file = join(ROOT, "src/lib/monthly-reports.json");
  let reports;
  try {
    reports = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    fail(`Couldn't read the reports from ${file}: ${error.message}`);
  }
  const report = arg("--month") ? reports.find((r) => r.month === arg("--month")) : reports[0];
  if (!report) fail("No report for that month. Make one with `npm run monthly-report`.");
  const mail = renderMonthly(report);
  console.log(`Subject: ${mail.subject}`);
  return { ...mail, name: `${SITE_NAME} monthly report ${report.month}`, file: `report-${report.month}`, page: `${SITE}/stats/${report.month}` };
}

function weekly() {
  let raw;
  try {
    raw = JSON.parse(readFileSync(DATA, "utf8"));
  } catch (error) {
    fail(`Couldn't read the jobs from ${DATA}: ${error.message}`);
  }
  const rows = Array.isArray(raw) ? raw : raw?.jobs;
  if (!Array.isArray(rows)) fail(`${DATA} has no jobs list.`);
  const digest = buildDigest(rows.map(parse).filter(Boolean));
  const html = renderHtml(digest);
  const txt = renderText(digest);

  console.log(`Subject: ${digest.subject}`);
  console.log(
    `${plural(digest.week.length, "new substantive job")} from ${digest.range}: ${digest.worldwideAll.length} remote worldwide (${digest.worldwide.length} listed), ${digest.paidAll.length} with comparable US-dollar pay (${digest.paid.length} listed), ${plural(digest.roles.length, "role")}.`,
  );

  if (digest.week.length === 0) {
    console.log("No new jobs to send, so nothing was sent.");
    process.exit(0);
  }
  return { html, txt, subject: digest.subject, name: `${SITE_NAME} weekly ${isoWeek(NOW)}`, file: `digest-${new Date(NOW).toISOString().slice(0, 10)}` };
}

const { html, txt, subject, name, file, page } = MONTHLY ? monthly() : weekly();

if (TO) {
  const email = withUnsubscribe(html, txt, UNSUBSCRIBE_PAGE);
  const { id } = await resend("POST", "/emails", { from: from(), to: [TO], subject: `[Test] ${subject}`, ...email });
  console.log(`Sent a test copy to ${TO} (Resend ID ${id}). Its unsubscribe link goes to ${UNSUBSCRIBE_PAGE}, not Resend's.`);
} else if (SEND) {
  const segment = env("RESEND_NEWSLETTER_SEGMENT_ID")?.trim();
  if (!segment) fail("Set RESEND_NEWSLETTER_SEGMENT_ID (npm run newsletter -- --setup prints it), or put it in .env.local.");
  // The monthly email shows the report page's chart, so that has to be deployed.
  if (page && !(await fetch(`${page}/chart.png`).catch(() => null))?.ok) fail(`${page} isn't live yet. Deploy first. Nothing was sent.`);
  try {
    if (!FORCE) {
      const sent = (await listAll("/broadcasts")).find(
        (b) => b.name === name && (b.segment_id ?? b.audience_id) === segment && !["draft", "canceled", "cancelled"].includes(b.status),
      );
      if (sent) {
        console.log(`"${name}" went to the segment already (broadcast ${sent.id}, ${sent.status}), so nothing was sent.`);
        console.log("Add --force to send it again.");
        process.exit(0);
      }
    }
    const email = withUnsubscribe(html, txt, RESEND_UNSUBSCRIBE);
    const { id } = await resend("POST", "/broadcasts", { segment_id: segment, from: from(), subject, name, ...email });
    console.log(`Created broadcast ${id} ("${name}").`);
    await resend("POST", `/broadcasts/${encodeURIComponent(id)}/send`, {});
    console.log(`Sent: Resend is delivering it to every subscribed contact in segment ${segment}.`);
  } catch (error) {
    fail(`${error.message}\nNothing was sent unless Resend says otherwise. Run it again to retry; one already sent is skipped.`);
  }
} else {
  mkdirSync(OUT, { recursive: true });
  const base = join(OUT, file);
  const sample = withUnsubscribe(html, txt, UNSUBSCRIBE_PAGE);
  writeFileSync(`${base}.html`, sample.html);
  writeFileSync(`${base}.txt`, sample.text);
  const segment = env("RESEND_NEWSLETTER_SEGMENT_ID")?.trim();
  console.log(
    `Dry run, nothing sent and no API called. ${
      segment
        ? `--send would send "${name}" as a broadcast to segment ${segment}.`
        : "RESEND_NEWSLETTER_SEGMENT_ID isn't set, so --send couldn't run (--setup makes the segment)."
    }`,
  );
  console.log(`Wrote ${base}.html and ${base}.txt (their unsubscribe link goes to ${UNSUBSCRIBE_PAGE}; a broadcast's is Resend's).`);
  console.log("Send a test copy with --to you@example.com, or the broadcast with --send.");
}
