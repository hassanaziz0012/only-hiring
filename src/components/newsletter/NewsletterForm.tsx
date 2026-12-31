"use client";

import { useId, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { markSubscribed } from "@/lib/newsletter-prompt";
import { track } from "@/lib/track";
import { useFocusWhenShown } from "../focus";

export type SignupSource = "popup" | "board" | "remote" | "role" | "subreddit" | "job" | "page";

type Signup = { status: "editing" | "sending" | "sent"; error: string | null; sentTo: string };
type Draft = { email: string; focused: boolean };
/** What the form knows: how far the signup got, and what was in the email field when the form was last taken away. */
export type SignupMemory = { signup: Signup; setSignup: (signup: Signup) => void; draft: RefObject<Draft | null> };

/**
 * Keep this in a parent that stays when the form itself can be recreated: the board draws its box after the fifth job,
 * so it moves when the list changes or is regrouped by the visitor's own day (just after the page loads), and a new form
 * would forget the email being typed or that it was sent.
 */
export function useSignupMemory(): SignupMemory {
  const [signup, setSignup] = useState<Signup>({ status: "editing", error: null, sentTo: "" });
  const draft = useRef<Draft | null>(null);
  return { signup, setSignup, draft };
}

/**
 * The email field and button, posting to /api/subscribe. After it's sent, it says to check the inbox, since the
 * address only gets the weekly email once its owner clicks the link in the confirmation email.
 */
export function NewsletterForm({
  source,
  autoFocus = false,
  onSent,
  fieldClassName = "",
  memory,
}: {
  source: SignupSource;
  autoFocus?: boolean;
  onSent?: () => void;
  /** Extra classes for the email field, such as a background that stands out on the panel it sits on. */
  fieldClassName?: string;
  /** From useSignupMemory, where the form can be recreated while someone is using it. */
  memory?: SignupMemory;
}) {
  const own = useSignupMemory();
  const { signup, setSignup, draft } = memory ?? own;
  const { status, error, sentTo } = signup;
  const ids = useId();
  const sentRef = useFocusWhenShown<HTMLParagraphElement>(status === "sent");
  const emailRef = useRef<HTMLInputElement>(null);

  // Hand the email over from the form being removed to the one replacing it. Both happen in the same commit, so the
  // keyboard focus only moves along then, and isn't taken by a form that comes back later.
  useLayoutEffect(() => {
    const input = emailRef.current;
    if (!input) return;
    const left = draft.current;
    if (left) {
      input.value = left.email;
      if (left.focused) input.focus({ preventScroll: true });
    }
    return () => {
      const next: Draft = { email: input.value, focused: document.activeElement === input };
      draft.current = next;
      queueMicrotask(() => {
        next.focused = false;
      });
    };
  }, [draft]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    setSignup({ status: "sending", error: null, sentTo: "" });
    const res = await fetch("/api/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, website: form.get("website") }),
    }).catch(() => null);
    if (res?.ok) {
      setSignup({ status: "sent", error: null, sentTo: email });
      onSent?.();
      markSubscribed();
      track("newsletter_signup", { source });
      return;
    }
    const data: { error?: string } | null = await res?.json().catch(() => null);
    setSignup({
      status: "editing",
      error: data?.error ?? "Couldn't sign you up. Check your connection and try again.",
      sentTo: "",
    });
  }

  if (status === "sent") {
    return (
      <p ref={sentRef} tabIndex={-1} role="status" className="mt-4">
        <strong>Almost done.</strong> We sent a link to <span className="break-words font-bold">{sentTo}</span>. Click it
        to confirm, and the weekly email starts with the next one. Can&apos;t find it? Check your spam folder.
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
          ref={emailRef}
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
