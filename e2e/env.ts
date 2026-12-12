// What the test setup (setup.ts) and the tests share: where the site and database are, the fake Google, and the
// emails the Worker sent through the fake Resend.

import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { BrowserContext } from "@playwright/test";

export const PORT = 8788;
export const BASE_URL = `http://localhost:${PORT}`;
/** The Docker database (docker-compose.yml). worker/db.ts sends queries for this host to the local proxy. */
export const DATABASE_URL = "postgres://postgres:postgres@db.localtest.me:5432/main";
export const GOOGLE_CLIENT_ID = "e2e-client.apps.googleusercontent.com";

/** A Google account the fake Google signs in as. */
export type GoogleUser = { sub: string; email: string; name: string };

// The fake Google hands this to the site as the authorization code, so the token endpoint (answered in setup.ts)
// knows which account to return. Real codes are opaque; the site only passes them on.
export const googleCode = (user: GoogleUser) => Buffer.from(JSON.stringify(user)).toString("base64url");

const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

/** Google's token response for a code from googleCode(). The ID token is unsigned: the site reads it without checking
 * a signature, as it came straight from Google over HTTPS. */
export function fakeGoogleToken(code: string) {
  const user = JSON.parse(Buffer.from(code, "base64url").toString()) as GoogleUser;
  const now = Math.floor(Date.now() / 1000);
  const idToken = [
    b64({ alg: "RS256", kid: "e2e", typ: "JWT" }),
    b64({
      iss: "https://accounts.google.com",
      aud: GOOGLE_CLIENT_ID,
      iat: now,
      exp: now + 3600,
      sub: user.sub,
      email: user.email,
      email_verified: true,
      name: user.name,
    }),
    "e2e-signature",
  ].join(".");
  return { access_token: `e2e-access-${user.sub}`, expires_in: 3599, token_type: "Bearer", scope: "openid email profile", id_token: idToken };
}

/** Run a query on the test database, through the same HTTP API the Worker uses. */
export async function sql<T = Record<string, unknown>>(query: string, params: unknown[] = []): Promise<T[]> {
  const res = await fetch("http://db.localtest.me:4444/sql", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Neon-Connection-String": DATABASE_URL },
    body: JSON.stringify({ query, params }),
  });
  if (!res.ok) throw new Error(`Query failed: ${res.status} ${await res.text()}`);
  return (await res.json()).rows as T[];
}

// The fake Resend (setup.ts) answers the Worker's requests to api.resend.com and writes each email here, one JSON
// object a line, for the tests to read. Emptied when the setup starts.
const EMAIL_LOG = join(tmpdir(), "onlyhiring-e2e-emails.jsonl");
/** An email to an address containing this makes the fake Resend fail, as if Resend were down. */
export const RESEND_FAILS = "resend-fails";

export type SentEmail = { from: string; to: string[]; subject: string; text?: string; html?: string; headers?: Record<string, string> };

export function clearSentEmails() {
  writeFileSync(EMAIL_LOG, "");
}

export function recordSentEmail(email: SentEmail) {
  appendFileSync(EMAIL_LOG, `${JSON.stringify(email)}\n`);
}

/** The emails the Worker sent to `to`, oldest first. */
export function sentEmails(to: string): SentEmail[] {
  let lines: string[] = [];
  try {
    lines = readFileSync(EMAIL_LOG, "utf8").split("\n").filter(Boolean);
  } catch {}
  return lines.map((line) => JSON.parse(line) as SentEmail).filter((email) => email.to.includes(to));
}

/**
 * Keeps the newsletter popup away, as if this browser had dismissed it a moment ago, so it can't cover what another
 * test is clicking. Tests of the popup itself (newsletter.spec.ts) leave it out.
 */
export async function quietNewsletterPrompt(context: BrowserContext) {
  await context.addInitScript(() => {
    if (!localStorage.getItem("oh-newsletter-dismissed-at")) localStorage.setItem("oh-newsletter-dismissed-at", String(Date.now()));
  });
}
