import type { Metadata } from "next";
import { SITE_NAME } from "./site";
import { packCardPath, packDate, packFullTitle, packPath, type Pack } from "./weekly";

/** A pack page's description: what's in it and that it's free to repost. */
export function packDescription(pack: Pack): string {
  const who = pack.country ? `people in ${pack.country.name} can apply for` : "anyone, anywhere can apply for";
  return `${pack.jobs.length} scam-checked remote jobs from Reddit that ${who}, for the week of ${packDate(pack)}. Copy the list as plain text for WhatsApp or Telegram, or save it as a square image. Free to repost with credit.`;
}

/** The metadata of a pack's page. Its image is the pack's own square card. */
export function packMetadata(pack: Pack, canonical = packPath(pack.week, pack.country?.slug)): Metadata {
  const title = packFullTitle(pack);
  const description = packDescription(pack);
  const image = { url: packCardPath(pack.week, pack.country?.slug), width: 1080, height: 1080, alt: title };
  return {
    title,
    description,
    alternates: { canonical, types: { "application/rss+xml": [{ url: "/weekly/feed.xml", title: `${SITE_NAME}: weekly remote jobs pack` }] } },
    // A page-level openGraph replaces the inherited one, so the shared fields are listed again.
    openGraph: { type: "article", siteName: SITE_NAME, title, description, url: canonical, locale: "en_GB", images: [image] },
    twitter: { card: "summary", title, description, images: [image] },
  };
}
