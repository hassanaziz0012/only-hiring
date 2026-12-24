// The MCP server's tools, shared by the remote server (worker/mcp.ts, Streamable HTTP at /mcp) and the local
// stdio server (mcp-stdio/). Each passes a JobSource: the Worker reads the static assets, the stdio server
// fetches the same JSON from the public API.

import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { jobShard, type ApiJobDetail, type ApiJobList, type ApiJobShard } from "./api";
import { jobIdFrom, renderJob, renderSearch, renderSubreddits, searchInput, searchJobs, SERVER_INSTRUCTIONS } from "./mcp";
import { SITE_NAME } from "./site";

export type JobSource = {
  /** /api/jobs.json, or null if it can't be loaded. */
  list: () => Promise<ApiJobList | null>;
  /** One job shard (/api/job-shards/<n>), or null if it can't be loaded. */
  shard: (n: number) => Promise<ApiJobShard | null>;
  /** The site's base URL, for links. */
  site: URL;
};

export const SERVER_INFO = { name: "only-hiring", version: "1.0.0" };
export { SERVER_INSTRUCTIONS };

const text = (t: string) => ({ content: [{ type: "text" as const, text: t }] });
const failure = (t: string) => ({ ...text(t), isError: true });
const UNAVAILABLE = `${SITE_NAME}'s job list can't be loaded right now. Try again in a few minutes.`;

const READ_ONLY = { readOnlyHint: true, idempotentHint: true, openWorldHint: false };

export function registerTools(server: McpServer, source: JobSource) {
  server.registerTool(
    "search_jobs",
    {
      title: "Search jobs",
      description: `Search current hiring posts from Reddit's job subreddits, newest first. With no filters, returns the newest open jobs. Each result has pay, type, location, skills, any scam warning, the ${SITE_NAME} link and the Reddit link to apply.`,
      inputSchema: searchInput,
      annotations: { ...READ_ONLY, title: "Search jobs" },
    },
    async (input) => {
      if (input.min_pay != null && !input.pay_type) {
        return failure("min_pay needs a pay_type, e.g. hourly or fixed_project, since an hourly rate and a project price don't compare.");
      }
      const jobs = await source.list();
      if (!jobs) return failure(UNAVAILABLE);
      const now = Date.now();
      return text(renderSearch(jobs, searchJobs(jobs.jobs, input, now), input, now));
    },
  );

  server.registerTool(
    "get_job",
    {
      title: "Get a job",
      description:
        "One job's full details: summary, pay, skills, languages, test task, how to apply, the opening of the post, and its scam score with the red flags behind it. Also answers \"is this Reddit job post a scam?\" for a post on the board.",
      inputSchema: z.object({
        id: z
          .string()
          .max(300)
          .describe(`The job's ID from search_jobs, its ${SITE_NAME} link, or a link to the Reddit post.`),
      }),
      annotations: { ...READ_ONLY, title: "Get a job" },
    },
    async ({ id }) => {
      const jobId = jobIdFrom(id);
      if (!jobId) return failure("That isn't a job ID or a link to a Reddit post.");
      const shard = await source.shard(jobShard(jobId));
      if (!shard) return failure(UNAVAILABLE);
      // Only the shard's own keys: "constructor" would otherwise find what every object inherits.
      const job: ApiJobDetail | undefined = Object.hasOwn(shard, jobId) ? shard[jobId] : undefined;
      if (!job) {
        return failure(
          `Post ${jobId} isn't on ${SITE_NAME}. It wasn't graded as a hiring post, was removed, or is from a subreddit the site doesn't read (see list_subreddits).`,
        );
      }
      return text(renderJob(job, Date.now()));
    },
  );

  server.registerTool(
    "list_subreddits",
    {
      title: "List subreddits",
      description: `The subreddits ${SITE_NAME} reads, with how many open jobs each has and what gets posted there. Use a name as search_jobs' subreddit filter.`,
      annotations: { ...READ_ONLY, title: "List subreddits" },
    },
    async () => {
      const jobs = await source.list();
      if (!jobs) return failure(UNAVAILABLE);
      return text(renderSubreddits(jobs, source.site));
    },
  );
}
