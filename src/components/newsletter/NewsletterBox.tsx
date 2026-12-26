"use client";

import Link from "next/link";
import { NEWSLETTER_PATH, NEWSLETTER_PITCH } from "@/lib/newsletter";
import { useSubscribedAtLoad } from "@/lib/newsletter-prompt";
import { NewsletterForm, type SignupMemory, type SignupSource } from "./NewsletterForm";

/** The signup box on the home board and the job, role, remote and subreddit pages. A browser that had signed up already sees a one-line note instead. */
export function NewsletterBox({
  source,
  title = "The best new jobs, once a week",
  className = "",
  alwaysForm = false,
  pitch = NEWSLETTER_PITCH,
  memory,
}: {
  source: SignupSource;
  title?: string;
  className?: string;
  /** Show the form even to a browser that signed up before (on /newsletter, where someone may be signing up again). */
  alwaysForm?: boolean;
  /** Null where the page already says what the email is. */
  pitch?: string | null;
  /** Where the box can move while someone is using it (see useSignupMemory). */
  memory?: SignupMemory;
}) {
  const subscribed = useSubscribedAtLoad();
  if (subscribed && !alwaysForm) {
    return (
      <p className={`text-body text-muted ${className}`}>
        You&apos;re signed up for the{" "}
        <Link href={NEWSLETTER_PATH} className="link">
          weekly email
        </Link>
        .
      </p>
    );
  }

  return (
    <section
      className={`bg-mint p-5 text-mint-ink md:p-6 ${className}`}
      aria-labelledby={`newsletter-${source}`}
      data-newsletter-box
    >
      <h2 id={`newsletter-${source}`} className="text-lead font-bold tracking-tight">
        {title}
      </h2>
      {pitch && <p className="mt-2 max-w-[60ch]">{pitch}</p>}
      <NewsletterForm source={source} fieldClassName="bg-ground" memory={memory} />
    </section>
  );
}
