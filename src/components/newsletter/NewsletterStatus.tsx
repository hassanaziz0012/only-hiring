"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { CONFIRM_STATUSES, isNewsletterToken, type ConfirmStatus } from "@/lib/newsletter";
import { markSubscribed, markUnsubscribed } from "@/lib/newsletter-prompt";
import { track } from "@/lib/track";

// The parts of /newsletter and /newsletter/unsubscribe that read the address bar. The pages are static files, so the
// query (?status=… from the confirm link, ?token=… from an unsubscribe link) is only known in the browser.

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
    text: "It may have been cut short, or it's from a signup more than 30 days ago. Sign up again below and use the link in the newest email.",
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

/** The one button on /newsletter/unsubscribe. */
export function UnsubscribeButton() {
  const token = useQueryParam("token");
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  async function unsubscribe() {
    setState("sending");
    setError(null);
    const res = await fetch("/api/unsubscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    }).catch(() => null);
    if (res?.ok) {
      markUnsubscribed();
      track("newsletter_unsubscribe");
      setState("done");
      return;
    }
    const data: { error?: string } | null = await res?.json().catch(() => null);
    setError(data?.error ?? "Couldn't unsubscribe you. Check your connection and try again.");
    setState("idle");
  }

  if (state === "done") {
    return (
      <div role="status" className="mt-10 max-w-[44rem] bg-mint p-5 text-mint-ink md:mt-12 md:p-6">
        <p className="text-lead font-bold">You&apos;re unsubscribed.</p>
        <p className="mt-1">Your address is deleted, and you won&apos;t get the weekly email again.</p>
      </div>
    );
  }

  if (!isNewsletterToken(token)) {
    return (
      <p className="mt-10 max-w-[44rem] bg-pink p-5 text-pink-ink md:mt-12 md:p-6">
        This page needs the link from the bottom of one of our emails, whole. If your mail app shows an Unsubscribe
        button at the top of the email, that works too.
      </p>
    );
  }

  return (
    <div className="mt-10 md:mt-12">
      <button type="button" className="btn min-h-12" onClick={unsubscribe} disabled={state === "sending"}>
        {state === "sending" ? "Unsubscribing…" : "Unsubscribe"}
      </button>
      <p role="alert" className={error ? "mt-3 max-w-[44rem] bg-pink p-3 text-pink-ink" : "sr-only"}>
        {error}
      </p>
    </div>
  );
}
