// The aggregate figures behind /stats as a citable CSV and summary: counts per subreddit and overall,
// built from data/subreddit-stats.json at build time. Counts only: no usernames, post text, titles or IDs.

import { FLAG_KINDS, sumStats, type FlagKind, type SubredditStats } from "./subreddits";

export const STATS_CSV_PATH = "/data/reddit-job-stats.csv";
export const STATS_LICENSE = { name: "CC BY 4.0", url: "https://creativecommons.org/licenses/by/4.0/" } as const;

export const FLAG_LABELS: Record<FlagKind, string> = {
  vague: "Vague about the work",
  lowPay: "Low pay for the work",
  freeWork: "Free work: samples, tests",
  highPay: "Pay that seems too high",
  money: "Handling money for them",
};

const TOP_WARNINGS = 3;

/** Escapes a CSV field. Every text field starts with a letter, so none can be read as a spreadsheet formula. */
const field = (value: string | number) => {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

const share = (part: number, whole: number) => (whole > 0 ? (part / whole).toFixed(4) : "");

/** The most common red flags, most first, as "Vague about the work (12); Low pay for the work (5)". */
function topWarnings(flags: Record<FlagKind, number>): string {
  return FLAG_KINDS.filter((k) => flags[k] > 0)
    .sort((a, b) => flags[b] - flags[a] || FLAG_LABELS[a].localeCompare(FLAG_LABELS[b]))
    .slice(0, TOP_WARNINGS)
    .map((k) => `${FLAG_LABELS[k]} (${flags[k]})`)
    .join("; ");
}

type Counts = Pick<SubredditStats, "graded" | "hiring" | "payStated" | "warned" | "flags">;

export const CSV_COLUMNS = [
  "subreddit",
  "posts_read",
  "hiring_posts",
  "hiring_posts_stating_pay",
  "share_stating_pay",
  "hiring_posts_scam_flagged",
  "share_scam_flagged",
  "top_warning_types",
] as const;

const row = (name: string, c: Counts) =>
  [
    name,
    c.graded,
    c.hiring,
    c.payStated,
    share(c.payStated, c.hiring),
    c.warned,
    share(c.warned, c.hiring),
    topWarnings(c.flags),
  ]
    .map(field)
    .join(",");

/**
 * One row per subreddit that has graded posts (most hiring posts first), then an "ALL" row of overall totals.
 * Shares are fractions of the hiring posts. "Scam flagged" is a hiring post with a scam score at or above the
 * warning threshold, including the likely scams that are hidden from the board.
 */
export function statsCsv(subs: SubredditStats[]): string {
  const listed = subs.filter((s) => s.graded > 0).sort((a, b) => b.hiring - a.hiring || a.subreddit.localeCompare(b.subreddit));
  const lines = [
    CSV_COLUMNS.join(","),
    ...listed.map((s) => row(`r/${s.subreddit}`, s)),
    row("ALL", sumStats(listed)),
  ];
  return lines.join("\r\n") + "\r\n";
}

export type StatsSummary = {
  read: number;
  hiring: number;
  subreddits: number;
  payStated: number;
  warned: number;
  topFlag: { label: string; n: number } | null;
};

export function summarise(subs: SubredditStats[]): StatsSummary {
  const listed = subs.filter((s) => s.graded > 0);
  const t = sumStats(listed);
  const [top] = [...FLAG_KINDS].sort((a, b) => t.flags[b] - t.flags[a]);
  return {
    read: t.graded,
    hiring: t.hiring,
    subreddits: listed.length,
    payStated: t.payStated,
    warned: t.warned,
    topFlag: top && t.flags[top] > 0 ? { label: FLAG_LABELS[top], n: t.flags[top] } : null,
  };
}
