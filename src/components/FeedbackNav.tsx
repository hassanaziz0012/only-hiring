"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { SITE_NAME } from "@/lib/site";
import { claimVisitPrompt } from "@/lib/visit-prompt";
import { useBackdropClose } from "./backdrop";
import { CloseButton } from "./CloseButton";
import { autofocusField, openModal, useFocusWhenShown } from "./focus";

type Status = "editing" | "sending" | "sent";

// Whether the feedback dialog is open. Kept outside React so the desktop nav and the mobile menu
// can both open the one dialog, which is mounted once in the root layout.
const listeners = new Set<() => void>();
let feedbackOpen = false;
let feedbackSource: "manual" | "auto" = "manual";

function setFeedbackOpen(next: boolean, source: "manual" | "auto" = "manual") {
  feedbackOpen = next;
  if (next) feedbackSource = source;
  listeners.forEach((listener) => listener());
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

// Auto-prompt: after enough active time, ask once per cooldown. State lives only in the browser.
const ACTIVE_KEY = "oh-feedback-active-ms";
const PROMPTED_KEY = "oh-feedback-prompted-at";
const ACTIVE_THRESHOLD_MS = 45_000;
const COOLDOWN_MS = 10 * 24 * 60 * 60 * 1000;

function markPrompted() {
  try {
    localStorage.setItem(PROMPTED_KEY, String(Date.now()));
  } catch {}
}

/**
 * Never asked on a job's page: someone there is about to apply, and takes a message box that opens by itself for the
 * application form. The time spent there still counts, so the question comes on another page.
 */
const onJobPage = () => window.location.pathname.startsWith("/jobs/");

/** Asked, or sent feedback, within the cooldown. Throws if storage is unavailable. */
function recentlyPrompted(): boolean {
  const last = Number(localStorage.getItem(PROMPTED_KEY));
  return last > 0 && Date.now() - last < COOLDOWN_MS;
}

/** The "Feedback" button. Bolder, with an accent underline: feedback is the thing we most want people to find. */
export function FeedbackNav({
  className = "link tap",
  onOpen,
}: {
  className?: string;
  /** Runs before the dialog opens, such as to close the mobile menu. */
  onOpen?: () => void;
}) {
  return (
    <button
      type="button"
      className={`${className} font-bold decoration-accent decoration-2`}
      aria-haspopup="dialog"
      onClick={() => {
        onOpen?.();
        setFeedbackOpen(true);
      }}
    >
      Feedback
    </button>
  );
}

/** The feedback dialog. Mounted once in the root layout. Feedback is anonymous unless an email is given. */
export function FeedbackDialog() {
  const open = useSyncExternalStore(
    subscribe,
    () => feedbackOpen,
    () => false,
  );
  const source = useSyncExternalStore(
    subscribe,
    () => feedbackSource,
    () => "manual" as const,
  );
  const dialogRef = useRef<HTMLDialogElement>(null);
  const backdrop = useBackdropClose(() => setFeedbackOpen(false));

  useEffect(() => {
    // `?feedback-prompt=now` is a QA hook: skip the wait and the cooldown.
    const force = new URLSearchParams(window.location.search).get("feedback-prompt") === "now";
    try {
      if (!force && recentlyPrompted()) return;
    } catch {
      return; // storage unavailable (private mode): never auto-prompt
    }
    const id = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      let active = 0;
      try {
        active = (Number(sessionStorage.getItem(ACTIVE_KEY)) || 0) + 1000;
        sessionStorage.setItem(ACTIVE_KEY, String(active));
      } catch {
        active += 1000;
      }
      if (!force && active < ACTIVE_THRESHOLD_MS) return;
      if (onJobPage()) return;
      if (feedbackOpen || document.querySelector("dialog[open]")) return; // retry next tick
      // Checked again: feedback may have been sent since the page loaded, here or in another tab.
      if (!force && recentlyPrompted()) {
        window.clearInterval(id);
        return;
      }
      // Another prompt (the account nudge, the newsletter) already had this visit.
      if (!force && !claimVisitPrompt("feedback")) {
        window.clearInterval(id);
        return;
      }
      markPrompted();
      setFeedbackOpen(true, "auto");
      window.clearInterval(id);
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) openModal(dialog);
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      className="modal"
      aria-labelledby="feedback-title"
      aria-describedby="feedback-not-applying"
      onClose={() => setFeedbackOpen(false)}
      {...backdrop}
    >
      {open && (
        <div className="p-6 md:p-8">
          <FeedbackForm auto={source === "auto"} onClose={() => setFeedbackOpen(false)} />
        </div>
      )}
    </dialog>
  );
}

function FeedbackForm({ onClose, auto }: { onClose: () => void; auto: boolean }) {
  const [status, setStatus] = useState<Status>("editing");
  const [error, setError] = useState<string | null>(null);
  const ids = useId();
  const thanks = useFocusWhenShown<HTMLHeadingElement>(status === "sent");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setStatus("sending");
    setError(null);
    const res = await fetch("/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: form.get("message"),
        email: String(form.get("email") ?? "").trim(),
        website: form.get("website"),
        page: `${window.location.pathname}${window.location.search}`,
      }),
    }).catch(() => null);
    if (res?.ok) {
      markPrompted();
      setStatus("sent");
      return;
    }
    const data: { error?: string } | null = await res?.json().catch(() => null);
    setError(data?.error ?? "Couldn't send that. Check your connection and try again.");
    setStatus("editing");
  }

  if (status === "sent") {
    return (
      <>
        <div className="flex items-start justify-between gap-4">
          <h2 ref={thanks} tabIndex={-1} id="feedback-title" className="text-lead font-bold tracking-tight">
            Thanks, that&apos;s sent
          </h2>
          <CloseButton onClose={onClose} />
        </div>
        <p className="mt-2">Every message gets read, and it really does shape what changes next.</p>
        <button type="button" className="btn mt-6 w-full" onClick={onClose}>
          Done
        </button>
      </>
    );
  }

  return (
    <>
      <div className="flex items-start justify-between gap-4">
        <h2 id="feedback-title" className="text-lead font-bold tracking-tight">
          {auto ? "Got a minute? How's this website working for you?" : "Feedback on this website"}
        </h2>
        <CloseButton onClose={onClose} />
      </div>

      {/* Applicants have sent their pitch here, taking this for the employer's inbox. */}
      <p id="feedback-not-applying" className="mt-4 bg-mint p-3 text-mint-ink">
        <strong>Don&apos;t apply for jobs here.</strong> {SITE_NAME} only lists jobs other people posted on Reddit, and
        they won&apos;t see this message. To apply, press &ldquo;View on Reddit&rdquo; on the job and contact the poster
        there.
      </p>

      <form className="mt-6 space-y-4" onSubmit={submit}>
        <label className="block" htmlFor={`${ids}-message`}>
          <span className="font-bold">What should I fix or improve on the website?</span>
          <textarea
            id={`${ids}-message`}
            name="message"
            required
            maxLength={4000}
            rows={5}
            {...(!auto && autofocusField)}
            className="field mt-1.5 block resize-y p-3"
          />
        </label>
        <label className="block" htmlFor={`${ids}-email`}>
          <span className="font-bold">Email</span>
          <span className="text-small text-muted"> (optional, if you&apos;d like a reply about the website)</span>
          <input
            id={`${ids}-email`}
            name="email"
            type="email"
            maxLength={254}
            autoComplete="email"
            spellCheck={false}
            className="field mt-1.5 min-h-12 px-3"
          />
        </label>
        {/* Honeypot: hidden from people and screen readers, so only bots fill it in. */}
        <input name="website" type="text" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
        <p role="alert" className={error ? "bg-pink p-3 text-pink-ink" : "sr-only"}>
          {error}
        </p>
        <p className="text-small text-muted">
          This is a new website, and I&apos;m looking for as much honest feedback on it as possible. Thank you so much
          for using it!
        </p>
        <button type="submit" className="btn w-full" disabled={status === "sending"}>
          {status === "sending" ? "Sending…" : "Send feedback"}
        </button>
        {auto && (
          <button type="button" className="btn btn-quiet w-full" onClick={onClose}>
            Not now
          </button>
        )}
      </form>
    </>
  );
}
