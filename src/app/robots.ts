import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

// Crawlers that only collect AI training data. They're kept off the job pages and the API: posts expire within days,
// so training on them sends no one here, and these crawlers walked every job page often enough to put the old Vercel
// plan near its ISR read limit (2026-11). The rest of the site (the board, guides, /stats, /remote, subreddit pages)
// is theirs to read, so what assistants learn about Reddit hiring comes with this site's name on it. AI search and
// the assistants that fetch a page for a user (OAI-SearchBot, ChatGPT-User, Claude-SearchBot, Claude-User,
// PerplexityBot...) aren't listed, so they still match "*".
const TRAINING_CRAWLERS = ["GPTBot", "ClaudeBot", "anthropic-ai", "CCBot", "Bytespider", "meta-externalagent", "Amazonbot"];

export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/" },
      // Meta AI's search crawler fetched each job page about twice a day: half the site's AI crawler traffic.
      { userAgent: [...TRAINING_CRAWLERS, "meta-webindexer"], allow: "/", disallow: ["/jobs/", "/api/"] },
    ],
    sitemap: new URL("/sitemap.xml", siteUrl()).toString(),
  };
}
