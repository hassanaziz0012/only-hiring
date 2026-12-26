import type { Metadata } from "next";
import Link from "next/link";
import { ChannelSignup } from "@/components/channels/ChannelSignup";
import { ChannelStatusNotice } from "@/components/channels/ChannelStatusNotice";
import { Leaderboard } from "@/components/channels/Leaderboard";
import { ProseSection } from "@/components/ProseSection";
import { SiteHeader } from "@/components/SiteHeader";
import { REMOTE } from "@/lib/categories";
import { CHANNEL_COUNTRIES, CHANNEL_THRESHOLD, CHANNELS_PATH, OPEN_CHANNELS } from "@/lib/channels";
import { JsonLd, pageGraph } from "@/lib/jsonld";
import { SITE_NAME } from "@/lib/site";

const title = "Which country gets its own jobs channel next?";
const description = `Vote for your country. When it reaches ${CHANNEL_THRESHOLD} votes, ${SITE_NAME} opens a free daily Telegram and WhatsApp channel of the remote jobs open to people there, scam-checked.`;

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: CHANNELS_PATH },
  // A page-level openGraph replaces the inherited one, so the shared fields are listed again.
  openGraph: { type: "website", siteName: SITE_NAME, title, description, url: CHANNELS_PATH, locale: "en_GB", images: ["/opengraph-image"] },
  twitter: { card: "summary_large_image", title, description, images: ["/opengraph-image"] },
};

// Where the leave link lands, too (?status=left), and a bad confirm link (?status=invalid).
export default function ChannelsPage() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="shell pt-10 pb-28 md:pt-16 md:pb-40">
        <h1 className="display">country channels</h1>
        <p className="mt-8 max-w-[44ch] text-lead font-bold md:mt-10">{title}</p>
        <p className="mt-4 max-w-[60ch]">{description}</p>
        <ChannelStatusNotice />

        <section className="mt-10 max-w-[44rem] bg-mint p-5 text-mint-ink md:mt-12 md:p-6" aria-labelledby="vote-title">
          <h2 id="vote-title" className="text-lead font-bold tracking-tight">
            Vote for your country
          </h2>
          <ChannelSignup countries={CHANNEL_COUNTRIES.filter((c) => !OPEN_CHANNELS[c.slug])} source="channels" fieldClassName="bg-ground" />
        </section>

        <section className="mt-14 md:mt-20" aria-labelledby="board-title">
          <h2 id="board-title" className="head lowercase">
            the leaderboard
          </h2>
          <Leaderboard className="mt-4 max-w-[44rem]" />
        </section>

        <div className="mt-20 space-y-14 md:mt-28">
          <ProseSection id="how" title="How it works">
            <p>
              Pick your country and enter your email. We send one email with a link, and your vote counts once you click
              it, so every vote on the board is a real person. One vote per email: voting for another country moves it.
            </p>
            <p>
              When a country reaches {CHANNEL_THRESHOLD} votes, we open its channel on Telegram and WhatsApp. Every day
              it gets the new remote jobs from Reddit that people in that country can apply for: the ones open
              worldwide, plus the ones that name the country or its region. Every job is scam-checked first, as on the
              rest of the site.
            </p>
            <p>
              Then we email everyone who voted for it, once, with the link to join. That&apos;s the only email you get
              from voting, and each one has a link to take your address off the list.
            </p>
          </ProseSection>

          <ProseSection id="help" title="Help your country get there">
            <p>
              Each country has its own page with its count and buttons to share it on WhatsApp and Telegram. The post
              asks people to help your country get a channel, which local groups and subreddits tend to welcome more
              than a link to a website.
            </p>
            <p>
              Until your country&apos;s channel opens, the{" "}
              <Link href={REMOTE.path} className="link font-bold">
                remote jobs page
              </Link>{" "}
              has the same jobs, and the main Telegram channel posts every new one.
            </p>
          </ProseSection>

          <ProseSection id="your-email" title="Your email address">
            <p>
              We keep your address and the country you voted for in our own database, only to count votes and to tell
              you when the channel opens. We never share or sell it. More on the{" "}
              <Link href="/privacy#channels" className="link font-bold">
                privacy page
              </Link>
              .
            </p>
          </ProseSection>
        </div>
      </main>
      <JsonLd data={pageGraph({ type: "WebPage", path: CHANNELS_PATH, name: title, description })} />
    </>
  );
}
