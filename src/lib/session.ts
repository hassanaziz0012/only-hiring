"use client";

// The signed-in session, read without asking the server on every page view. Anonymous visitors are the
// vast majority, and every one of them used to cost a /api/auth/get-session function call on load.
// The session cookie is HttpOnly, so the page can't see it. Instead this browser remembers (in
// localStorage) that it was signed in last time, and the session is only fetched when that hint is set
// or when the visitor has just signed in or up (see enableSession).

import { useSyncExternalStore } from "react";
import { authClient } from "./auth-client";

const SESSION_HINT_KEY = "only-hiring:signed-in";
/** The hint while the visitor is away signing in with Google (see markSignInStarted). */
const PENDING = "pending";

type AuthSession = ReturnType<typeof authClient.useSession>;
/** `failed`: the session couldn't be fetched, so whether this browser is signed in isn't known. */
type SessionState = { data: AuthSession["data"]; isPending: boolean; failed: boolean };

const IDLE: SessionState = { data: null, isPending: false, failed: false };
// What server render and hydration see, so the first client render matches the HTML.
const SERVER: SessionState = { data: null, isPending: true, failed: false };

const listeners = new Set<() => void>();
let enabled: boolean | null = null;
let latest: SessionState = SERVER;
/** A session signed out of here, ignored if it's published again (see endSession). */
let endedSessionId: string | null = null;

function notify() {
  listeners.forEach((listener) => listener());
}

/** Whether this browser was signed in last time the session loaded, or is on its way back from signing in. */
export function signedInHint(): boolean {
  try {
    const hint = window.localStorage.getItem(SESSION_HINT_KEY);
    return hint === "1" || hint === PENDING;
  } catch {
    return false;
  }
}

/** Whether the session is being fetched. Starts from the signed-in hint. */
export function sessionEnabled(): boolean {
  if (enabled === null) enabled = signedInHint();
  return enabled;
}

/** Start fetching the session: after a sign-in or sign-up, or before leaving for Google. */
export function enableSession() {
  try {
    window.localStorage.setItem(SESSION_HINT_KEY, "1");
  } catch {}
  if (sessionEnabled()) return;
  enabled = true;
  latest = SERVER;
  notify();
}

/**
 * Remember, before leaving for Google, that the next page load should fetch the session. Only the hint is
 * set: fetching now would find no session, clear the hint, and the page after the redirect would skip the
 * fetch and look signed out. For the same reason it isn't "1", which other open tabs take as signed in (see subscribe).
 */
export function markSignInStarted() {
  try {
    window.localStorage.setItem(SESSION_HINT_KEY, PENDING);
  } catch {}
}

/**
 * Called by the one component that runs authClient.useSession, while the session is enabled. A real answer
 * from the server is also the only thing that updates the hint. A failed request (offline, a server error) isn't
 * one, apart from a 401, so it leaves the hint for the next page to try again.
 */
export function publishSession({ data, isPending, error }: Pick<AuthSession, "data" | "isPending" | "error">) {
  // better-auth keeps the old session when the request after a sign-out fails.
  if (data && data.session.id === endedSessionId) data = null;
  const failed = !isPending && !data && !!error && error.status !== 401;
  if (!isPending && !failed) {
    try {
      if (data) window.localStorage.setItem(SESSION_HINT_KEY, "1");
      else window.localStorage.removeItem(SESSION_HINT_KEY);
    } catch {}
  }
  latest = { data, isPending, failed };
  notify();
}

/** After the server has confirmed a sign-out or account deletion. */
export function endSession() {
  endedSessionId = latest.data?.session.id ?? null;
  publishSession({ data: null, isPending: false, error: null });
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  // Signed in from another tab.
  const onStorage = (event: StorageEvent) => {
    if (event.key === SESSION_HINT_KEY && event.newValue === "1" && !sessionEnabled()) enableSession();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onStorage);
  };
}

function getSnapshot(): SessionState {
  return sessionEnabled() ? latest : IDLE;
}

/** Whether the session is being fetched, for mounting SessionFetcher. */
export function useSessionEnabled(): boolean {
  return useSyncExternalStore(subscribe, sessionEnabled, () => false);
}

/** Like authClient.useSession(), but never calls the server for a browser that isn't signed in. */
export function useAccountSession(): SessionState {
  return useSyncExternalStore(subscribe, getSnapshot, () => SERVER);
}
