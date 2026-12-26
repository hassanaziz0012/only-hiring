"use client";

// The visitor's "applied" marks, a set of job IDs.
//
// Signed out, they live in localStorage. Every storage access is guarded, and if storage is
// unavailable (private mode, blocked site data) the marks still work for the current visit,
// held in memory. Signed in, they live in the visitor's account (/api/applied): on sign-in the
// browser's marks are merged into the account and cleared from localStorage.
//
// A copy of the account's marks is also kept in localStorage (ACCOUNT_KEY), so a new tab opened
// soon after another doesn't ask the server again. Each of those requests woke the accounts
// database for at least five minutes.

import { useSyncExternalStore } from "react";
import { promptSignUp } from "./account-dialog";

const KEY = "only-hiring:applied";
const ACCOUNT_KEY = "only-hiring:account-applied";
/** How long a tab trusts the copy of the account's marks before asking the server. */
const ACCOUNT_CACHE_MS = 30 * 60 * 1000;
/** How long a failed save waits before its mark is undone (see setApplied). */
const UNDO_DELAY_MS = 500;
const EMPTY: ReadonlySet<string> = new Set();

const listeners = new Set<() => void>();
let memoryRaw: string | null = null;
let useMemory = false;
let cachedRaw: string | null | undefined;
let cachedSet: ReadonlySet<string> = EMPTY;

/** Set while signed in and the account's marks have loaded. */
let account: { userId: string; ids: ReadonlySet<string> } | null = null;
let connecting: string | null = null;
/** The saved copy of the account's marks, shown while the account itself can't be reached (see showSavedMarks). */
let saved: ReadonlySet<string> = EMPTY;
let shownBoth: { local: ReadonlySet<string>; saved: ReadonlySet<string>; ids: ReadonlySet<string> } | null = null;

function notify() {
  listeners.forEach((listener) => listener());
}

function readRaw(): string | null {
  if (useMemory) return memoryRaw;
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    useMemory = true;
    return memoryRaw;
  }
}

function writeRaw(raw: string | null) {
  if (!useMemory) {
    try {
      if (raw == null) window.localStorage.removeItem(KEY);
      else window.localStorage.setItem(KEY, raw);
    } catch {
      useMemory = true;
    }
  }
  memoryRaw = raw;
}

type AccountCache = { userId: string; ids: string[]; at: number };

/** The copy for `userId`, or whoever's it is when that isn't known. */
function readAccountCache(userId?: string): AccountCache | null {
  try {
    const value = JSON.parse(window.localStorage.getItem(ACCOUNT_KEY) ?? "null") as AccountCache | null;
    if (!value || (userId !== undefined && value.userId !== userId) || !Array.isArray(value.ids) || typeof value.at !== "number") return null;
    return value;
  } catch {
    return null;
  }
}

/** Remember the account's marks for other tabs. `at` is when the server last confirmed them. */
function writeAccountCache(userId: string, ids: Iterable<string>, at: number) {
  try {
    window.localStorage.setItem(ACCOUNT_KEY, JSON.stringify({ userId, ids: [...ids], at }));
  } catch {}
}

function clearAccountCache() {
  try {
    window.localStorage.removeItem(ACCOUNT_KEY);
  } catch {}
}

function parse(raw: string | null): ReadonlySet<string> {
  if (!raw) return EMPTY;
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? new Set(value.filter((v): v is string => typeof v === "string")) : EMPTY;
  } catch {
    return EMPTY;
  }
}

function localSnapshot(): ReadonlySet<string> {
  const raw = readRaw();
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedSet = parse(raw);
  }
  return cachedSet;
}

function getSnapshot(): ReadonlySet<string> {
  if (account) return account.ids;
  const local = localSnapshot();
  if (!saved.size) return local;
  if (shownBoth?.local !== local || shownBoth.saved !== saved) shownBoth = { local, saved, ids: new Set([...local, ...saved]) };
  return shownBoth.ids;
}

function getServerSnapshot(): ReadonlySet<string> {
  return EMPTY;
}

function onStorage(event: StorageEvent) {
  if (event.key === KEY || event.key === null) notify();
  // Marked or unmarked in another tab of the same account.
  if (event.key === ACCOUNT_KEY && account) {
    const cache = readAccountCache(account.userId);
    if (cache) {
      account = { userId: account.userId, ids: new Set(cache.ids) };
      notify();
    }
  }
}

// Every card on the board subscribes, so they share one storage listener.
function subscribe(onChange: () => void) {
  if (!listeners.size) window.addEventListener("storage", onStorage);
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
    if (!listeners.size) window.removeEventListener("storage", onStorage);
  };
}

/** `keepalive` lets the request finish after the visitor leaves the page (the browser caps its size at 64 KB). */
async function postApplied(body: { add?: string[]; remove?: string[] }, keepalive = false): Promise<string[]> {
  const response = await fetch("/api/applied", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    keepalive,
  });
  if (!response.ok) throw new Error(`Saving applied marks failed (${response.status})`);
  const data: { ids?: unknown } = await response.json();
  return Array.isArray(data.ids) ? data.ids.filter((v): v is string => typeof v === "string") : [];
}

/** postApplied, keeping the other tabs' copy up to date with the server's answer. */
async function postAccountApplied(
  userId: string,
  body: { add?: string[]; remove?: string[] },
  keepalive = false,
): Promise<string[]> {
  const ids = await postApplied(body, keepalive);
  writeAccountCache(userId, ids, Date.now());
  return ids;
}

/** The set of job IDs marked as applied. Empty during server render and hydration. */
export function useAppliedIds(): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export function setApplied(id: string, applied: boolean) {
  const next = new Set(getSnapshot());
  if (applied) next.add(id);
  else next.delete(id);

  if (account) {
    const userId = account.userId;
    account = { userId, ids: next };
    writeAccountCache(userId, next, readAccountCache(userId)?.at ?? 0);
    notify();
    postAccountApplied(userId, applied ? { add: [id] } : { remove: [id] }, true).catch(async (error) => {
      console.error(error);
      // Leaving the page cuts the request off, which looks the same as a failed save, though the server gets it.
      // Undoing the mark then put it back for the next page. A page being left never gets past this wait.
      await new Promise((resolve) => setTimeout(resolve, UNDO_DELAY_MS));
      if (account?.userId !== userId) return;
      // Undo just this change, keeping any made since.
      const reverted = new Set(account.ids);
      if (applied) reverted.delete(id);
      else reverted.add(id);
      account = { ...account, ids: reverted };
      // 0: the save may have got through and only its answer been lost, so the next page asks the server.
      writeAccountCache(userId, reverted, 0);
      notify();
    });
    return;
  }

  // `next` minus what only the account has: those marks aren't this browser's, and would be merged back into the account.
  writeRaw(JSON.stringify([...next].filter((mark) => mark === id || localSnapshot().has(mark))));
  if (!applied && saved.has(id)) saved = new Set([...saved].filter((mark) => mark !== id));
  notify();
  if (applied) promptSignUp();
}

/** When the session or the account can't be loaded: show the marks as last saved, next to any made meanwhile. */
export function showSavedMarks() {
  if (account) return;
  saved = new Set(readAccountCache()?.ids);
  notify();
}

/** Switch to the account's marks, first merging in the ones saved in this browser. */
export async function connectAccount(userId: string) {
  if (account?.userId === userId || connecting === userId) return;
  const local = localSnapshot();
  const cache = readAccountCache(userId);
  if (!local.size && cache && Date.now() - cache.at < ACCOUNT_CACHE_MS) {
    account = { userId, ids: new Set(cache.ids) };
    notify();
    return;
  }
  connecting = userId;
  try {
    const ids = await postAccountApplied(userId, { add: [...local] });
    if (connecting !== userId) return;
    // Marks made while the request was in flight still belong to this browser; send them too.
    const late = [...localSnapshot()].filter((id) => !local.has(id));
    account = { userId, ids: new Set([...ids, ...late]) };
    writeRaw(null);
    if (late.length) postAccountApplied(userId, { add: late }).catch(console.error);
    notify();
  } catch (error) {
    // Keep using this browser's marks, and the account's saved ones; the next session change tries again.
    console.error(error);
    showSavedMarks();
  } finally {
    if (connecting === userId) connecting = null;
  }
}

/** Back to this browser's marks, after signing out. */
export function disconnectAccount() {
  connecting = null;
  clearAccountCache();
  if (!account && !saved.size) return;
  account = null;
  saved = EMPTY;
  notify();
}
