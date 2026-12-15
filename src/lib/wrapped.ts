// "Reddit Hiring Wrapped": a year of Reddit's job subreddits as a deck of story cards, at /wrapped/<year>. Every
// figure comes from src/lib/wrapped-<year>.json, which scripts/wrapped.mjs snapshots from the pipeline's posts and
// the accounts database (npm run wrapped). This file turns those counts into the cards, the key facts, the FAQ and
// the subreddit ranking, so the page, each card's own page and its two images all say the same thing.

import data2026 from "./wrapped-2026.json";
import { num, pct, statsMonth } from "./stats";

type Count = { label: string; n: number };
type Median = { n: number; value: number } | null;

export type WrappedData = {
  year: number;
  generatedAt: string;
  firstPost: string;
  lastPost: string;
  /** "2026-10": the first month with regular collection. */
  collectingSince: string | null;
  thresholds: { clean: number; warn: number; hide: number; minSubHiring: number; minPaySample: number };
  read: number;
  subredditCount: number;
  hiring: number;
  /** What the posts that weren't hiring were, by the grader's post type ("prefiltered" if set aside unread). */
  postTypes: Count[];
  scam: {
    clean: number;
    warned: number;
    likely: number;
    removedByReddit: number;
    removedWarned: number;
    /** Of the warned posts, how many follow each script. A post can follow more than one. */
    scripts: { key: string; label: string; text: string; n: number }[];
    unmatched: number;
  };
  remote: { graded: number; remote: number; worldwide: number; restricted: number; regions: Count[] };
  roles: Count[];
  skills: Count[];
  pay: { stated: number; hourly: Median; fixed: Median; monthly: Median };
  weekdays: { label: string; n: number; days: number; perDay: number }[];
  tests: { graded: number; withTest: number; kinds: Count[] };
  subreddits: {
    name: string;
    read: number;
    hiring: number;
    warned: number;
    likely: number;
    hourly: { n: number; median: number } | null;
    fixed: { n: number; median: number } | null;
  }[];
  reports: { jobs: number; total: number; scam: number; filled: number; not_hiring: number; scam_jobs: number } | null;
};

/** Every year with a Wrapped, newest first. */
export const WRAPPED: WrappedData[] = [data2026 as WrappedData];

export const WRAPPED_LATEST = WRAPPED[0];

export const wrappedFor = (year: string | number) => WRAPPED.find((w) => String(w.year) === String(year));

export const wrappedPath = (year: number) => `/wrapped/${year}`;
export const wrappedCardPath = (year: number, slug: string) => `${wrappedPath(year)}/${slug}`;
/** A card as a link preview (1200×630). */
export const wrappedOgPath = (year: number, slug: string) => `${wrappedCardPath(year, slug)}/og.png`;
/** A card as a phone story (1080×1920), for saving and posting. */
export const wrappedStoryPath = (year: number, slug: string) => `${wrappedCardPath(year, slug)}/story.png`;

export const wrappedTitle = (w: WrappedData) => `Reddit Hiring Wrapped ${w.year}`;

/** Fewer reader reports than this and they say nothing, so they're left off the page. */
const MIN_REPORTS = 10;

const POST_TYPE_LABELS: Record<string, string> = {
  prefiltered: "Clearly not hiring",
  discussion_question: "Questions and discussion",
  for_hire_seeking_work: "People selling their services",
  spam_promotion: "Spam and promotion",
  unpaid_collaboration: "Unpaid collaboration",
};

/** "$35", "$87.50" rounded to "$88": a card has no room for cents. */
const dollars = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

/** The not-hiring post types, labelled, with "other" and stray types folded into "Something else". */
export function notHiring(w: WrappedData): Count[] {
  const rows = new Map<string, number>();
  for (const t of w.postTypes) {
    const label = POST_TYPE_LABELS[t.label] ?? "Something else";
    rows.set(label, (rows.get(label) ?? 0) + t.n);
  }
  return [...rows].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n);
}

/** "since October 2026", or "" if unknown. */
export const sinceText = (w: WrappedData) => (w.collectingSince ? `since ${statsMonth(`${w.collectingSince}-01T00:00:00Z`)}` : "");

/** "1 in 10": how rare an open-worldwide remote job was. */
export const worldwideOdds = (w: WrappedData) => `1 in ${Math.round(w.remote.remote / Math.max(1, w.remote.worldwide))}`;

export type RankedSub = {
  name: string;
  hiring: number;
  read: number;
  warned: number;
  likely: number;
  /** Share of hiring posts with a scam warning, 0–1. */
  warnRate: number;
  /** Share of the posts read there that were someone hiring, 0–1. */
  hiringShare: number;
};

/** "The safest job subreddits" also asks that at least this share of a subreddit's posts were someone hiring. */
export const SAFE_MIN_HIRING_SHARE = 0.25;
/** At most this many subreddits make the list. */
export const SAFE_LIST_MAX = 10;

/** Share of all hiring posts, on every subreddit read, with a scam warning, 0–1: the bar for the safest list. */
export const overallWarnRate = (w: WrappedData) => w.scam.warned / Math.max(1, w.hiring);

/**
 * Every subreddit with enough hiring posts to rank, fewest scam warnings per hiring post first. This one ranking is
 * behind Wrapped's "Fewest scams" card and table and the safest job subreddits guide, so they always agree.
 */
export function safestSubreddits(w: WrappedData): RankedSub[] {
  return w.subreddits
    .filter((s) => s.hiring >= w.thresholds.minSubHiring)
    .map((s) => ({
      name: s.name,
      hiring: s.hiring,
      read: s.read,
      warned: s.warned,
      likely: s.likely,
      warnRate: s.warned / s.hiring,
      hiringShare: s.hiring / Math.max(1, s.read),
    }))
    .sort((a, b) => a.warnRate - b.warnRate || b.hiring - a.hiring || a.name.localeCompare(b.name));
}

/** Whether a ranked subreddit makes "the safest job subreddits": fewer scams than average, and mostly not noise. */
export const isSafe = (w: WrappedData, s: RankedSub) =>
  s.warnRate <= overallWarnRate(w) && s.hiringShare >= SAFE_MIN_HIRING_SHARE;

/** "The safest job subreddits of <year>": the ranking's subreddits that pass isSafe, in ranking order. */
export const safestList = (w: WrappedData) => safestSubreddits(w).filter((s) => isSafe(w, s)).slice(0, SAFE_LIST_MAX);

/** The same subreddits ranked the other way: the largest share of real hiring posts first. */
export const mostHiringSubreddits = (w: WrappedData) =>
  [...safestSubreddits(w)].sort((a, b) => b.hiringShare - a.hiringShare || b.hiring - a.hiring || a.name.localeCompare(b.name));

/** Subreddits by median hourly pay in US dollars, for those with enough hourly posts. */
export function bestPaying(w: WrappedData): { name: string; median: number; n: number }[] {
  return w.subreddits
    .filter((s) => s.hourly)
    .map((s) => ({ name: s.name, median: s.hourly!.median, n: s.hourly!.n }))
    .sort((a, b) => b.median - a.median);
}

export const busiestDays = (w: WrappedData) => [...w.weekdays].sort((a, b) => b.perDay - a.perDay);

export const readerReports = (w: WrappedData) => (w.reports && w.reports.total >= MIN_REPORTS ? w.reports : null);

/** Each card theme's colours, fixed rather than the site's light and dark ones, so a card looks like its image. */
export const WRAPPED_THEMES: Record<WrappedCard["theme"], { bg: string; ink: string; accent: string; soft: string }> = {
  mint: { bg: "#c3edce", ink: "#0a0a0a", accent: "#1f6b3a", soft: "#9fd9b0" },
  pink: { bg: "#f8c7c9", ink: "#0a0a0a", accent: "#9e1f2a", soft: "#eea9ad" },
  green: { bg: "#1f6b3a", ink: "#ffffff", accent: "#c3edce", soft: "#2f8550" },
  ink: { bg: "#0a0a0a", ink: "#f8f8f8", accent: "#c3edce", soft: "#2a2a2a" },
};

/** One story card. `rows` is an optional short ranked list under the headline figure. */
export type WrappedCard = {
  slug: string;
  theme: "mint" | "pink" | "green" | "ink";
  /** A short label above the figure: "Scams", "Pay". */
  kicker: string;
  /** The big figure or name. */
  value: string;
  /** The sentence the figure starts. */
  text: string;
  /** A line of context under it. */
  detail?: string;
  rows?: { label: string; value: string }[];
  /** The text for a share sheet or a post: the card as one quotable sentence. */
  share: string;
};

/** The cards, in story order. Cards whose figures the data can't support are left out. */
export function wrappedCards(w: WrappedData): WrappedCard[] {
  const cards: WrappedCard[] = [];
  const since = sinceText(w);
  const subs = safestSubreddits(w);
  const paying = bestPaying(w);
  const days = busiestDays(w);
  const scripts = w.scam.scripts.filter((s) => s.n > 0);
  const warnedShare = pct(w.scam.warned, w.hiring);

  cards.push({
    slug: "intro",
    theme: "green",
    kicker: "The year in job posts",
    value: num(w.read),
    text: "Reddit job posts, read one by one",
    detail: `From ${w.subredditCount} job subreddits ${since}. Here's what they said.`,
    rows: [
      { label: "Someone actually hiring", value: pct(w.hiring, w.read) },
      { label: "Remote jobs open worldwide", value: worldwideOdds(w) },
      { label: "Hiring posts with a scam warning", value: num(w.scam.warned) },
    ],
    share: `We read ${num(w.read)} Reddit job posts in ${w.year}. Only ${pct(w.hiring, w.read)} were someone hiring.`,
  });

  const other = notHiring(w);
  cards.push({
    slug: "hiring",
    theme: "mint",
    kicker: "Who was really hiring",
    value: pct(w.hiring, w.read),
    text: "of posts on Reddit's job subreddits were someone actually hiring",
    detail: `${num(w.hiring)} of ${num(w.read)} posts. The rest:`,
    rows: other.slice(0, 4).map((r) => ({ label: r.label, value: num(r.n) })),
    share: `Only ${pct(w.hiring, w.read)} of posts on Reddit's job subreddits in ${w.year} were someone hiring (${num(w.hiring)} of ${num(w.read)}).`,
  });

  if (w.remote.remote > 0 && w.remote.worldwide > 0) {
    cards.push({
      slug: "worldwide",
      theme: "pink",
      kicker: "Remote, but for who?",
      value: worldwideOdds(w),
      text: "remote jobs on Reddit was open to anyone, anywhere",
      detail: `${num(w.remote.worldwide)} of ${num(w.remote.remote)} remote hiring posts said so. ${num(w.remote.restricted)} named certain countries, and the rest didn't say.`,
      share: `Only ${worldwideOdds(w)} remote jobs posted on Reddit in ${w.year} was open worldwide (${num(w.remote.worldwide)} of ${num(w.remote.remote)}).`,
    });
  }

  if (w.remote.regions.length >= 3) {
    const [top] = w.remote.regions;
    cards.push({
      slug: "countries",
      theme: "ink",
      kicker: "Where you had to live",
      value: top.label,
      text: "was the country remote jobs asked for most",
      detail: `Of ${num(w.remote.restricted)} remote jobs open to certain countries only, the ones they named:`,
      rows: w.remote.regions.slice(0, 6).map((r) => ({ label: r.label, value: num(r.n) })),
      share: `Remote jobs on Reddit that only hire from certain countries asked for the ${top.label} most in ${w.year} (${num(top.n)} of ${num(w.remote.restricted)}), then ${w.remote.regions[1].label} and ${w.remote.regions[2].label}.`,
    });
  }

  if (w.roles.length >= 3) {
    const [top] = w.roles;
    cards.push({
      slug: "roles",
      theme: "mint",
      kicker: "Most hired for",
      value: top.label,
      text: `topped the year, in ${num(top.n)} hiring posts`,
      rows: w.roles.slice(1, 6).map((r) => ({ label: r.label, value: num(r.n) })),
      share: `${top.label} was the most hired-for kind of work on Reddit in ${w.year}, in ${num(top.n)} of ${num(w.hiring)} hiring posts.`,
    });
  }

  if (w.skills.length >= 3) {
    const [top] = w.skills;
    cards.push({
      slug: "skill",
      theme: "green",
      kicker: "Most in-demand skill",
      value: top.label,
      text: `was named in ${num(top.n)} hiring posts, more than any other skill`,
      rows: w.skills.slice(1, 6).map((r) => ({ label: r.label, value: num(r.n) })),
      share: `The most in-demand skill in Reddit hiring posts in ${w.year}: ${top.label}, in ${num(top.n)} posts.`,
    });
  }

  if (w.pay.hourly) {
    const unstated = w.hiring - w.pay.stated;
    cards.push({
      slug: "pay",
      theme: "pink",
      kicker: "What it paid",
      value: `${dollars(w.pay.hourly.value)}/hr`,
      text: "was the median hourly pay, where a post said it in US dollars",
      detail: `From ${num(w.pay.hourly.n)} hourly posts. ${pct(unstated, w.hiring)} of hiring posts (${num(unstated)}) never said what they pay.`,
      rows: [
        ...(w.pay.fixed ? [{ label: "Median fixed-price project", value: dollars(w.pay.fixed.value) }] : []),
        ...(w.pay.monthly ? [{ label: "Median monthly pay", value: dollars(w.pay.monthly.value) }] : []),
      ],
      share: `The median hourly pay in Reddit hiring posts in ${w.year} was ${dollars(w.pay.hourly.value)}/hr (USD, ${num(w.pay.hourly.n)} posts). ${pct(unstated, w.hiring)} didn't say what they pay.`,
    });
  }

  if (paying.length >= 2) {
    const [top] = paying;
    cards.push({
      slug: "best-paying",
      theme: "ink",
      kicker: "Best-paying subreddit",
      value: `r/${top.name}`,
      text: `paid best: a median ${dollars(top.median)} an hour`,
      detail: `Median hourly pay in US dollars, for subreddits with ${w.thresholds.minPaySample} or more hourly posts:`,
      rows: paying.slice(0, 5).map((s) => ({ label: `r/${s.name}`, value: `${dollars(s.median)}/hr` })),
      share: `The best-paying job subreddit on Reddit in ${w.year}: r/${top.name}, with a median ${dollars(top.median)}/hr.`,
    });
  }

  if (w.tests.withTest > 0) {
    const unstated = w.tests.kinds.find((k) => k.label === "pay_not_stated")?.n ?? 0;
    const unpaid = w.tests.kinds.find((k) => k.label === "unpaid")?.n ?? 0;
    cards.push({
      slug: "test-tasks",
      theme: "mint",
      kicker: "Prove it first",
      value: pct(w.tests.withTest, w.tests.graded),
      text: "of hiring posts asked for a test task before hiring",
      detail: `${num(w.tests.withTest)} posts. ${pct(unstated + unpaid, w.tests.withTest)} of them didn't say the test was paid, or said it wasn't.`,
      share: `${pct(w.tests.withTest, w.tests.graded)} of Reddit hiring posts in ${w.year} asked for a test task, and ${pct(unstated + unpaid, w.tests.withTest)} of those didn't say it was paid.`,
    });
  }

  if (days.length === 7 && days[0].perDay > 0) {
    const quiet = days.at(-1)!;
    cards.push({
      slug: "busiest-day",
      theme: "green",
      kicker: "Best day to look",
      value: days[0].label,
      text: `was the busiest day for hiring posts: ${days[0].perDay} a day on average`,
      detail: `${quiet.label} was the quietest, with ${quiet.perDay}. Days in UTC.`,
      rows: days.slice(0, 4).map((d) => ({ label: d.label, value: `${d.perDay} a day` })),
      share: `The busiest day for Reddit hiring posts in ${w.year} was ${days[0].label} (${days[0].perDay} a day). ${quiet.label} was the quietest.`,
    });
  }

  cards.push({
    slug: "scams",
    theme: "pink",
    kicker: "Scam warnings",
    value: num(w.scam.warned),
    text: `hiring posts got a scam warning: ${warnedShare} of them`,
    detail: `${num(w.scam.likely)} scored high enough to be hidden as likely scams. Reddit itself removed ${num(w.scam.removedByReddit)} hiring posts.`,
    share: `${num(w.scam.warned)} Reddit hiring posts (${warnedShare}) got a scam warning in ${w.year}, and ${num(w.scam.likely)} were likely scams.`,
  });

  if (scripts.length >= 3) {
    const [top] = scripts;
    cards.push({
      slug: "scam-script",
      theme: "ink",
      kicker: `The scam script of ${w.year}`,
      value: top.label,
      text: `showed up in ${num(top.n)} of ${num(w.scam.warned)} posts with a scam warning (${pct(top.n, w.scam.warned)})`,
      detail: top.text,
      rows: scripts.slice(1, 5).map((s) => ({ label: s.label, value: num(s.n) })),
      share: `The most common scam script in Reddit hiring posts in ${w.year}: "${top.label}" (${top.text.toLowerCase()}), in ${pct(top.n, w.scam.warned)} of posts with a scam warning.`,
    });
  }

  if (subs.length >= 3) {
    const [top] = subs;
    cards.push({
      slug: "safest-subreddit",
      theme: "mint",
      kicker: "Fewest scams",
      value: `r/${top.name}`,
      text: `had the fewest scams: ${num(top.warned)} warnings in ${num(top.hiring)} hiring posts`,
      detail: `Share of hiring posts with a scam warning, for subreddits with ${w.thresholds.minSubHiring}+ hiring posts:`,
      rows: subs.slice(0, 5).map((s) => ({ label: `r/${s.name}`, value: pct(s.warned, s.hiring) })),
      share: `The job subreddit with the fewest scams in ${w.year}: r/${top.name}, with ${num(top.warned)} scam warnings in ${num(top.hiring)} hiring posts.`,
    });
  }

  cards.push({
    slug: "outro",
    theme: "green",
    kicker: "That's the year",
    value: "only hiring",
    text: "Every hiring post from Reddit, scam-checked, minus the noise",
    detail: "Free, no sign-up. New jobs every few hours.",
    share: `Reddit Hiring Wrapped ${w.year}: what ${num(w.read)} Reddit job posts said about hiring, pay and scams.`,
  });

  return cards;
}

/** The card with this slug, or undefined. */
export const wrappedCard = (w: WrappedData, slug: string) => wrappedCards(w).find((c) => c.slug === slug);

/** The page's Key facts: whole sentences an assistant can quote alone. */
export function wrappedFacts(w: WrappedData): string[] {
  const since = sinceText(w);
  const scripts = w.scam.scripts.filter((s) => s.n > 0);
  const subs = safestSubreddits(w);
  const facts = [
    `${pct(w.hiring, w.read)} of the ${num(w.read)} posts read on ${w.subredditCount} Reddit job subreddits in ${w.year}${since ? ` (${since})` : ""} were someone hiring (${num(w.hiring)} posts).`,
  ];
  if (w.remote.worldwide > 0) {
    facts.push(`Only ${worldwideOdds(w)} remote hiring posts was open worldwide: ${num(w.remote.worldwide)} of ${num(w.remote.remote)}.`);
  }
  facts.push(
    `${num(w.scam.warned)} hiring posts (${pct(w.scam.warned, w.hiring)}) got a scam warning${scripts[0] ? `, most often for "${scripts[0].label.toLowerCase()}" (${num(scripts[0].n)} posts)` : ""}.`,
  );
  if (w.pay.hourly) facts.push(`The median stated hourly pay was ${dollars(w.pay.hourly.value)} (US dollars, ${num(w.pay.hourly.n)} posts), and ${pct(w.hiring - w.pay.stated, w.hiring)} of hiring posts gave no pay at all.`);
  if (subs[0]) facts.push(`r/${subs[0].name} had the fewest scam warnings of the bigger job subreddits: ${num(subs[0].warned)} in ${num(subs[0].hiring)} hiring posts.`);
  return facts;
}

/** Questions people ask, answered from the year's figures, for the page and its FAQPage data. */
export function wrappedFaq(w: WrappedData): { q: string; a: string }[] {
  const scripts = w.scam.scripts.filter((s) => s.n > 0);
  const subs = safestSubreddits(w);
  const riskiest = [...subs].reverse();
  const paying = bestPaying(w);
  return [
    {
      q: `How many Reddit job posts were real hiring posts in ${w.year}?`,
      a: `${pct(w.hiring, w.read)}. Of ${num(w.read)} posts on ${w.subredditCount} job subreddits ${sinceText(w)}, ${num(w.hiring)} were someone hiring. The rest were people selling their own services, questions, spam and posts that were clearly not jobs.`,
    },
    ...(scripts.length > 0
      ? [
          {
            q: "What is the most common job scam on Reddit?",
            a: `In ${w.year}, the most common pattern behind a scam warning was "${scripts[0].label.toLowerCase()}": ${scripts[0].text.toLowerCase()}. It showed up in ${num(scripts[0].n)} of the ${num(w.scam.warned)} hiring posts with a scam warning.${scripts[1] ? ` Next came "${scripts[1].label.toLowerCase()}" (${num(scripts[1].n)}).` : ""}`,
          },
        ]
      : []),
    ...(subs.length >= 3
      ? [
          {
            q: "Which job subreddit has the fewest scams?",
            a: `Of the subreddits with ${w.thresholds.minSubHiring} or more hiring posts, r/${subs[0].name} had the lowest share with a scam warning (${pct(subs[0].warned, subs[0].hiring)}), then r/${subs[1].name} and r/${subs[2].name}. The highest was r/${riskiest[0].name}, at ${pct(riskiest[0].warned, riskiest[0].hiring)}.`,
          },
        ]
      : []),
    ...(w.remote.worldwide > 0
      ? [
          {
            q: "Can I apply to remote Reddit jobs from outside the US?",
            a: `Sometimes. Only ${worldwideOdds(w)} remote hiring posts said anyone, anywhere can apply (${num(w.remote.worldwide)} of ${num(w.remote.remote)}). ${num(w.remote.restricted)} named certain countries, most often ${w.remote.regions.slice(0, 3).map((r) => r.label).join(", ")}. The rest didn't say, so ask before you apply.`,
          },
        ]
      : []),
    ...(w.pay.hourly
      ? [
          {
            q: "How much do Reddit job posts pay?",
            a: `Where a post gave hourly pay in US dollars, the median was ${dollars(w.pay.hourly.value)} an hour (${num(w.pay.hourly.n)} posts)${w.pay.fixed ? `, and ${dollars(w.pay.fixed.value)} for a fixed-price project` : ""}. ${paying[0] ? `r/${paying[0].name} paid best, at ${dollars(paying[0].median)} an hour. ` : ""}${pct(w.hiring - w.pay.stated, w.hiring)} of hiring posts gave no pay at all.`,
          },
        ]
      : []),
    {
      q: "Can I use these numbers?",
      a: `Yes, with a link to this page. Every card has its own image to share, and the running figures, with a CSV, are on the stats page.`,
    },
  ];
}
