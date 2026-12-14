import Link from "next/link";
import { JobRow } from "@/components/JobRow";
import { SiteHeader } from "@/components/SiteHeader";
import { getJobs } from "@/lib/data";
import { workModeText } from "@/lib/format";
import { hasScamWarning, isExpired, isNsfw, type Job } from "@/lib/jobs";
import { EMPLOYMENT_LABELS, labelFor, ROLE_LABELS } from "@/lib/labels";

const SUGGESTED = 5;

/**
 * The newest open jobs with no scam warning, as of the build. The 404 page is one static file for every missing
 * URL, so it can't know which job was asked for: most misses are jobs taken off the board, and the freshest jobs
 * are the best stand-in.
 */
async function freshJobs(): Promise<Job[]> {
  const result = await getJobs();
  if (!result.ok) return [];
  const now = Date.parse(result.fetchedAt);
  return result.jobs.filter((job) => !isExpired(job, now) && !hasScamWarning(job) && !isNsfw(job)).slice(0, SUGGESTED);
}

export default async function NotFound() {
  const jobs = await freshJobs();

  return (
    <>
      <SiteHeader />
      <main id="main" className="shell pt-12 pb-32 md:pt-20">
        <h1 className="display">
          <span className="bracketed">not listed</span>
        </h1>
        <p className="mt-8 max-w-[52ch] text-lead">
          This page isn&apos;t on the board. If it was a job, it was probably filled, deleted on Reddit, or re-graded as
          not a job. The link may also be wrong.
        </p>

        {jobs.length > 0 && (
          <section className="mt-14 max-w-[64rem] md:mt-20" aria-labelledby="fresh-title">
            <h2 id="fresh-title" className="head lowercase">
              still open: the {jobs.length} newest
            </h2>
            <p className="mt-4 max-w-[60ch] text-muted">Posted most recently, and none of them carries a scam warning.</p>
            <ul className="mt-6 border-b-2 border-surface-2">
              {jobs.map((job) => (
                <JobRow
                  key={job.id}
                  job={job}
                  facets={[
                    `r/${job.subreddit}`,
                    labelFor(ROLE_LABELS, job.roleCategory),
                    labelFor(EMPLOYMENT_LABELS, job.employmentType),
                    workModeText(job, 3),
                  ]}
                />
              ))}
            </ul>
          </section>
        )}

        <div className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-4">
          <Link href="/" className="btn">
            See all jobs
          </Link>
          <Link href="/remote" className="link font-bold">
            Remote jobs
          </Link>
        </div>
      </main>
    </>
  );
}
