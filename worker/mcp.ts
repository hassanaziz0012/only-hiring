import { createMcpHandler } from "mcp-handler";
import { API_JOBS_FILE, jobShardPath, type ApiJobList, type ApiJobShard } from "@/lib/api";
import { registerTools, SERVER_INFO, SERVER_INSTRUCTIONS } from "@/lib/mcp-tools";
import { assetJson } from "./assets";
import type { Env } from "./env";

// The MCP server, at /mcp over Streamable HTTP. Public and read-only, like the site, so there's no auth.
// The tools (src/lib/mcp-tools.ts) read the same JSON the public API serves (/api/jobs and the job shards),
// straight from the static assets.

/** The handler for one Worker's bindings. Built once per instance; it creates a server per request. */
function build(env: Env, site: URL) {
  return createMcpHandler(
    (server) =>
      registerTools(server, {
        list: () => assetJson<ApiJobList>(env, API_JOBS_FILE),
        shard: (n) => assetJson<ApiJobShard>(env, jobShardPath(n)),
        site,
      }),
    { serverInfo: SERVER_INFO, instructions: SERVER_INSTRUCTIONS },
  );
}

let handler: ReturnType<typeof build> | null = null;

export function mcp(request: Request, env: Env): Promise<Response> {
  handler ??= build(env, new URL(env.SITE_URL));
  return handler(request);
}
