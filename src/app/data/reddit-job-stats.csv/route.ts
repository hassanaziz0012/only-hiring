import { getSubredditStats } from "@/lib/data";
import { statsCsv } from "@/lib/stats-csv";

// Built once per deploy into out/data/reddit-job-stats.csv, from the same counts as /stats.
export const dynamic = "force-static";

export async function GET() {
  const result = await getSubredditStats();
  if (!result.ok) return new Response("The figures aren't available right now.", { status: 503 });
  return new Response(statsCsv(result.subs), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="reddit-job-stats.csv"' },
  });
}
