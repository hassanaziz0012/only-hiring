import {
  CHANNEL_CONFIRM_DAYS,
  CHANNEL_THRESHOLD,
  CHANNELS_PATH,
  channelCountry,
  channelPath,
  OPEN_CHANNELS,
  placeName,
  type ChannelCountry,
  type ChannelStatus,
  type LeaderboardResponse,
} from "@/lib/channels";
import { DEFAULT_NEWSLETTER_FROM, inboxKey, normalizeEmail } from "@/lib/newsletter";
import { buttonPage, escapeHtml } from "./button-page";
import type { Db } from "./db";
import type { Env } from "./env";
import { ipHash } from "./ip";
import { jsonBody } from "./json-body";
import { resend } from "./newsletter";
import { sha256Hex, signToken, verifyToken } from "./token";
import { recordSignup } from "./visit";

// The country leaderboard (src/lib/channels.ts): "Which country gets its own daily remote jobs channel next?"
//
//   POST /api/channels/join          body { email, country, website? (honeypot) }: emails a confirm link (Resend).
//                                    Nothing is stored until it's clicked, as with the newsletter.
//   GET  /api/channels/confirm       the confirm link: checks the token and shows a page with a button.
//   POST /api/channels/confirm       that button: saves the signup (one country per inbox; a new one moves the
//                                    vote), and redirects to /channels/<country>?status=confirmed. The confirm that
//                                    takes a country to CHANNEL_THRESHOLD emails REMOVAL_EMAIL, once.
//   GET  /api/channels/leave         the leave link in every email: a page with a button, like confirm's.
//   POST /api/channels/leave         deletes the signup: that button, or a mail app's own one-click Unsubscribe
//                                    (RFC 8058, from the List-Unsubscribe-Post header).
//   GET  /api/channels/leaderboard   confirmed signups per country, cached for a minute.
//
// Opening a confirm or leave link changes nothing, since mail scanners open every link in an email.
//
// Only confirmed addresses count, so the board can't be stuffed with made-up emails: each vote costs a real inbox.
// Links are signed with NEWSLETTER_SECRET under their own purposes (worker/token.ts). Limits: CHANNEL_SIGNUP_LIMIT
// per IP (wrangler.jsonc), and one confirmation email per address and country every 15 minutes (Cache API).

const CONFIRM_PURPOSE = "onlyhiring-channel-confirm-v1";
const LEAVE_PURPOSE = "onlyhiring-channel-leave-v1";
/** Leave links go in emails people keep, so they work for years. */
const LEAVE_LINK_DAYS = 5 * 365;
const COOLDOWN_SECONDS = 15 * 60;
/** ...and one inbox at most this many in that time, whichever countries they're for. */
const MAX_PER_INBOX = 3;
const LEADERBOARD_SECONDS = 60;

function siteLink(env: Env, path: string): string {
  return new URL(path, env.SITE_URL).toString();
}

function redirect(env: Env, path: string, status: ChannelStatus): Response {
  return new Response(null, { status: 303, headers: { Location: siteLink(env, `${path}?status=${status}`), "Cache-Control": "no-store" } });
}

const leaderboardKey = (env: Env) => new Request(siteLink(env, "/__channels-leaderboard"));

export function leaveLink(env: Env, email: string): Promise<string> {
  return signToken(env.NEWSLETTER_SECRET!, LEAVE_PURPOSE, { e: email }, LEAVE_LINK_DAYS).then((t) => siteLink(env, `/api/channels/leave?token=${t}`));
}

function emailHtml(paragraphs: string[], button: { href: string; label: string } | null, small: string[]): string {
  const p = (html: string) => `<p style="margin:0 0 16px">${html}</p>`;
  return `<!doctype html><html><body style="margin:0;padding:24px;background:#f8f8f8;color:#0a0a0a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5">
<div style="max-width:560px;margin:0 auto">
${paragraphs.map((x, i) => (i === 0 ? `<p style="margin:0 0 16px;font-size:20px;font-weight:700">${x}</p>` : p(x))).join("\n")}
${button ? `<p style="margin:8px 0 24px"><a href="${escapeHtml(button.href)}" style="display:inline-block;background:#1f6b3a;color:#ffffff;font-weight:700;text-decoration:none;padding:12px 20px">${escapeHtml(button.label)}</a></p>` : ""}
${small.map((x) => `<p style="margin:0 0 8px;color:#565656;font-size:14px">${x}</p>`).join("\n")}
</div></body></html>`;
}

async function sendConfirmation(env: Env, email: string, country: ChannelCountry): Promise<boolean> {
  const token = await signToken(env.NEWSLETTER_SECRET!, CONFIRM_PURPOSE, { e: email, c: country.slug }, CHANNEL_CONFIRM_DAYS);
  const link = siteLink(env, `/api/channels/confirm?token=${token}`);
  const leave = await leaveLink(env, email);
  const name = placeName(country);
  const subject = `Confirm your vote for a ${country.name.replace(/^the /, "")} jobs channel`;
  const text = [
    `Confirm that you'd like a daily remote jobs channel for ${country.name}:`,
    "",
    link,
    "",
    `When ${country.name} reaches ${CHANNEL_THRESHOLD} confirmed signups, we open a free Telegram and WhatsApp channel with the remote jobs open to people there, scam-checked, and email you once to say it's open. That's the only email you'll get about it.`,
    "",
    `Your vote counts for one country. Signing up for another later moves it.`,
    "",
    `The link works for ${CHANNEL_CONFIRM_DAYS} days. If you didn't ask for this, ignore this email. To take your address off the list at any time: ${leave}`,
  ].join("\n");
  const html = emailHtml(
    [
      `Confirm your vote for ${escapeHtml(country.name)}`,
      `When ${escapeHtml(name)} reaches ${CHANNEL_THRESHOLD} confirmed signups, we open a free Telegram and WhatsApp channel with the remote jobs open to people there, scam-checked, and email you once to say it's open. That's the only email you'll get about it.`,
      "Your vote counts for one country. Signing up for another later moves it.",
    ],
    { href: link, label: "Confirm my vote" },
    [
      `Or open this link: <a href="${escapeHtml(link)}" style="color:#1f6b3a">${escapeHtml(link)}</a>`,
      `The link works for ${CHANNEL_CONFIRM_DAYS} days. If you didn't ask for this, ignore this email. <a href="${escapeHtml(leave)}" style="color:#565656">Take my address off the list</a> works at any time.`,
    ],
  );
  const res = await resend(env, "POST", "/emails", {
    from: env.NEWSLETTER_FROM?.trim() || DEFAULT_NEWSLETTER_FROM,
    to: [email],
    subject,
    text,
    html,
    headers: { "List-Unsubscribe": `<${leave}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  });
  if (!res?.ok) console.error("Channel confirmation email failed", res?.status, await res?.text().catch(() => ""));
  return Boolean(res?.ok);
}

/** Tells the site's owner a country has reached the threshold. Best effort: the milestone row is the record. */
async function announceMilestone(env: Env, country: ChannelCountry, count: number): Promise<void> {
  if (!env.REMOVAL_EMAIL) return;
  const text = [
    `${placeName(country)} has ${count} confirmed signups for its jobs channel, past the ${CHANNEL_THRESHOLD} it needed.`,
    "",
    "1. Make its Telegram channel and WhatsApp channel.",
    `2. Add them to OPEN_CHANNELS in src/lib/channels.ts and deploy.`,
    `3. Email the people who signed up: npm run channels -- --notify ${country.slug}`,
    "",
    siteLink(env, channelPath(country.slug)),
  ].join("\n");
  const res = await resend(env, "POST", "/emails", {
    from: env.NEWSLETTER_FROM?.trim() || DEFAULT_NEWSLETTER_FROM,
    to: [env.REMOVAL_EMAIL],
    subject: `${placeName(country)} reached ${CHANNEL_THRESHOLD} signups: open its channel`,
    text,
  });
  if (!res?.ok) console.error("Channel milestone email failed", res?.status, await res?.text().catch(() => ""));
}

/** POST /api/channels/join */
async function join(request: Request, env: Env, db: Db): Promise<Response> {
  const body = await jsonBody(request);
  if (body instanceof Response) return body;
  if (body.website) return Response.json({ ok: true });

  const country = channelCountry(body.country);
  if (!country) return Response.json({ error: "Pick a country from the list." }, { status: 400 });
  if (OPEN_CHANNELS[country.slug]) {
    return Response.json({ error: `${placeName(country)}'s channel is open already. Join it at ${siteLink(env, channelPath(country.slug))}` }, { status: 409 });
  }
  const email = normalizeEmail(body.email);
  if (!email) return Response.json({ error: "That doesn't look like an email address." }, { status: 400 });

  if (env.CHANNEL_SIGNUP_LIMIT) {
    const { success } = await env.CHANNEL_SIGNUP_LIMIT.limit({ key: ipHash(env, request.headers) });
    if (!success) return Response.json({ error: "That's a lot of signups at once. Try again in a minute." }, { status: 429 });
  }

  // Same answer whether the address has signed up before or not, so the form can't be used to find out.
  const cache = caches.default;
  const key = new Request(siteLink(env, `/__channel-cooldown/${await sha256Hex(`${env.NEWSLETTER_SECRET}:${country.slug}:${email}`)}`));
  if (await cache.match(key)) return Response.json({ ok: true });
  // The countries' emails together, so the form can't be used to flood someone's inbox. Kept with its own end time, since
  // each email writes it again.
  const inbox = inboxKey(email);
  const inboxSent = new Request(siteLink(env, `/__channel-inbox/${await sha256Hex(`${env.NEWSLETTER_SECRET}:${inbox}`)}`));
  const now = Date.now();
  const earlier = (await (await cache.match(inboxSent))?.json().catch(() => null)) as { count: number; until: number } | null | undefined;
  const sent = earlier && earlier.until > now ? earlier : { count: 0, until: now + COOLDOWN_SECONDS * 1000 };
  if (sent.count >= MAX_PER_INBOX) return Response.json({ ok: true });
  if (!(await sendConfirmation(env, email, country))) {
    return Response.json({ error: "Couldn't send the confirmation email. Try again in a few minutes." }, { status: 502 });
  }
  await cache.put(key, new Response("sent", { headers: { "Cache-Control": `max-age=${COOLDOWN_SECONDS}` } }));
  await cache.put(
    inboxSent,
    Response.json({ ...sent, count: sent.count + 1 }, { headers: { "Cache-Control": `max-age=${Math.ceil((sent.until - now) / 1000)}` } }),
  );
  // Credited to the tagged link that brought the visitor, if one did (worker/visit.ts).
  await recordSignup(db, request.headers, "channel_signups");
  return Response.json({ ok: true });
}

/** /api/channels/confirm?token=…: GET is the link in the email, POST the button on the page it shows. */
async function confirm(request: Request, env: Env, db: Db): Promise<Response> {
  const payload = await verifyToken(env.NEWSLETTER_SECRET!, CONFIRM_PURPOSE, new URL(request.url).searchParams.get("token"));
  const email = payload ? normalizeEmail(payload.e) : null;
  const country = payload ? channelCountry(payload.c) : undefined;
  if (!email || !country) return redirect(env, CHANNELS_PATH, "invalid");
  if (request.method === "GET") {
    return buttonPage(request, {
      title: `Confirm your vote for ${country.name}`,
      text: `Press the button to count your vote for a ${country.name.replace(/^the /, "")} jobs channel. Your vote counts for one country, so this moves it if you voted for another.`,
      button: `Confirm my vote for ${country.name}`,
    });
  }

  try {
    await db.query(
      `INSERT INTO channel_signup (email, inbox, country) VALUES ($1, $2, $3)
       ON CONFLICT (inbox) DO UPDATE SET email = excluded.email, country = excluded.country, updated_at = now()
       WHERE channel_signup.country <> excluded.country`,
      [email, inboxKey(email), country.slug],
    );
    const { rows } = await db.query<{ count: string }>("SELECT count(*) FROM channel_signup WHERE country = $1", [country.slug]);
    const count = Number(rows[0]?.count ?? 0);
    if (count >= CHANNEL_THRESHOLD) {
      // Only the confirm whose insert writes the row sends the email, however many arrive at once.
      const reached = await db.query("INSERT INTO channel_milestone (country) VALUES ($1) ON CONFLICT DO NOTHING RETURNING country", [country.slug]);
      if (reached.rows.length > 0) await announceMilestone(env, country, count);
    }
  } catch (error) {
    console.error("Channel signup couldn't be saved", error);
    return redirect(env, channelPath(country.slug), "error");
  }
  // So the person sees their own vote on the board (in this location; elsewhere within a minute).
  await caches.default.delete(leaderboardKey(env));
  return redirect(env, channelPath(country.slug), "confirmed");
}

/**
 * A mail app's one-click Unsubscribe (RFC 8058): a POST whose form body says List-Unsubscribe=One-Click, sent without
 * cookies or a page. The button on our own page posts an empty form.
 */
async function isOneClick(request: Request): Promise<boolean> {
  const form = await request.formData().catch(() => null);
  return form?.get("List-Unsubscribe") === "One-Click";
}

/** /api/channels/leave?token=…: GET is the link in every email, POST the button on its page or one-click unsubscribe. */
async function leave(request: Request, env: Env, db: Db): Promise<Response> {
  const payload = await verifyToken(env.NEWSLETTER_SECRET!, LEAVE_PURPOSE, new URL(request.url).searchParams.get("token"));
  const email = payload ? normalizeEmail(payload.e) : null;
  if (request.method === "GET") {
    if (!email) return redirect(env, CHANNELS_PATH, "invalid");
    return buttonPage(request, {
      title: "Leave the channel list",
      text: "Press the button to delete your address. Your vote stops counting, and you won't hear from us about channels again.",
      button: "Take my address off the list",
    });
  }
  // RFC 8058 wants a plain answer to a one-click request, not a redirect: the mail app has no page to show.
  const oneClick = await isOneClick(request);
  const answer = (status: ChannelStatus, code: number) => (oneClick ? new Response(null, { status: code }) : redirect(env, CHANNELS_PATH, status));
  if (!email) return answer("invalid", 400);
  try {
    await db.query("DELETE FROM channel_signup WHERE inbox = $1", [inboxKey(email)]);
  } catch (error) {
    console.error("Channel signup couldn't be deleted", error);
    return answer("error", 503);
  }
  await caches.default.delete(leaderboardKey(env));
  return answer("left", 200);
}

/** GET /api/channels/leaderboard */
async function leaderboard(env: Env, db: Db): Promise<Response> {
  const cache = caches.default;
  const key = leaderboardKey(env);
  const hit = await cache.match(key);
  if (hit) return hit;
  const { rows } = await db.query<{ country: string; count: string }>("SELECT country, count(*) FROM channel_signup GROUP BY country");
  const counts: Record<string, number> = {};
  let total = 0;
  for (const r of rows) {
    // A country taken off the list keeps its rows, but isn't shown.
    if (!channelCountry(r.country)) continue;
    counts[r.country] = Number(r.count);
    total += Number(r.count);
  }
  const body: LeaderboardResponse = { threshold: CHANNEL_THRESHOLD, total, updatedAt: new Date().toISOString(), counts };
  const response = Response.json(body, {
    headers: { "Cache-Control": `public, max-age=${LEADERBOARD_SECONDS}`, "Access-Control-Allow-Origin": "*" },
  });
  await cache.put(key, response.clone());
  return response;
}

function configured(env: Env): boolean {
  return Boolean(env.RESEND_API_KEY && env.NEWSLETTER_SECRET);
}

/** Routes /api/channels/*. */
export async function channels(request: Request, env: Env, db: Db): Promise<Response> {
  const { pathname } = new URL(request.url);
  const method = request.method;

  if (pathname === "/api/channels/leaderboard") {
    if (method !== "GET") return new Response(null, { status: 405, headers: { Allow: "GET" } });
    return leaderboard(env, db);
  }
  if (pathname === "/api/channels/join") {
    if (method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
    if (!configured(env)) {
      console.error("Channel signup refused: RESEND_API_KEY or NEWSLETTER_SECRET isn't set");
      return Response.json({ error: "Signups aren't working right now. Try again later." }, { status: 503 });
    }
    return join(request, env, db);
  }
  if (pathname === "/api/channels/confirm" || pathname === "/api/channels/leave") {
    if (method !== "GET" && method !== "POST") return new Response(null, { status: 405, headers: { Allow: "GET, POST" } });
    if (!env.NEWSLETTER_SECRET) return redirect(env, CHANNELS_PATH, "error");
    return pathname === "/api/channels/confirm" ? confirm(request, env, db) : leave(request, env, db);
  }
  return Response.json({ error: "Not found" }, { status: 404 });
}

