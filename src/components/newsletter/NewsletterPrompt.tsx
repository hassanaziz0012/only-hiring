"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { NEWSLETTER_PATH, NEWSLETTER_PITCH } from "@/lib/newsletter";
import { countVisitPage, dismissNewsletterPrompt, newsletterPromptAllowed } from "@/lib/newsletter-prompt";
import { track } from "@/lib/track";
import { claimVisitPrompt, visitPromptShown } from "@/lib/visit-prompt";
import { NewsletterForm } from "./NewsletterForm";

// The newsletter popup. Mounted once in the root layout. It asks once, and only someone who's looking around:
// after DWELL_MS on their second page of a visit, or once they've scrolled most of the home board. Never to a
// browser that signed up, never within DISMISS_DAYS of a dismissal (lib/newsletter-prompt.ts), never in a visit
// that already had the account nudge or the feedback question (lib/visit-prompt.ts), never over another dialog, and
// never while an inline signup box (NewsletterBox) is on screen.
//
// `?newsletter-prompt=now` is a QA hook: it shows the popup at once, whatever the rules say.

/** How long the second page has to be open and visible first. */
const DWELL_MS = 8000;
/** How far down the home board counts as "most of it". */
const BOARD_SCROLLED = 0.75;

/** An inline signup box is on screen, or being typed in: the popup would only get in its way. */
function signupBoxInView(): boolean {
  return Array.from(document.querySelectorAll("[data-newsletter-box]")).some((box) => {
    const rect = box.getBoundingClientRect();
    return box.contains(document.activeElement) || (rect.bottom > 0 && rect.top < window.innerHeight);
  });
}

export function NewsletterPrompt() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const force = new URLSearchParams(window.location.search).get("newsletter-prompt") === "now";
    if (pathname.startsWith(NEWSLETTER_PATH) && !force) return;
    const pages = countVisitPage(pathname);
    if (!force && (!newsletterPromptAllowed() || visitPromptShown())) return;

    let shown = false;
    const show = () => {
      if (shown) return true;
      if (document.querySelector("dialog[open]") || signupBoxInView()) return false; // try again later
      if (!force && (!newsletterPromptAllowed() || !claimVisitPrompt("newsletter"))) {
        shown = true; // another prompt had this visit: stop trying
        return true;
      }
      shown = true;
      track("newsletter_prompt", { trigger: force ? "qa" : pages >= 2 ? "second_page" : "board_scroll" });
      setOpen(true);
      return true;
    };

    let dwell = 0;
    const timer =
      force || pages >= 2
        ? window.setInterval(() => {
            if (document.visibilityState !== "visible") return;
            dwell += 1000;
            if ((force || dwell >= DWELL_MS) && show()) window.clearInterval(timer);
          }, 1000)
        : undefined;

    // The home board: a visitor who scrolled through most of it is reading, not passing through. A short board (a
    // filtered one, say) doesn't count: most of it is on screen at once.
    const onScroll = () => {
      const board = document.getElementById("jobs");
      if (!board || window.scrollY < window.innerHeight) return;
      const rect = board.getBoundingClientRect();
      if (rect.height < 3 * window.innerHeight) return;
      const seen = (window.innerHeight - rect.top) / rect.height;
      if (seen >= BOARD_SCROLLED && show()) window.removeEventListener("scroll", onScroll);
    };
    if (pathname === "/" && pages < 2) window.addEventListener("scroll", onScroll, { passive: true });

    return () => {
      window.clearInterval(timer);
      window.removeEventListener("scroll", onScroll);
    };
  }, [pathname]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  function close() {
    if (!sent) {
      dismissNewsletterPrompt();
      track("newsletter_prompt_dismiss");
    }
    setOpen(false);
  }

  return (
    <dialog
      ref={dialogRef}
      className="modal"
      aria-labelledby="newsletter-title"
      onClose={() => open && close()}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      {open && (
        <div className="p-6 md:p-8">
          <div className="flex items-start justify-between gap-4">
            <h2 id="newsletter-title" className="text-lead font-bold tracking-tight">
              Get the best new jobs by email
            </h2>
            <button type="button" className="btn btn-quiet -mt-1 -mr-2 text-small" onClick={close}>
              Close
            </button>
          </div>
          <p className="mt-2">{NEWSLETTER_PITCH}</p>
          <NewsletterForm source="popup" onSent={() => setSent(true)} />
          {sent ? (
            <button type="button" className="btn mt-6 w-full" onClick={close}>
              Done
            </button>
          ) : (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-body">
              <a href={NEWSLETTER_PATH} className="link">
                What&apos;s in it
              </a>
              <button type="button" className="link text-muted" onClick={close}>
                Not now
              </button>
            </div>
          )}
        </div>
      )}
    </dialog>
  );
}
