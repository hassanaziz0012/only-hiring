import { REMINDER_DAYS, inboxKey } from "@/lib/newsletter";
import type { Db } from "./db";
import type { Env } from "./env";
import { sha256Hex } from "./token";

// The newsletter_signup table (db/schema.sql): who asked for the weekly email and whether they confirmed, for the
// counts (`npm run signups`) and the one reminder. The subscribers themselves are in Resend (worker/newsletter.ts).
//
// A row's key is a hash of the inbox, so it can outlive the address. The address is kept only while a reminder may
// still be sent, and cleared when the person confirms, when the reminder goes out, or after GIVE_UP_DAYS.
//
// One reminder per inbox, ever: the form can't be used to send someone more of them.

const DAY_MS = 86_400_000;
/** A reminder that couldn't go out by now (Resend was down, say) is dropped. */
const GIVE_UP_DAYS = 7;
/** Per cron run (every 30 minutes). Each one takes up to four requests, of the 50 a Worker run may make. */
const PER_RUN = 5;

const signupKey = (env: Env, email: string) => sha256Hex(`${env.NEWSLETTER_SECRET}:newsletter-signup:${inboxKey(email)}`);

/** Notes that a confirmation email went out. Never throws: a signup doesn't fail on it. */
export async function recordRequest(env: Env, db: Db, email: string): Promise<void> {
  try {
    await db.query(
      `INSERT INTO newsletter_signup (key, email) VALUES ($1, $2)
       ON CONFLICT (key) DO UPDATE SET requested_at = now(),
         email = CASE WHEN newsletter_signup.confirmed_at IS NULL AND newsletter_signup.reminded_at IS NULL THEN excluded.email END`,
      [await signupKey(env, email), email],
    );
  } catch (error) {
    console.error("[newsletter] signup not recorded", error);
  }
}

/** Notes that the address was confirmed, the first time. Never throws. */
export async function recordConfirm(env: Env, db: Db, email: string): Promise<void> {
  try {
    await db.query(
      `INSERT INTO newsletter_signup (key, confirmed_at) VALUES ($1, now())
       ON CONFLICT (key) DO UPDATE SET confirmed_at = coalesce(newsletter_signup.confirmed_at, now()), email = NULL`,
      [await signupKey(env, email)],
    );
  } catch (error) {
    console.error("[newsletter] confirmation not recorded", error);
  }
}

/** What became of one reminder. "failed" is tried again next run, so it must mean that nothing was sent. */
export type ReminderResult = "sent" | "subscribed" | "failed";

/** The cron's part: reminds the people who asked REMINDER_DAYS ago and haven't confirmed. Never throws. */
export async function sendReminders(env: Env, db: Db, now: number, send: (email: string) => Promise<ReminderResult>): Promise<void> {
  const daysAgo = (days: number) => new Date(now - days * DAY_MS).toISOString();
  try {
    await db.query("UPDATE newsletter_signup SET email = NULL WHERE email IS NOT NULL AND requested_at <= $1", [daysAgo(GIVE_UP_DAYS)]);
    // Claimed before sending, so runs that overlap, or one that dies halfway, can't send anyone a second one.
    const { rows } = await db.query<{ key: string; email: string }>(
      `UPDATE newsletter_signup SET reminded_at = $1
        WHERE reminded_at IS NULL AND confirmed_at IS NULL AND key IN (
          SELECT key FROM newsletter_signup
           WHERE email IS NOT NULL AND reminded_at IS NULL AND confirmed_at IS NULL AND requested_at <= $2
           ORDER BY requested_at LIMIT ${PER_RUN})
        RETURNING key, email`,
      [new Date(now).toISOString(), daysAgo(REMINDER_DAYS)],
    );
    for (const { key, email } of rows) {
      const result = await send(email);
      await db.query(
        `UPDATE newsletter_signup SET reminded_at = CASE WHEN $2 = 'sent' THEN reminded_at END,
                email = CASE WHEN $2 = 'failed' THEN email END
          WHERE key = $1`,
        [key, result],
      );
      // Signups from before this table was made were added with a placeholder key (before-…). The real one lets their confirmation
      // find the row. If it's taken (they signed up again since), that row counts them already.
      if (key.startsWith("before-")) {
        await db
          .query("UPDATE newsletter_signup SET key = $2 WHERE key = $1", [key, await signupKey(env, email)])
          .catch((error) => console.error("[newsletter] placeholder key kept", error));
      }
    }
  } catch (error) {
    console.error("[newsletter] reminders", error);
  }
}
