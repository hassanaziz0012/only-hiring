// The country channels' leaderboard (/channels, worker/channels.ts): prints the confirmed votes per country, and emails
// the people who voted for a country once its channel is open.
//
//   npm run channels                                    # votes per country, from the accounts database
//   npm run channels -- --json
//   npm run channels -- --notify kenya --telegram https://t.me/... --whatsapp https://whatsapp.com/channel/...
//                                                       # dry run: prints who would get the "it's open" email
//   npm run channels -- --notify kenya --telegram ... --send
//                                                       # sends it (Resend batch API), once per voter
//
// Before --notify, add the channel to OPEN_CHANNELS in src/lib/channels.ts and deploy, so the link in the email shows
// the channel. --send marks each batch of voters (channel_signup.notified_at) as Resend accepts it, so after a failure
// the same command sends only to the rest. Run it again later to email whoever voted since. --force sends to everyone
// again.
//
// Reads DATABASE_URL, RESEND_API_KEY, NEWSLETTER_SECRET (it signs the leave links, as the Worker does) and
// NEWSLETTER_FROM from the environment or .env.local.

import { createHash, createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { neon, neonConfig } from "@neondatabase/serverless";
import { withUtm } from "../src/lib/utm.ts";

const ROOT = join(import.meta.dirname, "..");
const SITE = (process.env.SITE_URL || "https://onlyhiring.hassandev.me").replace(/\/$/, "");
// Keep in step with src/lib/channels.ts and worker/channels.ts.
const THRESHOLD = 200;
const LEAVE_PURPOSE = "onlyhiring-channel-leave-v1";
const LEAVE_LINK_DAYS = 5 * 365;
const BATCH = 100;

const arg = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined);
const flag = (name) => process.argv.includes(name);

let dotEnv;
function env(name) {
  if (process.env[name]) return process.env[name];
  dotEnv ??= (() => {
    try {
      return readFileSync(join(ROOT, ".env.local"), "utf8");
    } catch {
      return "";
    }
  })();
  return dotEnv.match(new RegExp(`^${name}=["']?([^"'\\n]+)`, "m"))?.[1];
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

const url = env("DATABASE_URL");
if (!url) fail("Set DATABASE_URL, or put it in .env.local.");
// The e2e tests' database, as in worker/db.ts.
if (new URL(url).hostname === "db.localtest.me") neonConfig.fetchEndpoint = "http://db.localtest.me:4444/sql";
const sql = neon(url);

const slug = arg("--notify");
if (!slug) {
  const rows = await sql.query(
    `SELECT s.country, count(*)::int AS votes, max(s.updated_at) AS last_vote, m.reached_at, m.notified_at
       FROM channel_signup s LEFT JOIN channel_milestone m ON m.country = s.country
      GROUP BY s.country, m.reached_at, m.notified_at
      ORDER BY votes DESC, s.country`,
  );
  if (flag("--json")) {
    console.log(JSON.stringify(rows, null, 2));
  } else if (rows.length === 0) {
    console.log("No confirmed votes yet.");
  } else {
    const total = rows.reduce((t, r) => t + r.votes, 0);
    console.log(`${total} confirmed votes across ${rows.length} countries. A channel opens at ${THRESHOLD}.\n`);
    for (const r of rows) {
      const state = r.notified_at ? "open, voters emailed" : r.reached_at ? "REACHED: open its channel" : `${THRESHOLD - r.votes} to go`;
      console.log(`${r.country.padEnd(16)} ${String(r.votes).padStart(5)}   ${state}`);
    }
  }
  process.exit(0);
}

// --notify
const telegram = arg("--telegram");
const whatsapp = arg("--whatsapp");
if (!telegram && !whatsapp) fail("Give the channel's link: --telegram <url> and/or --whatsapp <url>.");
// Checked before anything is sent: this is the only email each voter gets.
for (const [name, link, start] of [["--telegram", telegram, "https://t.me/"], ["--whatsapp", whatsapp, "https://whatsapp.com/channel/"]]) {
  if (flag(name) && !(link?.startsWith(start) && link.length > start.length)) fail(`${name} needs the channel's link, starting with ${start}`);
}
const send = flag("--send");
const secret = env("NEWSLETTER_SECRET");
if (!secret) fail("Set NEWSLETTER_SECRET (it signs the leave links), or put it in .env.local.");

const force = flag("--force");
const [milestone] = await sql.query("SELECT notify_started_at, notified_at FROM channel_milestone WHERE country = $1", [slug]);
// A send that began and didn't finish goes on with the voters it had then, so that every batch, and with it the
// Idempotency-Key, is the same as the first time. Whoever voted since is emailed by the next run.
const unfinished = milestone?.notify_started_at && (!milestone.notified_at || milestone.notified_at < milestone.notify_started_at);
// The database's clock, like the votes' own times.
const cutoff = new Date(unfinished ? milestone.notify_started_at : (await sql.query("SELECT now() AS now"))[0].now);
const rows = await sql.query(
  `SELECT email, updated_at, (notified_at IS NOT NULL AND notified_country = country) AS told
     FROM channel_signup WHERE country = $1 AND updated_at <= $2 ORDER BY updated_at, email`,
  [slug, cutoff.toISOString()],
);
if (rows.length === 0) fail(`No confirmed votes for "${slug}". Check the slug against src/lib/channels.ts.`);
const voters = force ? rows : rows.filter((r) => !r.told);
const recordMilestone = (column) =>
  sql.query(
    `INSERT INTO channel_milestone (country, ${column}) VALUES ($1, now())
     ON CONFLICT (country) DO UPDATE SET ${column} = now()`,
    [slug],
  );
if (voters.length === 0) {
  // A send that stopped after its last batch, before the country was recorded.
  if (send && unfinished) await recordMilestone("notified_at");
  console.log(`All ${rows.length} voters for ${slug} have been emailed already, so nothing was sent.`);
  process.exit(0);
}

const b64 = (value) => Buffer.from(value).toString("base64url");
// The expiry counts from the vote, not from now, so a rerun writes the same email, as its Idempotency-Key requires.
function leaveLink(email, votedAt) {
  const body = b64(JSON.stringify({ e: email, x: Math.floor(new Date(votedAt).getTime() / 1000) + LEAVE_LINK_DAYS * 86_400 }));
  const signature = createHmac("sha256", secret).update(`${LEAVE_PURPOSE}.${body}`).digest("base64url");
  return `${SITE}/api/channels/leave?token=${body}.${signature}`;
}

// Tagged (src/lib/utm.ts, marketing/utm-conventions.md), so visits from this email show up under its own campaign.
const page = withUtm(`${SITE}/channels/${slug}`, { source: "channel-email", medium: "email", campaign: `channel-open-${slug}` });
const links = [telegram && `Telegram: ${telegram}`, whatsapp && `WhatsApp: ${whatsapp}`].filter(Boolean);
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
function email({ email: to, updated_at: votedAt }) {
  const leave = leaveLink(to, votedAt);
  const text = [
    "You voted for it, and it's open: a free daily channel of the remote jobs open to people in your country, scam-checked.",
    "",
    ...links,
    "",
    `Thanks for voting and sharing. ${page}`,
    "",
    `This is the only email you get from voting. Take your address off the list: ${leave}`,
  ].join("\n");
  const buttons = [telegram && ["Join on Telegram", telegram], whatsapp && ["Join on WhatsApp", whatsapp]]
    .filter(Boolean)
    .map(([label, href]) => `<a href="${esc(href)}" style="display:inline-block;margin:0 8px 8px 0;background:#1f6b3a;color:#ffffff;font-weight:700;text-decoration:none;padding:12px 20px">${label}</a>`)
    .join("");
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f8f8f8;color:#0a0a0a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5">
<div style="max-width:560px;margin:0 auto">
<p style="margin:0 0 16px;font-size:20px;font-weight:700">Your country's jobs channel is open</p>
<p style="margin:0 0 16px">You voted for it, and it's open: a free daily channel of the remote jobs open to people in your country, scam-checked.</p>
<p style="margin:8px 0 16px">${buttons}</p>
<p style="margin:0 0 8px;color:#565656;font-size:14px">This is the only email you get from voting. <a href="${esc(leave)}" style="color:#565656">Take my address off the list</a>.</p>
</div></body></html>`;
  return {
    from: env("NEWSLETTER_FROM") || "Only Hiring <newsletter@hassandev.me>",
    to: [to],
    subject: "Your country's jobs channel is open",
    text,
    html,
    headers: { "List-Unsubscribe": `<${leave}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  };
}

if (!send) {
  console.log(`Dry run: ${voters.length} voters for ${slug} would get this email (--send to send):\n`);
  console.log(email(voters[0]).text);
  process.exit(0);
}

const key = env("RESEND_API_KEY");
if (!key) fail("Set RESEND_API_KEY, or put it in .env.local.");
const API = (env("RESEND_API_URL") || "https://api.resend.com").replace(/\/$/, "");
// Resend sends a request with a key it has seen (in the last 24 hours) only once, which covers a crash between sending
// and marking. --force gets other keys, which change once a send has completed, so rerunning a failed one is safe too.
const resendOf = force ? `force:${milestone?.notified_at ? new Date(milestone.notified_at).toISOString() : ""}` : "";
const idempotencyKey = (chunk) =>
  `channel-open-${slug}-${createHash("sha256").update(JSON.stringify([slug, resendOf, chunk.map((v) => v.email)])).digest("hex")}`;

/** POSTs one batch. Waits and tries again when rate-limited (429), as newsletter.mjs does. */
async function sendBatch(chunk) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`${API}/emails/batch`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        "User-Agent": "onlyhiring-scripts/1.0",
        "Idempotency-Key": idempotencyKey(chunk),
      },
      body: JSON.stringify(chunk.map(email)),
    });
    if (res.status !== 429 || attempt >= 4) return res;
    const wait = Math.min(Number(res.headers.get("retry-after")) || attempt, 30);
    await new Promise((r) => setTimeout(r, wait * 1000));
  }
}

if (!unfinished) {
  // The cutoff itself, not now(): a vote in between would otherwise join a rerun.
  await sql.query(
    `INSERT INTO channel_milestone (country, notify_started_at) VALUES ($1, $2)
     ON CONFLICT (country) DO UPDATE SET notify_started_at = excluded.notify_started_at`,
    [slug, cutoff.toISOString()],
  );
}

let sent = 0;
for (let i = 0; i < voters.length; i += BATCH) {
  const chunk = voters.slice(i, i + BATCH);
  const res = await sendBatch(chunk);
  if (!res.ok) fail(`Resend refused the batch from #${i + 1}: ${res.status} ${await res.text()}. ${sent} sent before it. Run this again to send the rest.`);
  await sql.query("UPDATE channel_signup SET notified_at = now(), notified_country = $2 WHERE email = ANY($1::text[])", [chunk.map((v) => v.email), slug]);
  sent += chunk.length;
  await new Promise((r) => setTimeout(r, 500));
}
await recordMilestone("notified_at");
console.log(`Sent to ${sent} voters for ${slug}.`);
