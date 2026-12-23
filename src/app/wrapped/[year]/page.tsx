import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Faq } from "@/components/Faq";
import { KeyFacts } from "@/components/KeyFacts";
import { ProseSection } from "@/components/ProseSection";
import { SiteHeader } from "@/components/SiteHeader";
import { WrappedCardView } from "@/components/wrapped/WrappedCardView";
import { WrappedStory } from "@/components/wrapped/WrappedStory";
import { JsonLd, pageGraph } from "@/lib/jsonld";
import { MAKER, SITE_NAME, siteUrl } from "@/lib/site";
import { SAFEST_DATA, SAFEST_PATH, safestTitle } from "@/lib/safest-subreddits";
import { SCAM_GUIDE_PATH } from "@/lib/scam-report";
import { num, pct, STATS_PATH, statsDate } from "@/lib/stats";
import { BEST_SUBS_PATH, subredditPath, subredditProfile } from "@/lib/subreddits";
import {
  readerReports,
  safestSubreddits,
  sinceText,
  WRAPPED,
  wrappedCardPath,
  wrappedCards,
  wrappedFacts,
  wrappedFaq,
  wrappedFor,
  wrappedOgPath,
  wrappedPath,
  wrappedTitle,
  worldwideOdds,
  type WrappedData,
} from "@/lib/wrapped";

export const dynamicParams = false;

export function generateStaticParams() {
  return WRAPPED.map((w) => ({ year: String(w.year) }));
}

type Props = PageProps<"/wrapped/[year]">;

const describe = (w: WrappedData) =>
  `What ${num(w.read)} posts on Reddit's job subreddits said in ${w.year}: only ${pct(w.hiring, w.read)} were hiring, ${worldwideOdds(w)} remote jobs was open worldwide, and ${num(w.scam.warned)} got a scam warning. Plus pay, skills and the safest subreddits.`;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const w = wrappedFor((await params).year);
  if (!w) return {};
  const title = wrappedTitle(w);
  const description = describe(w);
  const image = wrappedOgPath(w.year, "intro");
  return {
    title,
    description,
    alternates: { canonical: wrappedPath(w.year) },
    // A page-level openGraph replaces the inherited one, so the shared fields are listed again.
    openGraph: { type: "article", siteName: SITE_NAME, title, description, url: wrappedPath(w.year), locale: "en_GB", images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

export default async function WrappedPage({ params }: Props) {
  const w = wrappedFor((await params).year);
  if (!w) notFound();
  const cards = wrappedCards(w);
  const subs = safestSubreddits(w);
  const scripts = w.scam.scripts.filter((s) => s.n > 0);
  const reports = readerReports(w);
  const faq = wrappedFaq(w);
  const title = wrappedTitle(w);
  const pageUrl = new URL(wrappedPath(w.year), siteUrl()).toString();

  return (
    <>
      <SiteHeader />
      <main id="main" className="shell pt-10 pb-28 md:pt-16 md:pb-40">
        <h1 className="display">
          <span className="block text-[0.4em] tracking-[-0.03em]">reddit hiring</span>{" "}
          wrapped {w.year}
        </h1>
        <p className="mt-8 max-w-[52ch] text-lead font-bold md:mt-10">
          We read {num(w.read)} posts on Reddit&apos;s job subreddits in {w.year}. Only {pct(w.hiring, w.read)} were someone
          hiring. Here&apos;s the rest of the year, one card at a time.
        </p>

        <div className="mt-12 grid items-start gap-x-16 gap-y-14 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-5">
            <WrappedStory
              slides={cards.map((card) => (
                <WrappedCardView key={card.slug} w={w} card={card} />
              ))}
              labels={cards.map((c) => c.kicker)}
            />
          </div>
          <div className="min-w-0 lg:col-span-7">
            <KeyFacts facts={wrappedFacts(w).map((text) => ({ text }))} asOf={w.generatedAt} className="mt-0" />
            <section aria-labelledby="share-cards" className="mt-10 max-w-[66ch]">
              <h2 id="share-cards" className="text-lead font-bold tracking-tight">
                Share a card
              </h2>
              <p className="mt-1">Each card has its own link, with the card as its preview image. Or save it as a phone-sized image.</p>
              <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2">
                {cards.map((card) => (
                  <li key={card.slug}>
                    <Link href={wrappedCardPath(w.year, card.slug)} className="link tap font-bold">
                      {card.kicker}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>

        {subs.length > 0 && (
          <section aria-labelledby="safest" className="mt-24 md:mt-32">
            <h2 id="safest" className="head lowercase">
              the safest job subreddits of {w.year}
            </h2>
            <p className="mt-6 max-w-[62ch]">
              Every subreddit with {w.thresholds.minSubHiring} or more hiring posts, ranked by the share of those posts that got
              a scam warning, fewest first. The last column is how many of all the posts read there were someone hiring.
            </p>
            <div className="mt-8 max-w-[56rem] overflow-x-auto">
              <table className="w-full min-w-[34rem] border-collapse text-left tabular-nums">
                <thead>
                  <tr className="border-b-2 border-ink">
                    <th scope="col" className="py-2 pr-3">#</th>
                    <th scope="col" className="py-2 pr-3">Subreddit</th>
                    <th scope="col" className="py-2 pr-3 text-right">Hiring posts</th>
                    <th scope="col" className="py-2 pr-3 text-right">Scam warnings</th>
                    <th scope="col" className="py-2 pr-3 text-right">Warned</th>
                    <th scope="col" className="py-2 text-right">Posts hiring</th>
                  </tr>
                </thead>
                <tbody>
                  {subs.map((s, i) => (
                    <tr key={s.name} className="border-b border-surface-2">
                      <td className="py-2 pr-3 text-muted">{i + 1}</td>
                      <th scope="row" className="py-2 pr-3 font-bold">
                        {subredditProfile(s.name) ? (
                          <Link href={subredditPath(s.name)} className="link">
                            r/{s.name}
                          </Link>
                        ) : (
                          `r/${s.name}`
                        )}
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
            <p className="mt-4 max-w-[62ch] text-muted">
              Posts already tagged [For Hire] are skipped before they&apos;re read, so subreddits that use the tag look more
              hiring-heavy than they feel. More on each subreddit in the{" "}
              <Link href={BEST_SUBS_PATH} className="link font-bold">
                best subreddits for jobs
              </Link>
              .
            </p>
            {SAFEST_DATA.year === w.year && (
              <p className="mt-4 max-w-[62ch]">
                The subreddits that made the list, with the method and a link for each one to share, are in{" "}
                <Link href={SAFEST_PATH} className="link font-bold">
                  {safestTitle(w).toLowerCase()}
                </Link>
                .
              </p>
            )}
          </section>
        )}

        {scripts.length > 0 && (
          <section aria-labelledby="scripts" className="mt-24 md:mt-32">
            <h2 id="scripts" className="head lowercase">
              the scam scripts of {w.year}
            </h2>
            <p className="mt-6 max-w-[62ch]">
              {num(w.scam.warned)} hiring posts ({pct(w.scam.warned, w.hiring)}) got a scam warning, and {num(w.scam.likely)}{" "}
              scored high enough to be hidden as likely scams. These are the patterns behind the warnings. A post can follow
              more than one.
            </p>
            <ol className="mt-8 max-w-[56rem] space-y-4">
              {scripts.map((s, i) => (
                <li key={s.key} className="grid grid-cols-[2.5rem_1fr_auto] items-baseline gap-x-3 border-t-2 border-surface-2 pt-4">
                  <span className="text-muted tabular-nums">{i + 1}</span>
                  <span>
                    <strong>{s.label}</strong>
                    <span className="block text-muted">{s.text}</span>
                  </span>
                  <span className="text-right tabular-nums">
                    <strong>{num(s.n)}</strong> <span className="text-muted">{pct(s.n, w.scam.warned)}</span>
                  </span>
                </li>
              ))}
            </ol>
            <p className="mt-6 max-w-[62ch]">
              How to spot each one, with examples, is in the{" "}
              <Link href={SCAM_GUIDE_PATH} className="link font-bold">
                guide to Reddit job scams
              </Link>
              .
            </p>
          </section>
        )}

        <div className="mt-24 space-y-14 md:mt-32">
          <Faq items={faq} />
          <ProseSection id="method" title="How these are counted">
            <p>
              {SITE_NAME} reads every new post on {w.subredditCount} of Reddit&apos;s job subreddits. A language model decides
              what each post is, scores how likely it is to be a scam, and pulls out the role, pay, location and
              requirements. Posts already tagged [For Hire] or [Offer] are skipped, and posts that are clearly not hiring are
              set aside unread. Reposts and crossposts count once.
            </p>
            <p>
              This year&apos;s figures are the posts {sinceText(w)}, when regular collection started, to{" "}
              {statsDate(w.lastPost)}, plus a few older ones. Posts later deleted from Reddit still count here, which
              is why some figures are higher than on the{" "}
              <Link href={STATS_PATH} className="link font-bold">
                stats page
              </Link>
              . Remote figures are out of the {num(w.remote.graded)} hiring posts graded after the model started recording
              who a remote job is open to. Pay is the middle of each stated range, in US dollars only.
            </p>
            <p>
              The scam scripts group the model&apos;s red flags by keyword; {num(w.scam.unmatched)} warned posts matched none
              of them. A scam score is a model&apos;s opinion, not a verdict, so take exact numbers loosely.
              {reports
                ? ` Readers also reported ${num(reports.total)} of this year's hiring posts as filled, not really hiring or a scam.`
                : ""}
            </p>
            <p>
              Quote these freely, with a link here. Suggested citation: {MAKER.name} ({w.year}). {title}. {SITE_NAME}.{" "}
              {pageUrl}
            </p>
          </ProseSection>
        </div>

        <div className="mt-24">
          <p className="max-w-[48ch] text-lead">Every hiring post from Reddit, scam-checked, in one list.</p>
          <Link href="/" className="btn mt-8">
            See all jobs
          </Link>
        </div>
      </main>
      <JsonLd
        data={pageGraph({
          type: "WebPage",
          path: wrappedPath(w.year),
          name: title,
          description: describe(w),
          modified: w.generatedAt,
          faq,
        })}
      />
    </>
  );
}
