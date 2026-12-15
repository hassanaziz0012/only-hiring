import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ScamChecker } from "@/components/scam-checker/ScamChecker";
import { SiteHeader } from "@/components/SiteHeader";
import { SCAM_GUIDE_PATH } from "@/lib/scam-report";
import { CLASSIC_COUNT, CLASSIC_SIGNS, classicSentence, RESULT_COUNTS, SCAM_CHECKER_PATH, scamResultPath } from "@/lib/scam-rules";
import { SITE_NAME } from "@/lib/site";

// A shared result. The link carries only how many of the classic signs an offer had, never its text, so this page
// can't say which signs they were: it reads the count out, lists the signs, and offers the checker itself.

export const dynamicParams = false;

export function generateStaticParams() {
  return RESULT_COUNTS.map((n) => ({ count: String(n) }));
}

function countOf(raw: string): number | null {
  const n = Number(raw);
  return RESULT_COUNTS.includes(n) && String(n) === raw ? n : null;
}

export async function generateMetadata({ params }: PageProps<"/scam-checker/[count]">): Promise<Metadata> {
  const n = countOf((await params).count);
  if (n == null) return { title: "Result not found", robots: { index: false } };
  const title = classicSentence(n);
  const description = "Checked with the free job offer scam checker from Only Hiring. Paste any offer to check it yourself.";
  const image = `${scamResultPath(n)}/opengraph-image`;
  return {
    title: { absolute: `${title} | ${SITE_NAME}` },
    description,
    // Six near-identical pages: the checker is the page to rank.
    alternates: { canonical: SCAM_CHECKER_PATH },
    robots: { index: false, follow: true },
    openGraph: { type: "website", siteName: SITE_NAME, title, description, url: scamResultPath(n), locale: "en_GB", images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

export default async function SharedResultPage({ params }: PageProps<"/scam-checker/[count]">) {
  const n = countOf((await params).count);
  if (n == null) notFound();
  const flagged = n > 0;
  return (
    <>
      <SiteHeader />
      <main id="main" className="shell pt-10 pb-28 md:pt-16 md:pb-40">
        <section className={`max-w-[56rem] p-6 md:p-10 ${flagged ? "bg-pink text-pink-ink" : "bg-mint text-mint-ink"}`} aria-labelledby="shared">
          <p className="font-bold">Someone checked a job offer and shared the result</p>
          <h1 id="shared" className="head mt-4">
            {classicSentence(n)}
          </h1>
          <p className="mt-4 max-w-[56ch]">
            {n >= 2
              ? "Two or more of these together is usually a scam. Don't pay anything or send ID, bank details or account logins."
              : n === 1
                ? "One sign is a reason to slow down and check who's behind the offer before replying."
                : "No classic signs doesn't prove it's real. Check who's behind it before you start."}
          </p>
          <ul className="mt-6 grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
            {CLASSIC_SIGNS.map((sign) => (
              <li key={sign.id} className="flex gap-3">
                <span aria-hidden="true" className="mt-[0.55em] size-2 flex-none bg-current" />
                <span>{sign.label}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-small">The {CLASSIC_COUNT} classic scam signs. The link doesn&apos;t say which ones this offer had, or what it said.</p>
        </section>

        <h2 className="mt-16 text-head font-bold md:mt-20">Check an offer yourself</h2>
        <div className="mt-8 max-w-[56rem]">
          <ScamChecker />
        </div>

        <p className="mt-16 max-w-[60ch]">
          <Link href={SCAM_CHECKER_PATH} className="link font-bold">
            How the scam checker works
          </Link>{" "}
          ·{" "}
          <Link href={SCAM_GUIDE_PATH} className="link font-bold">
            Reddit job scams: what we found
          </Link>
        </p>
      </main>
    </>
  );
}
