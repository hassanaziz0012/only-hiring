"use client";

// What this browser knows about the weekly email, kept only in localStorage: whether it signed up (so it's never
// asked again) and when it last dismissed the popup (asked again after DISMISS_DAYS). Also counts this visit's page
// views, since the popup waits for the second.

import { useSyncExternalStore } from "react";

const SUBSCRIBED_KEY = "oh-newsletter-subscribed";
const DISMISSED_KEY = "oh-newsletter-dismissed-at";
const PAGES_KEY = "oh-visit-pages";
const DISMISS_DAYS = 14;

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {}
}

/** Signed up in this browser (confirmed or not). */
export function isSubscribed(): boolean {
  return read(SUBSCRIBED_KEY) !== null;
}

let subscribedAtLoad: boolean | null = null;
const noSubscribe = () => () => {};

/**
 * Whether this browser had signed up when the page loaded. Fixed for the page's life, so a form that signs up
 * stays on screen to say what happens next.
 */
export function useSubscribedAtLoad(): boolean {
  return useSyncExternalStore(
    noSubscribe,
    () => (subscribedAtLoad ??= isSubscribed()),
    () => false,
  );
}

export function markSubscribed() {
  write(SUBSCRIBED_KEY, String(Date.now()));
}

export function markUnsubscribed() {
  write(SUBSCRIBED_KEY, null);
}

export function dismissNewsletterPrompt() {
  write(DISMISSED_KEY, String(Date.now()));
}

/** Not signed up here, and not dismissed in the last DISMISS_DAYS. False when storage is unavailable. */
export function newsletterPromptAllowed(now = Date.now()): boolean {
  try {
    if (localStorage.getItem(SUBSCRIBED_KEY) !== null) return false;
    const at = Number(localStorage.getItem(DISMISSED_KEY));
    return !(at > 0 && now - at < DISMISS_DAYS * 86_400_000);
  } catch {
    return false;
  }
}

let countedPath: string | null = null;

/**
 * Counts a page view in this visit (this tab's session) and returns the count so far. The same path twice in a row
 * counts once, so an effect that runs twice (React's development mode) doesn't count a second page.
 */
export function countVisitPage(pathname: string): number {
  try {
    let n = Number(sessionStorage.getItem(PAGES_KEY)) || 0;
    if (countedPath !== pathname) {
      countedPath = pathname;
      n += 1;
      sessionStorage.setItem(PAGES_KEY, String(n));
    }
    return Math.max(1, n);
  } catch {
    return 1;
  }
}
