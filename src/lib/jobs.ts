// The job row type, defensive parsing, and the expiry and scam rules.
// Safe to import from client components: it never reads the data files.

import { isAdultText } from "./adult";
import { scamBand } from "./scam-rules";
import { EXPIRY_DAYS, INDEX_DAYS_SUBSTANTIVE } from "./site";

/** A job in data/jobs.json, before parsing. Mirrors COLUMNS in the pipeline repo's export_site_data.py. */
export type JobRow = {
  id: unknown;
  subreddit: unknown;
  reddit_url: unknown;
  reddit_title: unknown;
  author: unknown;
  flair: unknown;
  body_excerpt: unknown;
  posted_at: unknown;
  job_title: unknown;
  summary: unknown;
  role_category: unknown;
  seniority: unknown;
  employment_type: unknown;
  pay_type: unknown;
  pay_min: unknown;
  pay_max: unknown;
  pay_currency: unknown;
  pay_raw: unknown;
  work_mode: unknown;
  location: unknown;
  remote_scope: unknown;
  remote_regions: unknown;
  language_requirements: unknown;
  test_task: unknown;
  test_task_details: unknown;
  skills: unknown;
  apply_method: unknown;
  scam_score: unknown;
  red_flags: unknown;
};

export const LANGUAGE_LEVELS = ["native", "fluent", "good", "basic"] as const;
export type LanguageLevel = (typeof LANGUAGE_LEVELS)[number];
/** A language the post requires. Level is null when the post only names the language. */
export type LanguageRequirement = { language: string; level: LanguageLevel | null };

export const TEST_TASK_PAY = ["paid", "unpaid", "pay_not_stated"] as const;
export type TestTaskPay = (typeof TEST_TASK_PAY)[number];

/** A parsed job, serializable so it can cross the server/client boundary. */
export type Job = {
  id: string;
  subreddit: string;
  redditUrl: string;
  redditTitle: string;
  author: string | null;
  flair: string | null;
  /** The opening of the post body as plain text, cut to a few hundred characters by the pipeline. */
  bodyExcerpt: string | null;
  /** Words in the excerpt. Set even when the list query leaves the excerpt itself out. */
  bodyWords: number;
  /** ISO timestamp, or null when the post time is unknown. */
  postedAt: string | null;
  jobTitle: string;
  summary: string;
  roleCategory: string | null;
  seniority: string | null;
  employmentType: string | null;
  payType: string | null;
  payMin: number | null;
  payMax: number | null;
  payCurrency: string | null;
  payRaw: string | null;
  workMode: string | null;
  location: string | null;
  /** Who may apply to a remote job. Null when the post doesn't say, or it was graded before the pipeline asked. */
  remoteScope: "worldwide" | "restricted" | null;
  /** The countries or regions a restricted remote job is open to, e.g. ["US", "Canada"]. */
  remoteRegions: string[];
  /** Empty when the post states none, or it was graded before the pipeline asked. */
  languages: LanguageRequirement[];
  /** A test task, trial or assessment before hiring, and whether it's paid. Null when the post mentions none. */
  testTask: TestTaskPay | null;
  /** What the test is, in the grader's words, e.g. "one sample illustration". */
  testTaskDetails: string | null;
  skills: string[];
  applyMethod: string | null;
  /** 0–1, higher is more likely a scam. Null means not scored, treated as not flagged. */
  scamScore: number | null;
  redFlags: string[];
};

function text(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function num(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

const wordCount = (s: string | null) => (s ? s.split(/\s+/).filter(Boolean).length : 0);

function textArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map(text).filter((v): v is string => v !== null);
}

function languageArray(value: unknown): LanguageRequirement[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const language = text(item?.language);
    if (!language) return [];
    const level = text(item.level);
    return [{ language, level: LANGUAGE_LEVELS.find((l) => l === level) ?? null }];
  });
}

function isoDate(value: unknown): string | null {
  if (value == null) return null;
  const d = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Only allow http(s) links to Reddit; anything else falls back to the canonical post URL. */
function safeRedditUrl(value: unknown, id: string): string {
  const raw = text(value);
  if (raw) {
    try {
      const url = new URL(raw);
      const host = url.hostname.toLowerCase();
      if ((url.protocol === "https:" || url.protocol === "http:") && (host === "reddit.com" || host.endsWith(".reddit.com") || host === "redd.it")) {
        url.protocol = "https:";
        return url.toString();
      }
    } catch {
      // fall through
    }
  }
  return `https://www.reddit.com/comments/${encodeURIComponent(id)}`;
}

/** Parse a raw row. Returns null for a row missing its ID, so one bad row can't break the page. */
export function parseJobRow(row: JobRow): Job | null {
  const id = text(row.id);
  if (!id) return null;
  const redditTitle = text(row.reddit_title) ?? "Untitled post";
  let payMin = num(row.pay_min);
  let payMax = num(row.pay_max);
  if (payMin != null && payMax != null && payMin > payMax) [payMin, payMax] = [payMax, payMin];
  const score = num(row.scam_score);
  const scope = text(row.remote_scope);
  const bodyExcerpt = text(row.body_excerpt);
  const testTask = TEST_TASK_PAY.find((v) => v === text(row.test_task)) ?? null;

  return {
    id,
    subreddit: (text(row.subreddit) ?? "unknown").replace(/^\/?r\//i, ""),
    redditUrl: safeRedditUrl(row.reddit_url, id),
    redditTitle,
    author: text(row.author),
    flair: text(row.flair),
    bodyExcerpt,
    bodyWords: wordCount(bodyExcerpt),
    postedAt: isoDate(row.posted_at),
    jobTitle: text(row.job_title) ?? redditTitle,
    summary: text(row.summary) ?? "",
    roleCategory: text(row.role_category),
    seniority: text(row.seniority),
    employmentType: text(row.employment_type),
    payType: text(row.pay_type),
    payMin,
    payMax,
    payCurrency: text(row.pay_currency)?.toUpperCase() ?? null,
    payRaw: text(row.pay_raw),
    workMode: text(row.work_mode),
    location: text(row.location),
    remoteScope: scope === "worldwide" || scope === "restricted" ? scope : null,
    remoteRegions: textArray(row.remote_regions),
    languages: languageArray(row.language_requirements),
    testTask,
    testTaskDetails: testTask ? text(row.test_task_details) : null,
    skills: textArray(row.skills),
    applyMethod: text(row.apply_method),
    scamScore: score == null ? null : Math.min(1, Math.max(0, score)),
    redFlags: textArray(row.red_flags),
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;

const FILLED = /\b(filled|closed|hired|taken)\b/i;
const FILLED_TITLE = /\[\s*(filled|closed|hired)\s*\]|\b(position|role|job) (is |has been )?(filled|closed)\b/i;

/** The poster marked it filled or closed, by flair or in the title. */
export function isFilled(job: Job): boolean {
  return (job.flair != null && FILLED.test(job.flair)) || FILLED_TITLE.test(job.redditTitle);
}

/** Filled or closed, older than the expiry window, or with no post time at all. */
export function isExpired(job: Job, now: number): boolean {
  if (!job.postedAt || isFilled(job)) return true;
  return now - Date.parse(job.postedAt) > EXPIRY_DAYS * DAY_MS;
}

/** Hidden from the main list by default. */
export function isLikelyScam(job: Job): boolean {
  return job.scamScore != null && scamBand(job.scamScore) === "likely";
}

/** Adult content, judged from the titles, summary and skills. Kept off every list, the board included. */
export function isNsfw(job: Job): boolean {
  return [job.jobTitle, job.redditTitle, job.summary, ...job.skills].some(isAdultText);
}

const THIN_WORDS = 50;

/**
 * Too little on the page to be worth a search result: crossposts and link posts with no body, where
 * the details are only on Reddit, or a summary and excerpt that together run under THIN_WORDS words.
 */
export function isThin(job: Job): boolean {
  return job.bodyWords === 0 || wordCount(job.summary) + job.bodyWords < THIN_WORDS;
}

/** The pipeline cuts body_excerpt to about 320 characters (at most ~70 words), so this is near "the whole excerpt". */
const SUBSTANTIVE_BODY_WORDS = 50;

/** The post states pay or a budget, as numbers or in the poster's own words. */
export function hasStatedPay(job: Job): boolean {
  return job.payMin != null || job.payMax != null || job.payRaw != null;
}

/**
 * Worth a search result: not thin, states pay, has a full-length body excerpt, carries no scam warning and
 * isn't marked filled. Only these jobs are indexable. The rest stay reachable but noindex.
 */
export function isSubstantive(job: Job): boolean {
  return !isThin(job) && hasStatedPay(job) && job.bodyWords >= SUBSTANTIVE_BODY_WORDS && !hasScamWarning(job) && !isFilled(job);
}

/**
 * Search engines get only substantive jobs, minus likely scams and adult content. They stay indexable for
 * INDEX_DAYS_SUBSTANTIVE days, longer than the board's EXPIRY_DAYS, and the page says when the post is older.
 */
export function isIndexable(job: Job, now: number): boolean {
  if (!job.postedAt || now - Date.parse(job.postedAt) > INDEX_DAYS_SUBSTANTIVE * DAY_MS) return false;
  return !isLikelyScam(job) && !isNsfw(job) && isSubstantive(job);
}

/** Shows a warning chip, even when visible. */
export function hasScamWarning(job: Job): boolean {
  if (job.scamScore == null) return false;
  const band = scamBand(job.scamScore);
  return band === "warned" || band === "likely";
}

export function scamWarningLabel(job: Job): string | null {
  if (isLikelyScam(job)) return "Likely scam";
  if (hasScamWarning(job)) return "Possible scam";
  return null;
}
