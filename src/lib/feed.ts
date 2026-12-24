import { feedSearch, filterSummary, filtersFromSearch, matches } from "@/components/board/filters";
import { formatPay } from "./format";
import { isExpired, isIndexable, type Job } from "./jobs";
import { SITE_DESCRIPTION, SITE_NAME, siteUrl } from "./site";
import { withUtm } from "./utm";

// RSS 2.0 feed of the newest open jobs, for feed readers and aggregators. A pure function of the job list: the build
// writes the unfiltered feed (/feed-all.xml), and the Worker builds filtered ones from /api/board (worker/feed.ts).
//
// It takes the board's query string, so /feed.xml?role=web_development&mode=remote lists what
// /?role=web_development&mode=remote shows, newest first.

const FEED_SIZE = 50;

const NO_APPLIED: ReadonlySet<string> = new Set();

// XML 1.0 forbids most control characters, even escaped, and one would break the whole feed for strict readers.
const escape = (s: string) =>
  s.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

// Feed readers' visits, told apart from the rest (src/lib/utm.ts). Only the item's link is tagged: its guid stays the
// clean address, so readers don't take a tagged link for a new item, and the page's canonical URL stays clean too.
const FEED_UTM = { source: "rss", medium: "feed", campaign: "job-feed" };

/** What a feed is built from: getJobs() at build time, or /api/board in the Worker. */
export type FeedSource = { ok: true; jobs: Job[]; fetchedAt: string; syncedAt: string | null } | { ok: false };

/** The feed for a board query string ("" for the whole feed), and whether the job list could be read. */
export function buildFeed(result: FeedSource, query: string, base: URL = siteUrl()): { ok: boolean; xml: string } {
  const url = (path: string) => new URL(path, base).toString();
  const at = result.ok ? Date.parse(result.fetchedAt) : 0;

  // A feed has no visitor whose applied jobs it could hide or show, so that filter is ignored (see feedSearch).
  const filters = { ...filtersFromSearch(query), applied: "all" as const };
  const search = feedSearch(filters);
  const summary = filterSummary(filters);

  // The set search engines get (no likely scams, adult or thin posts) minus expired ones, which search engines keep
  // for longer, narrowed by the board's filters.
  const jobs = result.ok
    ? result.jobs.filter((job) => isIndexable(job, at) && !isExpired(job, at) && matches(job, filters, NO_APPLIED)).slice(0, FEED_SIZE)
    : [];

  const items = jobs.map((job) => {
    const pay = formatPay(job);
    const description = pay.stated ? `${pay.text}. ${job.summary}` : job.summary;
    return `    <item>
      <title>${escape(`${job.jobTitle} (r/${job.subreddit})`)}</title>
      <link>${escape(withUtm(url(`/jobs/${job.id}`), FEED_UTM))}</link>
      <guid isPermaLink="true">${url(`/jobs/${job.id}`)}</guid>
      ${job.postedAt ? `<pubDate>${new Date(job.postedAt).toUTCString()}</pubDate>` : ""}
      <category>${escape(`r/${job.subreddit}`)}</category>
      <description>${escape(description)}</description>
    </item>`;
  });

  const title = summary ? `${SITE_NAME}: ${summary}` : `${SITE_NAME}: newest hiring posts from Reddit`;
  const description = summary ? `Newest hiring posts from Reddit with these filters: ${summary}. ${SITE_DESCRIPTION}` : SITE_DESCRIPTION;

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escape(title)}</title>
    <link>${escape(url(`/${search}`))}</link>
    <atom:link href="${escape(url(`/feed.xml${search}`))}" rel="self" type="application/rss+xml" />
    <description>${escape(description)}</description>
    <language>en-GB</language>
    ${result.ok && result.syncedAt ? `<lastBuildDate>${new Date(result.syncedAt).toUTCString()}</lastBuildDate>` : ""}
${items.join("\n")}
  </channel>
</rss>
`;

  return { ok: result.ok, xml };
}
