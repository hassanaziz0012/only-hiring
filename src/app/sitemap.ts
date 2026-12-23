import type { MetadataRoute } from "next";
import { CHANNEL_COUNTRIES, CHANNELS_PATH, channelPath, OPEN_CHANNELS } from "@/lib/channels";
import { COUNTRIES } from "@/lib/countries";
import { CATEGORIES, categoryLive, isCategoryIndexable } from "@/lib/categories";
import { getJobs, getSiteStats, getSubredditStats } from "@/lib/data";
import { ARCHIVE_PAGE_SIZE, archivePath } from "@/lib/archive";
import { isIndexable } from "@/lib/jobs";
import { monthlyPath, MONTHLY_REPORTS } from "@/lib/monthly";
import { NEWSLETTER_PATH } from "@/lib/newsletter";
import { PRESS_PATH } from "@/lib/press";
import { SAFEST_DATA, SAFEST_PATH } from "@/lib/safest-subreddits";
import { SCAM_GUIDE_PATH } from "@/lib/scam-report";
import { SCAM_CHECKER_PATH } from "@/lib/scam-rules";
import { siteUrl } from "@/lib/site";
import { STATS_PATH } from "@/lib/stats";
import { WRAPPED, wrappedPath } from "@/lib/wrapped";
import { BEST_SUBS_PATH, isSubredditIndexable, subredditLive, subredditPath, SUBREDDITS } from "@/lib/subreddits";

// No changeFrequency or priority: Google ignores both.
export const dynamic = "force-static";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const url = (path: string) => new URL(path, base).toString();
  const [result, stats, siteStats] = await Promise.all([getJobs(), getSubredditStats(), getSiteStats()]);
  // The guides change when the pipeline's figures do.
  const guidesChanged = (stats.ok && stats.changedAt) || undefined;
  const at = result.ok ? Date.parse(result.fetchedAt) : 0;
  const listed = result.ok ? result.jobs.filter((job) => isIndexable(job, at)) : [];
  // Same rule as the subreddit pages' robots tag: only subreddits with enough open jobs.
  const subs = result.ok
    ? SUBREDDITS.map((s) => ({ s, live: subredditLive(result.jobs, s.name, at) })).filter(({ live }) => isSubredditIndexable(live))
    : [];
  const categories = result.ok
    ? [...CATEGORIES, ...COUNTRIES].map((c) => ({ c, live: categoryLive(result.jobs, c, at) })).filter(({ live }) => isCategoryIndexable(live))
    : [];

  return [
    // The homepage changes when a new job is listed, not on every deploy.
    { url: url("/"), lastModified: listed[0]?.postedAt ?? undefined },
    { url: url("/about") },
    ...Array.from({ length: Math.max(1, Math.ceil(listed.length / ARCHIVE_PAGE_SIZE)) }, (_, i) => ({
      url: url(archivePath(i + 1)),
      lastModified: i === 0 ? listed[0]?.postedAt ?? undefined : undefined,
    })),
    { url: url("/privacy") },
    { url: url(PRESS_PATH) },
    { url: url(NEWSLETTER_PATH) },
    { url: url(CHANNELS_PATH) },
    // Only the open ones: the rest are noindex (channels/[country]/page.tsx).
    ...CHANNEL_COUNTRIES.filter((c) => OPEN_CHANNELS[c.slug]).map((c) => ({ url: url(channelPath(c.slug)) })),
    { url: url(SCAM_CHECKER_PATH) },
    { url: url(SCAM_GUIDE_PATH), lastModified: guidesChanged },
    { url: url(BEST_SUBS_PATH), lastModified: guidesChanged },
    { url: url(SAFEST_PATH), lastModified: SAFEST_DATA.generatedAt },
    { url: url(STATS_PATH), lastModified: siteStats?.updatedAt ?? undefined },
    ...MONTHLY_REPORTS.map((r) => ({ url: url(monthlyPath(r.month)), lastModified: r.generatedAt })),
    ...WRAPPED.map((w) => ({ url: url(wrappedPath(w.year)), lastModified: w.generatedAt })),
    ...categories.map(({ c, live }) => ({ url: url(c.path), lastModified: live.open[0]?.postedAt ?? undefined })),
    ...subs.map(({ s, live }) => ({ url: url(subredditPath(s.name)), lastModified: live.open[0]?.postedAt ?? undefined })),
    ...listed.map((job) => ({ url: url(`/jobs/${job.id}`), lastModified: job.postedAt ?? undefined })),
  ];
}
