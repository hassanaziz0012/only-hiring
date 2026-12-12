import {
  DEFAULT_NEWSLETTER_FROM,
  isNewsletterToken,
  NEWSLETTER_PATH,
  normalizeEmail,
  UNSUBSCRIBE_PATH,
  type ConfirmStatus,
} from "@/lib/newsletter";
import { SITE_NAME } from "@/lib/site";
import { accountsDb, type Db } from "./db";
import type { Env } from "./env";
import { ipHash } from "./ip";

// The weekly email's signups, in the accounts database's subscriber table (db/schema.sql). Double opt-in:
//
//   POST /api/subscribe            stores the address unconfirmed and emails it a confirm link (Resend)
//   GET  /api/subscribe/confirm    the confirm link: sets confirmed_at, then redirects to /newsletter?status=…
//   GET  /api/unsubscribe          redirects to the unsubscribe page, which has one button (a GET changes nothing,
//                                  so mail scanners that open links can't unsubscribe anyone)
//   POST /api/unsubscribe          deletes the subscriber. Also what mail apps call for List-Unsubscribe-Post
//                                  (RFC 8058) on the digests that scripts/newsletter.mjs sends.
//
// Without DATABASE_URL or RESEND_API_KEY, signups answer 503 and nothing is stored.

/** New addresses one IP can sign up in an hour. */
const MAX_PER_HOUR = 5;
/** One address gets a confirmation email at most this often, however many times it's entered. */
const RESEND_AFTER = "15 minutes";
/** Unconfirmed signups are deleted after this. */
const UNCONFIRMED_DAYS = 30;

const UNAVAILABLE = "Signups aren't working right now. Try again later.";

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function siteLink(env: Env, path: string): string {
  return new URL(path, env.SITE_URL).toString();
}

function redirect(env: Env, path: string): Response {
  return new Response(null, { status: 303, headers: { Location: siteLink(env, path), "Cache-Control": "no-store" } });
}

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

async function sendConfirmation(env: Env, email: string, token: string): Promise<boolean> {
  const link = siteLink(env, `/api/subscribe/confirm?token=${token}`);
  const text = [
    `Confirm that you'd like the ${SITE_NAME} weekly email:`,
    "",
    link,
    "",
    "One email a week with the best new jobs from Reddit's hiring subreddits, scam-checked. Free, and every email has a link to unsubscribe.",
    "",
    "If you didn't ask for this, ignore this email. You won't hear from us again.",
  ].join("\n");
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f8f8f8;color:#0a0a0a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5">
<div style="max-width:560px;margin:0 auto">
<p style="margin:0 0 16px;font-size:20px;font-weight:700">Confirm your ${escapeHtml(SITE_NAME)} weekly email</p>
<p style="margin:0 0 24px">One email a week with the best new jobs from Reddit's hiring subreddits, scam-checked. Free, and every email has a link to unsubscribe.</p>
<p style="margin:0 0 24px"><a href="${escapeHtml(link)}" style="display:inline-block;background:#1f6b3a;color:#ffffff;font-weight:700;text-decoration:none;padding:12px 20px">Confirm my email</a></p>
<p style="margin:0 0 8px;color:#565656;font-size:14px">Or open this link: <a href="${escapeHtml(link)}" style="color:#1f6b3a">${escapeHtml(link)}</a></p>
<p style="margin:0;color:#565656;font-size:14px">If you didn't ask for this, ignore this email. You won't hear from us again.</p>
</div></body></html>`;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: env.NEWSLETTER_FROM?.trim() || DEFAULT_NEWSLETTER_FROM,
      to: [email],
      subject: `Confirm your ${SITE_NAME} weekly email`,
      text,
      html,
    }),
  }).catch(() => null);
  if (!res?.ok) console.error("Newsletter confirmation email failed", res?.status, await res?.text().catch(() => ""));
  return Boolean(res?.ok);
}

/** POST /api/subscribe, body { email: string, website?: string (honeypot) }. */
async function subscribe(request: Request, env: Env, db: Db): Promise<Response> {
  let body: { email?: unknown; website?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  // Hidden from people, so only bots fill it in. Pretend it worked.
  if (body?.website) return Response.json({ ok: true });

  const email = normalizeEmail(body?.email);
  if (!email) return Response.json({ error: "That doesn't look like an email address." }, { status: 400 });

  const hash = ipHash(env, request.headers);
  // Also clears out signups that were never confirmed, so they aren't kept.
  const { rows } = await db.query<{ count: string }>(
    `WITH pruned AS (DELETE FROM subscriber WHERE confirmed_at IS NULL AND created_at < now() - make_interval(days => $2))
     SELECT count(*) FROM subscriber WHERE ip_hash = $1 AND created_at > now() - interval '1 hour'`,
    [hash, UNCONFIRMED_DAYS],
  );
  if (Number(rows[0].count) >= MAX_PER_HOUR) {
    return Response.json({ error: "That's a lot of signups at once. Try again in an hour." }, { status: 429 });
  }

  // A confirmed address is left as it is, and gets no email: the answer is the same either way, so the form can't
  // be used to find out who's subscribed.
  await db.query(
    `INSERT INTO subscriber (email, token, ip_hash) VALUES ($1, $2, $3)
     ON CONFLICT (email) DO UPDATE SET ip_hash = EXCLUDED.ip_hash WHERE subscriber.confirmed_at IS NULL`,
    [email, randomToken(), hash],
  );
  // Claims the confirmation email, so two requests at once can't both send one.
  const due = await db.query<{ token: string }>(
    `UPDATE subscriber SET confirm_sent_at = now()
      WHERE email = $1 AND confirmed_at IS NULL AND (confirm_sent_at IS NULL OR confirm_sent_at < now() - interval '${RESEND_AFTER}')
      RETURNING token`,
    [email],
  );
  const token = due.rows[0]?.token;
  if (token && !(await sendConfirmation(env, email, token))) {
    await db.query("UPDATE subscriber SET confirm_sent_at = NULL WHERE email = $1", [email]);
    return Response.json({ error: "Couldn't send the confirmation email. Try again in a few minutes." }, { status: 502 });
  }
  return Response.json({ ok: true });
}

/** GET /api/subscribe/confirm?token=…: the link in the confirmation email. */
async function confirm(request: Request, env: Env, db: Db): Promise<Response> {
  const token = new URL(request.url).searchParams.get("token");
  let status: ConfirmStatus = "invalid";
  if (isNewsletterToken(token)) {
    const { rows } = await db.query<{ id: string }>(
      "UPDATE subscriber SET confirmed_at = coalesce(confirmed_at, now()) WHERE token = $1 RETURNING id",
      [token],
    );
    if (rows.length > 0) status = "confirmed";
  }
  return redirect(env, `${NEWSLETTER_PATH}?status=${status}`);
}

/** GET shows the unsubscribe page; POST (?token=… or a JSON body { token }) unsubscribes. */
async function unsubscribe(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  let token = url.searchParams.get("token");
  if (request.method === "GET") {
    return redirect(env, isNewsletterToken(token) ? `${UNSUBSCRIBE_PATH}?token=${token}` : UNSUBSCRIBE_PATH);
  }
  // Mail apps send "List-Unsubscribe=One-Click" as a form, with the token in the URL; the site's page sends JSON.
  if (!token && request.headers.get("content-type")?.includes("application/json")) {
    const body = (await request.json().catch(() => null)) as { token?: unknown } | null;
    token = typeof body?.token === "string" ? body.token : null;
  }
  if (!isNewsletterToken(token)) {
    return Response.json({ error: "This unsubscribe link isn't complete. Copy the whole link from the email." }, { status: 400 });
  }
  if (!env.DATABASE_URL) return Response.json({ error: UNAVAILABLE }, { status: 503 });
  // Unknown tokens are fine: the link was used already, or the address never confirmed and was cleared out.
  await accountsDb(env.DATABASE_URL).query("DELETE FROM subscriber WHERE token = $1", [token]);
  return Response.json({ ok: true });
}

/** Routes /api/subscribe, /api/subscribe/confirm and /api/unsubscribe. */
export async function newsletter(request: Request, env: Env): Promise<Response> {
  const { pathname } = new URL(request.url);

  if (pathname === "/api/unsubscribe") {
    if (request.method !== "GET" && request.method !== "POST") {
      return new Response(null, { status: 405, headers: { Allow: "GET, POST" } });
    }
    return unsubscribe(request, env);
  }

  if (pathname === "/api/subscribe/confirm") {
    if (request.method !== "GET") return new Response(null, { status: 405, headers: { Allow: "GET" } });
    if (!env.DATABASE_URL) return redirect(env, `${NEWSLETTER_PATH}?status=error`);
    return confirm(request, env, accountsDb(env.DATABASE_URL));
  }

  if (pathname === "/api/subscribe") {
    if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
    if (!env.DATABASE_URL || !env.RESEND_API_KEY) {
      console.error("Newsletter signup refused: DATABASE_URL or RESEND_API_KEY isn't set");
      return Response.json({ error: UNAVAILABLE }, { status: 503 });
    }
    return subscribe(request, env, accountsDb(env.DATABASE_URL));
  }

  return new Response(null, { status: 404 });
}
