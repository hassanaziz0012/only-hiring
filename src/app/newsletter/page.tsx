import type { Metadata } from "next";
import Link from "next/link";
import { NewsletterBox } from "@/components/newsletter/NewsletterBox";
import { ConfirmNotice } from "@/components/newsletter/NewsletterStatus";
import { ProseSection } from "@/components/ProseSection";
import { SiteHeader } from "@/components/SiteHeader";
import { JsonLd, pageGraph } from "@/lib/jsonld";
import { NEWSLETTER_PATH, NEWSLETTER_PITCH, REMINDER_DAYS, UNSUBSCRIBE_PATH } from "@/lib/newsletter";
import { SITE_NAME } from "@/lib/site";
import { STATS_PATH } from "@/lib/stats";

const description = `${NEWSLETTER_PITCH} From ${SITE_NAME}.`;

export const metadata: Metadata = {
  title: "Weekly email",
  description,
  alternates: { canonical: NEWSLETTER_PATH },
  // A page-level openGraph replaces the inherited one, so the shared fields are listed again.
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    title: `${SITE_NAME} weekly email`,
    description,
    url: NEWSLETTER_PATH,
    locale: "en_GB",
    images: ["/opengraph-image"],
  },
  twitter: { card: "summary_large_image", title: `${SITE_NAME} weekly email`, description, images: ["/opengraph-image"] },
};

// Where the confirm link in the signup email lands, too: ConfirmNotice reads its ?status=.
export default function NewsletterPage() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="shell pt-10 pb-28 md:pt-16 md:pb-40">
        <h1 className="display">weekly email</h1>
        <p className="mt-8 max-w-[44ch] text-lead md:mt-10">{NEWSLETTER_PITCH}</p>
        <ConfirmNotice>
          <NewsletterBox source="page" title="Sign up" className="mt-10 max-w-[44rem] md:mt-12" alwaysForm pitch={null} />
        </ConfirmNotice>

        <div className="mt-20 space-y-14 md:mt-28">
          <ProseSection id="whats-in-it" title="What's in it">
            <p>Every week, the hiring posts from the last seven days that are worth your time:</p>
            <ul className="list-disc space-y-2 pl-5">
              <li>Remote jobs open to anyone, anywhere, first.</li>
              <li>The best-paid new jobs, for posts that name an amount.</li>
              <li>How many new jobs each kind of work got, and a link to the week&apos;s numbers on the stats page.</li>
            </ul>
            <p>
              Only posts that state their pay, describe the work and carry no scam warning make it in. Each job links to
              its page here, which links to the original post on Reddit, where you apply. Read the post before you reply,
              and never pay anyone to get a job.
            </p>
            <p>
              For every new job as it comes in, use the{" "}
              <Link href="/" className="link font-bold">
                board
              </Link>{" "}
              or the{" "}
              <a href="/feed.xml" className="link font-bold">
                RSS feed
              </a>
              . The{" "}
              <Link href={STATS_PATH} className="link font-bold">
                stats page
              </Link>{" "}
              has the figures behind them.
            </p>
          </ProseSection>

          <ProseSection id="your-email" title="Your email address">
            <p>
              You get one email to confirm your address, and one reminder if you haven&apos;t after {REMINDER_DAYS} days.
              Nothing else until you click the link. After that, one email a week, and each one has a{" "}
              <Link href={UNSUBSCRIBE_PATH} className="link font-bold">
                link to unsubscribe
              </Link>
              , which works straight away. We never share or sell your address.
            </p>
            <p>
              The list of subscribers is kept by Resend, which sends the emails: your address and whether you&apos;re
              subscribed. Our own database only holds your address until you confirm or the reminder is sent. More on the{" "}
              <Link href="/privacy#newsletter" className="link font-bold">
                privacy page
              </Link>
              .
            </p>
          </ProseSection>
        </div>
      </main>
      <JsonLd data={pageGraph({ type: "WebPage", path: NEWSLETTER_PATH, name: `${SITE_NAME} weekly email`, description })} />
    </>
  );
}
