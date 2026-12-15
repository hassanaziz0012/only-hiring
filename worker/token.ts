// Signed links that need nothing stored: base64url(JSON payload) "." base64url(HMAC-SHA256 of `${purpose}.${payload}`).
// The payload carries its own expiry (x, Unix seconds). The purpose is mixed into what's signed, so a token made for
// one link (the newsletter's confirm link, say) can't be used as another, though they share a secret.

const encoder = new TextEncoder();

export function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64url(value: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(binary, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

/** A token for `payload`, good for `days` days from `now`. */
export async function signToken(secret: string, purpose: string, payload: Record<string, unknown>, days: number, now = Date.now()): Promise<string> {
  const body = base64url(encoder.encode(JSON.stringify({ ...payload, x: Math.floor(now / 1000) + days * 86_400 })));
  const signature = await crypto.subtle.sign("HMAC", await hmacKey(secret), encoder.encode(`${purpose}.${body}`));
  return `${body}.${base64url(new Uint8Array(signature))}`;
}

/** The payload of a token that's whole, signed with this secret for this purpose, and not expired; otherwise null. */
export async function verifyToken(secret: string, purpose: string, token: string | null, now = Date.now()): Promise<Record<string, unknown> | null> {
  if (!token || token.length > 1024) return null;
  const [body, signature, ...rest] = token.split(".");
  if (!body || !signature || rest.length > 0) return null;
  const signatureBytes = fromBase64url(signature);
  if (!signatureBytes) return null;
  // crypto.subtle.verify compares in constant time.
  const valid = await crypto.subtle.verify("HMAC", await hmacKey(secret), signatureBytes, encoder.encode(`${purpose}.${body}`));
  if (!valid) return null;
  const json = fromBase64url(body);
  if (!json) return null;
  try {
    const payload = JSON.parse(new TextDecoder().decode(json)) as Record<string, unknown> | null;
    if (!payload || typeof payload.x !== "number" || payload.x * 1000 < now) return null;
    return payload;
  } catch {
    return null;
  }
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
