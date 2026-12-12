// Builds the weekly email from data/jobs.json and sends it through Resend to the confirmed subscribers in the
// accounts database's subscriber table (db/schema.sql). Signups, confirm links and unsubscribes are in the Worker
// (worker/newsletter.ts).
//
//   npm run newsletter                              # a dry run: writes the email to .newsletter/ and sends nothing
//   npm run newsletter -- --to you@example.com      # sends one test copy to that address, and no one else
//   npm run newsletter -- --send                    # sends it to every confirmed subscriber
//
// Options: --days 7 (how far back "new" goes), --data <file> (instead of data/jobs.json), --out <dir> (where a dry
// run writes, .newsletter/ by default), --now <ISO time> (pretend it's then, to try it on older data).
//
// The email has the new substantive jobs (the same rule as isSubstantive() in src/lib/jobs.ts: pay stated, a real
// description, no scam warning, not filled) posted in the last --days: remote jobs open worldwide first, then the
// best-paid of the rest, then counts by role and a link to /stats. Every job links to its page on the site.
//
// --send emails each subscriber at most once in 6 days (last_sent_at), so a rerun of the same week's send (after
// a failure, say) only reaches the people who didn't get it. It sends in batches of 100 through Resend's batch API,
// each with List-Unsubscribe and List-Unsubscribe-Post headers, so mail apps can show a one-click Unsubscribe.
// With no new jobs, nothing is sent.
//
// Reads DATABASE_URL, RESEND_API_KEY and NEWSLETTER_FROM (default "Only Hiring <newsletter@hassandev.me>") from the
// environment or .env.local. A dry run needs neither key; without DATABASE_URL it can't count the subscribers.

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { neon } from "@neondatabase/serverless";

const ROOT = join(import.meta.dirname, "..");
const argv = process.argv.slice(2);
const arg = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined);

const SEND = argv.includes("--send");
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
/** Subscribers per Resend batch request (its limit). */
const BATCH_SIZE = 100;
/** Not emailed again within this many days, so a rerun can't send the same week twice. */
const RESEND_GAP_DAYS = 6;
/** A token that matches nobody, for test copies and the dry run's unsubscribe links. */
const SAMPLE_TOKEN = "0".repeat(64);
const DAY_MS = 86_400_000;

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (SEND && TO) fail("Use --send or --to, not both.");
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
  };
}

const FILLED = /\b(filled|closed|hired|taken)\b/i;
const FILLED_TITLE = /\[\s*(filled|closed|hired)\s*\]|\b(position|role|job) (is |has been )?(filled|closed)\b/i;
const NSFW = /\b(nsfw|hentai|porn)/i;

const isFilled = (j) => (j.flair != null && FILLED.test(j.flair)) || FILLED_TITLE.test(j.redditTitle);
const isNsfw = (j) => NSFW.test(j.title) || NSFW.test(j.redditTitle) || NSFW.test(j.summary);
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
      ? { notation: "compact", maximumFractionDigits: 1 }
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
  return [mode, j.location].filter(Boolean).join(", ") || null;
}

const truncate = (s, max) => (s.length <= max ? s : `${s.slice(0, max - 1).replace(/\s+\S*$/, "")}…`);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const jobUrl = (j) => `${SITE}/jobs/${j.id}`;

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

const unsubscribePage = (token) => `${SITE}/newsletter/unsubscribe?token=${token}`;
const unsubscribeApi = (token) => `${SITE}/api/unsubscribe?token=${token}`;

function jobFacts(j) {
  return [`r/${j.subreddit}`, whereText(j), EMPLOYMENT_LABELS[j.employment]].filter(Boolean).join(" · ");
}

// Colours from src/app/globals.css (light mode): ink, muted, accent, mint, surface-2.
const C = { ink: "#0a0a0a", muted: "#565656", accent: "#1f6b3a", mint: "#c3edce", line: "#dfdfdf", bg: "#f8f8f8" };
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

function htmlJobs(list) {
  return list
    .map(
      (j) => `<div style="padding:14px 0;border-top:2px solid ${C.line}">
<a href="${esc(jobUrl(j))}" style="color:${C.ink};font-size:17px;font-weight:700;text-decoration:underline;text-decoration-color:${C.accent}">${esc(j.title)}</a>
<div style="margin-top:2px;font-weight:700">${esc(payText(j))}</div>
<div style="margin-top:2px;color:${C.muted};font-size:14px">${esc(jobFacts(j))}</div>
${j.summary ? `<div style="margin-top:6px">${esc(truncate(j.summary, 220))}</div>` : ""}
</div>`,
    )
    .join("\n");
}

function htmlSection(title, intro, list, more) {
  if (list.length === 0) return "";
  return `<h2 style="margin:36px 0 4px;font-size:22px;line-height:1.2">${esc(title)}</h2>
<p style="margin:0 0 12px;color:${C.muted};font-size:14px">${intro}</p>
${htmlJobs(list)}
${more ? `<p style="margin:12px 0 0">${more}</p>` : ""}`;
}

/** The HTML, with UNSUBSCRIBE_URL where each subscriber's own link goes. */
function renderHtml(d) {
  const link = (href, label) => `<a href="${esc(href)}" style="color:${C.accent};font-weight:700">${esc(label)}</a>`;
  const preheader = `${plural(d.week.length, "new hiring post")} from Reddit, scam-checked.${d.worldwideAll.length ? ` ${d.worldwideAll.length} open to anyone, anywhere.` : ""}`;
  const roles = d.roles
    .map(
      ([key, n]) =>
        `<tr><td style="padding:4px 16px 4px 0">${link(`${SITE}/?role=${key}#jobs`, ROLE_LABELS[key])}</td><td style="padding:4px 0;text-align:right;font-variant-numeric:tabular-nums">${n}</td></tr>`,
    )
    .join("");
  return `<!doctype html>
<html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"><title>${esc(d.subject)}</title></head>
<body style="margin:0;padding:0;background:${C.bg};color:${C.ink};font-family:${FONT};font-size:16px;line-height:1.5">
<span style="display:none;max-height:0;overflow:hidden">${esc(preheader)}</span>
<div style="max-width:600px;margin:0 auto;padding:24px 20px 40px">
<p style="margin:0;font-size:15px;font-weight:700">only <span style="background:${C.mint};padding:0 4px">[hiring]</span> · weekly</p>
<h1 style="margin:16px 0 8px;font-size:28px;line-height:1.15">${esc(plural(d.week.length, "new job"))} from Reddit this week</h1>
<p style="margin:0">The hiring posts from ${esc(d.range)} that state their pay, describe the work and carry no scam warning. Read each post on Reddit before you reply, and never pay anyone to get a job.</p>
${htmlSection(
  "Remote, open worldwide",
  "Anyone, anywhere can apply. Newest first.",
  d.worldwide,
  d.worldwideAll.length > d.worldwide.length
    ? `${d.worldwideAll.length - d.worldwide.length} more on the ${link(`${SITE}/remote`, "remote jobs page")}.`
    : "",
)}
${htmlSection(
  "Best paid",
  "Hourly to yearly rates in US dollars, compared per hour at 40 hours a week. Fixed prices and other currencies can't be compared this way, so they aren't ranked here.",
  d.paid,
  "",
)}
${
  roles
    ? `<h2 style="margin:36px 0 8px;font-size:22px;line-height:1.2">New jobs by role</h2>
<table role="presentation" style="border-collapse:collapse">${roles}</table>`
    : ""
}
<p style="margin:28px 0 0">${link(SITE, "See every job on the board")} · ${link(`${SITE}/stats`, "More numbers on the stats page")}</p>
<p style="margin:40px 0 0;padding-top:16px;border-top:2px solid ${C.line};color:${C.muted};font-size:13px">
You're getting this because you signed up for the ${esc(SITE_NAME)} weekly email at ${link(`${SITE}/newsletter`, SITE.replace(/^https?:\/\//, ""))}. One email a week.
<a href="UNSUBSCRIBE_URL" style="color:${C.muted}">Unsubscribe</a>. ${esc(SITE_NAME)} isn't affiliated with Reddit.</p>
</div></body></html>`;
}

function renderText(d) {
  const lines = [
    `${plural(d.week.length, "new job")} from Reddit this week`,
    "",
    `The hiring posts from ${d.range} that state their pay, describe the work and carry no scam warning. Read each post on Reddit before you reply, and never pay anyone to get a job.`,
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
    d.worldwideAll.length > d.worldwide.length ? `${d.worldwideAll.length - d.worldwide.length} more: ${SITE}/remote` : "",
  );
  section(
    "Best paid",
    "Hourly to yearly rates in US dollars, compared per hour at 40 hours a week. Fixed prices and other currencies aren't ranked.",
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
    `Every job: ${SITE}`,
    `More numbers on the stats page: ${SITE}/stats`,
    "",
    "--",
    `You're getting this because you signed up for the ${SITE_NAME} weekly email at ${SITE}/newsletter. One email a week.`,
    "Unsubscribe: UNSUBSCRIBE_URL",
  );
  return lines.join("\n");
}

function emailFor(d, html, txt, to, token, subjectPrefix = "") {
  return {
    from: env("NEWSLETTER_FROM") || DEFAULT_FROM,
    to: [to],
    subject: subjectPrefix + d.subject,
    html: html.replaceAll("UNSUBSCRIBE_URL", esc(unsubscribePage(token))),
    text: txt.replaceAll("UNSUBSCRIBE_URL", unsubscribePage(token)),
    headers: {
      "List-Unsubscribe": `<${unsubscribeApi(token)}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}

async function resend(path, body, idempotencyKey) {
  const key = env("RESEND_API_KEY");
  if (!key) fail("Set RESEND_API_KEY, or put it in .env.local.");
  const res = await fetch(`https://api.resend.com${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      ...(idempotencyKey && { "Idempotency-Key": idempotencyKey }),
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Resend answered ${res.status}: ${await res.text().catch(() => "")}`);
  return res.json();
}

// ---------------------------------------------------------------------------------------------------------------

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

if (TO) {
  const { id } = await resend("/emails", emailFor(digest, html, txt, TO, SAMPLE_TOKEN, "[Test] "));
  console.log(`Sent a test copy to ${TO} (Resend ID ${id}). Its unsubscribe link matches no subscriber.`);
} else if (SEND) {
  const url = env("DATABASE_URL");
  if (!url) fail("Set DATABASE_URL, or put it in .env.local.");
  if (!env("RESEND_API_KEY")) fail("Set RESEND_API_KEY, or put it in .env.local.");
  const sql = neon(url);
  const subscribers = await sql.query(
    `SELECT email, token FROM subscriber
      WHERE confirmed_at IS NOT NULL AND (last_sent_at IS NULL OR last_sent_at < now() - make_interval(days => $1))
      ORDER BY id`,
    [RESEND_GAP_DAYS],
  );
  if (subscribers.length === 0) {
    console.log(`No confirmed subscribers left to email (each gets at most one every ${RESEND_GAP_DAYS} days).`);
    process.exit(0);
  }
  const week = new Date(NOW).toISOString().slice(0, 10);
  let sent = 0;
  for (let i = 0; i < subscribers.length; i += BATCH_SIZE) {
    const batch = subscribers.slice(i, i + BATCH_SIZE);
    const emails = batch.map((s) => s.email);
    // The same batch retried within a day is sent once (Resend keeps idempotency keys for 24 hours).
    const key = `weekly-${week}-${createHash("sha256").update(emails.join(",")).digest("hex").slice(0, 32)}`;
    try {
      await resend(
        "/emails/batch",
        batch.map((s) => emailFor(digest, html, txt, s.email, s.token)),
        key,
      );
    } catch (error) {
      console.error(`Stopped after ${sent} of ${subscribers.length}: ${error.message}`);
      console.error("Run it again to send the rest; the ones already sent won't get it twice.");
      process.exit(1);
    }
    await sql.query("UPDATE subscriber SET last_sent_at = now() WHERE email = ANY($1)", [emails]);
    sent += batch.length;
    console.log(`Sent ${sent} of ${subscribers.length}.`);
    // Resend allows a few requests a second.
    if (i + BATCH_SIZE < subscribers.length) await new Promise((r) => setTimeout(r, 600));
  }
  console.log(`Done: the weekly email went to ${plural(sent, "subscriber")}.`);
} else {
  mkdirSync(OUT, { recursive: true });
  const base = join(OUT, `digest-${new Date(NOW).toISOString().slice(0, 10)}`);
  const sample = emailFor(digest, html, txt, "subscriber@example.com", SAMPLE_TOKEN);
  writeFileSync(`${base}.html`, sample.html);
  writeFileSync(`${base}.txt`, sample.text);
  let audience = "DATABASE_URL isn't set, so the subscribers weren't counted";
  const url = env("DATABASE_URL");
  if (url) {
    try {
      const [{ n }] = await neon(url).query(
        `SELECT count(*)::int AS n FROM subscriber
          WHERE confirmed_at IS NOT NULL AND (last_sent_at IS NULL OR last_sent_at < now() - make_interval(days => $1))`,
        [RESEND_GAP_DAYS],
      );
      audience = `--send would email ${plural(n, "confirmed subscriber")}`;
    } catch (error) {
      audience = `couldn't count the subscribers (${error.message})`;
    }
  }
  console.log(`Dry run, nothing sent: ${audience}.`);
  console.log(`Wrote ${base}.html and ${base}.txt`);
  console.log("Send a test copy with --to you@example.com, or everyone's with --send.");
}
