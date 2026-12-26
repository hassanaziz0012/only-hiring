import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DataError } from "@/components/DataError";
import { SiteHeader } from "@/components/SiteHeader";
import { getJobs } from "@/lib/data";
import { countLabel, formatPay } from "@/lib/format";
import { isIndexable, type Job } from "@/lib/jobs";
import { archiveGraph, JsonLd } from "@/lib/jsonld";
import { ARCHIVE_PAGE_SIZE, archivePath } from "@/lib/archive";
import { INDEX_DAYS_SUBSTANTIVE, SITE_NAME } from "@/lib/site";

// A plain, lightweight list of every indexable job, newest first, split into pages. It exists so crawlers can
// reach every job page in a few hops. /all-jobs is page 1 and /all-jobs/2 onwards the rest.

const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

async function listed(): Promise<Job[] | null> {
  const result = await getJobs();
  if (!result.ok) return null;
  const at = Date.parse(result.fetchedAt);
  return result.jobs.filter((job) => isIndexable(job, at));
}

const pageCount = (n: number) => Math.max(1, Math.ceil(n / ARCHIVE_PAGE_SIZE));

/** [] is page 1; ["2"] is page 2. Anything else, including "1", is not a page. */
function pageNumber(segments: string[] | undefined, pages: number): number | null {
  if (!segments || segments.length === 0) return 1;
  if (segments.length > 1 || !/^(?:[2-9]|[1-9]\d+)$/.test(segments[0])) return null;
  const n = Number(segments[0]);
  return n <= pages ? n : null;
}

export async function generateStaticParams() {
  const jobs = await listed();
  const pages = pageCount(jobs?.length ?? 0);
  return [{ page: [] }, ...Array.from({ length: pages - 1 }, (_, i) => ({ page: [String(i + 2)] }))];
}

export async function generateMetadata({ params }: PageProps<"/all-jobs/[[...page]]">): Promise<Metadata> {
  const jobs = await listed();
  const pages = pageCount(jobs?.length ?? 0);
  const n = pageNumber((await params).page, pages);
  if (n === null) return { title: "Page not found", robots: { index: false } };
  const path = archivePath(n);
  const title = n === 1 ? "All open jobs from Reddit" : `All open jobs from Reddit, page ${n}`;
  const description = `Hiring posts from the last ${INDEX_DAYS_SUBSTANTIVE} days that state their pay and describe the work, newest first: title, subreddit, date and pay. Page ${n} of ${pages}.`;
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { type: "website", siteName: SITE_NAME, title, description, url: path, locale: "en_GB", images: ["/opengraph-image"] },
    twitter: { card: "summary", title, description },
  };
}

export default async function AllJobsPage({ params }: PageProps<"/all-jobs/[[...page]]">) {
  const jobs = await listed();
  const pages = pageCount(jobs?.length ?? 0);
  const n = pageNumber((await params).page, pages);
  if (n === null) notFound();
  const slice = jobs ? jobs.slice((n - 1) * ARCHIVE_PAGE_SIZE, n * ARCHIVE_PAGE_SIZE) : [];

  const pager = (
    <nav className="flex flex-wrap items-baseline justify-between gap-4" aria-label="Pages">
      {n > 1 ? (
        <Link href={archivePath(n - 1)} rel="prev" className="link tap font-bold">
          Newer jobs
        </Link>
      ) : (
        <span />
      )}
      <span className="text-muted tabular-nums">
        Page {n} of {pages}
      </span>
      {n < pages ? (
        <Link href={archivePath(n + 1)} rel="next" className="link tap font-bold">
          Older jobs
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );

  return (
    <>
      <SiteHeader />
      <main id="main" className="shell pt-6 pb-28 md:pt-10 md:pb-40">
        <Link href="/" className="link tap text-body">
          Back to the job board
        </Link>
        <h1 className="mt-10 md:mt-14">
          <span className="display block lowercase">all jobs</span>{" "}
          <span className="mt-4 block text-lead font-bold">{n > 1 ? `Page ${n}` : "Every open hiring post from Reddit"}</span>
        </h1>
        {jobs ? (
          <>
            <p className="mt-6 max-w-[56ch] text-lead md:mt-8">
              {countLabel(jobs.length, "hiring post")} from the last {INDEX_DAYS_SUBSTANTIVE} days that state their pay and describe the work, newest
              first. Posts with little detail and likely scams are left out; the job board lists them. To filter by role, pay or work mode, use the{" "}
              <Link href="/" className="link font-bold">
                job board
              </Link>
              .
            </p>
            <div className="mt-10">{pager}</div>
            <ul className="mt-6 border-b-2 border-surface-2">
              {slice.map((job) => {
                const pay = formatPay(job);
                return (
                  <li
                    key={job.id}
                    className="grid gap-x-6 gap-y-1 border-t-2 border-surface-2 py-4 sm:grid-cols-[6.5rem_1fr_auto] sm:items-baseline"
                  >
                    <p className="text-small text-muted tabular-nums">
                      {job.postedAt ? <time dateTime={job.postedAt}>{DAY.format(new Date(job.postedAt))}</time> : "Undated"}
                    </p>
                    <p className="min-w-0">
                      <a href={`/jobs/${job.id}`} className="tap font-bold underline decoration-accent decoration-[0.08em] underline-offset-[0.18em]">
                        {job.jobTitle}
                      </a>
                      <span className="ml-2 text-small text-muted">r/{job.subreddit}</span>
                    </p>
                    {pay.stated && <p className="font-bold tabular-nums sm:text-right">{pay.text}</p>}
                  </li>
                );
              })}
            </ul>
            <div className="mt-6">{pager}</div>
          </>
        ) : (
          <DataError />
        )}
      </main>
      {jobs && <JsonLd data={archiveGraph({ path: archivePath(n), page: n, jobs: slice })} />}
    </>
  );
}
