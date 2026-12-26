"use client";

import { useState } from "react";
import { siteUrl } from "@/lib/site";
import { track } from "@/lib/track";
import { shareUtm, withUtm } from "@/lib/utm";

const BUTTON =
  "inline-flex min-h-11 items-center px-3 text-small font-bold shadow-[inset_0_0_0_2px_currentColor] transition-colors duration-150 hover:bg-surface";

/** Sends one job to a friend. The link goes to our page, which shows the pay and who can apply before the Reddit post. */
export function JobShare({ jobId, title }: { jobId: string; title: string }) {
  const [message, setMessage] = useState("");
  const url = new URL(`/jobs/${jobId}`, siteUrl()).toString();
  // Each button shares a link tagged with where it went (src/lib/utm.ts), so the visits it sends can be counted.
  const link = (via: string) => withUtm(url, shareUtm(via, "job"));
  const shared = (via: string) => track("job_share", { via });

  async function copy() {
    try {
      await navigator.clipboard.writeText(link("copy"));
      setMessage("Link copied.");
      shared("copy");
    } catch {
      setMessage("Couldn't copy. Copy the address from your browser instead.");
    }
  }

  return (
    <section className="mt-6" aria-labelledby="share-title">
      <h2 id="share-title" className="text-small font-bold">
        Know someone who&apos;d fit?
      </h2>
      <div className="mt-2 flex flex-wrap gap-2">
        <a
          className={BUTTON}
          href={`https://wa.me/?text=${encodeURIComponent(`${title} ${link("whatsapp")}`)}`}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => shared("whatsapp")}
        >
          WhatsApp
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
        <a
          className={BUTTON}
          href={`https://t.me/share/url?url=${encodeURIComponent(link("telegram"))}&text=${encodeURIComponent(title)}`}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => shared("telegram")}
        >
          Telegram
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
        <button type="button" className={BUTTON} onClick={copy}>
          Copy link
        </button>
      </div>
      <p role="status" className={message ? "mt-2 text-small text-muted" : "sr-only"}>
        {message}
      </p>
    </section>
  );
}
