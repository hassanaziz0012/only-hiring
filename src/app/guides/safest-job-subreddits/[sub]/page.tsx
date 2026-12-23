import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/SiteHeader";
import { safestEntryParams } from "@/lib/safest-og";
import {
  SAFEST_DATA as w,
  SAFEST_PATH,
  safestAnchorPath,
  safestEntry,
  safestEntryOgPath,
  safestEntryPath,
  safestShare,
  safestTitle,
} from "@/lib/safest-subreddits";
import { SITE_NAME, siteUrl } from "@/lib/site";
import { num, pct } from "@/lib/stats";
import { subredditPath, subredditProfile } from "@/lib/subreddits";
import { shareUtm, withUtm } from "@/lib/utm";

// One listed subreddit's place in the safest job subreddits, on its own page: the link its moderators share. Its
// preview image is the subreddit's card (og.png). The page is thin on its own, so it isn't indexed; the guide is the
// page for search, and its row for the subreddit is at the #r-<name> anchor.

export const dynamicParams = false;

export function generateStaticParams() {
  return safestEntryParams();
}

type Props = PageProps<"/guides/safest-job-subreddits/[sub]">;

async function find(params: Props["params"]) {
  const s = safestEntry((await params).sub);
  return s?.listed ? s : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const s = await find(params);
  if (!s) return {};
  const title = `r/${s.name} made ${safestTitle().replace(/^The/, "the")}`;
  const description = safestShare(s);
  const image = safestEntryOgPath(s.name);
  const path = safestEntryPath(s.name);
  return {
    title,
    description,
    alternates: { canonical: path },
    robots: { index: false, follow: true },
    openGraph: { type: "article", siteName: SITE_NAME, title, description, url: path, locale: "en_GB", images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

export default async function SafestEntryPage({ params }: Props) {
  const s = await find(params);
  if (!s) notFound();
  const url = new URL(safestEntryPath(s.name), siteUrl()).toString();
  const share = safestShare(s);
  const text = encodeURIComponent(share);
  // Each button shares this page tagged with where it went (src/lib/utm.ts). The canonical URL stays clean.
  const campaign = `safest-subreddits-${w.year}`;
  const tagged = (via: string) => withUtm(url, shareUtm(via, campaign));
  const link = (via: string) => encodeURIComponent(tagged(via));
  const shareLinks = [
    { label: "Reddit", href: `https://www.reddit.com/submit?url=${link("reddit")}&title=${text}` },
    { label: "X", href: `https://x.com/intent/post?text=${text}&url=${link("x")}` },
    { label: "Bluesky", href: `https://bsky.app/intent/compose?text=${encodeURIComponent(`${share} ${tagged("bluesky")}`)}` },
    { label: "LinkedIn", href: `https://www.linkedin.com/sharing/share-offsite/?url=${link("linkedin")}` },
    { label: "WhatsApp", href: `https://wa.me/?text=${encodeURIComponent(`${share} ${tagged("whatsapp")}`)}` },
  ];

  return (
    <>
      <SiteHeader />
      <main id="main" className="shell pt-6 pb-28 md:pt-10 md:pb-40">
        <p className="mb-6">
          <Link href={SAFEST_PATH} className="link tap font-bold">
            {safestTitle()}
          </Link>{" "}
          <span className="text-muted">
            · #{s.place} of {s.listedCount}
          </span>
        </p>
        <h1 className="display break-words">
          <span className="block">r/{s.name}</span>{" "}
          <span className="mt-4 block text-lead font-bold">made {safestTitle().replace(/^The/, "the")}</span>
        </h1>
        <dl className="mt-10 grid max-w-[48rem] gap-6 tabular-nums sm:grid-cols-3">
          <div className="border-t-2 border-surface-2 pt-3">
            <dt className="text-muted">Hiring posts with a scam warning</dt>
            <dd className="text-lead font-bold">
              {pct(s.warned, s.hiring)} <span className="text-body font-normal text-muted">({num(s.warned)})</span>
            </dd>
          </div>
          <div className="border-t-2 border-surface-2 pt-3">
            <dt className="text-muted">Hiring posts read</dt>
            <dd className="text-lead font-bold">{num(s.hiring)}</dd>
          </div>
          <div className="border-t-2 border-surface-2 pt-3">
            <dt className="text-muted">Posts that were someone hiring</dt>
            <dd className="text-lead font-bold">{pct(s.hiring, s.read)}</dd>
          </div>
        </dl>
        <p className="mt-8 max-w-[60ch]">
          Across all {w.subredditCount} job subreddits we read in {w.year}, {pct(w.scam.warned, w.hiring)} of hiring posts got a
          scam warning. r/{s.name} is #{s.place} of the {s.listedCount} subreddits on the list, and #{s.rank} of the {s.of} with enough
          hiring posts to rank by scam rate.
        </p>
        <section aria-labelledby="post-it" className="mt-10 max-w-[40rem]">
          <h2 id="post-it" className="text-lead font-bold tracking-tight">
            Share it
          </h2>
          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
            {shareLinks.map((l) => (
              <li key={l.label}>
                <a href={l.href} className="link tap font-bold" target="_blank" rel="noopener noreferrer">
                  {l.label}
                </a>
              </li>
            ))}
          </ul>
        </section>
        <nav aria-label="More" className="mt-10 flex flex-wrap gap-3">
          <Link href={safestAnchorPath(s.name)} className="btn">
            See the whole list
          </Link>
          {subredditProfile(s.name) && (
            <Link href={subredditPath(s.name)} className="btn btn-quiet">
              Open jobs on r/{s.name}
            </Link>
          )}
        </nav>
      </main>
    </>
  );
}
