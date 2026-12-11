"use client";

import { useState, useSyncExternalStore } from "react";
import { REPORT_PATH, REPORT_REASONS, type ReportReason } from "@/lib/job-report";
import { track } from "@/lib/track";

// One-tap reports under the apply box. No form and no text: a tap sends it. Which reasons this browser has
// already sent for each job is kept in localStorage, so the buttons stay marked on the next visit.

const KEY = "oh-job-reports";
const MAX_JOBS = 300;
const listeners = new Set<() => void>();
let cachedRaw: string | null | undefined;
let cachedMap: Record<string, ReportReason[]> = {};

function read(): Record<string, ReportReason[]> {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {}
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    try {
      const parsed: unknown = raw ? JSON.parse(raw) : {};
      cachedMap = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, ReportReason[]>) : {};
    } catch {
      cachedMap = {};
    }
  }
  return cachedMap;
}

function remember(jobId: string, reason: ReportReason) {
  const map = { ...read() };
  map[jobId] = [...new Set([...(map[jobId] ?? []), reason])];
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
const NONE: ReportReason[] = [];

export function JobReport({ jobId }: { jobId: string }) {
  const reported = useSyncExternalStore(subscribe, () => read()[jobId] ?? NONE, () => NONE);
  const [sending, setSending] = useState<ReportReason | null>(null);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  async function send(reason: ReportReason) {
    setSending(reason);
    setMessage(null);
    const res = await fetch(REPORT_PATH, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jobId, reason }),
    }).catch(() => null);
    setSending(null);
    if (res?.ok) {
      remember(jobId, reason);
      track("job_report", { reason });
      setMessage({ text: `Thanks. Reported as ${REPORT_REASONS[reason].done}.`, error: false });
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
          const done = reported.includes(reason);
          return (
            <button
              key={reason}
              type="button"
              aria-pressed={done}
              disabled={done || sending !== null}
              onClick={() => send(reason)}
              className={`inline-flex min-h-11 items-center gap-1.5 px-3 text-small font-bold transition-colors duration-150 ${
                done
                  ? "bg-ink text-ground"
                  : "shadow-[inset_0_0_0_2px_currentColor] hover:bg-surface disabled:cursor-wait disabled:opacity-60"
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
