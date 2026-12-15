import type { Metadata } from "next";
import Link from "next/link";
import { Faq } from "@/components/Faq";
import { KeyFacts } from "@/components/KeyFacts";
import { ProseSection as Section } from "@/components/ProseSection";
import { SiteHeader } from "@/components/SiteHeader";
import { guideGraph, JsonLd } from "@/lib/jsonld";
import { SCAM_GUIDE_PATH } from "@/lib/scam-report";
import { SCAM_CHECKER_PATH } from "@/lib/scam-rules";
import { MAKER, SITE_NAME, siteUrl } from "@/lib/site";
import { num, pct, statsDate } from "@/lib/stats";
import { BEST_SUBS_PATH, subredditPath, subredditProfile } from "@/lib/subreddits";
import { mostHiringSubreddits, sinceText, wrappedCardPath, wrappedPath, wrappedTitle } from "@/lib/wrapped";
import {
  MOD_QUOTES,
  SAFEST_DATA as w,
  SAFEST_OG_PATH,
  SAFEST_PATH,
  safestAnchor,
  safestEntryPath,
  safestFacts,
  safestFaq,
  safestListed,
  safestRanking,
  safestRule,
  safestTitle,
  subSlug,
} from "@/lib/safest-subreddits";

/** When the guide was first published. Its figures change when Wrapped's snapshot does. */
const PUBLISHED = "2026-12-15";

const headline = safestTitle();

const description = (() => {
  const top = safestListed().slice(0, 3);
  return `Reddit's job subreddits ranked by scam rate and by the share of real hiring posts, from ${num(w.read)} posts read in ${w.year}. The safest: ${top.map((s) => `r/${s.name}`).join(", ")}.`;
})();

export const metadata: Metadata = {
  title: { absolute: `${headline}, ranked by scam rate` },
  description,
  alternates: { canonical: SAFEST_PATH },
  // A page-level openGraph replaces the inherited one, so the shared fields are listed again.
  openGraph: {
    type: "article",
    siteName: SITE_NAME,
    title: headline,
    description,
    url: SAFEST_PATH,
    locale: "en_GB",
    publishedTime: PUBLISHED,
    modifiedTime: w.generatedAt,
    images: [SAFEST_OG_PATH],
  },
  twitter: { card: "summary_large_image", title: headline, description, images: [SAFEST_OG_PATH] },
};

function SubName({ name }: { name: string }) {
  return subredditProfile(name) ? (
    <Link href={subredditPath(name)} className="link">
      r/{name}
    </Link>
  ) : (
    <>r/{name}</>
  );
}

export default function SafestSubredditsPage() {
  const ranking = safestRanking();
  const listed = ranking.filter((s) => s.listed);
  const byHiring = mostHiringSubreddits(w);
  const faq = safestFaq();
  const pageUrl = new URL(SAFEST_PATH, siteUrl()).toString();

  return (
    <>
      <SiteHeader />
      <main id="main" className="shell pt-10 pb-28 md:pt-16 md:pb-40">
        <article>
          <h1 className="display">
            <span className="block text-[0.4em] tracking-[-0.03em]">the safest job subreddits</span>
            of {w.year}
          </h1>
          {listed.length > 0 && (
            <p className="mt-8 max-w-[56ch] text-lead font-bold md:mt-10">
              The safest subreddits to find a job on in {w.year} were {listed.slice(0, 3).map((s) => `r/${s.name}`).join(", ")}:
              the fewest scam warnings per hiring post, and mostly real jobs.
            </p>
          )}
          <p className="mt-4 max-w-[60ch]">
            We read {num(w.read)} posts on {w.subredditCount} of Reddit&apos;s job subreddits {sinceText(w)} and scored every
            hiring post for how likely it is to be a scam. Here&apos;s how the subreddits compare, with the method below so
            anyone can check it.
          </p>
          <p className="mt-4 text-body text-muted">
            By{" "}
            <a className="link" href={MAKER.url} target="_blank" rel="noopener noreferrer">
              {MAKER.name}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
            . From the same figures as{" "}
            <Link href={wrappedPath(w.year)} className="link">
              {wrappedTitle(w)}
            </Link>
            , updated {statsDate(w.generatedAt)}.
          </p>

          <KeyFacts facts={safestFacts()} asOf={w.generatedAt} className="mt-14 md:mt-20" />

          <div className="mt-20 space-y-14 md:mt-28">
            <Section id="list" title="The list">
              <p>
                To make the list, a subreddit needed {safestRule()}. {listed.length} of the {ranking.length} ranked subreddits
                did. Each has its own link, with its own preview image, to share.
              </p>
              <ol className="space-y-6">
                {listed.map((s) => {
                  const quote = MOD_QUOTES[subSlug(s.name)];
                  return (
                    <li key={s.name} id={safestAnchor(s.name)} className="scroll-mt-24 border-t-2 border-surface-2 pt-4">
                      <h3 className="text-lead font-bold">
                        <span className="text-muted tabular-nums">{s.place}.</span> <SubName name={s.name} />
                      </h3>
                      <p className="mt-1 tabular-nums">
                        {num(s.warned)} scam warnings in {num(s.hiring)} hiring posts (<strong>{pct(s.warned, s.hiring)}</strong>
                        ), and {pct(s.hiring, s.read)} of the {num(s.read)} posts we read there were someone hiring.
                        {s.place !== s.rank && ` #${s.rank} of ${s.of} by scam rate alone.`}
                      </p>
                      {quote && (
                        <blockquote className="mt-3 border-l-4 border-surface-2 pl-4">
                          <p>&ldquo;{quote.text}&rdquo;</p>
                          <footer className="mt-1 text-muted">{quote.by}</footer>
                        </blockquote>
                      )}
                      <p className="mt-2 text-small">
                        <Link href={safestEntryPath(s.name)} className="link tap font-bold">
                          Share r/{s.name}&apos;s place on the list
                        </Link>
                      </p>
                    </li>
                  );
                })}
              </ol>
            </Section>

            <Section id="by-scams" title="Every subreddit, by scam rate">
              <p>
                Every subreddit with {w.thresholds.minSubHiring} or more hiring posts, ranked by the share of those posts that
                got a scam warning, fewest first. It&apos;s the same ranking as in {wrappedTitle(w)}.
              </p>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[34rem] text-left tabular-nums">
                  <caption className="sr-only">Job subreddits ranked by the share of hiring posts with a scam warning</caption>
                  <thead>
                    <tr className="border-b-2 border-surface-2">
                      <th scope="col" className="py-2 pr-3">#</th>
                      <th scope="col" className="py-2 pr-3">Subreddit</th>
                      <th scope="col" className="py-2 pr-3 text-right">Hiring posts</th>
                      <th scope="col" className="py-2 pr-3 text-right">Scam warnings</th>
                      <th scope="col" className="py-2 pr-3 text-right">Warned</th>
                      <th scope="col" className="py-2 text-right">Posts hiring</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ranking.map((s) => (
                      <tr key={s.name} id={s.listed ? undefined : safestAnchor(s.name)} className="scroll-mt-24 border-b border-surface-2">
                        <td className="py-2 pr-3 text-muted">{s.rank}</td>
                        <th scope="row" className="py-2 pr-3 font-bold">
                          <SubName name={s.name} />
                          {s.listed && <span className="ml-2 text-small font-normal text-muted">on the list</span>}
                        </th>
                        <td className="py-2 pr-3 text-right">{num(s.hiring)}</td>
                        <td className="py-2 pr-3 text-right">{num(s.warned)}</td>
                        <td className="py-2 pr-3 text-right font-bold">{pct(s.warned, s.hiring)}</td>
                        <td className="py-2 text-right">{pct(s.hiring, s.read)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p>
                Across all {w.subredditCount} subreddits, {pct(w.scam.warned, w.hiring)} of {num(w.hiring)} hiring posts got a
                scam warning.
              </p>
            </Section>

            <Section id="by-hiring" title="Every subreddit, by real hiring posts">
              <p>
                The same subreddits ranked the other way: the share of all the posts we read there that were someone hiring,
                rather than questions, career talk or people selling their services.
              </p>
              <ol className="space-y-2">
                {byHiring.map((s, i) => (
                  <li key={s.name} className="flex items-baseline justify-between gap-4 border-b border-surface-2 pb-2">
                    <span>
                      <span className="text-muted tabular-nums">{i + 1}.</span> <SubName name={s.name} />
                    </span>
                    <span className="text-right tabular-nums">
                      <strong>{pct(s.hiring, s.read)}</strong>{" "}
                      <span className="text-small text-muted">
                        {num(s.hiring)} of {num(s.read)}
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
              <p>
                Posts already tagged [For Hire] or [Offer] are skipped before they&apos;re read, so subreddits that tag strictly
                look more hiring-heavy than they feel. Where to look by the kind of work you do is in the{" "}
                <Link href={BEST_SUBS_PATH} className="link font-bold">
                  best subreddits for jobs
                </Link>
                .
              </p>
            </Section>

            <Faq items={faq} />

            <Section id="method" title="How we ranked them">
              <p>
                {SITE_NAME} collects every new post on {w.subredditCount} of Reddit&apos;s job subreddits. A language model reads
                each one, decides whether it&apos;s someone hiring, and scores each hiring post from 0 to 1 for how likely it is
                to be a scam, naming the red flags it found. <strong>A scam warning</strong> is a score of {w.thresholds.warn}{" "}
                or more; at {w.thresholds.hide} or more the post is hidden from the board as a likely scam. Both count here.
              </p>
              <p>
                <strong>Who&apos;s ranked:</strong> subreddits with at least {w.thresholds.minSubHiring} hiring posts, so a few
                posts can&apos;t swing a small subreddit to the top or bottom. <strong>The order:</strong> the share of hiring
                posts with a scam warning, fewest first; ties go to the subreddit with more hiring posts.{" "}
                <strong>The list:</strong> {safestRule()}, so a subreddit that is mostly questions can&apos;t make it on a low
                scam rate alone.
              </p>
              <p>
                The figures are every post {sinceText(w)}, when regular collection started, plus a few older ones, with reposts
                and crossposts counted once and posts later deleted from Reddit still counted. Posts tagged [For Hire] or
                [Offer] are skipped, and posts that are clearly not hiring are set aside unread and count as not hiring.
              </p>
              <p>
                A scam score is a model&apos;s opinion, not a verdict, and a warning often means a post asks for something risky
                (a chat on Telegram, an unpaid test) rather than that it&apos;s a scam. A subreddit&apos;s rate says more about
                its posters than its moderators, though rules like requiring a budget clearly help. The{" "}
                <Link href={SCAM_GUIDE_PATH} className="link font-bold">
                  guide to Reddit job scams
                </Link>{" "}
                explains the red flags, and the{" "}
                <Link href={SCAM_CHECKER_PATH} className="link font-bold">
                  scam checker
                </Link>{" "}
                checks any offer you&apos;re sent.
              </p>
              <p>
                Quote these freely, with a link here. Suggested citation: {MAKER.name} ({w.year}). {headline}. {SITE_NAME}.{" "}
                {pageUrl}
              </p>
            </Section>
          </div>
        </article>

        <div className="mt-24">
          <p className="max-w-[48ch] text-lead">Every hiring post from these subreddits, scam-checked, in one list.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/" className="btn">
              See all jobs
            </Link>
            <Link href={wrappedCardPath(w.year, "safest-subreddit")} className="btn btn-quiet">
              The Wrapped card
            </Link>
          </div>
        </div>
      </main>
      <JsonLd
        data={guideGraph({ path: SAFEST_PATH, headline, description, published: PUBLISHED, updated: w.generatedAt, image: SAFEST_OG_PATH, faq })}
      />
    </>
  );
}
