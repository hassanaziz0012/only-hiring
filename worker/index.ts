import { jobShard, jobShardPath, type ApiJobShard } from "@/lib/api";
import { activity } from "./activity";
import { applied } from "./applied";
import { assetJson } from "./assets";
import { auth } from "./auth";
import { channels } from "./channels";
import { dailyCleanup } from "./cleanup";
import { accountsDb } from "./db";
import type { Env } from "./env";
import { feed } from "./feed";
import { feedback } from "./feedback";
import { mcp } from "./mcp";
import { newsletter, newsletterReminders } from "./newsletter";
import { report } from "./report";
import { reportError } from "./sentry";
import { socialJobFeed } from "./social";
import { visit } from "./visit";
import { agentHome, AGENT_HOME_PATH, markdownNotFound, notFoundPage } from "./markdown";
import { prefersMarkdown } from "@/lib/markdown";

// The site's only server code. Everything else is a static file from the Next.js export (out/), served by
// Cloudflare without running this Worker at all, which costs nothing and counts toward no limit.
//
// wrangler.jsonc's run_worker_first lists the paths that reach this Worker first. Keep the two in step. Other
// requests get here only when no file matches; route() answers those with the 404 page (HTML, or Markdown for
// agents).

// The headers out/_headers gives the static files. Cloudflare doesn't apply that file to a Worker's responses.
const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Content-Security-Policy": "frame-ancestors 'none'",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), browsing-topics=()",
};

const CORS = { "Access-Control-Allow-Origin": "*" };

async function jobDetail(env: Env, id: string): Promise<Response> {
  const shard = /^[a-z0-9]{1,16}$/.test(id) ? await assetJson<ApiJobShard>(env, jobShardPath(jobShard(id))) : {};
  if (!shard) {
    return Response.json({ error: "This job can't be loaded right now. Try again in a few minutes." }, { status: 503, headers: CORS });
  }
  // Only the shard's own keys: "constructor" or "__proto__" would otherwise find what every object inherits.
  if (!Object.hasOwn(shard, id)) return noSuchJob();
  return Response.json(shard[id], { headers: { ...CORS, "Cache-Control": "public, max-age=300" } });
}

const noSuchJob = () => Response.json({ error: "No job with this ID is on the board." }, { status: 404, headers: CORS });

/** The part of a path after `prefix`, decoded, or null if its % escapes are malformed (bots send those). */
function pathTail(pathname: string, prefix: string): string | null {
  try {
    return decodeURIComponent(pathname.slice(prefix.length));
  } catch {
    return null;
  }
}

async function route(request: Request, env: Env): Promise<Response> {
  const { pathname } = new URL(request.url);

  if (pathname.startsWith("/api/auth/")) return auth(env).handler(request);
  if (pathname === "/api/activity") return activity(request, env, accountsDb(env.DATABASE_URL));
  if (pathname === "/api/visit") return visit(request, env, accountsDb(env.DATABASE_URL));
  if (pathname === "/api/applied") return applied(request, env, accountsDb(env.DATABASE_URL));
  if (pathname === "/api/feedback") return feedback(request, env, accountsDb(env.DATABASE_URL));
  if (pathname === "/api/report") return report(request, env, accountsDb(env.DATABASE_URL));
  if (pathname.startsWith("/api/channels/")) return channels(request, env, accountsDb(env.DATABASE_URL));
  if (pathname === "/api/subscribe" || pathname === "/api/subscribe/confirm") return newsletter(request, env);
  if (pathname === "/mcp") return mcp(request, env);
  if (pathname === "/feed.xml") return feed(request, env);
  if (pathname.startsWith("/api/jobs/")) {
    const id = pathTail(pathname, "/api/jobs/");
    return id === null ? noSuchJob() : jobDetail(env, id);
  }
  if (pathname === AGENT_HOME_PATH) return agentHome(request, env);
  const response = await env.ASSETS.fetch(request);
  if (response.status !== 404) return response;
  // No file matched (not_found_handling is "none", so the 404 page is ours to serve): agents that prefer
  // Markdown get a Markdown 404, everyone else the HTML one.
  if (prefersMarkdown(request.headers.get("accept"))) return markdownNotFound(env);
  return notFoundPage(env);
}

export default {
  async fetch(request, env, ctx): Promise<Response> {
    let response: Response;
    try {
      response = await route(request, env);
      if (response.status >= 500) {
        const body = await response.clone().text().catch(() => "");
        reportError(env, ctx, request, body, response.status);
      }
    } catch (error) {
      console.error("[worker]", new URL(request.url).pathname, error);
      reportError(env, ctx, request, error);
      response = Response.json({ error: "Something went wrong. Try again in a minute." }, { status: 500 });
    }

    const headers = new Headers(response.headers);
    for (const [key, value] of Object.entries(SECURITY_HEADERS)) if (!headers.has(key)) headers.set(key, value);
    if (env.NOINDEX === "1") headers.set("X-Robots-Tag", "noindex");
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  },

  // The cron in wrangler.jsonc's triggers (every 30 minutes): new jobs to Telegram and Bluesky, once a day a
  // cleanup of expired sign-ins, and the newsletter's reminders. None of them throws.
  async scheduled(controller, env, ctx): Promise<void> {
    if (env.DATABASE_URL) {
      const now = controller.scheduledTime || Date.now();
      await dailyCleanup(accountsDb(env.DATABASE_URL), now);
      await newsletterReminders(env, accountsDb(env.DATABASE_URL), now);
    }
    await socialJobFeed(controller, env, ctx);
  },
} satisfies ExportedHandler<Env>;
