import type { Metadata } from "next";
import Link from "next/link";
import { Faq, type FaqItem } from "@/components/Faq";
import { KeyFacts, type Fact } from "@/components/KeyFacts";
import { ProseSection as Section } from "@/components/ProseSection";
import { ScamChecker } from "@/components/scam-checker/ScamChecker";
import { SiteHeader } from "@/components/SiteHeader";
import { getSubredditStats } from "@/lib/data";
import { JsonLd, toolGraph } from "@/lib/jsonld";
import { SCAM_GUIDE_PATH, scamReport } from "@/lib/scam-report";
import { CLASSIC_COUNT, CLASSIC_SIGNS, OTHER_SIGNS, SCAM_CHECKER_PATH, SCAM_CHECKER_PUBLISHED, SCAM_SIGNS } from "@/lib/scam-rules";
import { MAKER, SCAM_HIDE_THRESHOLD, SCAM_WARN_THRESHOLD, SITE_NAME } from "@/lib/site";
import { COLLECTED_SINCE } from "@/lib/subreddits";

const TITLE = "Is this job a scam? Free job offer scam checker";
const DESCRIPTION = `Paste any job offer from Reddit, WhatsApp, Telegram, LinkedIn or email and get a scam score and the red flags it shows, explained in plain words. Free, no sign-up, and nothing you paste leaves your browser.`;
const IMAGE = `${SCAM_CHECKER_PATH}/opengraph-image`;

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: SCAM_CHECKER_PATH },
  // A page-level openGraph replaces the inherited one, so the shared fields are listed again.
  openGraph: { type: "website", siteName: SITE_NAME, title: TITLE, description: DESCRIPTION, url: SCAM_CHECKER_PATH, locale: "en_GB", images: [IMAGE] },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: [IMAGE] },
};

const pct = (part: number, whole: number) => `${whole > 0 ? Math.round((part / whole) * 100) : 0}%`;

const classicList = CLASSIC_SIGNS.map((s) => s.label.toLowerCase()).join("; ");

const FAQ: FaqItem[] = [
  {
    q: "How can I tell if a job offer is a scam?",
    a: `Look for the ${CLASSIC_COUNT} classic signs: ${classicList}. One of them is a reason to slow down; two or more together is usually a scam. A real job tells you the task, the pay and who you'll work for before it asks anything of you.`,
  },
  {
    q: "Is a job offer on Telegram or WhatsApp a scam?",
    a: "Not always: plenty of real clients use chat apps. It's a warning sign when the offer has no real details and the chat app is the only way to reach them, and a near-certain scam once they ask for a deposit, a fee or crypto to unlock tasks.",
  },
  {
    q: "Do real employers ask you to pay a fee?",
    a: "No. Real employers don't charge registration fees, training fees, starter kits or deposits, and don't ask you to buy equipment for a refund later. Any offer that needs money from you before you're paid is a scam.",
  },
  {
    q: "Is getting paid in crypto a scam?",
    a: "Not on its own. Some real clients pay in USDT or Bitcoin, especially across borders. But crypto can't be reversed, so scammers prefer it, and any offer that asks you to buy, deposit or send crypto is almost always a scam.",
  },
  {
    q: "Someone wants to rent my LinkedIn or Upwork account. Is that legit?",
    a: "No. Renting out an account breaks the platform's rules, and whoever uses it works or moves money under your name. The bans, unpaid taxes and any fraud land on you, not them.",
  },
  {
    q: "Is the scam checker free? Do you keep what I paste?",
    a: "It's free, with no sign-up. The check runs in your browser with fixed rules, so the text you paste is never sent to a server or stored. A shared result only carries how many classic signs were found.",
  },
  {
    q: "How accurate is the scam checker?",
    a: `It finds the warning signs scams usually show, but it reads words, not intent. A careful scammer can avoid them, and an honest post can trip one. Treat a score of ${SCAM_WARN_THRESHOLD} or more as a reason to check closer and ${SCAM_HIDE_THRESHOLD} or more as a reason to stop, never as proof either way.`,
  },
  {
    q: "I already paid or sent my details. What now?",
    a: "Stop replying and don't send anything else. Call your bank now if you sent money or card details, change any password you shared and sign out other sessions, then report the offer to the platform you found it on and to your country's fraud reporting service.",
  },
];

/** The board's own figures, so the page has numbers an assistant can quote. Null when the stats didn't load. */
async function boardFacts(): Promise<{ facts: Fact[]; asOf: string | null }> {
  const stats = await getSubredditStats();
  if (!stats.ok || stats.subs.length === 0) return { facts: [], asOf: null };
  const report = scamReport(stats.subs);
  const s = report.totals;
  const top = report.flagKinds[0];
  return {
    asOf: stats.changedAt,
    facts: [
      { value: pct(s.likely, s.hiring), text: `of ${s.hiring} hiring posts ${SITE_NAME} graded on Reddit's job subreddits since ${COLLECTED_SINCE} scored as likely scams.` },
      ...(top ? [{ value: top.posts, text: `hiring posts on Reddit showed the most common warning sign we grade: ${top.label.toLowerCase()}.` }] : []),
    ],
  };
}

export default async function ScamCheckerPage() {
  const board = await boardFacts();
  const facts: Fact[] = [
    {
      value: SCAM_SIGNS.length,
      text: `warning signs are checked by the ${SITE_NAME} scam checker, including the ${CLASSIC_COUNT} classic signs of a job scam: ${classicList}.`,
    },
    {
      text: `The checker scores an offer from 0 to 1 on the same scale as the ${SITE_NAME} job board: ${SCAM_WARN_THRESHOLD} or more is a possible scam, ${SCAM_HIDE_THRESHOLD} or more a likely scam.`,
    },
    { text: "Nothing pasted into the checker leaves the browser: it runs on the page with fixed rules, no account and no server." },
    ...board.facts,
  ];

  return (
    <>
      <SiteHeader />
      <main id="main" className="shell pt-10 pb-28 md:pt-16 md:pb-40">
        <h1 className="display">is this job a scam?</h1>
        <p className="mt-8 max-w-[52ch] text-lead font-bold md:mt-10">
          Paste a job offer and get a scam score and the red flags in it, explained in plain words. Free, no sign-up.
        </p>
        <p className="mt-4 max-w-[60ch]">
          It checks for the {CLASSIC_COUNT} classic scam signs and {OTHER_SIGNS.length} more, the ones we see most in the
          Reddit posts {SITE_NAME} grades every day. The check runs in your browser, so whatever you paste stays on your
          device.
        </p>

        <div className="mt-10 max-w-[56rem] md:mt-14">
          <ScamChecker />
        </div>

        <KeyFacts facts={facts} asOf={board.asOf} className="mt-20 md:mt-28" />

        <div className="mt-20 space-y-14 md:mt-28">
          <Section id="classic" title={`The ${CLASSIC_COUNT} classic scam signs`}>
            <p>
              Almost every job scam we see shows at least one of these. The share card counts them: &ldquo;this offer has
              4 of the {CLASSIC_COUNT} classic scam signs&rdquo;.
            </p>
            <ol className="list-decimal space-y-5 pl-5">
              {CLASSIC_SIGNS.map((sign) => (
                <li key={sign.id}>
                  <h3 className="font-bold">{sign.label}</h3>
                  <p className="mt-1">{sign.explain}</p>
                </li>
              ))}
            </ol>
          </Section>

          <Section id="other" title="Other warning signs it checks">
            <ul className="space-y-5">
              {OTHER_SIGNS.map((sign) => (
                <li key={sign.id}>
                  <h3 className="font-bold">{sign.label}</h3>
                  <p className="mt-1">{sign.explain}</p>
                </li>
              ))}
            </ul>
          </Section>

          <Section id="normal" title="What isn't a red flag on its own">
            <p>Some things look odd but are how a lot of real freelance hiring works:</p>
            <ul className="list-disc space-y-2 pl-5">
              <li>Applying by DM, in the comments or on a chat app.</li>
              <li>A client who doesn&apos;t name a company. Many are individuals.</li>
              <li>Being paid in crypto. Being asked to buy or deposit crypto is a different matter.</li>
              <li>A short test task. A long unpaid one is free work.</li>
              <li>Requirements about location, language or equipment.</li>
            </ul>
          </Section>

          <Section id="how" title="How the checker works">
            <p>
              The checker reads the text you paste against a fixed list of words and phrases for each warning sign, in
              your browser. The same text always gets the same result. A &ldquo;never&rdquo; or &ldquo;don&apos;t&rdquo;
              just before a phrase cancels it, so &ldquo;we never ask for a fee&rdquo; doesn&apos;t count as asking for
              one.
            </p>
            <p>
              Each sign carries a weight, and the weights combine into a score from 0 to 1, so one strong sign like a
              fee is enough for a warning and several weak ones add up. The bands match the job board&apos;s: under{" "}
              {SCAM_WARN_THRESHOLD} is no warning, {SCAM_WARN_THRESHOLD} or more a possible scam, {SCAM_HIDE_THRESHOLD} or
              more a likely scam.
            </p>
            <p>
              The board itself is graded differently: a language model reads every Reddit post and lists the warning
              signs it sees, and the checker&apos;s rules are built from the signs it lists most. The checker can&apos;t
              see the poster&apos;s account or the comments, so it misses what a careful scammer leaves out. Use it to
              decide what to check, not as a verdict.
            </p>
            <p>
              Nothing is stored. The page counts that a check happened and its score, with no text, in Google
              Analytics. The <Link href="/privacy" className="link font-bold">privacy page</Link> has the details.
            </p>
          </Section>

          <Faq items={FAQ} />

          <Section id="more" title="Read more">
            <p>
              <Link href={SCAM_GUIDE_PATH} className="link font-bold">
                Reddit job scams: what we found
              </Link>{" "}
              has the figures behind these signs, subreddit by subreddit, and what to do if you&apos;ve already been
              caught.
            </p>
            <p>
              Built by{" "}
              <a className="link" href={MAKER.url} target="_blank" rel="noopener noreferrer">
                {MAKER.name}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
              , who runs {SITE_NAME}.
            </p>
          </Section>
        </div>

        <div className="mt-24">
          <p className="max-w-[48ch] text-lead">
            Want jobs that are already checked? The board scores every Reddit hiring post and hides likely scams.
          </p>
          <Link href="/" className="btn mt-8">
            See today&apos;s jobs
          </Link>
        </div>
      </main>
      <JsonLd
        data={toolGraph({
          path: SCAM_CHECKER_PATH,
          name: "Job scam checker",
          description: DESCRIPTION,
          published: SCAM_CHECKER_PUBLISHED,
          modified: board.asOf ?? undefined,
          image: IMAGE,
          features: SCAM_SIGNS.map((s) => s.label),
          faq: FAQ,
        })}
      />
    </>
  );
}
