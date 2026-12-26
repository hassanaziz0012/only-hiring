import { DEFAULT_NEWSLETTER_FROM } from "@/lib/newsletter";
import { RESET_PASSWORD_PATH, SITE_NAME } from "@/lib/site";
import type { Db } from "./db";
import { emailHtml } from "./email";
import { escapeHtml } from "./button-page";
import type { Env } from "./env";
import { resend } from "./newsletter";

/** How long the link works. */
export const RESET_LINK_SECONDS = 60 * 60;
/** One account gets at most this many links in 15 minutes, so the form can't be used to flood someone's inbox. */
const MAX_LINKS = 3;

/** Emails the link that lets an account's owner choose a new password. better-auth has just stored its token. */
export async function sendPasswordReset(env: Env, db: Db, user: { id: string; email: string }, token: string): Promise<void> {
  const { rows } = await db.query<{ count: string }>(
    `SELECT count(*) FROM verification
     WHERE value = $1 AND identifier LIKE 'reset-password:%' AND "createdAt" > now() - interval '15 minutes'`,
    [user.id],
  );
  if (Number(rows[0].count) > MAX_LINKS) return;

  // After the #, which browsers don't send: the token stays out of server logs, referrers and analytics.
  const link = new URL(`${RESET_PASSWORD_PATH}#token=${encodeURIComponent(token)}`, env.SITE_URL).toString();
  const intro = `Someone, hopefully you, asked to choose a new password for your ${SITE_NAME} account.`;
  const ignore = "The link works once, for an hour. If you didn't ask for this, ignore this email: your password stays as it is.";
  const res = await resend(env, "POST", "/emails", {
    from: env.NEWSLETTER_FROM?.trim() || DEFAULT_NEWSLETTER_FROM,
    to: [user.email],
    subject: `Choose a new password for ${SITE_NAME}`,
    text: [intro, "", link, "", ignore].join("\n"),
    html: emailHtml(["Choose a new password", escapeHtml(intro)], { href: link, label: "Choose a new password" }, [
      `Or open this link: <a href="${escapeHtml(link)}" style="color:#1f6b3a">${escapeHtml(link)}</a>`,
      escapeHtml(ignore),
    ]),
  });
  if (!res?.ok) console.error("Password reset email failed", res?.status, await res?.text().catch(() => ""));
}
