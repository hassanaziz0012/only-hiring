# Only Hiring: listing copy

Rule for every submission: never paste the same tagline + description pair twice. Pick a tagline and a description that the log at the bottom hasn't paired yet, and reword a sentence or two so each site gets its own text. Keep the facts exact. Don't invent features, numbers, team size or funding.

## Facts

- Name: Only Hiring
- URL: https://onlyhiring.hassandev.me
- Source code: https://github.com/hassanaziz0012/only-hiring (website only; the scraper is private)
- MCP server: https://onlyhiring.hassandev.me/mcp (Streamable HTTP, no API key). Tools: search and filter jobs by skills, pay, remote region, job type, scam score
- JSON API: https://onlyhiring.hassandev.me/api/jobs
- Maker: Hassan Aziz, solo indie developer, https://www.hassandev.me
- Started: October 2026. Price: free. No account needed (optional sign-in to sync "applied" marks)
- Built with: Next.js, React, TypeScript, Cloudflare Workers, PostgreSQL, better-auth, Sentry, an LLM for grading posts
- Numbers (Dec 2026): about 540 open jobs from 19–20 subreddits; about 4,800 posts read, ~42% are hiring
- Categories/tags: Job board, Remote jobs, Freelance, Job search, Careers, Reddit, Productivity, Developer tools (only for the MCP/API angle)
- Alternatives it can be listed against: Indeed, We Work Remotely, Remote OK, Upwork, r/forhire
- Assets (this folder): logo-512.png, logo-240.png, og.png (1200×630), screenshot-home.png, screenshot-remote.png, screenshot-job.png (stats page)

## Taglines (≤60 chars)

1. Reddit's job posts, minus the noise
2. Only the Reddit posts where someone is actually hiring
3. A job board built from Reddit's hiring subreddits
4. Real hiring posts from r/forhire and 18 other subs
5. Freelance and remote gigs from Reddit, spam removed
6. Reddit hiring posts, filtered and scam-checked
7. Find paid gigs on Reddit without the self-promo
8. Every hiring post on Reddit's job subs, in one place

## Short descriptions (~160 chars)

A. Only Hiring reads r/forhire, r/RemoteJobs and other job subreddits and lists only the posts where someone is hiring, with pay, skills and a scam score.

B. Most posts on Reddit's job subs are freelancers advertising themselves. Only Hiring filters them out and shows just the real job posts.

C. A free job board that pulls hiring posts from 19 subreddits, summarizes each one and warns you about likely scams. Apply on the original Reddit post.

D. Remote, freelance and gig work posted on Reddit, cleaned up: no self-promotion, no spam, a scam score on every job, and filters for pay and location.

E. Reddit has plenty of paid work hidden among "[For Hire]" posts. Only Hiring finds the real jobs, sums them up and links back to Reddit to apply.

F. Job search for Reddit: hiring posts from r/forhire, r/hiring, r/DesignJobs and more, with structured pay, role, location and a scam check.

## Long descriptions

### L1

About three in four posts on subreddits like r/forhire, r/slavelabour and r/DesignJobs are people advertising their own services, discussion or spam. Only Hiring reads the newest posts from about 19 hiring subreddits and keeps only the ones where someone is actually hiring.

Each job gets a short summary and structured fields (pay, role, work mode, location, skills), plus a scam score. Jobs that ask for upfront fees, want to "rent" your account or move you to Telegram get a warning, and the worst are hidden by default. For remote jobs, it tells you who can apply: worldwide, or only certain countries.

It's free and needs no account. You apply on the original Reddit post.

### L2

Reddit is one of the bigger sources of freelance and remote gigs, but its job subreddits are mostly people selling their own services. Finding the real jobs means scrolling past dozens of "[For Hire]" posts, and some of what's left are scams.

Only Hiring does that scrolling for you. It reads r/forhire, r/hiring, r/RemoteJobs, r/HireaWriter, r/gameDevClassifieds and more, uses a language model to decide which posts are hiring, and lists just those. Every job shows pay, skills, location and work mode, with a scam score.

Filter by role, pay, remote region or subreddit, search everything, mark jobs you've applied to, and share filtered views by URL. No sign-up needed.

### L3

Only Hiring is a job board for Reddit's hiring subreddits, minus the noise.

- Hiring posts only: self-promotion, discussion and spam are filtered out
- A summary plus pay, role, skills, work mode and location for every job
- A scam score on every post, with likely scams hidden by default
- "Who can apply" for remote jobs: worldwide or country-limited
- Filters, search and RSS feeds; optional account to track applications
- An MCP server and JSON API, so AI assistants can search the jobs too

Free to use. Apply on the original Reddit post.

### L4 (developer / MCP angle; use on StackShare, mcp.so, GitHub-like sites)

Only Hiring turns Reddit's messy hiring subreddits into a structured job feed. A scheduled pipeline reads new posts from ~19 subs, and an LLM grades each one: is it hiring, a summary, pay, skills, location, and a 0–1 scam score. The website is a static Next.js build served from Cloudflare, with a small Worker for accounts, feeds and the API.

The jobs are also available to AI assistants through an MCP server at https://onlyhiring.hassandev.me/mcp (Streamable HTTP, no key), with tools to search and filter by skills, pay, remote region, job type and scam score, plus a JSON API at /api/jobs.

## Submission log

Append one line per site: `site | status (live/pending review/blocked) | listing URL | tagline # + description used | notes`

