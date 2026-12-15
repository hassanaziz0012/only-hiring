import { cleanUtm, utmFromCookieHeader, type Utm } from "@/lib/utm";
import type { Db } from "./db";
import type { Env } from "./env";
import { ipHash } from "./ip";

// Which channel sent visitors and signups: the traffic_source table (db/schema.sql), counts per UTC day and UTM tag
// set. Only tagged visits are counted, so an ordinary page view never reaches the database (and never wakes the Neon
// compute). Untagged traffic is in Google Analytics.
//
//   POST /api/visit   { source, medium?, campaign? }: the first page of a tagged visit (src/components/UtmCapture.tsx).
//                     Responds 204.
//   recordSignup()    a signup in a browser whose oh_utm session cookie says which tags brought it.

/** The signup columns of traffic_source. */
export type SignupKind = "accounts" | "newsletter_signups" | "channel_signups";

async function add(db: Db, utm: Utm, column: "visits" | SignupKind): Promise<void> {
  await db.query(
    `INSERT INTO traffic_source (day, source, medium, campaign, ${column})
     VALUES ((now() AT TIME ZONE 'UTC')::date, $1, $2, $3, 1)
     ON CONFLICT (day, source, medium, campaign) DO UPDATE SET ${column} = traffic_source.${column} + 1`,
    [utm.source, utm.medium, utm.campaign ?? ""],
  );
}

/** Counts a signup for the tags in the request's oh_utm cookie, if it has one. Never throws: a signup never fails on it. */
export async function recordSignup(db: Db, headers: Headers, kind: SignupKind): Promise<void> {
  const utm = utmFromCookieHeader(headers.get("cookie"));
  if (!utm) return;
  await add(db, utm, kind).catch((error) => console.error("[visit] signup not counted", error));
}

/** POST /api/visit */
export async function visit(request: Request, env: Env, db: Db): Promise<Response> {
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
  let body: { source?: unknown; medium?: unknown; campaign?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const utm = cleanUtm(body);
  if (!utm) return Response.json({ error: "No utm_source" }, { status: 400 });

  // A browser sends one per tagged visit. More than a few a minute from one address is a script, and isn't counted.
  if (env.VISIT_LIMIT) {
    const { success } = await env.VISIT_LIMIT.limit({ key: ipHash(env, request.headers) });
    if (!success) return new Response(null, { status: 204 });
  }
  await add(db, utm, "visits");
  return new Response(null, { status: 204 });
}
