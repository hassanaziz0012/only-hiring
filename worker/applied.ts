import { sessionUserId } from "./auth";
import type { Db } from "./db";
import type { Env } from "./env";
import { jsonBody } from "./json-body";

// /api/applied: the signed-in user's "applied" marks. Anonymous visitors keep theirs in localStorage instead.

/** Per request. */
const MAX_IDS = 2000;
/** Per user. Far more than anyone applies to; without it one account could fill the database. */
const MAX_MARKS = 5000;
const JOB_ID = /^[a-z0-9]{1,16}$/;
const PRIVATE = { "Cache-Control": "private, no-store" };

function idList(value: unknown): string[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > MAX_IDS) return null;
  // One bad ID in a browser's saved marks mustn't stop the rest from being saved.
  return [...new Set(value.filter((v): v is string => typeof v === "string" && JOB_ID.test(v)))];
}

async function appliedIds(db: Db, userId: string): Promise<string[]> {
  const { rows } = await db.query<{ job_id: string }>(
    "SELECT job_id FROM applied_job WHERE user_id = $1 ORDER BY applied_at DESC",
    [userId],
  );
  return rows.map((r) => r.job_id);
}

/** GET: the list. POST, body { add?: string[], remove?: string[] }: responds with the full list afterwards. */
export async function applied(request: Request, env: Env, db: Db): Promise<Response> {
  if (request.method !== "GET" && request.method !== "POST") {
    return new Response(null, { status: 405, headers: { Allow: "GET, POST" } });
  }
  const userId = await sessionUserId(env, request.headers);
  if (!userId) return Response.json({ error: "Not signed in" }, { status: 401 });
  if (request.method === "GET") return Response.json({ ids: await appliedIds(db, userId) }, { headers: PRIVATE });

  const body = await jsonBody(request);
  if (body instanceof Response) return body;
  const add = idList(body.add);
  const remove = idList(body.remove);
  if (!add || !remove) return Response.json({ error: "Invalid job ids" }, { status: 400 });

  if (add.length) {
    try {
      await db.query(
        `INSERT INTO applied_job (user_id, job_id)
         SELECT $1, id FROM unnest($2::text[]) AS id
         LIMIT greatest(0, $3 - (SELECT count(*) FROM applied_job WHERE user_id = $1))
         ON CONFLICT DO NOTHING`,
        [userId, add, MAX_MARKS],
      );
    } catch (error) {
      // The session comes from a cookie that can outlive the account (worker/auth.ts, cookieCache): the user was
      // deleted on another device. foreign_key_violation.
      if ((error as { code?: string }).code === "23503") return Response.json({ error: "Not signed in" }, { status: 401 });
      throw error;
    }
  }
  if (remove.length) {
    await db.query("DELETE FROM applied_job WHERE user_id = $1 AND job_id = ANY($2::text[])", [userId, remove]);
  }
  return Response.json({ ids: await appliedIds(db, userId) }, { headers: PRIVATE });
}
