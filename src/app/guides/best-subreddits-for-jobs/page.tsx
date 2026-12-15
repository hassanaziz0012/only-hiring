import type { Metadata } from "next";
import Link from "next/link";
import { ProseSection as Section } from "@/components/ProseSection";
import { SiteHeader } from "@/components/SiteHeader";
import { DataError } from "@/components/DataError";
import { Faq, type FaqItem } from "@/components/Faq";
import { KeyFacts, type Fact } from "@/components/KeyFacts";
import { getJobs, getSubredditStats } from "@/lib/data";
import { countLabel } from "@/lib/format";
import { hasScamWarning, isExpired, isLikelyScam } from "@/lib/jobs";
import { guideGraph, JsonLd } from "@/lib/jsonld";
import { SAFEST_PATH, safestTitle } from "@/lib/safest-subreddits";
import { SCAM_GUIDE_PATH } from "@/lib/scam-report";
import { SCAM_CHECKER_PATH } from "@/lib/scam-rules";
import { EXPIRY_DAYS, MAKER, SITE_NAME } from "@/lib/site";
import {
  BEST_SUBS_PATH,
  COLLECTED_SINCE,
  MIN_PAY_SAMPLE,
  statsFor,
  subredditPath,
  SUBREDDITS,
  sumStats,
  typicalPay,
  type SubredditStats,
} from "@/lib/subreddits";

/** When the guide was first published. Its figures change with every deploy. */
const PUBLISHED = "2026-10-21";

const headline = "The best subreddits for jobs, ranked by real hiring posts";

const describe = (graded: number | null) =>
  `Which of Reddit's job subreddits are actually hiring, what they pay, and which are mostly noise.${graded ? ` From ${graded} posts we read across ${SUBREDDITS.length} subreddits.` : ""}`;

/** The profiled subreddits that have stats, each with its stats. */
function withStats(all: SubredditStats[]) {
  return SUBREDDITS.flatMap((profile) => {
    const stats = statsFor(all, profile.name);
    return stats && stats.graded > 0 ? [{ ...profile, stats }] : [];
  });
}

export async function generateMetadata(): Promise<Metadata> {
  const result = await getSubredditStats();
  const subs = result.ok ? withStats(result.subs) : [];
  const description = describe(subs.length > 0 ? sumStats(subs.map((s) => s.stats)).graded : null);
  return {
    title: { absolute: "Best subreddits for jobs, ranked by real hiring posts" },
    description,
    alternates: { canonical: BEST_SUBS_PATH },
    // A page-level openGraph replaces the inherited one, so the shared fields are listed again.
    openGraph: {
      type: "article",
      siteName: SITE_NAME,
      title: headline,
      description,
      url: BEST_SUBS_PATH,
      locale: "en_GB",
      publishedTime: PUBLISHED,
      modifiedTime: (result.ok && result.changedAt) || PUBLISHED,
      images: ["/opengraph-image"],
    },
    twitter: { card: "summary_large_image", title: headline, description, images: ["/opengraph-image"] },
  };
}

const pct = (part: number, whole: number) => `${whole > 0 ? Math.round((part / whole) * 100) : 0}%`;

const dateLabel = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** Where to start, by the kind of work. Subreddit names must have a profile in lib/subreddits. */
const PICKS = [
  {
    need: "Freelance work of any kind",
    subs: ["forhire", "hiring"],
    why: "The two big general boards. Titles are tagged, so the hiring posts are easy to find, and most of them state a rate.",
  },
  {
    need: "Quick paid tasks",
    subs: ["slavelabour", "DoneDirtCheap"],
    why: "Jobs that take an hour or two. The pay is low, but nearly every post is a real task.",
  },
  {
    need: "Art and illustration",
    subs: ["HungryArtists", "gameDevClassifieds"],
    why: "Commissions with the budget in the post on r/HungryArtists, and art for indie games on r/gameDevClassifieds.",
  },
  {
    need: "Graphic and UI design",
    subs: ["DesignJobs"],
    why: "Logos, app UI and web design, usually with the budget in the title.",
  },
  {
    need: "Writing",
    subs: ["HireaWriter"],
    why: "Mostly YouTube scripts. It's small, and some posts want a large unpaid writing test.",
  },
  {
    need: "Software development",
    subs: ["devjobs", "remotejs", "remotepython"],
    why: "Smaller boards where far more of the posts are hiring. r/developerjobs and r/softwareengineerjobs are bigger, but most of their posts aren't jobs.",
  },
  {
    need: "Salaried tech jobs",
    subs: ["jobbit", "RemoteJobs"],
    why: "Full-time roles at named companies, where you apply on the company's own site. Both are slow.",
  },
  {
    need: "AI and machine learning",
    subs: ["MachineLearningJobs", "remotepython"],
    why: "Contracts training and evaluating AI models at high hourly rates, and some salaried ML roles.",
  },
  {
    need: "Jobs in Pakistan",
    subs: ["hiringpakistan"],
    why: "One of the busiest subreddits we read, with on-site jobs in the big cities and remote work.",
  },
];

/** Subreddits where fewer than this share of the posts we read were hiring. */
const NOISY_SHARE = 0.25;

/** "a, b and c". */
const listNames = (names: string[]) =>
  names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

function SubLink({ name }: { name: string }) {
  return (
    <Link href={subredditPath(name)} className="link font-bold">
      r/{name}
    </Link>
  );
}

/** Open jobs per subreddit right now, from the jobs table. */
async function openCounts() {
  const result = await getJobs();
  if (!result.ok) return null;
  const now = Date.parse(result.fetchedAt);
  const counts = new Map<string, number>();
  let open = 0;
  let warned = 0;
  let hidden = 0;
  for (const job of result.jobs) {
    if (isExpired(job, now)) continue;
    if (isLikelyScam(job)) {
      hidden++;
      continue;
    }
    open++;
    if (hasScamWarning(job)) warned++;
    const key = job.subreddit.toLowerCase();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return { counts, open, warned, hidden };
}

export default async function BestSubredditsPage() {
  const [live, stats] = await Promise.all([openCounts(), getSubredditStats()]);
  const subs = stats.ok ? withStats(stats.subs) : [];
  if (subs.length === 0) {
    return (
      <>
        <SiteHeader />
        <main id="main" className="shell pt-10 pb-28 md:pt-16 md:pb-40">
          <h1 className="display">best subreddits for jobs</h1>
          <DataError />
        </main>
      </>
    );
  }
  const updated = (stats.ok && stats.changedAt) || PUBLISHED;
  const description = describe(sumStats(subs.map((s) => s.stats)).graded);
  const ranked = [...subs].sort((a, b) => b.stats.hiring - a.stats.hiring || a.name.localeCompare(b.name));
  const noisy = subs.filter((s) => s.stats.hiring / s.stats.graded < NOISY_SHARE).sort(
    (a, b) => a.stats.hiring / a.stats.graded - b.stats.hiring / b.stats.graded,
  );
  // Fixed prices first, then hourly rates, each by sample size.
  const paid = subs.flatMap((s) => {
    const pay = typicalPay(s.stats);
    return pay ? [{ s, pay }] : [];
  }).sort((a, b) => Number(a.pay.hourly) - Number(b.pay.hourly) || b.pay.n - a.pay.n);
  const all = sumStats(subs.map((s) => s.stats));
  const cleanest = ranked.filter((s) => s.stats.graded >= 20 && s.stats.hiring / s.stats.graded >= 0.9);

  const top = ranked[0];
  const pakistan = subs.find((x) => x.slug === "hiringpakistan");
  const facts: Fact[] = [
    { value: pct(all.hiring, all.graded), text: `of the ${all.graded} posts we read on ${subs.length} of Reddit's job subreddits were someone hiring (${all.hiring} posts).` },
    { value: `r/${top.name}`, text: `had the most hiring posts of any job subreddit, with ${top.stats.hiring}.` },
    ...(noisy.length > 0
      ? [{ value: noisy.length, text: `job subreddits had fewer than ${Math.round(NOISY_SHARE * 100)}% hiring posts, among them ${listNames(noisy.slice(0, 3).map((x) => `r/${x.name}`))}.` }]
      : []),
    { value: pct(all.payStated, all.hiring), text: `of the hiring posts said how much the job pays.` },
    ...(live ? [{ value: live.open, text: `jobs from these subreddits, posted in the last ${EXPIRY_DAYS} days, are open right now.` }] : []),
  ];
  const faq: FaqItem[] = [
    {
      q: "What are the best subreddits for finding a job?",
      a: `For freelance work of any kind, r/forhire and r/hiring. For quick paid tasks, r/slavelabour and r/DoneDirtCheap. For art, r/HungryArtists; for design, r/DesignJobs; for developers, r/devjobs, r/remotejs and r/remotepython. That's from ${all.graded} posts we read across ${subs.length} job subreddits, where r/${top.name} had the most hiring posts.`,
    },
    {
      q: "Has anyone actually found real work through Reddit?",
      a: `Yes. ${all.hiring} of the ${all.graded} posts we read (${pct(all.hiring, all.graded)}) were someone hiring, and ${pct(all.payStated, all.hiring)} of those named the pay. The trick is speed and fit: sort by New, reply early, and answer exactly what the post asks for.`,
    },
    {
      q: "Where do I find remote developer jobs on Reddit?",
      a: "r/devjobs, r/remotejs and r/remotepython are small, but most of their posts are real jobs. r/developerjobs and r/softwareengineerjobs are bigger, but most of their posts are questions and career talk rather than hiring. r/MachineLearningJobs has well-paid AI training and evaluation contracts.",
    },
    {
      q: "Is there a subreddit for remote jobs that hire worldwide?",
      a: "Not one that only lists them. Remote posts are spread across r/forhire, r/RemoteJobs, r/hiring, the developer boards and the small-gig boards, and most are limited to certain countries or don't say. Only Hiring's remote page pulls the remote posts from all of them and marks which are open worldwide.",
    },
    ...(pakistan
      ? [
          {
            q: "Does anyone actually get hired from r/hiringpakistan?",
            a: `Yes. We counted ${pakistan.stats.hiring} hiring posts there out of ${pakistan.stats.graded} we read, which makes it one of the busiest subreddits we follow, with on-site jobs in the big cities and remote work. Check each post the usual way: never pay a fee to get a job.`,
          },
        ]
      : []),
  ];

  return (
    <>
      <SiteHeader />
      <main id="main" className="shell pt-10 pb-28 md:pt-16 md:pb-40">
        <article>
          <h1 className="display">best subreddits for jobs</h1>
          <p className="mt-8 max-w-[56ch] text-lead font-bold md:mt-10">
            The best subreddits for jobs are r/forhire and r/hiring for freelance work, r/slavelabour for quick paid
            tasks, r/HungryArtists for art and r/devjobs for developers.
          </p>
          <p className="mt-4 max-w-[60ch]">
            We read {all.graded} posts from {subs.length} of Reddit&apos;s job subreddits to see which ones are actually
            hiring. Here&apos;s where to look, depending on the work you do.
          </p>
          <p className="mt-4 text-body text-muted">
            By{" "}
            <a className="link" href={MAKER.url} target="_blank" rel="noopener noreferrer">
              {MAKER.name}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
            . Figures from every post collected since {COLLECTED_SINCE}, updated {dateLabel(updated)}.
          </p>

          <KeyFacts facts={facts} asOf={updated} className="mt-14 md:mt-20" />

          <div className="mt-20 space-y-14 md:mt-28">
            <Section id="short" title="The short version">
              <p>
                Most job subreddits are crowded with people offering their own services, so the best ones are those where
                the hiring posts are easy to find and state the pay. By the kind of work:
              </p>
              <ul className="space-y-6">
                {PICKS.map((pick) => (
                  <li key={pick.need}>
                    <h3 className="font-bold">{pick.need}</h3>
                    <p className="mt-1">
                      {pick.subs.map((name, i) => (
                        <span key={name}>
                          {i > 0 && (i === pick.subs.length - 1 ? " and " : ", ")}
                          <SubLink name={name} />
                        </span>
                      ))}
                      . {pick.why}
                    </p>
                  </li>
                ))}
              </ul>
            </Section>

            <Section id="ranked" title="Every subreddit, ranked">
              <p>
                Ranked by how many hiring posts we found, with the share of posts that were hiring and the median pay
                where enough posts stated it.
                {live && ` The last column is live: jobs posted in the last ${EXPIRY_DAYS} days that are listed now.`}
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-left tabular-nums">
                  <caption className="sr-only">Hiring posts, share hiring, median pay and open jobs per subreddit</caption>
                  <thead>
                    <tr className="border-b-2 border-surface-2">
                      <th scope="col" className="py-2 pr-4 font-bold">
                        Subreddit
                      </th>
                      <th scope="col" className="py-2 pr-4 text-right font-bold">
                        Hiring posts
                      </th>
                      <th scope="col" className="py-2 pr-4 text-right font-bold">
                        Share hiring
                      </th>
                      <th scope="col" className="py-2 pr-4 text-right font-bold">
                        Median pay
                      </th>
                      {live && (
                        <th scope="col" className="py-2 text-right font-bold">
                          Open now
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {ranked.map((s) => {
                      const pay = typicalPay(s.stats);
                      return (
                        <tr key={s.slug} className="border-b border-surface-2">
                          <th scope="row" className="py-2 pr-4 font-normal">
                            <SubLink name={s.name} />
                          </th>
                          <td className="py-2 pr-4 text-right">{s.stats.hiring}</td>
                          <td className="py-2 pr-4 text-right">{pct(s.stats.hiring, s.stats.graded)}</td>
                          <td className="py-2 pr-4 text-right whitespace-nowrap">{pay ? pay.text : <span className="text-muted">–</span>}</td>
                          {live && <td className="py-2 text-right">{live.counts.get(s.slug) ?? 0}</td>}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p>
                The share counts only posts we read. Posts already tagged [For Hire] or [Offer] were skipped first, so on
                subreddits that tag strictly, like {listNames(cleanest.slice(0, 3).map((s) => `r/${s.name}`))}, nearly
                everything left was hiring.
              </p>
            </Section>

            <Section id="noise" title="Where most posts aren't jobs">
              <p>
                {noisy.length === 0
                  ? "Every subreddit we read was mostly hiring posts."
                  : `${countLabel(noisy.length, "subreddit")} with a job board's name turned out to be mostly something else.`}
              </p>
              <ul className="space-y-4">
                {noisy.map((s) => (
                  <li key={s.slug}>
                    <SubLink name={s.name} />: {s.stats.hiring} of {s.stats.graded} posts were hiring (
                    {pct(s.stats.hiring, s.stats.graded)}). The rest were mostly{" "}
                    {s.stats.discussion >= s.stats.forHire
                      ? "questions and career discussion"
                      : "people offering their services without tagging them"}
                    .
                  </li>
                ))}
              </ul>
              <p>
                They&apos;re still worth checking, since their hiring posts are often well-paid tech roles, but scrolling
                them yourself takes a while. That&apos;s the job {SITE_NAME} does: it reads every post and lists only the
                hiring ones.
              </p>
            </Section>

            <Section id="pay" title="What they pay">
              <p>
                Medians from hiring posts that stated a US-dollar amount, for subreddits with at least {MIN_PAY_SAMPLE}{" "}
                such posts. Fixed prices are per job, and the samples are small, so treat these as a rough guide.
              </p>
              <ul className="space-y-2">
                {paid.map(({ s, pay }) => (
                  <li key={s.slug} className="flex items-baseline justify-between gap-4 border-b border-surface-2 pb-2">
                    <SubLink name={s.name} />
                    <span className="text-right tabular-nums">
                      <span className="font-bold">{pay.text}</span>{" "}
                      <span className="text-small text-muted">from {pay.n} posts</span>
                    </span>
                  </li>
                ))}
              </ul>
              <p>
                The gap is the point: art and design commissions on <SubLink name="HungryArtists" /> and <SubLink name="DesignJobs" /> run to hundreds of dollars, while a task on <SubLink name="slavelabour" />{" "}
                or <SubLink name="DoneDirtCheap" /> is usually tens. Most subreddits don&apos;t make the list at all, because
                too few of their posts state pay.
              </p>
            </Section>

            <Section id="scams" title="Scams">
              <p>
                Outright scams are rare on these subreddits. Low pay and unpaid tests are much more common.
                {live &&
                  ` Right now, ${live.warned} of the ${live.open} open jobs carry a scam warning, and ${live.hidden} more ${
                    live.hidden === 1 ? "is" : "are"
                  } hidden as likely scams.`}
              </p>
              <p>
                Our{" "}
                <Link href={SCAM_GUIDE_PATH} className="link font-bold">
                  guide to Reddit job scams
                </Link>{" "}
                breaks it down by subreddit, with the warning signs we see most, and the{" "}
                <Link href={SCAM_CHECKER_PATH} className="link font-bold">
                  scam checker
                </Link>{" "}
                checks any offer you&apos;re sent. Which subreddits had the fewest scam warnings is in{" "}
                <Link href={SAFEST_PATH} className="link font-bold">
                  {safestTitle().toLowerCase()}
                </Link>
                .
              </p>
            </Section>

            <Section id="tips" title="Getting hired from a subreddit">
              <ul className="list-disc space-y-2 pl-5">
                <li>Sort by New and check often. The first good replies get read; later ones often don&apos;t.</li>
                <li>Read the subreddit&apos;s rules before you post or reply, and use its tags.</li>
                <li>Answer what the post asks: rates, a portfolio link, a code word. Generic replies get skipped.</li>
                <li>Agree on the work, the pay and how you&apos;ll be paid in writing, before you start.</li>
                <li>Never pay to get a job, and keep ID and bank details back until there&apos;s a real offer.</li>
              </ul>
            </Section>

            <Section id="hiring" title="Hiring? Where to post">
              <p>
                The same subreddits work from the other side. Pick from the short version above by the kind of work, and
                avoid the subreddits where most posts aren&apos;t jobs, where a hiring post sits among questions and
                self-promotion. Hiring posts on every subreddit here also appear on {SITE_NAME}, free and with nothing to
                sign up for.
              </p>
              <ul className="list-disc space-y-2 pl-5">
                <li>
                  State the pay. {pct(all.payStated, all.hiring)} of the hiring posts we read did, and posts with a rate in
                  the title are the easiest to find in a crowded feed.
                </li>
                <li>Use the subreddit&apos;s [Hiring] tag or flair, and read its rules first. Some require a budget.</li>
                <li>Say what the work is, what you need back and by when, and how to apply.</li>
                <li>
                  Leave out what reads like a scam: contact only through Telegram or WhatsApp, an unpaid test that&apos;s real
                  work, or a fee of any kind. We flag those posts, and hide the worst.
                </li>
              </ul>
            </Section>

            <Faq items={faq} />

            <Section id="method" title="How we got these numbers">
              <p>
                {SITE_NAME} collects new posts from the subreddits listed here, and skips the ones tagged [For Hire] or
                [Offer]. A language model reads each remaining post, decides whether it&apos;s hiring, and pulls out the
                role, pay and location. Posts that are clearly not hiring, judged from their flair or by a simple classifier
                trained on the model&apos;s earlier decisions, are set aside unread and count as not hiring. The figures above come from all {all.graded} posts collected since {COLLECTED_SINCE},
                with reposts and crossposts counted once, and they update as new posts come in.
              </p>
              <p>
                The model can be wrong, and some subreddits have only a handful of posts, so take the exact numbers loosely. The
                differences between subreddits are large enough to hold up.{" "}
                <Link href="/about" className="link font-bold">
                  How {SITE_NAME} works
                </Link>{" "}
                has more.
              </p>
            </Section>
          </div>
        </article>

        <div className="mt-24">
          <p className="max-w-[48ch] text-lead">
            The board lists the hiring posts from all {subs.length} subreddits in one place, newest first.
          </p>
          <Link href="/" className="btn mt-8">
            See all jobs
          </Link>
        </div>
      </main>
      <JsonLd data={guideGraph({ path: BEST_SUBS_PATH, headline, description, published: PUBLISHED, updated, image: "/opengraph-image", faq })} />
    </>
  );
}
