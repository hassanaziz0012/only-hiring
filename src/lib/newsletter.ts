// The weekly email: what the site, the Worker (worker/newsletter.ts) and the send script (scripts/newsletter.mjs,
// which keeps its own copy of these values) agree on. Pure, safe anywhere.

import { SITE_NAME } from "./site";

/** The newsletter's page: what it is, a signup form, and where the confirm link lands (?status=…). */
export const NEWSLETTER_PATH = "/newsletter";
/**
 * How to unsubscribe. The emails themselves use Resend's own unsubscribe link (scripts/newsletter.mjs), so this page
 * only explains; it's linked from the newsletter page and from test copies of the email.
 */
export const UNSUBSCRIBE_PATH = "/newsletter/unsubscribe";

/** Used when NEWSLETTER_FROM isn't set. The domain is verified in Resend. */
export const DEFAULT_NEWSLETTER_FROM = `${SITE_NAME} <newsletter@hassandev.me>`;

/** What the confirm link reports back on NEWSLETTER_PATH. */
export const CONFIRM_STATUSES = ["confirmed", "invalid", "error"] as const;
export type ConfirmStatus = (typeof CONFIRM_STATUSES)[number];

/** The pitch, in one sentence, wherever the signup form appears. */
export const NEWSLETTER_PITCH =
  "One email a week with the best new jobs from Reddit's hiring subreddits, scam-checked. Free, and you can unsubscribe any time.";

/** How long a confirm link works. */
export const CONFIRM_LINK_DAYS = 7;

/** Someone who hasn't confirmed this long after signing up gets one reminder, and nothing after it. */
export const REMINDER_DAYS = 3;

/**
 * Trimmed and lowercased, or null when it isn't shaped like an email address. The punctuation it refuses is only used in
 * "Name <a@b.c>" and in lists, which would be more ways to write one address.
 */
export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]+$/.test(email) ? email : null;
}

/**
 * The inbox a normalized address is delivered to, to tell one person's spellings of it apart from other people: without
 * "+anything", and for Gmail without the dots. Only for comparing; emails go to the address as it was given.
 */
export function inboxKey(email: string): string {
  const at = email.lastIndexOf("@");
  const domain = email.slice(at + 1);
  const gmail = domain === "gmail.com" || domain === "googlemail.com";
  const name = email.slice(0, at).replace(/(?!^)\+.*$/, "");
  return gmail ? `${name.replaceAll(".", "")}@gmail.com` : `${name}@${domain}`;
}
