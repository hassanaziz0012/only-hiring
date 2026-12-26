"use client";

import { Fragment, startTransition, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useAppliedIds } from "@/lib/applied";
import { countLabel } from "@/lib/format";
import { isExpired, isLikelyScam, type Job } from "@/lib/jobs";
import type { FilterHubs } from "@/lib/hubs";
import { recordBoardLook, type NewSince } from "@/lib/new-since";
import { EXPIRY_DAYS } from "@/lib/site";
import { track } from "@/lib/track";
import { useBackdropClose } from "../backdrop";
import { JobItem } from "../JobItem";
import { NewsletterBox } from "../newsletter/NewsletterBox";
import { useSignupMemory } from "../newsletter/NewsletterForm";
import { FilterPanel } from "./FilterPanel";
import {
  activeFilterCount,
  type BoardPreview,
  DEFAULT_FILTERS,
  facetOptions,
  feedSearch,
  filtersFromSearch,
  groupJobs,
  isFiltered,
  filtersToSearch,
  matches,
  visibleByScamRule,
  type Filters,
} from "./filters";
import { onBoardReset, useMinuteClock, useUrlFilters } from "./hooks";
import { loadBoard, loadedBoard } from "./load";
import { trackFilterChange, useBoardTracking } from "./tracking";

// How long typing has to pause before the search is written to the URL.
const URL_WRITE_DELAY_MS = 200;

// Cards drawn at first, and added each time the reader nears the end of what is drawn. Drawing the whole
// board at once (1,000+ cards) is what made the page slow to respond on phones.
const PAGE_SIZE = 40;
/** How many jobs come before the newsletter signup box. */
const NEWSLETTER_AFTER = 5;
// How long after load the full list is fetched if the visitor hasn't touched anything yet.
const PREFETCH_DELAY_MS = 2500;

const LOAD_FAILED = "The rest of the list didn't load. Reload the page to try again.";

/**
 * The homepage's board. The server renders only a preview (see BoardPreview); the full list comes from the CDN
 * after hydration. Until it arrives, the unfiltered board shows the preview with the full list's figures, and a
 * filtered or re-sorted one says it's loading.
 */
export function JobBoard({ preview, fetchedAt, hubs }: { preview: BoardPreview; fetchedAt: string; hubs: FilterHubs }) {
  const [full, setFull] = useState<Job[] | null>(loadedBoard);
  const [failed, setFailed] = useState(false);
  const [urlFilters, setFilters] = useUrlFilters();
  // A filtered or re-sorted board can't be shown from the preview, so that fetch starts at once. Otherwise it
  // waits for the first touch, key press or scroll, or for the browser to be idle some time after load.
  const needsFull = isFiltered(urlFilters) || urlFilters.sort !== "newest";
  const [wanted, setWanted] = useState(false);
  useEffect(() => {
    if (full || wanted || needsFull) return;
    const go = () => setWanted(true);
    const events = ["pointerdown", "keydown", "scroll", "touchstart", "focusin"] as const;
    for (const e of events) window.addEventListener(e, go, { once: true, passive: true });
    let idle: number | undefined;
    let idleTimer: number | undefined;
    const timer = window.setTimeout(() => {
      if (typeof window.requestIdleCallback === "function") idle = window.requestIdleCallback(go, { timeout: 4000 });
      else idleTimer = window.setTimeout(go, 0);
    }, PREFETCH_DELAY_MS);
    return () => {
      for (const e of events) window.removeEventListener(e, go);
      window.clearTimeout(timer);
      window.clearTimeout(idleTimer);
      if (idle !== undefined) window.cancelIdleCallback(idle);
    };
  }, [full, wanted, needsFull]);
  useEffect(() => {
    if (full || !(wanted || needsFull)) return;
    let live = true;
    loadBoard().then(
      // A transition, so React can pause rendering the full list when the visitor taps or types.
      (jobs) => live && startTransition(() => setFull(jobs)),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [full, wanted, needsFull]);
  const jobs = full ?? preview.jobs;
  const loading = full === null;

  const applied = useAppliedIds();
  const clock = useMinuteClock();
  // Until hydration finishes, render against the snapshot time in UTC so the HTML matches.
  const now = clock ?? Date.parse(fetchedAt);
  const timeZone = clock == null ? "UTC" : undefined;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const backdrop = useBackdropClose(() => dialogRef.current?.close());
  // The filter sheet is hidden from lg up, but a hidden modal still blocks the page: close it if the screen widens
  // past that (a tablet turned sideways).
  useEffect(() => {
    const wide = window.matchMedia("(min-width: 64rem)");
    const onChange = () => wide.matches && dialogRef.current?.close();
    wide.addEventListener("change", onChange);
    return () => wide.removeEventListener("change", onChange);
  }, []);

  // The search box keeps its own state so typing never waits on the URL or the list. The list filters
  // on a deferred copy, which React can interrupt when the next keystroke arrives.
  const [query, setQuery] = useState(urlFilters.q);
  const [urlQuery, setUrlQuery] = useState(urlFilters.q);
  if (urlFilters.q !== urlQuery) {
    // The URL changed under us (hydration, back/forward, a cleared filter): show its search.
    setUrlQuery(urlFilters.q);
    setQuery(urlFilters.q);
  }
  const deferredQuery = useDeferredValue(query);
  // Keyed on the filters' content, so the URL catching up with the search box doesn't redo the filtering.
  const filtersKey = filtersToSearch({ ...urlFilters, q: deferredQuery });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const filters = useMemo(() => ({ ...urlFilters, q: deferredQuery }), [filtersKey]);

  const writeTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(writeTimer.current), []);

  const update = (patch: Partial<Filters>) => {
    trackFilterChange(urlFilters, patch);
    window.clearTimeout(writeTimer.current);
    setFilters({ ...urlFilters, q: query, ...patch });
  };
  const clear = () => {
    track("filters_clear");
    setOnlyNew(false);
    window.clearTimeout(writeTimer.current);
    setQuery("");
    setFilters({ ...DEFAULT_FILTERS, sort: urlFilters.sort });
  };
  const search = (q: string) => {
    setQuery(q);
    window.clearTimeout(writeTimer.current);
    // Read the URL when the timer fires, so a filter changed in the meantime isn't undone.
    writeTimer.current = window.setTimeout(
      () => setFilters({ ...filtersFromSearch(window.location.search), q }),
      URL_WRITE_DELAY_MS,
    );
  };

  const { fresh, older } = useMemo(() => {
    const fresh: Job[] = [];
    const older: Job[] = [];
    for (const job of jobs) (isExpired(job, now) ? older : fresh).push(job);
    return { fresh, older };
  }, [jobs, now]);

  // Jobs that weren't on the board at this browser's last visit. Worked out once, when the full list arrives.
  const [newSince, setNewSince] = useState<NewSince | null>(null);
  const [onlyNew, setOnlyNew] = useState(false);
  const lookedRef = useRef(false);
  // The logo, clicked on the board: the URL's filters are cleared for us, but not a search still waiting to be written.
  useEffect(
    () =>
      onBoardReset(() => {
        window.clearTimeout(writeTimer.current);
        setQuery("");
        setOnlyNew(false);
      }),
    [],
  );
  useEffect(() => {
    if (!full || lookedRef.current) return;
    lookedRef.current = true;
    setNewSince(recordBoardLook(fresh.map((j) => j.id)));
  }, [full, fresh]);

  const view = useMemo(() => {
    const pool = fresh.filter((j) => visibleByScamRule(j, filters));
    const visible = pool.filter((j) => matches(j, filters, applied));
    const hiddenScams = filters.showScams ? 0 : fresh.filter((j) => isLikelyScam(j) && matches(j, filters, applied)).length;
    const olderVisible = older.filter((j) => visibleByScamRule(j, filters) && matches(j, filters, applied));
    return {
      visible,
      hiddenScams,
      olderVisible,
      totalScams: fresh.filter(isLikelyScam).length,
      appliedCount: jobs.filter((j) => applied.has(j.id)).length,
      options: {
        roles: facetOptions(pool, filters, applied, "roles"),
        levels: facetOptions(pool, filters, applied, "levels"),
        modes: facetOptions(pool, filters, applied, "modes"),
        regions: facetOptions(pool, filters, applied, "regions"),
        pay: facetOptions(pool, filters, applied, "pay"),
        languages: facetOptions(pool, filters, applied, "languages"),
        tests: facetOptions(pool, filters, applied, "tests"),
      },
    };
  }, [jobs, fresh, older, filters, applied]);

  const newVisible = useMemo(
    () => (newSince ? view.visible.filter((j) => newSince.ids.has(j.id)) : []),
    [newSince, view.visible],
  );
  // "Show only new" lasts while anything new matches; it isn't a filter in the URL.
  const showingNew = onlyNew && newVisible.length > 0;
  const listed = showingNew ? newVisible : view.visible;
  const groups = useMemo(() => groupJobs(listed, filters.sort, now, timeZone), [listed, filters.sort, now, timeZone]);
  // How many cards are drawn. Back to the first page whenever the filters or sort change.
  // Never fewer than the page came with, and "more" adds to what's drawn.
  const firstPage = Math.max(PAGE_SIZE, preview.jobs.length);
  const [paging, setPaging] = useState({ filters, size: firstPage });
  const size = paging.filters === filters ? paging.size : firstPage;
  const showMore = () => startTransition(() => setPaging({ filters, size: size + PAGE_SIZE }));
  const shown = useMemo(() => {
    let left = size;
    const out: typeof groups = [];
    for (const group of groups) {
      if (left <= 0) break;
      out.push(group.jobs.length <= left ? group : { ...group, jobs: group.jobs.slice(0, left) });
      left -= group.jobs.length;
    }
    return out;
  }, [groups, size]);
  const newsletter = useSignupMemory();
  // The newsletter box goes after the fifth job drawn (or the last, on a shorter list): [group, job] index.
  const boxAt = useMemo(() => {
    let seen = 0;
    for (let g = 0; g < shown.length; g++) {
      const n = shown[g].jobs.length;
      if (seen + n >= NEWSLETTER_AFTER) return [g, NEWSLETTER_AFTER - seen - 1] as const;
      seen += n;
    }
    const last = shown.length - 1;
    return [last, last >= 0 ? shown[last].jobs.length - 1 : -1] as const;
  }, [shown]);
  const remaining = listed.length - shown.reduce((n, g) => n + g.jobs.length, 0);
  const filtered = isFiltered(filters);
  const filterCount = activeFilterCount(filters);
  // The same filters as an RSS feed, when any of them carry over (the applied filter doesn't).
  const feedQuery = feedSearch(urlFilters);
  // Before the full list arrives, only the unfiltered, newest-first board can be shown.
  const waiting = loading && (filtered || filters.sort !== "newest");
  const count = loading ? (waiting ? null : preview.open) : listed.length;
  const hiddenScams = loading ? preview.scams : view.hiddenScams;

  useBoardTracking({
    filters,
    count: view.visible.length,
    ready: !loading,
    olderMatches: view.olderVisible.length,
    hiddenScams: view.hiddenScams,
  });

  const panel = (
    <FilterPanel
      filters={filters}
      onChange={update}
      options={loading ? preview.options : view.options}
      scamCount={loading ? preview.scams : view.totalScams}
      appliedCount={view.appliedCount}
      pending={waiting}
      hubs={hubs}
    />
  );

  return (
    <>
      <div className="shell pt-10 md:pt-16" id="jobs">
        <div className="lg:grid lg:grid-cols-[16.5rem_minmax(0,1fr)] lg:gap-14 xl:grid-cols-[19rem_minmax(0,1fr)] xl:gap-20">
          <aside className="hidden lg:block" aria-label="Filters">
            <div className="sticky top-6 max-h-[calc(100svh-3rem)] overflow-y-auto pr-2 pb-8 [scrollbar-width:thin]">
              {panel}
            </div>
          </aside>

          <div className="min-w-0">
            <div className="sticky top-0 z-10 -mx-4 bg-ground px-4 pt-3 pb-3 md:-mx-8 md:px-8 lg:static lg:m-0 lg:p-0">
              <label className="relative block">
                <span className="sr-only">Search jobs</span>
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                >
                  <circle cx="10.5" cy="10.5" r="6.5" />
                  <path d="M15.5 15.5L21 21" strokeLinecap="square" />
                </svg>
                <input
                  type="search"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                  placeholder="Search titles, skills, places, subreddits"
                  className="field min-h-14 py-3 pr-4 pl-12 text-lead"
                  autoComplete="off"
                  spellCheck={false}
                  enterKeyHint="search"
                />
              </label>

              <div className="mt-3 flex items-center gap-2 lg:hidden">
                <button
                  type="button"
                  className="btn btn-quiet flex-1"
                  aria-haspopup="dialog"
                  onClick={() => dialogRef.current?.showModal()}
                >
                  Filters
                  {filterCount > 0 && (
                    <span className="bg-mint px-1.5 text-small text-mint-ink tabular-nums">{filterCount}</span>
                  )}
                </button>
                <SortSelect value={filters.sort} onChange={(sort) => update({ sort })} compact />
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 md:mt-8">
              <p className="text-lead" aria-live="polite" aria-atomic="true">
                {count === null ? (
                  <strong>{failed ? "Couldn't load jobs" : "Loading jobs…"}</strong>
                ) : (
                  <>
                    <strong className="tabular-nums">{countLabel(count, "job")}</strong>{" "}
                    <span className="text-muted">
                      {showingNew
                        ? `new since your last visit${filtered ? ", matching your filters" : ""}`
                        : filtered
                          ? "match"
                          : `posted in the last ${EXPIRY_DAYS} days`}
                    </span>
                  </>
                )}
              </p>
              <div className="flex items-center gap-5">
                {feedQuery && (
                  <a
                    href={`/feed.xml${feedQuery}`}
                    className="link text-body"
                    type="application/rss+xml"
                    onClick={() => track("rss_click")}
                  >
                    RSS for these filters
                  </a>
                )}
                {filtered && (
                  <button type="button" className="link text-body font-bold" onClick={clear}>
                    Clear filters
                  </button>
                )}
                <span className="hidden lg:block">
                  <SortSelect value={filters.sort} onChange={(sort) => update({ sort })} />
                </span>
              </div>
            </div>
            {filters.sort === "pay" && (
              <p className="mt-2 max-w-[60ch] text-small text-muted">
                Grouped by pay type and currency, so hourly and yearly rates aren&apos;t mixed. Amounts aren&apos;t converted.
              </p>
            )}

            {!loading && newVisible.length > 0 && (
              <p className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-body">
                {!showingNew && (
                  <span>
                    <strong className="text-accent tabular-nums">{newVisible.length} new</strong> since your last visit
                  </span>
                )}
                <button
                  type="button"
                  className="link font-bold"
                  aria-pressed={showingNew}
                  onClick={() => {
                    track("new_jobs_toggle", { only_new: showingNew ? 0 : 1, new_count: newVisible.length });
                    setOnlyNew(!showingNew);
                  }}
                >
                  {showingNew ? "Show all jobs" : "Show only new"}
                </button>
              </p>
            )}

            {waiting ? (
              <p className="mt-10 text-body text-muted md:mt-14" role="status">
                {failed ? LOAD_FAILED : "Loading the full list of jobs…"}
              </p>
            ) : view.visible.length === 0 ? (
              <EmptyState
                hasJobs={jobs.length > 0}
                olderMatches={view.olderVisible.length}
                hiddenScams={view.hiddenScams}
                onClear={clear}
                filtered={filtered}
              />
            ) : (
              <div className="mt-10 md:mt-14">
                {shown.map((group, i) => (
                  <Fragment key={group.key}>
                    <section aria-labelledby={`g-${group.key}`} className="mt-20 first:mt-0 md:mt-28">
                      <div className="flex items-baseline justify-between gap-4">
                        <h2 id={`g-${group.key}`} className={`head ${group.lowercase ? "lowercase" : ""}`}>
                          {group.label}
                        </h2>
                        <p className="shrink-0 text-body text-muted tabular-nums">{countLabel(group.jobs.length, "job")}</p>
                      </div>
                      <div className="mt-8 space-y-12 md:mt-10 md:space-y-14">
                        {group.jobs.map((job, j) => (
                          <Fragment key={job.id}>
                            <JobItem
                              job={job}
                              now={now}
                              timeZone={timeZone}
                              applied={applied.has(job.id)}
                              isNew={newSince?.ids.has(job.id)}
                            />
                            {/* After the fifth job: seen by anyone who reads a little, before they scroll on. */}
                            {i === boxAt[0] && j === boxAt[1] && <NewsletterBox source="board" memory={newsletter} />}
                          </Fragment>
                        ))}
                      </div>
                    </section>
                  </Fragment>
                ))}
                {remaining > 0 && <MoreJobs count={remaining} onMore={showMore} />}
              </div>
            )}

            {loading && !waiting && preview.open > view.visible.length && (
              <p className="mt-16 text-body text-muted" role="status">
                {failed ? LOAD_FAILED : `Loading ${countLabel(preview.open - view.visible.length, "more job")}…`}
              </p>
            )}

            {!waiting && hiddenScams > 0 && view.visible.length > 0 && (
              <ScamNote count={hiddenScams} onShow={() => update({ showScams: true })} />
            )}
            {!waiting && filters.showScams && view.totalScams > 0 && (
              <p className="mt-16 text-body">
                Likely scams are showing, marked in pink.{" "}
                <button type="button" className="link font-bold" onClick={() => update({ showScams: false })}>
                  Hide them again
                </button>
              </p>
            )}
          </div>
        </div>
      </div>

      {!loading && older.length > 0 && (
        <OlderPosts jobs={view.olderVisible} total={older.length} now={now} timeZone={timeZone} applied={applied} />
      )}

      <dialog
        ref={dialogRef}
        className="sheet lg:hidden"
        aria-labelledby="filters-title"
        {...backdrop}
      >
        <div className="flex max-h-[88svh] flex-col">
          <div className="flex items-center justify-between px-4 pt-4 pb-2">
            <h2 id="filters-title" className="text-lead font-bold">
              Filters
            </h2>
            <button type="button" className="btn btn-quiet text-small" onClick={() => dialogRef.current?.close()}>
              Close
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-4 pt-4 pb-8">{panel}</div>
          <div className="flex gap-2 bg-surface p-4">
            <button type="button" className="btn btn-quiet flex-1 bg-ground" onClick={clear} disabled={!filtered}>
              Clear
            </button>
            <button type="button" className="btn flex-[2]" onClick={() => dialogRef.current?.close()}>
              {count === null ? "Show jobs" : `Show ${countLabel(count, "job")}`}
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}

function SortSelect({ value, onChange, compact = false }: { value: Filters["sort"]; onChange: (v: Filters["sort"]) => void; compact?: boolean }) {
  return (
    <label className={`flex items-center gap-2 ${compact ? "flex-1" : ""}`}>
      <span className={compact ? "sr-only" : "text-body text-muted"}>Sort</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value === "pay" ? "pay" : "newest")}
        className="field min-h-11 cursor-pointer px-3 text-body font-bold"
      >
        <option value="newest">Newest first</option>
        <option value="pay">Highest pay</option>
      </select>
    </label>
  );
}

function EmptyState({
  hasJobs,
  olderMatches,
  hiddenScams,
  onClear,
  filtered,
}: {
  hasJobs: boolean;
  olderMatches: number;
  hiddenScams: number;
  onClear: () => void;
  filtered: boolean;
}) {
  if (!hasJobs) {
    return (
      <div className="mt-10 bg-surface p-6 md:p-10">
        <h2 className="head lowercase">no jobs right now</h2>
        <p className="mt-4 max-w-[52ch]">
          The list is empty at the moment. The list refreshes every two hours, so check back later.
        </p>
      </div>
    );
  }
  return (
    <div className="mt-10 bg-surface p-6 md:p-10">
      <h2 className="head lowercase">nothing matches</h2>
      <p className="mt-4 max-w-[56ch]">
        {filtered
          ? `No jobs from the last ${EXPIRY_DAYS} days match these filters.`
          : `No jobs were posted in the last ${EXPIRY_DAYS} days.`}
        {olderMatches > 0 && ` ${countLabel(olderMatches, "older post")} ${olderMatches === 1 ? "does" : "do"}, further down the page.`}
        {hiddenScams > 0 && ` ${countLabel(hiddenScams, "post")} hidden as likely scams also ${hiddenScams === 1 ? "matches" : "match"}.`}
      </p>
      {filtered && (
        <button type="button" className="btn mt-6" onClick={onClear}>
          Clear filters
        </button>
      )}
    </div>
  );
}

function ScamNote({ count, onShow }: { count: number; onShow: () => void }) {
  return (
    <div className="mt-20 flex flex-col gap-3 bg-pink p-5 text-pink-ink sm:flex-row sm:items-center sm:justify-between md:p-7">
      <p className="max-w-[60ch]">
        <strong>{countLabel(count, "post")} hidden as likely scams.</strong> Our grader spotted signs like upfront fees,
        Telegram-only contact or requests to rent your account.
      </p>
      <button type="button" className="link shrink-0 self-start font-bold sm:self-auto" onClick={onShow}>
        Show {count === 1 ? "it" : "them"}
      </button>
    </div>
  );
}

function OlderPosts({
  jobs,
  total,
  now,
  timeZone,
  applied,
}: {
  jobs: Job[];
  total: number;
  now: number;
  timeZone?: string;
  applied: ReadonlySet<string>;
}) {
  const [size, setSize] = useState(PAGE_SIZE);
  return (
    <details
      className="group mt-28 bg-surface md:mt-36"
      onToggle={(e) => e.currentTarget.open && track("older_posts_open", { count: jobs.length })}
    >
      <summary className="shell block py-8 md:py-12">
        <span className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
          <span className="head lowercase">
            older posts <span className="text-muted tabular-nums">({jobs.length === total ? total : `${jobs.length} of ${total}`})</span>
          </span>
          <span className="link text-body font-bold">
            <span className="group-open:hidden">Show older posts</span>
            <span className="hidden group-open:inline">Hide older posts</span>
          </span>
        </span>
        <span className="mt-3 block max-w-[62ch] text-body">
          Posted more than {EXPIRY_DAYS} days ago. Many of these roles are filled or out of date, so check the post on
          Reddit before you reply.
        </span>
      </summary>
      <div className="shell pb-16 md:pb-24">
        {jobs.length === 0 ? (
          <p className="text-muted">No older posts match your filters.</p>
        ) : (
          <div className="space-y-12 lg:grid lg:grid-cols-[16.5rem_minmax(0,1fr)] lg:gap-14 xl:grid-cols-[19rem_minmax(0,1fr)] xl:gap-20">
            <div className="hidden lg:block" />
            <div className="space-y-12 md:space-y-14">
              {jobs.slice(0, size).map((job) => (
                <JobItem key={job.id} job={job} now={now} timeZone={timeZone} applied={applied.has(job.id)} />
              ))}
              {jobs.length > size && <MoreJobs count={jobs.length - size} onMore={() => setSize(size + PAGE_SIZE)} />}
            </div>
          </div>
        )}
      </div>
    </details>
  );
}

/** The end of the drawn cards: draws the next page when it scrolls near, and is a button for anyone who'd rather press it. */
function MoreJobs({ count, onMore }: { count: number; onMore: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const more = useRef(onMore);
  useEffect(() => {
    more.current = onMore;
  });
  useEffect(() => {
    const el = ref.current;
    if (!el || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && more.current(), {
      rootMargin: "1200px 0px",
    });
    io.observe(el);
    return () => io.disconnect();
  }, [count]);
  return (
    <button ref={ref} type="button" className="btn btn-quiet" onClick={onMore}>
      Show {Math.min(count, PAGE_SIZE)} more ({countLabel(count, "job")} left)
    </button>
  );
}
