import type { Metadata } from "next";
import Link from "next/link";
import { UnsubscribeButton } from "@/components/newsletter/NewsletterStatus";
import { SiteHeader } from "@/components/SiteHeader";
import { NEWSLETTER_PATH, UNSUBSCRIBE_PATH } from "@/lib/newsletter";
import { SITE_NAME } from "@/lib/site";

export const metadata: Metadata = {
  title: "Unsubscribe",
  description: `Stop the ${SITE_NAME} weekly email.`,
  alternates: { canonical: UNSUBSCRIBE_PATH },
  robots: { index: false, follow: true },
};

// The page each email's unsubscribe link opens (by way of GET /api/unsubscribe). One button, so a mail scanner that
// opens the link unsubscribes nobody. Mail apps with a built-in unsubscribe button post to the Worker directly.
export default function UnsubscribePage() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="shell pt-10 pb-28 md:pt-16 md:pb-40">
        <h1 className="display">unsubscribe</h1>
        <p className="mt-8 max-w-[44ch] text-lead md:mt-10">
          Stop the {SITE_NAME} weekly email. Your address is deleted straight away.
        </p>
        <UnsubscribeButton />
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
