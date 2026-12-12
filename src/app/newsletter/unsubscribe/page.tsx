import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { NEWSLETTER_PATH, UNSUBSCRIBE_PATH } from "@/lib/newsletter";
import { SITE_NAME } from "@/lib/site";

export const metadata: Metadata = {
  title: "Unsubscribe",
  description: `How to stop the ${SITE_NAME} weekly email.`,
  alternates: { canonical: UNSUBSCRIBE_PATH },
  robots: { index: false, follow: true },
};

// How to unsubscribe. The emails are Resend broadcasts (scripts/newsletter.mjs), whose own unsubscribe link and
// List-Unsubscribe headers do the work, so there's nothing to press here.
export default function UnsubscribePage() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="shell pt-10 pb-28 md:pt-16 md:pb-40">
        <h1 className="display">unsubscribe</h1>
        <p className="mt-8 max-w-[44ch] text-lead md:mt-10">
          To stop the {SITE_NAME} weekly email, use the Unsubscribe link at the bottom of any of them. It works straight
          away, with nothing to sign in to.
        </p>
        <div className="mt-8 max-w-[60ch] space-y-5 text-body">
          <p>
            Many mail apps also show an Unsubscribe button at the top of the email, next to the sender. That does the
            same.
          </p>
          <p>
            The emails are sent by Resend, which keeps the list: your address and whether you&apos;re subscribed.
            Unsubscribing marks your address as unsubscribed there, and you won&apos;t get the weekly email again. More
            on the{" "}
            <Link href="/privacy#newsletter" className="link font-bold">
              privacy page
            </Link>
            .
          </p>
        </div>
        <p className="mt-16 text-body">
          Changed your mind later?{" "}
          <Link href={NEWSLETTER_PATH} className="link font-bold">
            Sign up again
          </Link>
          .
        </p>
      </main>
    </>
  );
}
