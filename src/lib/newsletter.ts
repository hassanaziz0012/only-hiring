// The weekly email: what the site, the Worker (worker/newsletter.ts) and the send script (scripts/newsletter.mjs,
// which keeps its own copy of these values) agree on. Pure, safe anywhere.

import { SITE_NAME } from "./site";

/** The newsletter's page: what it is, a signup form, and where the confirm link lands (?status=…). */
export const NEWSLETTER_PATH = "/newsletter";
/** The page an unsubscribe link opens: one button, which posts to /api/unsubscribe. */
export const UNSUBSCRIBE_PATH = "/newsletter/unsubscribe";

/** Used when NEWSLETTER_FROM isn't set. The domain is verified in Resend. */
export const DEFAULT_NEWSLETTER_FROM = `${SITE_NAME} <newsletter@hassandev.me>`;

/** What the confirm link reports back on NEWSLETTER_PATH. */
export const CONFIRM_STATUSES = ["confirmed", "invalid", "error"] as const;
export type ConfirmStatus = (typeof CONFIRM_STATUSES)[number];

/** The pitch, in one sentence, wherever the signup form appears. */
export const NEWSLETTER_PITCH =
  "One email a week with the best new jobs from Reddit's hiring subreddits, scam-checked. Free, and you can unsubscribe any time.";

/** 32 random bytes, as hex: the secret in each subscriber's confirm and unsubscribe links. */
export function isNewsletterToken(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
}

/** Trimmed and lowercased, or null when it isn't shaped like an email address. */
export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}
