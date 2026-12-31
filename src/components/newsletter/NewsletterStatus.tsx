"use client";

import Script from "next/script";
import { useEffect, useSyncExternalStore } from "react";
import { GA_SCRIPT } from "@/lib/analytics";
import { CONFIRM_LINK_DAYS, CONFIRM_STATUSES, type ConfirmStatus } from "@/lib/newsletter";
import { markSubscribed } from "@/lib/newsletter-prompt";
import { track } from "@/lib/track";

// The part of /newsletter that reads the address bar. The page is a static file, so the query (?status=… from the
// confirm link) is only known in the browser.

const noSubscribe = () => () => {};

function useQueryParam(name: string): string | null {
  return useSyncExternalStore(
    noSubscribe,
    () => new URLSearchParams(window.location.search).get(name),
    () => null,
  );
}

const MESSAGES: Record<ConfirmStatus, { title: string; text: string }> = {
  confirmed: {
    title: "You're in.",
    text: "Your address is confirmed. The weekly email starts with the next one.",
  },
  invalid: {
    title: "That confirm link didn't work.",
    text: `It may have been cut short, or it's more than ${CONFIRM_LINK_DAYS} days old. Sign up again below and use the link in the newest email.`,
  },
  error: {
    title: "Couldn't confirm your address just now.",
    text: "Try the link in the email again in a few minutes.",
  },
};

/** What the confirm link did, at the top of /newsletter. The signup form (children) is hidden once confirmed. */
export function ConfirmNotice({ children }: { children: React.ReactNode }) {
  const raw = useQueryParam("status");
  const status = CONFIRM_STATUSES.find((s) => s === raw) ?? null;

  useEffect(() => {
    if (status === "confirmed") {
      markSubscribed();
      track("newsletter_confirm");
    }
  }, [status]);

  if (!status) return children;
  const message = MESSAGES[status];
  return (
    <>
      {/* Now, not when the browser is idle as on other pages: people close this one within seconds, and the
          newsletter_confirm event would go with it. */}
      {status === "confirmed" && GA_SCRIPT && <Script src={GA_SCRIPT} strategy="afterInteractive" />}
      <div
        role="status"
        className={`mt-10 max-w-[44rem] p-5 md:mt-12 md:p-6 ${status === "confirmed" ? "bg-mint text-mint-ink" : "bg-pink text-pink-ink"}`}
      >
        <p className="text-lead font-bold">{message.title}</p>
        <p className="mt-1">{message.text}</p>
      </div>
      {status !== "confirmed" && children}
    </>
  );
}
