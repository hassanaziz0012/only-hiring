import type { Metadata } from "next";
import Link from "next/link";
import { RemovalContact } from "@/components/RemovalContact";
import { SiteHeader } from "@/components/SiteHeader";
import { REMOVAL_PATH, SITE_NAME } from "@/lib/site";

export const metadata: Metadata = {
  title: "Request removal",
  description: `How to have your Reddit post taken off ${SITE_NAME}.`,
  alternates: { canonical: REMOVAL_PATH },
  robots: { index: false, follow: true },
};

// The contact address used to be in the footer of every job page, where applicants took it for the employer's and
// sent their CVs. So it's here instead, after a note that says who isn't hiring.
export default function RemovalPage() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="shell pt-10 pb-28 md:pt-16 md:pb-40">
        <h1 className="display">request removal</h1>
        <section className="mt-10 max-w-[62ch] bg-mint p-6 text-mint-ink md:mt-14 md:p-8" aria-labelledby="not-employer">
          <h2 id="not-employer" className="text-lead font-bold">
            Applying for a job? We&apos;re not the employer
          </h2>
          <p className="mt-2">
            {SITE_NAME} only lists posts from Reddit. We aren&apos;t hiring for any of them, and we can&apos;t pass on
            applications or CVs. To apply, open the job and use its View on Reddit button.
          </p>
          <Link href="/" className="link mt-4 inline-block font-bold">
            Back to the jobs
          </Link>
        </section>
        <section className="mt-14 max-w-[62ch]" aria-labelledby="your-post">
          <h2 id="your-post" className="text-lead font-bold">
            Did you write the post?
          </h2>
          <RemovalContact lead="We'll take it down." />
        </section>
      </main>
    </>
  );
}
