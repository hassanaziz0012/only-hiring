import type { Metadata } from "next";
import Link from "next/link";
import { Faq, type FaqItem } from "@/components/Faq";
import { ProseSection } from "@/components/ProseSection";
import { SiteHeader } from "@/components/SiteHeader";
import { COUNTRIES } from "@/lib/countries";
import { JsonLd, pageGraph } from "@/lib/jsonld";
import { MAKER, removalEmail, SITE_NAME, siteUrl } from "@/lib/site";
import { packDate, packPath, PACK_SIZE, WEEKLY_FEED_PATH, WEEKLY_LATEST_CARD_PATH, WEEKLY_PATH, CREATORS_PATH } from "@/lib/weekly";
import { latestPack, packCountries } from "@/lib/weekly-data";

// "For creators": what the weekly pack is and the terms for reposting it (marketing/growth-plan-1000-a-day.md,
// section 6; the outreach plan is in marketing/creator-outreach.md).

const TITLE = "Free remote jobs list for creators, every week";
const DESCRIPTION = `Run a YouTube channel, Facebook group, or Telegram or WhatsApp channel about online jobs? ${SITE_NAME} makes a free weekly list of ${PACK_SIZE} scam-checked remote jobs open worldwide, ready to repost with credit.`;

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: CREATORS_PATH },
  // A page-level openGraph replaces the inherited one, so the shared fields are listed again.
  openGraph: { type: "website", siteName: SITE_NAME, title: TITLE, description: DESCRIPTION, url: CREATORS_PATH, locale: "en_GB", images: [WEEKLY_LATEST_CARD_PATH] },
  twitter: { card: "summary", title: TITLE, description: DESCRIPTION, images: [WEEKLY_LATEST_CARD_PATH] },
};

const FAQ: FaqItem[] = [
  {
    q: "Is it really free to repost?",
    a: `Yes. Post the list in full or in part, in your channel, group, video, newsletter or status, including monetised ones. All we ask is the credit line with its link, so people can find the full posts and next week's list.`,
  },
  {
    q: "Where do the jobs come from?",
    a: `From public hiring posts on Reddit's job subreddits. ${SITE_NAME} reads every new post, keeps the ones where someone is hiring, and a language model scores each one for scam signs. The weekly list takes remote jobs posted in the two weeks before Monday that say anyone, anywhere can apply, with no scam warning, and puts the ones that state pay first.`,
  },
  {
    q: "Are the jobs guaranteed to be real?",
    a: "No. Every job is checked for scam signs and the risky ones are left out, but a check isn't a guarantee. Tell your audience to read the original post before applying and never to pay anyone to get a job. The text you copy already says so.",
  },
  {
    q: "Can I get a list for my country?",
    a: `Most weeks there are lists for ${COUNTRIES.map((c) => c.place?.name ?? c.name).join(", ")}: the jobs open worldwide plus the ones that name that country or its region. Kenya, Ghana and the rest of Africa are covered by the Africa list.`,
  },
];

export default function CreatorsPage() {
  const pack = latestPack();
  const variants = pack ? packCountries(pack.week) : [];
  const base = siteUrl();
  const abs = (path: string) => new URL(path, base).toString();
  const email = removalEmail();

  return (
    <>
      <SiteHeader />
      <main id="main" className="shell pt-10 pb-28 md:pt-16 md:pb-40">
        <h1 className="display">
          <span className="block text-[0.4em] tracking-[-0.03em]">for creators</span>
          free jobs to post
        </h1>
        <p className="mt-8 max-w-[56ch] text-lead font-bold md:mt-10">
          Run a YouTube channel, Facebook group, or Telegram or WhatsApp channel about online jobs? Every Monday we put
          together {PACK_SIZE} remote jobs that anyone, anywhere can apply for, checked for scams, ready to copy and post.
          Free, with credit.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href={WEEKLY_PATH} className="btn">
            {pack ? `This week's list (${packDate(pack)})` : "This week's list"}
          </Link>
          <a href={WEEKLY_FEED_PATH} className="btn btn-quiet">
            RSS feed
          </a>
        </div>

        <div className="mt-20 space-y-14 md:mt-28">
          <ProseSection id="what" title="What you get each week">
            <ul className="list-disc space-y-2 pl-5">
              <li>
                <strong>Plain text</strong> for WhatsApp and Telegram: short lines, a link per job, one click to copy.
              </li>
              <li>
                <strong>A square image</strong> of the list for Instagram, Facebook and WhatsApp Status. The newest is
                always at <a href={WEEKLY_LATEST_CARD_PATH} className="link font-bold break-all">{abs(WEEKLY_LATEST_CARD_PATH)}</a>.
              </li>
              <li>
                <strong>A credit line</strong> with a link, for a video description or a post with your own list.
              </li>
              <li>
                <strong>Country lists</strong>, when that week has jobs naming the country
                {variants.length > 0 && (
                  <>
                    {" "}
                    (this week:{" "}
                    {variants.map((v, i) => (
                      <span key={v.country!.slug}>
                        {i > 0 && ", "}
                        <Link href={packPath(v.week, v.country!.slug)} className="link">
                          {v.country!.name}
                        </Link>
                      </span>
                    ))}
                    )
                  </>
                )}
                .
              </li>
            </ul>
            <p>
              The list stays at{" "}
              <Link href={WEEKLY_PATH} className="link font-bold">
                {abs(WEEKLY_PATH)}
              </Link>{" "}
              and changes every Monday. Past weeks stay up at their own address. The{" "}
              <a href={WEEKLY_FEED_PATH} className="link font-bold">
                RSS feed
              </a>{" "}
              has each week&apos;s text, if you want to post it automatically.
            </p>
          </ProseSection>

          <ProseSection id="terms" title="Reposting terms">
            <ol className="list-decimal space-y-2 pl-5">
              <li>You can post the list, the image and the job summaries for free, in full or in part, including on monetised channels.</li>
              <li>
                Keep the credit line (&ldquo;List by {SITE_NAME}&rdquo; and its link) with the post, or say it in your
                video and put the link in the description.
              </li>
              <li>Don&apos;t change the pay, the location rules or other details of a job, and don&apos;t add jobs of your own under our name.</li>
              <li>Don&apos;t charge your audience to see the list, or to apply.</li>
              <li>Keep the safety line: read each post before applying, and never pay to get a job.</li>
            </ol>
            <p>
              The jobs are other people&apos;s posts on Reddit. We link to them, and we take a post down when its author
              asks. If a job you shared turns out to be a scam, tell us and we&apos;ll look at it.
            </p>
          </ProseSection>

          <Faq items={FAQ} />

          <ProseSection id="contact" title="Talk to us">
            <p>
              Want a list for another country, a different size, or a mention when your channel shares it? Message{" "}
              <a href={MAKER.url} className="link font-bold" target="_blank" rel="noopener noreferrer">
                {MAKER.name}
              </a>
              {email && (
                <>
                  {" "}
                  or email{" "}
                  <a href={`mailto:${email}`} className="link font-bold">
                    {email}
                  </a>
                </>
              )}
              .
            </p>
          </ProseSection>
        </div>
      </main>
      <JsonLd data={pageGraph({ type: "WebPage", path: CREATORS_PATH, name: TITLE, description: DESCRIPTION, faq: FAQ })} />
    </>
  );
}
