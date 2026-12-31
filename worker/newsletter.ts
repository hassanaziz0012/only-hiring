import { CONFIRM_LINK_DAYS, DEFAULT_NEWSLETTER_FROM, inboxKey, NEWSLETTER_PATH, normalizeEmail, REMINDER_DAYS, type ConfirmStatus } from "@/lib/newsletter";
import { SITE_NAME } from "@/lib/site";
import { buttonPage, escapeHtml } from "./button-page";
import type { Env } from "./env";
import { accountsDb, type Db } from "./db";
import { emailHtml } from "./email";
import { ipHash } from "./ip";
import { jsonBody } from "./json-body";
import { recordConfirm, recordRequest, sendReminders, type ReminderResult } from "./newsletter-signups";
import { recordSignup } from "./visit";
import { sha256Hex, signToken, verifyToken } from "./token";

// The weekly email's signups. The subscribers are contacts in Resend, in the segment
// RESEND_NEWSLETTER_SEGMENT_ID (made once with `npm run newsletter -- --setup`). Double opt-in:
//
//   POST /api/subscribe            emails the address a confirm link (Resend). The link carries a signed token, the
//                                  address and an expiry signed with NEWSLETTER_SECRET (HMAC-SHA256), so it works
//                                  whatever our database says.
//   GET  /api/subscribe/confirm    the confirm link: checks the token and shows a page with a button. It changes
//                                  nothing, since mail scanners open links.
//   POST /api/subscribe/confirm    that button: adds the address to Resend as a subscribed contact in the segment, and
//                                  redirects to /newsletter?status=…
//   the cron                       reminds whoever hasn't confirmed after REMINDER_DAYS, once (newsletterReminders).
//
// Who signed up, was reminded and confirmed is counted in our own database: worker/newsletter-signups.ts.
//
// Unsubscribing is Resend's: every weekly email is a Resend broadcast with its unsubscribe link and List-Unsubscribe
// headers, and Resend marks the contact unsubscribed. scripts/newsletter.mjs sends them.
//
// Limits: each IP gets 5 signups a minute (NEWSLETTER_SIGNUP_LIMIT, a Workers Rate Limiting binding
// in wrangler.jsonc, counted per Cloudflare location), and one address gets a confirmation email at most every
// 15 minutes (a marker in the Cache API, also per location).
//
// Without RESEND_API_KEY, NEWSLETTER_SECRET or RESEND_NEWSLETTER_SEGMENT_ID, signups answer 503 and nothing is sent.

/** One inbox gets a confirmation email at most this often, however many times it's entered. */
const COOLDOWN_SECONDS = 15 * 60;
/** Mixed into what's signed, so a token can't be mistaken for any other signature made with the same secret. */
const TOKEN_PURPOSE = "onlyhiring-newsletter-confirm-v1";

const UNAVAILABLE = "Signups aren't working right now. Try again later.";

function siteLink(env: Env, path: string): string {
  return new URL(path, env.SITE_URL).toString();
}

function redirect(env: Env, path: string): Response {
  return new Response(null, { status: 303, headers: { Location: siteLink(env, path), "Cache-Control": "no-store" } });
}

// ---------------------------------------------------------------------------------------------------------------
// The confirm token: a signed link (worker/token.ts) with payload { e: email, x: expiry in Unix seconds }

export function signConfirmToken(secret: string, email: string, now = Date.now()): Promise<string> {
  return signToken(secret, TOKEN_PURPOSE, { e: email }, CONFIRM_LINK_DAYS, now);
}

/** The address in a token that's whole, signed with this secret, and not expired; otherwise null. */
export async function verifyConfirmToken(secret: string, token: string | null, now = Date.now()): Promise<string | null> {
  const payload = await verifyToken(secret, TOKEN_PURPOSE, token, now);
  return payload ? normalizeEmail(payload.e) : null;
}

// ---------------------------------------------------------------------------------------------------------------
// Resend

export function resend(env: Env, method: string, path: string, body?: unknown): Promise<Response | null> {
  return fetch(`https://api.resend.com${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
      // Resend refuses requests without one.
      "User-Agent": "onlyhiring-worker/1.0",
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  }).catch(() => null);
}

async function logFailure(what: string, res: Response | null) {
  console.error(what, res?.status, await res?.text().catch(() => ""));
}

/** The email with the confirm link, or the reminder of it. Resend's answer, or null if it couldn't be reached. */
async function sendConfirmLink(env: Env, email: string, reminder: boolean): Promise<Response | null> {
  const token = await signConfirmToken(env.NEWSLETTER_SECRET!, email);
  const link = siteLink(env, `/api/subscribe/confirm?token=${token}`);
  const pitch = "One email a week with the best new jobs from Reddit's hiring subreddits, scam-checked. Free, and every email has a link to unsubscribe.";
  const intro = reminder
    ? `You signed up for the ${SITE_NAME} weekly email ${REMINDER_DAYS} days ago, but haven't confirmed your address yet. It takes one click, and you won't get the weekly email without it.`
    : `Confirm that you'd like the ${SITE_NAME} weekly email.`;
  const small = reminder
    ? `The link works for ${CONFIRM_LINK_DAYS} days. This is the only reminder. If you changed your mind or didn't ask for this, ignore this email and you won't hear from us again.`
    : `The link works for ${CONFIRM_LINK_DAYS} days. If you didn't ask for this, ignore this email. You'll get one reminder in ${REMINDER_DAYS} days, and nothing after that.`;
  const res = await resend(env, "POST", "/emails", {
    from: env.NEWSLETTER_FROM?.trim() || DEFAULT_NEWSLETTER_FROM,
    to: [email],
    subject: reminder ? `Reminder: confirm your ${SITE_NAME} weekly email` : `Confirm your ${SITE_NAME} weekly email`,
    text: [intro, "", link, "", pitch, "", small].join("\n"),
    html: emailHtml(
      [
        reminder ? `You haven't confirmed your ${escapeHtml(SITE_NAME)} weekly email yet` : `Confirm your ${escapeHtml(SITE_NAME)} weekly email`,
        ...(reminder ? [escapeHtml(intro)] : []),
        escapeHtml(pitch),
      ],
      { href: link, label: "Confirm my email" },
      [`Or open this link: <a href="${escapeHtml(link)}" style="color:#1f6b3a">${escapeHtml(link)}</a>`, escapeHtml(small)],
    ),
  });
  if (!res?.ok) await logFailure(`Newsletter ${reminder ? "reminder" : "confirmation"} email failed`, res);
  return res;
}

/** Whether the address gets the weekly email already (it signed up a second time, say). */
async function isSubscribed(env: Env, email: string): Promise<boolean> {
  const path = `/contacts/${encodeURIComponent(email)}`;
  const contact = await resend(env, "GET", path);
  if (!contact?.ok || ((await contact.json().catch(() => null)) as { unsubscribed?: boolean } | null)?.unsubscribed !== false) return false;
  return inSegment(env, path);
}

async function inSegment(env: Env, contact: string): Promise<boolean> {
  const listed = await resend(env, "GET", `${contact}/segments`);
  const data = listed?.ok ? ((await listed.json().catch(() => null)) as { data?: { id?: string }[] } | null) : null;
  return Boolean(data?.data?.some((s) => s.id === env.RESEND_NEWSLETTER_SEGMENT_ID!.trim()));
}

/** The cron's part (worker/index.ts): one reminder to whoever hasn't confirmed after REMINDER_DAYS. Never throws. */
export async function newsletterReminders(env: Env, db: Db, now: number): Promise<void> {
  if (!configured(env)) return;
  await sendReminders(db, now, async (email): Promise<ReminderResult> => {
    if (await isSubscribed(env, email)) return "subscribed";
    const res = await sendConfirmLink(env, email, true);
    // No answer at all: it may have gone out, and a missed reminder is better than two.
    return !res || res.ok ? "sent" : "failed";
  });
}

/**
 * Makes the address a subscribed contact in the newsletter's segment: creates it, or, when it exists already (it
 * unsubscribed before, say), sets it subscribed again, since its owner just confirmed. Then adds it to the segment.
 */
async function addToList(env: Env, email: string): Promise<boolean> {
  const contact = `/contacts/${encodeURIComponent(email)}`;
  const created = await resend(env, "POST", "/contacts", { email, unsubscribed: false });
  if (!created?.ok) {
    const updated = await resend(env, "PATCH", contact, { unsubscribed: false });
    if (!updated?.ok) {
      await logFailure("Newsletter contact couldn't be created", created);
      await logFailure("Newsletter contact couldn't be updated", updated);
      return false;
    }
  }
  const segment = env.RESEND_NEWSLETTER_SEGMENT_ID!.trim();
  const added = await resend(env, "POST", `${contact}/segments/${encodeURIComponent(segment)}`);
  if (added?.ok) return true;
  // Resend's docs don't say what adding a contact to a segment it's already in answers, so check.
  if (await inSegment(env, contact)) return true;
  await logFailure("Newsletter contact couldn't be added to the segment", added);
  return false;
}

// ---------------------------------------------------------------------------------------------------------------
// The routes

/** The Cache API key that marks an inbox as sent a confirmation in the last COOLDOWN_SECONDS (in this location). */
async function cooldownKey(env: Env, email: string): Promise<Request> {
  return new Request(siteLink(env, `/__newsletter-cooldown/${await sha256Hex(`${env.NEWSLETTER_SECRET}:${inboxKey(email)}`)}`));
}

/** POST /api/subscribe, body { email: string, website?: string (honeypot) }. */
async function subscribe(request: Request, env: Env): Promise<Response> {
  const body = await jsonBody(request);
  if (body instanceof Response) return body;
  // Hidden from people, so only bots fill it in. Pretend it worked.
  if (body.website) return Response.json({ ok: true });

  const email = normalizeEmail(body.email);
  if (!email) return Response.json({ error: "That doesn't look like an email address." }, { status: 400 });

  if (env.NEWSLETTER_SIGNUP_LIMIT) {
    const { success } = await env.NEWSLETTER_SIGNUP_LIMIT.limit({ key: ipHash(env, request.headers) });
    if (!success) return Response.json({ error: "That's a lot of signups at once. Try again in a minute." }, { status: 429 });
  }

  // Every address gets the same answer, subscribed or not, and nothing here asks Resend who is: the form can't be
  // used to find out. Confirming an address that's subscribed already changes nothing.
  const cache = caches.default;
  const key = await cooldownKey(env, email);
  if (await cache.match(key)) return Response.json({ ok: true });
  if (!(await sendConfirmLink(env, email, false))?.ok) {
    return Response.json({ error: "Couldn't send the confirmation email. Try again in a few minutes." }, { status: 502 });
  }
  await cache.put(key, new Response("sent", { headers: { "Cache-Control": `max-age=${COOLDOWN_SECONDS}` } }));
  const db = accountsDb(env.DATABASE_URL);
  await recordRequest(env, db, email);
  // Credited to the tagged link that brought the visitor, if one did (worker/visit.ts).
  await recordSignup(db, request.headers, "newsletter_signups");
  return Response.json({ ok: true });
}

/** /api/subscribe/confirm?token=…: GET is the link in the confirmation email, POST the button on the page it shows. */
async function confirm(request: Request, env: Env): Promise<Response> {
  const email = await verifyConfirmToken(env.NEWSLETTER_SECRET!, new URL(request.url).searchParams.get("token"));
  const landing = (status: ConfirmStatus) => redirect(env, `${NEWSLETTER_PATH}?status=${status}`);
  if (!email) return landing("invalid");
  if (request.method === "GET") {
    return buttonPage(request, {
      title: `Confirm your ${SITE_NAME} weekly email`,
      text: "Press the button to start getting one email a week with the best new jobs. You can unsubscribe any time.",
      button: "Confirm my email",
    });
  }
  if (!(await addToList(env, email))) return landing("error");
  await recordConfirm(env, accountsDb(env.DATABASE_URL), email);
  return landing("confirmed");
}

function configured(env: Env): boolean {
  return Boolean(env.RESEND_API_KEY && env.NEWSLETTER_SECRET && env.RESEND_NEWSLETTER_SEGMENT_ID?.trim());
}

/** Routes /api/subscribe and /api/subscribe/confirm. */
export async function newsletter(request: Request, env: Env): Promise<Response> {
  const { pathname } = new URL(request.url);

  if (pathname === "/api/subscribe/confirm") {
    if (request.method !== "GET" && request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "GET, POST" } });
    if (!configured(env)) return redirect(env, `${NEWSLETTER_PATH}?status=error`);
    return confirm(request, env);
  }

  if (pathname === "/api/subscribe") {
    if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
    if (!configured(env)) {
      console.error("Newsletter signup refused: RESEND_API_KEY, NEWSLETTER_SECRET or RESEND_NEWSLETTER_SEGMENT_ID isn't set");
      return Response.json({ error: UNAVAILABLE }, { status: 503 });
    }
    return subscribe(request, env);
  }

  return new Response(null, { status: 404 });
}
