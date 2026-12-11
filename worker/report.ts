import { jobShard, jobShardPath, type ApiJobShard } from "@/lib/api";
import { isReportReason, type ReportReason } from "@/lib/job-report";
import { assetJson } from "./assets";
import type { Db } from "./db";
import type { Env } from "./env";
import { ipHash } from "./ip";

// /api/report: the one-tap reports on a job page ("Already filled", "Not really hiring", "Looks like a scam").
// Stored in the accounts database's job_report table, anonymously; scripts/reports.mjs prints them. A visitor
// reporting the same job for the same reason again counts once, and can take a report back by tapping it again.

const MAX_PER_HOUR = 30;

/**
 * POST sends a report, DELETE withdraws it. Body { jobId: string, reason: "filled" | "not_hiring" | "scam" }.
 * A withdrawal removes the row this visitor (by IP hash) sent; one from a different IP can't be matched.
 */
export async function report(request: Request, env: Env, db: Db): Promise<Response> {
  if (request.method !== "POST" && request.method !== "DELETE") {
    return new Response(null, { status: 405, headers: { Allow: "POST, DELETE" } });
  }
  let body: { jobId?: unknown; reason?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const jobId = typeof body?.jobId === "string" && /^[a-z0-9]{1,16}$/.test(body.jobId) ? body.jobId : null;
  if (!jobId || !isReportReason(body?.reason)) return Response.json({ error: "Invalid report." }, { status: 400 });
  const reason: ReportReason = body.reason;
  const hash = ipHash(env, request.headers);

  // Withdrawing works even once the job has left the board, and only ever removes this visitor's own row.
  if (request.method === "DELETE") {
    await db.query("DELETE FROM job_report WHERE job_id = $1 AND reason = $2 AND ip_hash = $3", [jobId, reason, hash]);
    return Response.json({ ok: true });
  }

  // Only jobs on the board, so the table can't be filled with made-up IDs.
  const shard = await assetJson<ApiJobShard>(env, jobShardPath(jobShard(jobId)));
  if (!shard) return Response.json({ error: "Couldn't save that. Try again in a few minutes." }, { status: 503 });
  if (!shard[jobId]) return Response.json({ error: "This job isn't on the board any more." }, { status: 404 });

  const { rows } = await db.query<{ count: string }>(
    "SELECT count(*) FROM job_report WHERE ip_hash = $1 AND created_at > now() - interval '1 hour'",
    [hash],
  );
  if (Number(rows[0].count) >= MAX_PER_HOUR) {
    return Response.json({ error: "That's a lot of reports at once. Try again in an hour." }, { status: 429 });
  }

  await db.query(
    "INSERT INTO job_report (job_id, reason, ip_hash) VALUES ($1, $2, $3) ON CONFLICT (job_id, reason, ip_hash) DO NOTHING",
    [jobId, reason, hash],
  );
  return Response.json({ ok: true });
}
