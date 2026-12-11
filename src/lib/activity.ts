"use client";

// How a signed-in user uses the site, counted in the browser and added to their user_activity row for the day
// (worker/activity.ts, db/schema.sql). Anonymous visitors aren't counted here at all.
//
// - Page views: each page loaded or navigated to.
// - Visits: a page view more than VISIT_GAP_MS after the last activity in this browser (the same gap as "new since
//   your last visit").
// - Active seconds: time with the tab visible and touched (a key, click, scroll, touch or mouse move) in the last
//   IDLE_MS. A tab left open in the background, or on screen with no one there, stops counting.
//
// Counts wait in localStorage, shared by the browser's tabs, and are sent when the tab is hidden (at most every
// MIN_SEND_MS), or once the oldest has waited SEND_EVERY_MS while the site is in use, so a long session costs a few requests rather than one a minute. Each
// request reaches the accounts database, and a Neon compute woken by it stays up for 5 minutes. Counts left unsent
// (the tab was closed just after a send) go with the next visit.

const KEY = "oh-activity";
const VISIT_GAP_MS = 30 * 60 * 1000;
const IDLE_MS = 60 * 1000;
const TICK_MS = 5 * 1000;
const SEND_EVERY_MS = 15 * 60 * 1000;
const MIN_SEND_MS = 60 * 1000;

type Counts = { seconds: number; views: number; visits: number };
type State = Counts & {
  /** The user the counts belong to. Another user's are dropped, not sent under this one's session. */
  user: string;
  /** The UTC day they were counted on. */
  day: string;
  /** Last activity, for telling visits apart. */
  lastAt: number;
  /** When the oldest waiting count was added, or 0 if none is waiting. */
  firstAt: number;
  /** Last send, for spacing them out. */
  sentAt: number;
};

const today = () => new Date().toISOString().slice(0, 10);
const empty = (user: string): State => ({ user, day: today(), seconds: 0, views: 0, visits: 0, lastAt: 0, firstAt: 0, sentAt: 0 });
const hasCounts = (c: Counts) => c.seconds > 0 || c.views > 0 || c.visits > 0;

function read(user: string): State {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? "null") as State | null;
    if (value && value.user === user && typeof value.lastAt === "number" && typeof value.firstAt === "number") return value;
  } catch {}
  return empty(user);
}

function write(state: State) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {}
}

function post(day: string, counts: Counts): Promise<Response | null> {
  return fetch("/api/activity", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ day, ...counts }),
    credentials: "same-origin",
    // Lets the request finish when it's sent as the page closes.
    keepalive: true,
  }).catch(() => null);
}

/** Sends the waiting counts and clears them. Counts that fail to send (offline, a server error) are put back. */
function send(user: string, now = Date.now()) {
  const state = read(user);
  if (!hasCounts(state)) return;
  const { day, seconds, views, visits } = state;
  write({ ...state, seconds: 0, views: 0, visits: 0, firstAt: 0, sentAt: now });
  void post(day, { seconds, views, visits }).then((res) => {
    // 401: signed out, or the account is gone. Those counts have no one to go to.
    if (res && res.status < 500) return;
    const later = read(user);
    const firstAt = later.firstAt || Date.now();
    write({ ...later, seconds: later.seconds + seconds, views: later.views + views, visits: later.visits + visits, firstAt });
  });
}

/** Adds counts for today, first sending any from an earlier day so each lands on its own day. */
function add(user: string, counts: Partial<Counts>, now = Date.now()) {
  let state = read(user);
  if (state.day !== today()) {
    if (hasCounts(state)) send(user, now);
    state = { ...read(user), day: today(), seconds: 0, views: 0, visits: 0, firstAt: 0 };
  }
  const firstAt = state.firstAt || now;
  write({
    ...state,
    seconds: state.seconds + (counts.seconds ?? 0),
    views: state.views + (counts.views ?? 0),
    visits: state.visits + (counts.visits ?? 0),
    lastAt: now,
    firstAt,
  });
  if (now - firstAt >= SEND_EVERY_MS) send(user, now);
}

/** Counts a page view, and a visit if it's the first after a gap. */
export function recordPageView(user: string, now = Date.now()) {
  const { lastAt } = read(user);
  add(user, { views: 1, visits: now - lastAt > VISIT_GAP_MS ? 1 : 0 }, now);
}

/** Counts active time until the returned function is called. Call while a user is signed in. */
export function trackActivity(user: string): () => void {
  let lastInput = Date.now();
  const onInput = () => {
    lastInput = Date.now();
  };
  const inputs = ["pointerdown", "keydown", "scroll", "wheel", "touchstart", "mousemove"] as const;
  for (const name of inputs) window.addEventListener(name, onInput, { passive: true, capture: true });

  const tick = window.setInterval(() => {
    const now = Date.now();
    if (document.visibilityState === "visible" && now - lastInput < IDLE_MS) add(user, { seconds: TICK_MS / 1000 }, now);
  }, TICK_MS);

  const onHide = () => {
    if (document.visibilityState !== "hidden") return;
    if (Date.now() - read(user).sentAt >= MIN_SEND_MS) send(user);
  };
  document.addEventListener("visibilitychange", onHide);

  // Anything left from the last visit, or from another user in this browser (dropped by read()).
  // Not while another tab is in use: that tab sends them.
  const waiting = read(user);
  write(waiting);
  if (hasCounts(waiting) && waiting.lastAt < Date.now() - IDLE_MS) send(user);

  return () => {
    window.clearInterval(tick);
    for (const name of inputs) window.removeEventListener(name, onInput, { capture: true });
    document.removeEventListener("visibilitychange", onHide);
  };
}
