"use client";

import Link from "next/link";
import { useId, useRef, useState, useSyncExternalStore } from "react";
import { ScamScore, scoreText } from "@/components/ScamScore";
import {
  CLASSIC_COUNT,
  CLASSIC_SIGNS,
  checkOffer,
  classicSentence,
  MAX_CHECK_LENGTH,
  SCAM_BAND_TEXT,
  scamResultPath,
  type CheckResult,
} from "@/lib/scam-rules";
import { track } from "@/lib/track";
import { shareUtm, withUtm } from "@/lib/utm";

// The checker runs entirely in the browser: the pasted text is scored by lib/scam-rules.ts on this page and is never
// sent, stored or put in a URL. Analytics get only the score and the counts. A shared result is a link to
// /scam-checker/<count>, which carries the number of classic signs and nothing else.

const SCAM_EXAMPLE = `Hello dear! We are hiring for simple online tasks, no experience needed. Work from your phone 1-2 hours a day and earn $300 daily. To activate your account you pay a small refundable deposit of 50 USDT. Contact me on Telegram @hr_amy_jobs. Limited slots!`;

const REAL_EXAMPLE = `[Hiring] Shopify developer to fix our product page layout. We're a small skincare brand and the page breaks on mobile. Budget $400 fixed, paid through Upwork milestones. Please share two Shopify stores you've built and when you could start. Apply in the comments or by Reddit DM.`;

// REMOTE.path in lib/categories.ts. Not imported: that module carries every category's profile copy, too much for this bundle.
const REMOTE_PATH = "/remote";

const noSubscribe = () => () => {};
const canNativeShare = () => typeof navigator !== "undefined" && typeof navigator.share === "function";
const notOnServer = () => false;

/** The result's page, tagged with where it's shared to (src/lib/utm.ts), so the visits each share sends can be counted. */
function shareUrl(classic: number, via: string): string {
  return withUtm(new URL(scamResultPath(classic), window.location.origin), shareUtm(via, "scam-checker"));
}

function shareMessage(classic: number): string {
  return `${classicSentence(classic)} Check a job offer for scam signs, free:`;
}

function ShareResult({ result }: { result: CheckResult }) {
  const [message, setMessage] = useState("");
  const nativeShare = useSyncExternalStore(noSubscribe, canNativeShare, notOnServer);
  const path = scamResultPath(result.classic);

  async function share() {
    track("scam_check_share", { method: "native", classic: result.classic });
    try {
      await navigator.share({ title: "Is this job a scam?", text: shareMessage(result.classic), url: shareUrl(result.classic, "native-share") });
    } catch {
      // Cancelled, or not allowed: nothing to undo.
    }
  }

  async function copy() {
    track("scam_check_share", { method: "copy", classic: result.classic });
    try {
      await navigator.clipboard.writeText(`${shareMessage(result.classic)} ${shareUrl(result.classic, "copy")}`);
      setMessage("Link copied. Paste it to whoever sent you the offer, or to a friend.");
    } catch {
      setMessage("Couldn't copy. Select the link below and copy it instead.");
    }
  }

  const encoded = (s: string) => encodeURIComponent(s);
  const links = [
    { label: "WhatsApp", via: "whatsapp", href: (u: string) => `https://wa.me/?text=${encoded(`${shareMessage(result.classic)} ${u}`)}` },
    { label: "Telegram", via: "telegram", href: (u: string) => `https://t.me/share/url?url=${encoded(u)}&text=${encoded(shareMessage(result.classic))}` },
    { label: "X", via: "x", href: (u: string) => `https://x.com/intent/post?text=${encoded(shareMessage(result.classic))}&url=${encoded(u)}` },
  ];

  return (
    <section aria-labelledby="share-result" className="mt-6 bg-mint p-5 text-mint-ink md:p-7" data-testid="share-result">
      <h3 id="share-result" className="text-lead font-bold tracking-tight">
        Warn a friend
      </h3>
      <p className="mt-1 max-w-[56ch]">
        Share &ldquo;{classicSentence(result.classic)}&rdquo; as a link with a card image. Only that count is shared,
        never the text you pasted.
      </p>
      <div className="mt-5 flex flex-wrap gap-3">
        {nativeShare && (
          <button type="button" className="btn" onClick={share}>
            Share result
          </button>
        )}
        <button type="button" className={nativeShare ? "btn btn-quiet" : "btn"} onClick={copy}>
          Copy link
        </button>
        {links.map((l) => (
          <a
            key={l.label}
            className="btn btn-quiet"
            href={l.href(shareUrl(result.classic, l.via))}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => track("scam_check_share", { method: l.label.toLowerCase(), classic: result.classic })}
          >
            {l.label}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        ))}
      </div>
      <p role="status" className="mt-3 min-h-[1.5em] text-small">
        {message}
      </p>
      <p className="text-small">
        Link:{" "}
        <a className="link break-all" href={path} data-testid="share-link">
          {path}
        </a>{" "}
        ·{" "}
        <a className="link" href={`${path}/opengraph-image`} download={`scam-check-${result.classic}-of-${CLASSIC_COUNT}.png`}>
          Download the card image
        </a>
      </p>
    </section>
  );
}

function Result({ result }: { result: CheckResult }) {
  const band = SCAM_BAND_TEXT[result.band];
  const flagged = result.band === "warned" || result.band === "likely";
  const foundIds = new Set(result.found.map((f) => f.sign.id));
  return (
    <div className="mt-10" data-testid="scam-result">
      <section
        aria-labelledby="result-title"
        className={`flow-root p-5 md:p-7 ${flagged ? "bg-pink text-pink-ink" : "bg-surface"}`}
      >
        <ScamScore score={result.score} />
        <h2 id="result-title" className="text-head font-bold" data-testid="verdict">
          {band.verdict}
        </h2>
        <p className="mt-3 max-w-[60ch] text-lead font-bold" data-testid="classic-count">
          {classicSentence(result.classic)}
        </p>
        <p className="mt-2 max-w-[60ch]">
          Scam score {scoreText(result.score)} on a scale from 0 (no warning signs) to 1 (almost certainly a scam),
          the same scale the job board uses.{" "}
          {result.found.length === 0
            ? "No warning signs found."
            : `${result.found.length} warning sign${result.found.length === 1 ? "" : "s"} found.`}
        </p>
        <p className="mt-4 max-w-[60ch]">
          <strong>What to do next:</strong> {band.next}
        </p>

        <ul className="mt-6 grid gap-x-6 gap-y-1.5 sm:grid-cols-2" aria-label="The five classic scam signs">
          {CLASSIC_SIGNS.map((sign) => {
            const hit = foundIds.has(sign.id);
            return (
              <li key={sign.id} className="flex gap-3">
                <span aria-hidden="true" className={`mt-[0.45em] size-3 flex-none ${hit ? "bg-pink-deep" : "border-2 border-current opacity-40"}`} />
                <span className={hit ? "font-bold" : "opacity-70"}>
                  {sign.label}
                  <span className="sr-only">{hit ? ": found" : ": not found"}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      {result.found.length > 0 && (
        <section aria-labelledby="found-title" className="mt-6">
          <h3 id="found-title" className="text-lead font-bold">
            The red flags we found
          </h3>
          <ul className="mt-4 space-y-5" data-testid="flags">
            {result.found.map(({ sign, matches }) => (
              <li key={sign.id} className="border-t-2 border-surface-2 pt-4" data-sign={sign.id}>
                <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="font-bold">{sign.label}</span>
                  {sign.classic && <span className="chip text-small">Classic sign</span>}
                </p>
                <p className="mt-1 max-w-[62ch]">{sign.explain}</p>
                <p className="mt-1.5 max-w-[62ch] text-small text-muted">
                  Found: {matches.map((m, i) => (
                    <span key={i}>
                      {i > 0 && ", "}&ldquo;{m}&rdquo;
                    </span>
                  ))}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <ShareResult result={result} />

      <section className="mt-6 bg-surface p-5 md:p-7" aria-labelledby="real-jobs">
        <h3 id="real-jobs" className="text-lead font-bold">
          Want real jobs that passed this check?
        </h3>
        <p className="mt-1 max-w-[56ch]">
          Every job on the board is scam-scored, and likely scams are hidden. Most are remote and open worldwide.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link href="/" className="btn">
            See today&apos;s board
          </Link>
          <Link href={REMOTE_PATH} className="btn btn-quiet">
            Remote jobs only
          </Link>
        </div>
      </section>
    </div>
  );
}

/** Paste a job offer, get a scam score and the red flags, all in the browser. */
export function ScamChecker({ autoFocus = false }: { autoFocus?: boolean }) {
  const [text, setText] = useState("");
  const [result, setResult] = useState<CheckResult | null>(null);
  // One per check, so a new result starts without the last one's "Link copied".
  const [checks, setChecks] = useState(0);
  const [error, setError] = useState("");
  const resultRef = useRef<HTMLDivElement>(null);
  const id = useId();

  function run(value: string) {
    if (value.trim().split(/\s+/).length < 5) {
      setResult(null);
      setError("Paste the whole offer: at least a sentence or two.");
      return;
    }
    setError("");
    const checked = checkOffer(value);
    setResult(checked);
    setChecks((n) => n + 1);
    track("scam_check", { score: checked.score, signs: checked.found.length, classic: checked.classic });
    requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  function example(value: string) {
    setText(value);
    run(value);
  }

  return (
    <div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(text);
        }}
        aria-describedby={`${id}-privacy`}
      >
        <label htmlFor={`${id}-offer`} className="block font-bold">
          Paste the job offer
        </label>
        <p id={`${id}-privacy`} className="mt-1 text-small text-muted">
          From Reddit, WhatsApp, Telegram, LinkedIn or email. It&apos;s checked in your browser: nothing you paste is
          sent or stored.
        </p>
        <textarea
          id={`${id}-offer`}
          name="offer"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={MAX_CHECK_LENGTH}
          rows={9}
          autoFocus={autoFocus}
          spellCheck={false}
          placeholder="Hi! We have a remote part-time job for you…"
          className="field mt-3 block resize-y p-4 text-body"
        />
        {error && (
          <p role="alert" className="mt-2 font-bold text-pink-deep">
            {error}
          </p>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="submit" className="btn">
            Check this offer
          </button>
          {text && (
            <button
              type="button"
              className="btn btn-quiet"
              onClick={() => {
                setText("");
                setResult(null);
                setError("");
              }}
            >
              Clear
            </button>
          )}
          <span className="text-small text-muted">Or try an example:</span>
          <button type="button" className="link tap text-small font-bold" onClick={() => example(SCAM_EXAMPLE)}>
            a scam
          </button>
          <button type="button" className="link tap text-small font-bold" onClick={() => example(REAL_EXAMPLE)}>
            a real job
          </button>
        </div>
      </form>
      <div ref={resultRef} aria-live="polite" className="scroll-mt-6">
        {result && <Result key={checks} result={result} />}
      </div>
    </div>
  );
}
