"use client";

import { useId, useState } from "react";
import { CHANNEL_THRESHOLD, type ChannelCountry } from "@/lib/channels";
import { track } from "@/lib/track";
import { useFocusWhenShown } from "../focus";

/**
 * Pick a country (or have it picked) and an email, posting to /api/channels/join. The vote counts only once its owner
 * clicks the link in the confirmation email, so the form ends by saying to check the inbox.
 */
export function ChannelSignup({
  countries,
  defaultCountry,
  source,
  fieldClassName = "",
}: {
  /** The countries to choose from. With one, there's no menu. */
  countries: ChannelCountry[];
  defaultCountry?: string;
  source: "channels" | "country" | "remote";
  fieldClassName?: string;
}) {
  const [status, setStatus] = useState<"editing" | "sending" | "sent">("editing");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<{ email: string; country: ChannelCountry } | null>(null);
  const ids = useId();
  const sentRef = useFocusWhenShown<HTMLParagraphElement>(status === "sent");
  const only = countries.length === 1 ? countries[0] : null;

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const slug = only?.slug ?? String(form.get("country") ?? "");
    const country = countries.find((c) => c.slug === slug);
    if (!country) {
      setError("Pick your country from the list.");
      return;
    }
    setStatus("sending");
    setError(null);
    const res = await fetch("/api/channels/join", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, country: country.slug, website: form.get("website") }),
    }).catch(() => null);
    if (res?.ok) {
      setSent({ email, country });
      setStatus("sent");
      track("channel_signup", { source, country: country.slug });
      return;
    }
    const data: { error?: string } | null = await res?.json().catch(() => null);
    setError(data?.error ?? "Couldn't sign you up. Check your connection and try again.");
    setStatus("editing");
  }

  if (status === "sent" && sent) {
    return (
      <p ref={sentRef} tabIndex={-1} role="status" className="mt-4 outline-none">
        <strong>One more step.</strong> We sent a link to <span className="break-words font-bold">{sent.email}</span>.
        Click it and your vote for {sent.country.name} counts toward the {CHANNEL_THRESHOLD}.
      </p>
    );
  }

  return (
    <form className="mt-4" onSubmit={submit}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        {!only && (
          <div className="sm:w-56">
            <label htmlFor={`${ids}-country`} className="font-bold">
              Country
            </label>
            <select
              id={`${ids}-country`}
              name="country"
              required
              defaultValue={defaultCountry ?? ""}
              className={`field mt-1.5 min-h-12 w-full px-3 ${fieldClassName}`}
            >
              <option value="" disabled>
                Pick yours
              </option>
              {[...countries]
                .sort((a, b) => a.name.replace(/^the /, "").localeCompare(b.name.replace(/^the /, "")))
                .map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.flag} {c.name.replace(/^the /, "")}
                  </option>
                ))}
            </select>
          </div>
        )}
        <div className="flex-1">
          <label htmlFor={`${ids}-email`} className="font-bold">
            Email
          </label>
          <input
            id={`${ids}-email`}
            name="email"
            type="email"
            required
            maxLength={254}
            autoComplete="email"
            spellCheck={false}
            placeholder="you@example.com"
            className={`field mt-1.5 min-h-12 w-full px-3 ${fieldClassName}`}
          />
        </div>
        <button type="submit" className="btn min-h-12 shrink-0" disabled={status === "sending"}>
          {status === "sending" ? "Sending…" : only ? `Vote for ${only.name.replace(/^the /, "")}` : "Vote for my country"}
        </button>
      </div>
      {/* Honeypot: hidden from people and screen readers, so only bots fill it in. */}
      <input name="website" type="text" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
      <p role="alert" className={error ? "mt-3 bg-pink p-3 text-pink-ink" : "sr-only"}>
        {error}
      </p>
      <p className="mt-3 text-small text-muted">
        One vote per email. We email you once, when the channel opens, and never share your address.
      </p>
    </form>
  );
}
