import { sessionUserId } from "./auth";
import type { Db } from "./db";
import type { Env } from "./env";

// /api/activity: how a signed-in user uses the site, added to their row in user_activity for the day (db/schema.sql).
// The browser batches the counts (src/lib/activity.ts) and sends them when the tab is hidden, and at most every few
// minutes while it stays open, so an active user costs a handful of requests a day. Anonymous visitors send nothing.
// The session comes from the signed cookie (worker/auth.ts, cookieCache), so only the write reaches the database.

// Per request. A browser sends far less than this; more is a bug or a forgery, and is cut down rather than refused.
const MAX_SECONDS = 6 * 60 * 60;
const MAX_VIEWS = 2000;
const MAX_VISITS = 200;
const DAY_SECONDS = 24 * 60 * 60;

const isoDay = (date: Date) => date.toISOString().slice(0, 10);

function count(value: unknown, max: number): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.min(Math.floor(value), max) : 0;
}

/**
 * The UTC day the counts belong to. The browser says which day it gathered them on, so counts from just before
 * midnight land on that day; anything other than today or yesterday is taken as today.
 */
export function activityDay(value: unknown, now = new Date()): string {
  const today = isoDay(now);
  const yesterday = isoDay(new Date(now.getTime() - DAY_SECONDS * 1000));
  return value === yesterday ? yesterday : today;
}

/** Adds one sign-in to the user's row for today. Called by better-auth when it creates a session. */
export async function recordSignIn(db: Db, userId: string): Promise<void> {
  await db.query(
    `INSERT INTO user_activity (user_id, day, sign_ins, last_sign_in_at, last_seen_at)
     VALUES ($1, (now() AT TIME ZONE 'UTC')::date, 1, now(), now())
     ON CONFLICT (user_id, day) DO UPDATE
       SET sign_ins = user_activity.sign_ins + 1, last_sign_in_at = now(), last_seen_at = now()`,
    [userId],
  );
}

/** POST, body { day?: "YYYY-MM-DD", seconds?: number, views?: number, visits?: number }. Responds 204. */
export async function activity(request: Request, env: Env, db: Db): Promise<Response> {
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
  const userId = await sessionUserId(env, request.headers);
  if (!userId) return Response.json({ error: "Not signed in" }, { status: 401 });

  let body: { day?: unknown; seconds?: unknown; views?: unknown; visits?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const seconds = count(body?.seconds, MAX_SECONDS);
  const views = count(body?.views, MAX_VIEWS);
  const visits = count(body?.visits, MAX_VISITS);
  if (!seconds && !views && !visits) return new Response(null, { status: 204 });

  try {
    await db.query(
      `INSERT INTO user_activity (user_id, day, visits, page_views, active_seconds, last_seen_at)
       VALUES ($1, $2, $3, $4, $5, now())
       ON CONFLICT (user_id, day) DO UPDATE
         SET visits = user_activity.visits + excluded.visits,
             page_views = user_activity.page_views + excluded.page_views,
             active_seconds = least(user_activity.active_seconds + excluded.active_seconds, ${DAY_SECONDS}),
             last_seen_at = now()`,
      [userId, activityDay(body?.day), visits, views, seconds],
    );
  } catch (error) {
    // The session cookie can outlive the account (deleted on another device). foreign_key_violation.
    if ((error as { code?: string }).code === "23503") return Response.json({ error: "Not signed in" }, { status: 401 });
    throw error;
  }
  return new Response(null, { status: 204 });
}
