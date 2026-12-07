// What the test setup (setup.ts) and the tests share: where the site and database are, and the fake Google.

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
