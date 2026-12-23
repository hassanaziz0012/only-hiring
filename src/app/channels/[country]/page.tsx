import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChannelSignup } from "@/components/channels/ChannelSignup";
import { ChannelStatusNotice } from "@/components/channels/ChannelStatusNotice";
import { CountryProgress, Leaderboard } from "@/components/channels/Leaderboard";
import { ShareCountry } from "@/components/channels/ShareCountry";
import { SiteHeader } from "@/components/SiteHeader";
import { CHANNEL_COUNTRIES, CHANNEL_THRESHOLD, CHANNELS_PATH, channelCountry, channelPath, OPEN_CHANNELS, placeName } from "@/lib/channels";
import { JsonLd, pageGraph } from "@/lib/jsonld";
import { SITE_NAME } from "@/lib/site";

export const dynamicParams = false;

export function generateStaticParams() {
  return CHANNEL_COUNTRIES.map((c) => ({ country: c.slug }));
}

function copy(slug: string) {
  const c = channelCountry(slug);
  if (!c) return null;
  const short = c.name.replace(/^the /, "");
  return {
    c,
    title: `Help ${c.name} get its own remote jobs channel`,
    description: `A free daily Telegram and WhatsApp channel of the remote jobs open to people in ${c.name}, scam-checked. It opens when ${CHANNEL_THRESHOLD} people from ${c.name} vote for it on ${SITE_NAME}.`,
    short,
  };
}

export async function generateMetadata({ params }: PageProps<"/channels/[country]">): Promise<Metadata> {
  const page = copy((await params).country);
  if (!page) return { title: "Country not found", robots: { index: false } };
  const path = channelPath(page.c.slug);
  return {
    title: page.title,
    description: page.description,
    alternates: { canonical: path },
    // Until its channel opens, a country's page is a vote box that differs from the others only by name, so it stays
    // out of search results (and out of sitemap.ts). Its links still count.
    ...(OPEN_CHANNELS[page.c.slug] ? {} : { robots: { index: false, follow: true } }),
    openGraph: { type: "website", siteName: SITE_NAME, title: page.title, description: page.description, url: path, locale: "en_GB" },
    twitter: { card: "summary_large_image", title: page.title, description: page.description },
  };
}

// Where a confirm link lands (?status=confirmed), and what people share.
export default async function ChannelCountryPage({ params }: PageProps<"/channels/[country]">) {
  const page = copy((await params).country);
  if (!page) notFound();
  const { c } = page;
  const channel = OPEN_CHANNELS[c.slug];
  const path = channelPath(c.slug);

  return (
    <>
      <SiteHeader />
      <main id="main" className="shell pt-6 pb-28 md:pt-10 md:pb-40">
        <Link href={CHANNELS_PATH} className="link tap text-body">
          All countries
        </Link>
        <h1 className="mt-10 md:mt-14">
          <span className="display block lowercase">
            <span aria-hidden="true">{c.flag} </span>
            {page.short} jobs channel
          </span>{" "}
          <span className="mt-4 block text-lead font-bold">{page.title}</span>
        </h1>
        <p className="mt-6 max-w-[60ch]">{page.description}</p>
        <ChannelStatusNotice />

        {channel ? (
          <section className="mt-10 max-w-[44rem] bg-mint p-5 text-mint-ink md:p-6" aria-labelledby="join-title">
            <h2 id="join-title" className="text-lead font-bold tracking-tight">
              {placeName(c)}&apos;s channel is open
            </h2>
            <p className="mt-3 flex flex-wrap gap-2">
              {channel.telegram && (
                <a className="btn min-h-12" href={channel.telegram} target="_blank" rel="noopener noreferrer">
                  Join on Telegram
                </a>
              )}
              {channel.whatsapp && (
                <a className="btn min-h-12" href={channel.whatsapp} target="_blank" rel="noopener noreferrer">
                  Join on WhatsApp
                </a>
              )}
            </p>
          </section>
        ) : (
          <>
            <CountryProgress slug={c.slug} className="mt-10 max-w-[44rem]" />
            <section className="mt-8 max-w-[44rem] bg-mint p-5 text-mint-ink md:p-6" aria-labelledby="vote-title">
              <h2 id="vote-title" className="text-lead font-bold tracking-tight">
                Vote for {c.name}
              </h2>
              <ChannelSignup countries={[c]} source="country" fieldClassName="bg-ground" />
            </section>
          </>
        )}

        <section className="mt-10 max-w-[44rem]" aria-labelledby="share-title">
          <h2 id="share-title" className="font-bold">
            Share it with people in {c.name}
          </h2>
          <ShareCountry country={c} className="mt-3" />
        </section>

        {c.hub && (
          <p className="mt-10 max-w-[60ch]">
            Until then, the{" "}
            <Link href={c.hub} className="link font-bold">
              remote jobs open to {c.name}
            </Link>{" "}
            are listed here, updated as new posts come in.
          </p>
        )}

        <section className="mt-14 md:mt-20" aria-labelledby="board-title">
          <h2 id="board-title" className="head lowercase">
            the leaderboard
          </h2>
          <Leaderboard highlight={c.slug} limit={10} className="mt-4 max-w-[44rem]" />
          <p className="mt-4">
            <Link href={CHANNELS_PATH} className="link font-bold">
              Every country, and how it works
            </Link>
          </p>
        </section>
      </main>
      <JsonLd data={pageGraph({ type: "WebPage", path, name: page.title, description: page.description })} />
    </>
  );
}
