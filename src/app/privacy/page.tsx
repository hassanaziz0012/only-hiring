import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { JsonLd, pageGraph } from "@/lib/jsonld";
import { CHANNELS_PATH } from "@/lib/channels";
import { CONFIRM_LINK_DAYS, REMINDER_DAYS } from "@/lib/newsletter";
import { SCAM_CHECKER_PATH } from "@/lib/scam-rules";
import { MAKER, REMOVAL_PATH, removalEmail, SITE_NAME } from "@/lib/site";

const description = `What ${SITE_NAME} stores about you, who processes it, and how to delete it.`;

export const metadata: Metadata = {
  title: "Privacy",
  description,
  alternates: { canonical: "/privacy" },
  // A page-level openGraph replaces the inherited one, so the shared fields are listed again.
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    title: `${SITE_NAME} privacy policy`,
    description,
    url: "/privacy",
    locale: "en_GB",
    images: ["/opengraph-image"],
  },
  twitter: { card: "summary_large_image", title: `${SITE_NAME} privacy policy`, description, images: ["/opengraph-image"] },
};

// Update both when the policy's substance changes.
const UPDATED = "26 December 2026";
const UPDATED_ISO = "2026-12-26";

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-x-16 gap-y-4 border-t-2 border-surface-2 pt-10 lg:grid-cols-12" aria-labelledby={id}>
      <h2 id={id} className="text-lead font-bold lg:col-span-4">
        {title}
      </h2>
      <div className="max-w-[62ch] space-y-4 lg:col-span-8">{children}</div>
    </section>
  );
}

function List({ children }: { children: React.ReactNode }) {
  return <ul className="list-disc space-y-2 pl-5">{children}</ul>;
}

export default function PrivacyPage() {
  const email = removalEmail();
  return (
    <>
      <SiteHeader />
      <main id="main" className="shell pt-10 pb-28 md:pt-16 md:pb-40">
        <h1 className="display">privacy</h1>
        <p className="mt-8 max-w-[44ch] text-lead md:mt-10">
          You can use {SITE_NAME} without an account. There are no ads, no ad trackers, and nothing is sold. We count
          visits to see how the site is used, as described below.
        </p>
        <p className="mt-4 text-body text-muted">Last updated {UPDATED}.</p>

        <div className="mt-20 space-y-14 md:mt-28">
          <Section id="no-account" title="Without an account">
            <p>
              Jobs you mark as applied are saved in your browser&apos;s local storage, along with the date you last
              dismissed the suggestion to create an account, and whether you signed up for the weekly email or last
              dismissed the suggestion to. None of it is sent to us. Clearing your browser data removes it.
            </p>
          </Section>

          <Section id="analytics" title="Page views">
            <p>
              We count page views with Cloudflare Web Analytics. It records the page, the site that linked to it, and
              your country, browser, operating system and device type. It sets no cookies and stores no personal
              identifiers.
            </p>
            <p>
              We also use Google Analytics, which records the same kind of information plus how you move between
              pages, which links out of the site you click, what you search for and which filters you use on the job
              board, and actions such as signing up, reporting a job or sharing a page. So don&apos;t type anything
              private into the search box. It sets cookies (named <code>_ga</code>) with a random
              ID, so it can tell repeat visits apart, and Google may process the data in the US. We don&apos;t use it
              for advertising and don&apos;t link it to your account. You can block it with an ad blocker or Google&apos;s{" "}
              <a
                className="link font-bold"
                href="https://tools.google.com/dlpage/gaoptout"
                target="_blank"
                rel="noopener noreferrer"
              >
                opt-out add-on
              </a>
              , and the site works the same without it.
            </p>
            <p>
              Links we post elsewhere carry a tag saying where they were posted (for example{" "}
              <code>?utm_source=reddit</code>). When you arrive through one, we count the visit under that tag, and a
              cookie named <code>oh_utm</code> holds the tag until you close the browser, so a signup in the same
              visit is counted under it too. Only the totals per tag are kept, never who you are.
            </p>
            <p>
              The <Link href={SCAM_CHECKER_PATH} className="link font-bold">scam checker</Link> runs in your browser.
              What you paste into it is never sent to us or stored. Google Analytics gets only that a check happened,
              its score and how many signs it found.
            </p>
          </Section>

          <Section id="account" title="If you create an account">
            <p>Accounts are optional. They keep your applied marks across devices. With one, we store:</p>
            <List>
              <li>Your name and email address, and your profile picture if you sign in with Google.</li>
              <li>
                A securely hashed password if you sign up with email, or the sign-in tokens Google issues if you use
                Google.
              </li>
              <li>The jobs you mark as applied, and when.</li>
              <li>
                Your sign-in sessions, each with the IP address and browser it came from. A cookie keeps you signed in
                for up to 60 days.
              </li>
              <li>
                How you use the site while signed in, counted per day: how many times you sign in, how many visits and
                page views, and how long the site was open and in use. Not which pages or jobs you looked at.
              </li>
            </List>
            <p>
              Sign-in attempts are counted per IP address for a short time to block abuse. We may occasionally email you, for example to ask for feedback.
            </p>
          </Section>

          <Section id="newsletter" title="The weekly email">
            <p>
              The weekly email is optional and separate from accounts.
              The list of subscribers is kept by Resend, the service that sends the emails: your email address and
              whether you&apos;re subscribed. Resend also records whether each email was delivered, as any email
              service does.
            </p>
            <p>
              When you sign up, we send one email to confirm your address. Your address is added to the list only when
              you confirm through its link, which works for {CONFIRM_LINK_DAYS} days. If you haven&apos;t after{" "}
              {REMINDER_DAYS} days, we send one reminder, and nothing more after that. For this, our accounts database
              keeps your address until you confirm or the reminder is sent, and {CONFIRM_LINK_DAYS} days at most. After
              that it keeps only a code made from your address, which we can&apos;t turn back into it, and the dates you
              signed up, were reminded and confirmed, to count how many people confirm. Once you confirm, you get one
              email a week with new jobs from the site. Every one has a link to unsubscribe, and many mail apps show an
              Unsubscribe button too. Either marks your address as unsubscribed straight away, and you won&apos;t get
              the weekly email again. To have your address removed from the list entirely, ask using the contact
              details below. We never share or sell your address. Signups are counted per IP address for a minute to
              block abuse; the IP address isn&apos;t stored.
            </p>
          </Section>

          <Section id="channels" title="Country channel votes">
            <p>
              When you vote for your country&apos;s jobs channel on the{" "}
              <Link href={CHANNELS_PATH} className="link font-bold">
                country channels page
              </Link>
              , we send one email to confirm your address. Only when you confirm through its link do we store your email address
              and the country you voted for, in our accounts database, to count the votes. We email you once more, when
              that country&apos;s channel opens. Every email has a link to delete your address straight away. We
              never share or sell it. Votes are counted per IP address for a minute to block abuse; the IP address
              isn&apos;t stored.
            </p>
          </Section>

          <Section id="feedback" title="Feedback">
            <p>
              When you send feedback, we store your message, the page you sent it from, the reply email if you give
              one, and a salted hash of your IP address that&apos;s only used to limit how often feedback can be sent.
              The message is also emailed to me.
            </p>
          </Section>

          <Section id="reports" title="Job reports">
            <p>
              When you report a job as filled, not really hiring or a scam, we store which job it was, the reason, the
              time and a salted hash of your IP address. The hash is only used to limit how often reports can be sent
              and to keep one report per person per job. Reports aren&apos;t linked to accounts. Tapping the same reason
              again takes your report back and deletes it.
            </p>
          </Section>

          <Section id="errors" title="Error reports">
            <p>
              When something on the site breaks, a report may be sent to Sentry, an error tracking service, so it can be
              fixed. It says what went wrong and on which page, and, if it happened in your browser, which browser and
              device type you use. Sentry can see your IP address when your browser sends the report.
            </p>
          </Section>

          <Section id="badges" title="Badges from other sites">
            <p>
              The homepage and the <Link href="/press" className="link font-bold">press page</Link> show badges from
              directories that list {SITE_NAME}. The images load from those directories&apos; own sites, so they can
              see your IP address and browser, as with any image on the web. They load only when you scroll near them.
            </p>
          </Section>

          <Section id="processors" title="Who handles the data">
            <List>
              <li>Cloudflare hosts the site and runs the page-view counts.</li>
              <li>Neon hosts the accounts database, in the US.</li>
              <li>
                Resend keeps the weekly email&apos;s list of subscribers and delivers the weekly email and its
                confirmation, password reset links, feedback messages to my inbox, and any emails I send you.
              </li>
              <li>Google runs Google Analytics, and handles sign-in if you choose it.</li>
              <li>Sentry receives error reports.</li>
            </List>
          </Section>

          <Section id="delete" title="Deleting your data">
            <p>
              Delete your account from the account menu. That removes your account, sessions, sign-in details, usage
              counts and applied marks straight away. Feedback and job reports aren&apos;t linked to accounts. To stop the weekly email,
              use the unsubscribe link in any of them. To delete a country channel vote, use the link in its email.
              {email && (
                <>
                  {" "}
                  To have a feedback message removed or your address taken off the weekly email&apos;s list, or for anything
                  else about your data, email{" "}
                  <a className="link font-bold" href={`mailto:${email}?subject=Privacy%20request`}>
                    {email}
                  </a>
                  .
                </>
              )}
            </p>
          </Section>

          <Section id="posts" title="The job posts">
            <p>
              Listings come from public Reddit posts. We keep the title, the poster&apos;s username, the opening lines
              of the post and a link to it. If you wrote one and want it gone, see{" "}
              <Link href={REMOVAL_PATH} className="link font-bold">
                removal requests
              </Link>
              .
            </p>
          </Section>

          <Section id="contact" title="Contact">
            <p>
              {SITE_NAME} is run by{" "}
              <a className="link font-bold" href={MAKER.url} target="_blank" rel="noopener noreferrer">
                {MAKER.name}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
              {email ? (
                <>
                  . Email{" "}
                  <a className="link font-bold" href={`mailto:${email}`}>
                    {email}
                  </a>
                  .
                </>
              ) : (
                "."
              )}
            </p>
          </Section>
        </div>
      </main>
      <JsonLd
        data={pageGraph({ type: "WebPage", path: "/privacy", name: `${SITE_NAME} privacy policy`, description, modified: UPDATED_ISO })}
      />
    </>
  );
}
