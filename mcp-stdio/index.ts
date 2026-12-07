// Only Hiring's MCP server over stdio, for clients and hosts that run servers locally (Glama builds this one).
// It registers the same tools as the remote server at /mcp, and reads the same public JSON API the site serves:
// /api/jobs.json and /api/job-shards/<n>. ONLY_HIRING_URL points it at another deployment, e.g. a local one.

import { McpServer } from "@modelcontextprotocol/server";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { API_JOBS_FILE, jobShardPath, type ApiJobList, type ApiJobShard } from "../src/lib/api";
import { registerTools, SERVER_INFO, SERVER_INSTRUCTIONS } from "../src/lib/mcp-tools";
import { PRODUCTION_URL } from "../src/lib/site";

const site = new URL(process.env.ONLY_HIRING_URL || PRODUCTION_URL);

/** The job list changes a few times a day, so a fetched file is reused for a few minutes. */
const TTL_MS = 5 * 60 * 1000;
const cache = new Map<string, { at: number; value: unknown }>();

async function getJson<T>(path: string): Promise<T | null> {
  const hit = cache.get(path);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value as T;
  try {
    const res = await fetch(new URL(path, site), {
      headers: { accept: "application/json", "user-agent": `${SERVER_INFO.name}-mcp-stdio/${SERVER_INFO.version}` },
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) return null;
    const value = (await res.json()) as T;
    cache.set(path, { at: Date.now(), value });
    return value;
  } catch {
    return null;
  }
}

const server = new McpServer(SERVER_INFO, { instructions: SERVER_INSTRUCTIONS });
registerTools(server, {
  list: () => getJson<ApiJobList>(API_JOBS_FILE),
  shard: (n) => getJson<ApiJobShard>(jobShardPath(n)),
  site,
});
await server.connect(new StdioServerTransport());
