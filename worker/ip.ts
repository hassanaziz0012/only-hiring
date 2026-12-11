import { createHash } from "node:crypto";
import type { Env } from "./env";

/** A salted hash of the sender's IP address, for rate limits. The address itself is never stored. */
export function ipHash(env: Env, headers: Headers): string {
  const ip = headers.get("cf-connecting-ip") || headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  return createHash("sha256").update(`${env.BETTER_AUTH_SECRET ?? ""}:${ip}`).digest("hex");
}
