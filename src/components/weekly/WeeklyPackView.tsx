import Link from "next/link";
import { siteUrl } from "@/lib/site";
import {
  CREATORS_PATH,
  packCardPath,
  packCredit,
  packDate,
  packFileName,
  packPath,
  packText,
  packTitle,
  WEEKLY_PATH,
  weekLabel,
  type Pack,
} from "@/lib/weekly";
import { CopyText } from "./CopyText";

/**
 * One weekly pack: the jobs, then everything a creator needs to repost it (the plain text, the square image and the
 * credit line). Used by /weekly (the newest pack), /weekly/<week> and /weekly/<week>/<country>.
 */
export function WeeklyPackView({
  pack,
  variants,
  older,
  newer,
  latest,
}: {
  pack: Pack;
  /** The week's country variants, to link to. */
  variants: Pack[];
  /** The weeks either side, if there are packs for them. */
  older?: string | null;
  newer?: string | null;
  /** This is the newest week's pack. */
  latest: boolean;
}) {
  const base = siteUrl();
  const text = packText(pack, base);
  const card = packCardPath(pack.week, pack.country?.slug);
  const when = latest ? "this week" : `in ${weekLabel(pack.week).toLowerCase()}`;

  return (
    <>
      <p className="text-muted">
        <Link href={CREATORS_PATH} className="link tap font-bold text-ink">
          For creators
        </Link>{" "}
        · {weekLabel(pack.week)}
        {pack.country && (
          <>
            {" "}
            ·{" "}
            <Link href={packPath(pack.week)} className="link tap">
              worldwide list
            </Link>
          </>
        )}
      </p>
      <h1 className="head mt-4 max-w-[22ch] lowercase">{packTitle(pack, when)}</h1>
      <p className="mt-6 max-w-[60ch] text-lead">
        Week of {packDate(pack)}. Remote jobs from Reddit that{" "}
        {pack.country ? `people in ${pack.country.name} can apply for` : "anyone, anywhere can apply for"}, each one
        checked for scam signs, with pay first where the post states it. Free to repost with credit.
      </p>

      <div className="mt-12 grid items-start gap-x-16 gap-y-14 lg:grid-cols-12">
        <section aria-labelledby="the-jobs" className="min-w-0 lg:col-span-7">
          <h2 id="the-jobs" className="sr-only">
            The jobs
          </h2>
          <ol className="space-y-5">
            {pack.jobs.map((job, i) => (
              <li key={job.id} className="grid grid-cols-[2.25rem_1fr] gap-x-2 border-t-2 border-surface-2 pt-4">
                <span className="text-lead font-bold text-muted tabular-nums">{i + 1}</span>
                <div className="min-w-0">
                  <Link href={`/jobs/${job.id}`} className="link text-lead font-bold tracking-tight break-words">
                    {job.title}
                  </Link>
                  <p className="mt-1">
                    <strong>{job.pay ?? "Pay not stated"}</strong>
                    {job.role && <> · {job.role}</>}
                  </p>
                  <p className="text-small text-muted">
                    {job.where} · r/{job.subreddit}
                  </p>
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-8 max-w-[60ch] text-muted">
            Read each post before you apply, and never pay anyone to get a job. Every job links to its page here, which
            links to the original post on Reddit.
          </p>
        </section>

        <section aria-labelledby="repost" className="min-w-0 bg-mint p-6 text-mint-ink md:p-8 lg:col-span-5">
          <h2 id="repost" className="head lowercase">
            repost it
          </h2>
          <p className="mt-3">
            Free for your channel, group or video. Keep the credit line.{" "}
            <Link href={CREATORS_PATH} className="link font-bold">
              The terms
            </Link>
          </p>

          <h3 className="mt-8 text-lead font-bold tracking-tight">For WhatsApp and Telegram</h3>
          <div className="mt-3">
            <CopyText text={text} label="Copy as plain text" />
          </div>

          <h3 className="mt-10 text-lead font-bold tracking-tight">Square image</h3>
          <p className="mt-1">For Instagram, Facebook and WhatsApp Status. Post the links with it.</p>
          {/* eslint-disable-next-line @next/next/no-img-element -- a static PNG, already the size it's shown at */}
          <img
            src={card}
            alt={`${packTitle(pack)}: the list as an image`}
            width={1080}
            height={1080}
            loading="lazy"
            className="mt-4 h-auto w-full max-w-[28rem] border-2 border-mint-ink/20"
          />
          <a href={card} download={`${packFileName(pack)}.png`} className="btn mt-4">
            Download image
          </a>

          <h3 className="mt-10 text-lead font-bold tracking-tight">Credit line</h3>
          <p className="mt-1">On its own, for a video description or a post with your own list.</p>
          <div className="mt-3">
            <CopyText text={packCredit(pack, base)} label="Copy credit line" rows={3} />
          </div>
        </section>
      </div>

      {variants.length > 0 && (
        <section aria-labelledby="by-country" className="mt-20">
          <h2 id="by-country" className="text-lead font-bold tracking-tight">
            {pack.country ? "The list for another country" : "The list for your country"}
          </h2>
          <p className="mt-1 max-w-[60ch]">
            The jobs open worldwide plus the ones that name the country, the same way as the remote jobs page for each.
          </p>
          <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2">
            {variants
              .filter((v) => v.country?.slug !== pack.country?.slug)
              .map((v) => (
                <li key={v.country!.slug}>
                  <Link href={packPath(v.week, v.country!.slug)} className="link tap font-bold">
                    {v.country!.name}
                  </Link>
                </li>
              ))}
          </ul>
        </section>
      )}

      <nav aria-label="Other weeks" className="mt-14 flex flex-wrap gap-3">
        {older && (
          <Link href={packPath(older, pack.country?.slug)} className="btn btn-quiet">
            Week before
          </Link>
        )}
        {newer && (
          <Link href={packPath(newer, pack.country?.slug)} className="btn btn-quiet">
            Week after
          </Link>
        )}
        <Link href={`${WEEKLY_PATH}#archive`} className="btn btn-quiet">
          Every week
        </Link>
      </nav>
    </>
  );
}
