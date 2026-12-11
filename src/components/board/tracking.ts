"use client";

import { useEffect, useRef } from "react";
import { track } from "@/lib/track";
import { filtersToSearch, type Filters } from "./filters";

// Silent feedback: what people do on the board, sent to Google Analytics as events (src/lib/track.ts). Nothing here
// is stored by the site itself. The most useful one is board_no_results: a search or filter that found nothing.

// How long the board has to stay on the same search and filters before it counts. Long enough that each
// keystroke of a search isn't logged.
const SETTLE_MS = 1500;
// Google Analytics cuts event parameters at 100 characters.
const MAX_PARAM = 100;

const cut = (value: string) => value.slice(0, MAX_PARAM);

/** The filters that changed, as { filter, value } pairs, for filter_change events. */
export function trackFilterChange(before: Filters, patch: Partial<Filters>) {
  for (const key of Object.keys(patch) as (keyof Filters)[]) {
    if (key === "q") continue;
    const next = patch[key];
    const prev = before[key];
    const text = (v: unknown) => (Array.isArray(v) ? v.join(",") : String(v));
    if (text(next) === text(prev)) continue;
    track("filter_change", { filter: key, value: cut(text(next) || "(none)") });
  }
}

/**
 * Logs each search and filter combination once it settles: a search event (GA's own, with search_term) for any
 * search, and board_no_results when the combination matches no current job.
 */
export function useBoardTracking({
  filters,
  count,
  ready,
  olderMatches,
  hiddenScams,
}: {
  filters: Filters;
  /** Jobs listed for these filters. */
  count: number;
  /** False until the full list has loaded: counts from the preview would be wrong. */
  ready: boolean;
  olderMatches: number;
  hiddenScams: number;
}) {
  const logged = useRef(new Set<string>());
  const q = filters.q.trim();
  const rest = filtersToSearch({ ...filters, q: "", sort: "newest" }).replace(/^\?/, "");
  const key = `${q.toLowerCase()}|${rest}`;
  useEffect(() => {
    if (!ready || (!q && !rest) || logged.current.has(key)) return;
    const timer = window.setTimeout(() => {
      logged.current.add(key);
      if (q) track("search", { search_term: cut(q), results: count });
      if (count === 0) {
        track("board_no_results", {
          search_term: cut(q || "(none)"),
          filters: cut(rest || "(none)"),
          older_matches: olderMatches,
          hidden_scams: hiddenScams,
        });
      }
    }, SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [ready, key, q, rest, count, olderMatches, hiddenScams]);
}
