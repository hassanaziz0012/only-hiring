# Cloudflare migration: handoff

Status as of 2026-11-27: **live.** https://onlyhiring.hassandev.me is served by the Cloudflare Worker `onlyhiring` (account hassanaziz0012). The `cloudflare` branch is merged into `main` and pushed. The pipeline's scheduled `npm run deploy` deploys to Cloudflare.

The November 14 attempt (OpenNext, branch `cloudflare-test`) was blocked by Cache Components hanging on workerd. This one doesn't use OpenNext.

## How it works

- **Static export.** `output: "export"`: `next build` writes every page, Open Graph image, feed and JSON file to `out/`. Cloudflare serves those without running code: free, unlimited, no CPU. Content changes only with a deploy, which the pipeline runs on its schedule.
- **A small Worker** (`worker/`) handles only what has to run per request:
  - better-auth (`/api/auth/*`), `/api/applied`, `/api/feedback`
  - `/mcp`, filtered `/feed.xml?…`, `/api/jobs/<id>`
  - Markdown for agents at `/`, and every 404 (see below)
- **Sign-in on a static site.** Pages are the same for everyone. After load, the browser calls `/api/auth/get-session`, the Worker checks the cookie against Neon, and the page fills in the account state.
- **Neon over HTTP** (`worker/db.ts`), with the Worker pinned to AWS us-east-1 next to the database (`placement`).
- **Files.** The free plan allows 20,000 files per deploy. There are about 3,000 now, plus about 70 a day: roughly 8 months of headroom. `scripts/cloudflare-assets.mjs` warns at 17,000 and fails above 20,000. When needed, drop old jobs or their Open Graph images.

## Cut-over (done 2026-11-27)

- **DNS.** No records were changed. `*.hassandev.me` is a wildcard pointing at Vercel, used by other projects, so leave it. The Worker's custom domain (`routes` in `wrangler.jsonc`) created its own `onlyhiring` record, which takes precedence over the wildcard.
- **Markdown for agents.** Two rules on the hassandev.me zone, created through the API:
  - URL rewrite (Transform Rules): `/` goes to `/_agents/home` when Accept contains `text/markdown`. The Worker then parses Accept with q-values and serves `/index.md` or the homepage.
  - Response header rule: `Vary: Accept` on `/`.
- **404s.** `not_found_handling` is `"none"`, so unmatched paths run the Worker. It serves `404.html`, or a Markdown 404 to clients that prefer Markdown. Bot 404s count toward the 100,000 daily Worker requests, at under 1 ms of CPU each.
- **Sentry**, project `onlyhiring` in org `hassan-ov1` (EU region):
  - The Worker reports thrown errors and 5xx responses (`worker/sentry.ts`, no SDK, and no code runs on requests that succeed).
  - The browser loads Sentry's lazy loader and reports `/api/` and `/mcp` responses that are 5xx. That covers requests killed for CPU (error 1102), which can't report themselves.
  - The DSN is the Worker secret `SENTRY_DSN` and `NEXT_PUBLIC_SENTRY_DSN` in `.env.local`.
- **Web Analytics.** Site `onlyhiring.hassandev.me`. The beacon token is `NEXT_PUBLIC_CF_ANALYTICS_TOKEN` in `.env.local`.
- **Vercel.** Project `only-hiring` in team the-rescuers is deleted, and so is the local `.vercel` link.
- **Env cleanup.** These were removed from `.env.local`: `REVALIDATE_SECRET`, `VERCEL_*`, `WEB_DATABASE_URL`. `WEB_DATABASE_URL` was also removed from the pipeline's `.env`. Backups are in `/tmp` until the next reboot.

## Verified on production

- Pages, `/api/jobs`, `/api/board`, `/feed.xml` (filtered and not), `/mcp`, `get-session`, `/r` redirects and security headers all work, with no noindex.
- The pipeline's deploy check and the IndexNow announcement work.
- Markdown at `/` works, and q=0 falls back to HTML. Markdown and HTML 404s both work.
- A Sentry test event was received, and the analytics beacon is on the pages.
- Not clicked through: Google sign-in on the live domain. The redirect URI is unchanged.

## CPU (from `wrangler tail` on the test deploy)

| Request | CPU |
|---|---|
| Static files | Worker not run |
| `/api/jobs/<id>`, 404s, Markdown `/` | about 1 ms |
| Filtered feed, `/mcp` | 4–7 ms warm, 15–25 ms cold |
| get-session, `/api/applied` | 2–4 ms warm, 15–30 ms cold |
| Email sign-up, sign-in, account deletion | 100–280 ms (scrypt) |

The free plan's limit is 10 ms per request. Cloudflare tolerates occasional overruns, so the password routes work. If they start failing with 1102, Sentry reports it, and Workers Paid ($5/month) removes the limit.

## Rollback

1. In `wrangler.jsonc`, remove `routes` and run `npm run deploy`. That removes the custom domain, so `onlyhiring` falls back to the Vercel wildcard.
2. The Vercel project (`only-hiring`, team the-rescuers) was deleted on 2026-11-27, so returning to Vercel means creating a new project, linking it, and reverting `main` to `02f8655`.
