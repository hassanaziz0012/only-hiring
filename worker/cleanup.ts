import type { Db } from "./db";

/** The cron run that does it: the 04:00 UTC one. */
const HOUR_UTC = 4;

/**
 * Once a day, deletes sign-in sessions and one-time codes that have expired. better-auth deletes an expired session only
 * when its own browser comes back, so the rest would keep their IP address and browser for good. Never throws.
 */
export async function dailyCleanup(db: Db, now: number): Promise<void> {
  const date = new Date(now);
  if (date.getUTCHours() !== HOUR_UTC || date.getUTCMinutes() >= 30) return;
  for (const table of ["session", "verification"]) {
    await db.query(`DELETE FROM "${table}" WHERE "expiresAt" < $1`, [date.toISOString()]).catch((error) => console.error(`[cleanup] ${table}`, error));
  }
}
