"use client";

import { useState, useSyncExternalStore } from "react";
import { isReportReason, REPORT_PATH, REPORT_REASONS, type ReportReason } from "@/lib/job-report";
import { track } from "@/lib/track";

// One-tap reports under the apply box. No form and no text: a tap sends it, tapping it again takes it back, and
// tapping another reason replaces it (one report per job). The reason this browser sent for each job is kept in
// localStorage, so the button stays marked on the next visit.

const KEY = "oh-job-reports";
const MAX_JOBS = 300;
const listeners = new Set<() => void>();
let cachedRaw: string | null | undefined;
let cachedMap: Record<string, ReportReason> = {};

function read(): Record<string, ReportReason> {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {}
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedMap = {};
    try {
      const parsed: unknown = raw ? JSON.parse(raw) : {};
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        for (const [id, value] of Object.entries(parsed)) {
          // Earlier versions kept a list per job; the last one sent wins.
          const reason: unknown = Array.isArray(value) ? value.at(-1) : value;
          if (isReportReason(reason)) cachedMap[id] = reason;
        }
      }
    } catch {}
  }
  return cachedMap;
}

function remember(jobId: string, reason: ReportReason | null) {
  const map = { ...read() };
  // Re-added at the end, so a job reported again counts as recent.
  delete map[jobId];
  if (reason) map[jobId] = reason;
  // Keep the most recent jobs only; the order of keys is insertion order.
  const ids = Object.keys(map);
  for (const id of ids.slice(0, Math.max(0, ids.length - MAX_JOBS))) delete map[id];
  try {
    localStorage.setItem(KEY, JSON.stringify(map));
  } catch {}
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function JobReport({ jobId }: { jobId: string }) {
  const reported = useSyncExternalStore(subscribe, () => read()[jobId] ?? null, () => null);
  const [sending, setSending] = useState<ReportReason | null>(null);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  // A tap on the marked report withdraws it; a tap on another one replaces it (the Worker drops the old row).
  async function toggle(reason: ReportReason) {
    if (sending) return;
    const withdraw = reported === reason;
    const replaced = withdraw ? null : reported;
    setSending(reason);
    setMessage(null);
    const res = await fetch(REPORT_PATH, {
      method: withdraw ? "DELETE" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jobId, reason }),
    }).catch(() => null);
    setSending(null);
    if (res?.ok) {
      remember(jobId, withdraw ? null : reason);
      track(withdraw ? "job_report_undo" : "job_report", replaced ? { reason, replaced } : { reason });
      const done = REPORT_REASONS[reason].done;
      setMessage({
        text: withdraw
          ? `Taken back. No longer reported as ${done}.`
          : `Thanks. Reported as ${done}${replaced ? ` instead of ${REPORT_REASONS[replaced].done}` : ""}. Tap it again to take it back.`,
        error: false,
      });
      return;
    }
    const data: { error?: string } | null = await res?.json().catch(() => null);
    setMessage({ text: data?.error ?? "Couldn't send that. Check your connection and try again.", error: true });
  }

  return (
    <section className="mt-6" aria-labelledby="report-title">
      <h2 id="report-title" className="text-small font-bold">
        Something off with this post?
      </h2>
      <div className="mt-2 flex flex-wrap gap-2">
        {(Object.keys(REPORT_REASONS) as ReportReason[]).map((reason) => {
          const done = reported === reason;
          return (
            <button
              key={reason}
              type="button"
              aria-pressed={done}
              // Not disabled, which would take the keyboard focus away.
              aria-disabled={sending !== null}
              onClick={() => toggle(reason)}
              className={`inline-flex min-h-11 items-center gap-1.5 px-3 text-small font-bold transition-colors duration-150 aria-disabled:cursor-wait aria-disabled:opacity-60 ${
                done ? "bg-ink text-ground hover:opacity-85" : "shadow-[inset_0_0_0_2px_currentColor] hover:bg-surface"
              }`}
            >
              {done && (
                <svg aria-hidden="true" viewBox="0 0 16 16" className="size-3" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M3 8.5l3.2 3L13 4.5" strokeLinecap="square" />
                </svg>
              )}
              {REPORT_REASONS[reason].label}
            </button>
          );
        })}
      </div>
      <p role="status" className={message ? `mt-2 text-small ${message.error ? "bg-pink p-2 text-pink-ink" : "text-muted"}` : "sr-only"}>
        {message?.text}
      </p>
    </section>
  );
}
