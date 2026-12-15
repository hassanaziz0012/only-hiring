// "The safest job subreddits of <year>" (/guides/safest-job-subreddits): Reddit's job subreddits ranked by how few of
// their hiring posts got a scam warning, and by how many of their posts were someone hiring. The figures and the
// ranking itself come from Wrapped (src/lib/wrapped.ts and src/lib/wrapped-<year>.json), so this guide and
// /wrapped/<year> always name the same subreddits in the same order. This file only words them for the guide, its
// per-subreddit share pages and their images (marketing/growth-plan-1000-a-day.md, section 6).

import { num, pct } from "./stats";
import {
  mostHiringSubreddits,
  overallWarnRate,
  SAFE_MIN_HIRING_SHARE,
  safestList,
  safestSubreddits,
  WRAPPED_LATEST,
  type RankedSub,
  type WrappedData,
} from "./wrapped";

export const SAFEST_PATH = "/guides/safest-job-subreddits";
/** The guide's own link preview: the top of the list. */
export const SAFEST_OG_PATH = `${SAFEST_PATH}/og.png`;

/** The year the guide shows: the latest Wrapped. */
export const SAFEST_DATA: WrappedData = WRAPPED_LATEST;

export const safestTitle = (w: WrappedData = SAFEST_DATA) => `The safest job subreddits of ${w.year}`;

export const subSlug = (name: string) => name.toLowerCase();
/** The id of a subreddit's row on the guide, so a link can point at it: /guides/safest-job-subreddits#r-forhire. */
export const safestAnchor = (name: string) => `r-${subSlug(name)}`;
export const safestAnchorPath = (name: string) => `${SAFEST_PATH}#${safestAnchor(name)}`;
/** A listed subreddit's own share page, whose preview image is its card. */
export const safestEntryPath = (name: string) => `${SAFEST_PATH}/${subSlug(name)}`;
export const safestEntryOgPath = (name: string) => `${safestEntryPath(name)}/og.png`;

/** Quotes from a listed subreddit's moderators, by lower-case name, added as they reply. */
export const MOD_QUOTES: Record<string, { text: string; by: string }> = {};

/**
 * A ranked subreddit. `rank` is its place among all `of` ranked subreddits by scam rate; `place` is its place on the
 * list itself (1 to `listedCount`), or null if it didn't make it.
 */
export type SafestEntry = RankedSub & { rank: number; of: number; listed: boolean; place: number | null; listedCount: number };

/** Every ranked subreddit with its place in the ranking and whether it made the list. */
export function safestRanking(w: WrappedData = SAFEST_DATA): SafestEntry[] {
  const ranked = safestSubreddits(w);
  const list = safestList(w).map((s) => s.name);
  return ranked.map((s, i) => {
    const place = list.indexOf(s.name);
    return { ...s, rank: i + 1, of: ranked.length, listed: place >= 0, place: place >= 0 ? place + 1 : null, listedCount: list.length };
  });
}

/** One subreddit's entry, by name in any case, or undefined if it isn't ranked. */
export const safestEntry = (name: string, w: WrappedData = SAFEST_DATA) =>
  safestRanking(w).find((s) => subSlug(s.name) === subSlug(name));

/** The listed subreddits, in order: the ones that get share pages and cards. */
export const safestListed = (w: WrappedData = SAFEST_DATA) => safestRanking(w).filter((s) => s.listed);

/** The rule for making the list, as a sentence. */
export const safestRule = (w: WrappedData = SAFEST_DATA) =>
  `at least ${w.thresholds.minSubHiring} hiring posts, a scam-warning rate no higher than the ${pct(w.scam.warned, w.hiring)} average across all ${w.subredditCount} subreddits we read, and at least ${Math.round(SAFE_MIN_HIRING_SHARE * 100)}% of posts someone hiring`;

/** "r/X made the safest job subreddits of 2026", as one sentence to post with a share link. */
export const safestShare = (s: SafestEntry, w: WrappedData = SAFEST_DATA) =>
  `r/${s.name} made ${safestTitle(w).replace(/^The/, "the")}: #${s.place} of ${s.listedCount}, with ${num(s.warned)} scam warnings in ${num(s.hiring)} hiring posts (${pct(s.warned, s.hiring)}).`;

/** The Key facts: whole sentences an assistant can quote alone. */
export function safestFacts(w: WrappedData = SAFEST_DATA): { value: string; text: string }[] {
  const ranked = safestRanking(w);
  const listed = safestListed(w);
  if (ranked.length < 3) return [];
  const [top] = ranked;
  const riskiest = ranked.at(-1)!;
  const [hiringTop] = mostHiringSubreddits(w);
  return [
    {
      value: `r/${top.name}`,
      text: `had the lowest scam-warning rate of Reddit's job subreddits in ${w.year}: ${num(top.warned)} warnings in ${num(top.hiring)} hiring posts (${pct(top.warned, top.hiring)}).`,
    },
    {
      value: `${listed.length} of ${ranked.length}`,
      text: `job subreddits with ${w.thresholds.minSubHiring}+ hiring posts made the safest list: ${listed.map((s) => `r/${s.name}`).join(", ")}.`,
    },
    {
      value: pct(w.scam.warned, w.hiring),
      text: `of all ${num(w.hiring)} hiring posts on the ${w.subredditCount} subreddits we read got a scam warning, the bar a subreddit had to beat.`,
    },
    {
      value: `r/${riskiest.name}`,
      text: `had the highest scam-warning rate of the ranked subreddits, at ${pct(riskiest.warned, riskiest.hiring)} of ${num(riskiest.hiring)} hiring posts.`,
    },
    {
      value: `r/${hiringTop.name}`,
      text: `had the largest share of real hiring posts: ${pct(hiringTop.hiring, hiringTop.read)} of the ${num(hiringTop.read)} posts we read there.`,
    },
  ];
}

/** Questions people ask, answered from the year's figures, for the page and its FAQPage data. */
export function safestFaq(w: WrappedData = SAFEST_DATA): { q: string; a: string }[] {
  const ranked = safestRanking(w);
  const listed = safestListed(w);
  if (ranked.length < 3) return [];
  const [top, second, third] = ranked;
  const noisy = ranked.filter((s) => !s.listed && s.warnRate <= overallWarnRate(w));
  const byHiring = mostHiringSubreddits(w);
  return [
    {
      q: "What is the safest subreddit to find a job on?",
      a: `In ${w.year}, r/${top.name}: ${pct(top.warned, top.hiring)} of its ${num(top.hiring)} hiring posts got a scam warning. Then r/${second.name} (${pct(second.warned, second.hiring)}) and r/${third.name} (${pct(third.warned, third.hiring)}). The whole list: ${listed.map((s) => `r/${s.name}`).join(", ")}.`,
    },
    {
      q: "How do you decide a Reddit job post is a scam?",
      a: `A language model reads every hiring post and scores it from 0 to 1 for how likely it is to be a scam, listing the red flags it found, like moving the chat to Telegram, asking for a fee or a too-good-to-be-true rate. A post scoring ${w.thresholds.warn} or more gets a scam warning, and ${w.thresholds.hide} or more is hidden as a likely scam. This ranking counts every post with a warning. A score is an opinion, not a verdict.`,
    },
    {
      q: "How does a subreddit make the list?",
      a: `It needs ${safestRule(w)}. Subreddits are then ranked by the share of their hiring posts with a scam warning, fewest first.`,
    },
    ...(noisy.length > 0
      ? [
          {
            q: `Why isn't r/${noisy[0].name} on the list?`,
            a: `Its scam-warning rate (${pct(noisy[0].warned, noisy[0].hiring)}) is low enough, but only ${pct(noisy[0].hiring, noisy[0].read)} of the posts we read there were someone hiring. The rest were questions, career talk and people offering their services, so we left it off.`,
          },
        ]
      : []),
    {
      q: "Which job subreddits have the most real hiring posts?",
      a: `Of the ranked subreddits, ${byHiring
        .slice(0, 3)
        .map((s) => `r/${s.name} (${pct(s.hiring, s.read)})`)
        .join(", ")}. Posts already tagged [For Hire] are skipped before they're read, so subreddits that tag strictly look more hiring-heavy than they feel.`,
    },
    {
      q: "I moderate one of these subreddits. Can I share this?",
      a: "Yes, please. Each subreddit on the list has its own link with its own preview image, and the figures can be quoted with a link to this page. If you'd like to add a quote about how your subreddit keeps scams out, send it and we'll put it next to your entry.",
    },
  ];
}
