"use client";

import { useId, useState } from "react";
import { markSubscribed } from "@/lib/newsletter-prompt";
import { track } from "@/lib/track";

export type SignupSource = "popup" | "board" | "remote" | "page";

/**
 * The email field and button, posting to /api/subscribe. After it's sent, it says to check the inbox, since the
 * address only gets the weekly email once its owner clicks the link in the confirmation email.
 */
export function NewsletterForm({
  source,
  autoFocus = false,
  onSent,
  fieldClassName = "",
}: {
  source: SignupSource;
  autoFocus?: boolean;
  onSent?: () => void;
  /** Extra classes for the email field, such as a background that stands out on the panel it sits on. */
  fieldClassName?: string;
}) {
  const [status, setStatus] = useState<"editing" | "sending" | "sent">("editing");
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState("");
  const ids = useId();

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    setStatus("sending");
    setError(null);
    const res = await fetch("/api/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, website: form.get("website") }),
    }).catch(() => null);
    if (res?.ok) {
      setSentTo(email);
      setStatus("sent");
      onSent?.();
      markSubscribed();
      track("newsletter_signup", { source });
      return;
    }
    const data: { error?: string } | null = await res?.json().catch(() => null);
    setError(data?.error ?? "Couldn't sign you up. Check your connection and try again.");
    setStatus("editing");
  }

  if (status === "sent") {
    return (
      <p role="status" className="mt-4">
        <strong>Almost done.</strong> We sent a link to <span className="break-words font-bold">{sentTo}</span>. Click it
        to confirm, and the weekly email starts with the next one.
      </p>
    );
  }

  return (
    <form className="mt-4" onSubmit={submit}>
      <label htmlFor={`${ids}-email`} className="font-bold">
        Email
      </label>
      <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
        <input
          id={`${ids}-email`}
          name="email"
          type="email"
          required
          maxLength={254}
          autoComplete="email"
          spellCheck={false}
          autoFocus={autoFocus}
          placeholder="you@example.com"
          className={`field min-h-12 flex-1 px-3 ${fieldClassName}`}
        />
        <button type="submit" className="btn min-h-12 shrink-0" disabled={status === "sending"}>
          {status === "sending" ? "Signing up…" : "Get the weekly email"}
        </button>
      </div>
      {/* Honeypot: hidden from people and screen readers, so only bots fill it in. */}
      <input name="website" type="text" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
      <p role="alert" className={error ? "mt-3 bg-pink p-3 text-pink-ink" : "sr-only"}>
        {error}
      </p>
    </form>
  );
}
