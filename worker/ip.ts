import { createHash } from "node:crypto";
import type { Env } from "./env";

/**
 * The part of an address that stands for one sender. An IPv6 connection gets a whole /64 to pick addresses from, so
 * only that prefix counts; otherwise one person has endless allowances. An IPv4 address written as IPv6
 * (::ffff:a.b.c.d) counts as the IPv4. IPv4, and anything that isn't an address, is left as it is.
 */
export function ipKey(ip: string): string {
  if (!ip.includes(":")) return ip;
  // The URL parser checks the address and writes it one way: lower-case hex groups, no leading zeros, a dotted
  // IPv4 tail turned into hex, and at most one "::". A zone ("%eth0") isn't part of the address.
  let address: string;
  try {
    address = new URL(`http://[${ip.split("%")[0]}]`).hostname.slice(1, -1);
  } catch {
    return ip;
  }
  const [head, tail] = address.split("::").map((part) => (part ? part.split(":") : []));
  const groups = tail ? [...head, ...Array<string>(8 - head.length - tail.length).fill("0"), ...tail] : head;
  if (groups.slice(0, 5).every((g) => g === "0") && groups[5] === "ffff") {
    return groups
      .slice(6)
      .flatMap((g) => [parseInt(g, 16) >> 8, parseInt(g, 16) & 255])
      .join(".");
  }
  return `${groups.slice(0, 4).join(":")}::/64`;
}

/** A salted hash of the sender's IP address (its /64 for IPv6), for rate limits. The address itself is never stored. */
export function ipHash(env: Env, headers: Headers): string {
  const ip = headers.get("cf-connecting-ip") || headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  return createHash("sha256").update(`${env.BETTER_AUTH_SECRET ?? ""}:${ipKey(ip)}`).digest("hex");
}
