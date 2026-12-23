import type { Metadata } from "next";
import Link from "next/link";
import { BackToTop } from "@/components/BackToTop";
import { boardPreview } from "@/components/board/filters";
import { JobBoard } from "@/components/board/JobBoard";
import { DataError } from "@/components/DataError";
import { LaunchBadges } from "@/components/LaunchBadges";
import { ExactTime } from "@/components/RelativeTime";
import { SiteHeader } from "@/components/SiteHeader";
import { getJobs } from "@/lib/data";
import { ARCHIVE_PATH } from "@/lib/archive";
import { countLabel } from "@/lib/format";
import { filterHubs, HUB_GROUPS } from "@/lib/hubs";
import { isExpired, isIndexable, isLikelyScam, isNsfw } from "@/lib/jobs";
import { homeCollection, JsonLd } from "@/lib/jsonld";
import { MARKDOWN_HOME_PATH } from "@/lib/markdown";
import { BEST_SUBS_PATH } from "@/lib/subreddits";
import { WRAPPED_LATEST, wrappedPath, wrappedTitle } from "@/lib/wrapped";

// How many of the newest indexable jobs the homepage's structured data lists.
const JSONLD_JOBS = 30;

export const metadata: Metadata = {
  // Declared here, not in the layout: a page's alternates replace the layout's.
  alternates: {
    canonical: "/",
    types: {
      "application/rss+xml": [{ url: "/feed.xml", title: "Newest jobs" }],
      "text/markdown": [{ url: MARKDOWN_HOME_PATH, title: "Newest jobs (Markdown)" }],
    },
  },
};

export default async function Home() {
  const result = await getJobs();

  let summary: React.ReactNode = null;
  let jsonLd: React.ReactNode = null;
  // Adult posts stay off the homepage altogether. The full list the board fetches leaves them out too (api/board).
  const jobs = result.ok ? result.jobs.filter((j) => !isNsfw(j)) : [];
  if (result.ok) {
    const at = Date.parse(result.fetchedAt);
    const open = jobs.filter((j) => !isExpired(j, at) && !isLikelyScam(j));
    const subs = new Set(open.map((j) => j.subreddit)).size;
    jsonLd = <JsonLd data={homeCollection(jobs.filter((j) => isIndexable(j, at)).slice(0, JSONLD_JOBS))} />;
    summary = (
      <>
        {countLabel(open.length, "open job")} from {countLabel(subs, "subreddit")}.
        {result.syncedAt && (
          <>
            {" "}
            Last updated <ExactTime iso={result.syncedAt} />.
          </>
        )}
      </>
    );
  }

  return (
    <>
      <div className="bg-mint text-mint-ink">
        <SiteHeader />
        <section className="shell pt-8 pb-12 md:pt-12 md:pb-16" aria-labelledby="page-title">
          <h1 id="page-title" className="display masthead-tag bracketed -ml-[0.04em] [--arm:0.3em] [--bw:0.085em]">
            <span className="block">reddit&apos;s job posts,</span>{" "}
            <span className="block">minus the noise.</span>
          </h1>
          <div className="rise mt-8 grid gap-x-10 gap-y-4 md:mt-10 md:grid-cols-12" style={{ "--delay": "260ms" } as React.CSSProperties}>
            <p className="text-lead md:col-span-7 lg:col-span-6">
              A Reddit job board with only the hiring posts. Most posts on r/forhire, r/hiring and the other job
              subreddits are people selling their own services. We read every post, list only the ones that are hiring,
              flag likely scams, and link back to the original.
            </p>
            <div className="self-end text-body md:col-span-5 md:text-right lg:col-span-6">
              {summary && <p>{summary}</p>}
              <p className="mt-2">
                Hiring?{" "}
                <Link href={`${BEST_SUBS_PATH}#hiring`} className="link font-bold">
                  Where to post your job
                </Link>
              </p>
              <p className="mt-2">
                New:{" "}
                <Link href={wrappedPath(WRAPPED_LATEST.year)} className="link font-bold">
                  {wrappedTitle(WRAPPED_LATEST)}
                </Link>
              </p>
            </div>
          </div>
        </section>
      </div>

      <main id="main">
        {result.ok ? (
          <JobBoard preview={boardPreview(jobs, Date.parse(result.fetchedAt))} fetchedAt={result.fetchedAt} hubs={filterHubs()} />
        ) : (
          <DataError />
        )}
      </main>
      <nav className="shell pt-20 pb-16 md:pt-28 md:pb-24" aria-labelledby="browse-title">
        <h2 id="browse-title" className="head lowercase">
          browse jobs by
        </h2>
        <div className="mt-8 grid gap-x-10 gap-y-12 md:mt-10 md:grid-cols-3">
          {HUB_GROUPS.map((group) => (
            <section key={group.title}>
              <h3 className="text-lead font-bold">{group.title}</h3>
              <ul className="mt-4 space-y-3">
                {group.links.map((link) => (
                  <li key={link.href}>
                    <Link href={link.href} prefetch={false} className="link tap">
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </nav>
      <p className="shell pb-16 text-center md:pb-24">
        <Link href={ARCHIVE_PATH} className="link font-bold">
          Browse every open job
        </Link>
      </p>
      {/* Here as well as on /press: some directories only count a badge on the homepage. */}
      <section className="shell pb-16 md:pb-24" aria-label="Listed on">
        <LaunchBadges className="justify-center" />
      </section>
      <BackToTop />
      {jsonLd}
    </>
  );
}
