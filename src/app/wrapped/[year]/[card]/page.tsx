import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/SiteHeader";
import { WrappedCardView } from "@/components/wrapped/WrappedCardView";
import { SITE_NAME, siteUrl } from "@/lib/site";
import { shareUtm, withUtm } from "@/lib/utm";
import {
  WRAPPED,
  wrappedCardPath,
  wrappedCards,
  wrappedFor,
  wrappedOgPath,
  wrappedPath,
  wrappedTitle,
} from "@/lib/wrapped";

// One Wrapped card on its own page: the link people share. Its preview image is the card (og.png). The page is
// thin on its own, so it isn't indexed; /wrapped/<year> is the page for search.

export const dynamicParams = false;

export function generateStaticParams() {
  return WRAPPED.flatMap((w) => wrappedCards(w).map((c) => ({ year: String(w.year), card: c.slug })));
}

type Props = PageProps<"/wrapped/[year]/[card]">;

async function find(params: Props["params"]) {
  const { year, card: slug } = await params;
  const w = wrappedFor(year);
  const cards = w ? wrappedCards(w) : [];
  const index = cards.findIndex((c) => c.slug === slug);
  return w && index >= 0 ? { w, cards, index, card: cards[index] } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await find(params);
  if (!found) return {};
  const { w, card } = found;
  const title = `${card.kicker}: ${card.value}`;
  const fullTitle = `${title} · ${wrappedTitle(w)}`;
  const image = wrappedOgPath(w.year, card.slug);
  const path = wrappedCardPath(w.year, card.slug);
  return {
    title: fullTitle,
    description: card.share,
    alternates: { canonical: path },
    robots: { index: false, follow: true },
    openGraph: { type: "article", siteName: SITE_NAME, title: fullTitle, description: card.share, url: path, locale: "en_GB", images: [image] },
    twitter: { card: "summary_large_image", title: fullTitle, description: card.share, images: [image] },
  };
}

export default async function WrappedCardPage({ params }: Props) {
  const found = await find(params);
  if (!found) notFound();
  const { w, cards, index, card } = found;
  const prev = cards[index - 1];
  const next = cards[index + 1];
  const url = new URL(wrappedCardPath(w.year, card.slug), siteUrl()).toString();
  const text = encodeURIComponent(card.share);
  // Each button shares the card's page tagged with where it went (src/lib/utm.ts). The canonical URL stays clean.
  const campaign = `wrapped-${w.year}`;
  const tagged = (via: string) => withUtm(url, shareUtm(via, campaign));
  const link = (via: string) => encodeURIComponent(tagged(via));
  const shareLinks = [
    { label: "X", href: `https://x.com/intent/post?text=${text}&url=${link("x")}` },
    { label: "Bluesky", href: `https://bsky.app/intent/compose?text=${encodeURIComponent(`${card.share} ${tagged("bluesky")}`)}` },
    { label: "LinkedIn", href: `https://www.linkedin.com/sharing/share-offsite/?url=${link("linkedin")}` },
    { label: "WhatsApp", href: `https://wa.me/?text=${encodeURIComponent(`${card.share} ${tagged("whatsapp")}`)}` },
    { label: "Telegram", href: `https://t.me/share/url?url=${link("telegram")}&text=${text}` },
  ];

  return (
    <>
      <SiteHeader />
      <main id="main" className="shell pt-6 pb-28 md:pt-10 md:pb-40">
        <p className="mb-6">
          <Link href={wrappedPath(w.year)} className="link tap font-bold">
            {wrappedTitle(w)}
          </Link>{" "}
          <span className="text-muted">
            · card {index + 1} of {cards.length}
          </span>
        </p>
        <div className="mx-auto w-full max-w-[26rem] lg:mx-0">
          <WrappedCardView w={w} card={card} heading="h1" />
        </div>
        <section aria-labelledby="post-it" className="mt-8 max-w-[40rem]">
          <h2 id="post-it" className="text-lead font-bold tracking-tight">
            Post it
          </h2>
          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
            {shareLinks.map((s) => (
              <li key={s.label}>
                <a href={s.href} className="link tap font-bold" target="_blank" rel="noopener noreferrer">
                  {s.label}
                </a>
              </li>
            ))}
          </ul>
        </section>
        <nav aria-label="Cards" className="mt-10 flex flex-wrap gap-3">
          {prev && (
            <Link href={wrappedCardPath(w.year, prev.slug)} className="btn btn-quiet">
              Back: {prev.kicker}
            </Link>
          )}
          {next && (
            <Link href={wrappedCardPath(w.year, next.slug)} className="btn btn-quiet">
              Next: {next.kicker}
            </Link>
          )}
          <Link href={wrappedPath(w.year)} className="btn">
            See every card
          </Link>
        </nav>
      </main>
    </>
  );
}
