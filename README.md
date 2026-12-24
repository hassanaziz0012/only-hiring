# Only Hiring

**Website: [onlyhiring.hassandev.me](https://onlyhiring.hassandev.me)**

[![Only Hiring - Listed on Claude AI Directory](https://www.claudeai.directory/badge/only-hiring)](https://www.claudeai.directory/launches/only-hiring)
[![mcptry](https://mcptry.com/badge/io.github.hassanaziz0012/only-hiring)](https://mcptry.com/servers/io.github.hassanaziz0012/only-hiring)

[Only Hiring](https://onlyhiring.hassandev.me) is a job board for Reddit's hiring subreddits, minus the noise.

About three in four posts on subreddits like r/forhire, r/slavelabour or r/DesignJobs are people advertising their own services, discussion or spam. This site lists only the posts where someone is actually hiring. Each job has a short summary, structured fields (pay, role, work mode, location, skills) and a link back to the original Reddit post, which is where you apply.

## How it works

```
[private pipeline (not in this repo)]
  scrape new posts → grade each post with a language model → write data/*.json
                                                                   │
                                                                   ▼ scripts/deploy.mjs
[this repo, on Cloudflare]  Next.js builds every page from data/ as static files; a small Worker does the rest
```

- **Collect.** On a schedule, the pipeline reads the newest posts from about 19 hiring subreddits. Posts tagged `[For Hire]` or `[Offer]` are skipped.
- **Grade.** A language model decides whether each post is hiring, writes a summary, extracts pay, skills and location, and gives it a scam score from 0 to 1.
- **Publish.** Only hiring posts are written to `data/jobs.json`. Of each post's body, only the opening lines (about 320 characters) are stored; the site shows its own summary and links to Reddit for the rest. Jobs whose Reddit post was deleted or removed are taken off the board.

**The scraper and grader are not part of this repository.** A separate, private pipeline collects and grades posts on a schedule, writes the jobs to `data/` and deploys the site. This repo is only the website. The data isn't in it either: posts and usernames removed from Reddit would stay in its Git history.

### MCP server

The tools (`search_jobs`, `get_job`, `list_subreddits`) are in `src/lib/mcp-tools.ts`. Two servers use them:

- **Remote:** `https://onlyhiring.hassandev.me/mcp`, Streamable HTTP, no auth (`worker/mcp.ts`).
- **Local, over stdio:** `mcp-stdio/`, for clients that run servers themselves. It fetches `/api/jobs.json` and the job shards from the live site (or from `ONLY_HIRING_URL`), so it needs no database or keys.

  ```bash
  cd mcp-stdio && npm install && npm run build && node dist/server.mjs
  ```

### Product rules

| Rule | Value | Where |
| --- | --- | --- |
| Jobs older than this move to a collapsed "older posts" section, and the job page shows an "older post, may be filled" banner | 14 days (`EXPIRY_DAYS`) | `src/lib/site.ts` |
| Substantive jobs stay indexable (robots, sitemap, `/all-jobs`) this long | 30 days (`INDEX_DAYS_SUBSTANTIVE`) | `src/lib/site.ts` |
| Only substantive jobs are indexable: not thin, pay or budget stated, post excerpt of 50+ words (the pipeline cuts it to about 320 characters), scam score under the warning threshold, not flagged filled or closed. Everything else is `noindex, follow` from day 0 and left out of the sitemap, `/all-jobs`, the feed's unfiltered list and IndexNow | rule | `isSubstantive()` / `isIndexable()` in `src/lib/jobs.ts` |
| A "filled", "closed" or "hired" flair, or `[Filled]` or "position filled" in the title, counts as expired at once | rule | `isFilled()` in `src/lib/jobs.ts` |
| Jobs at or above this scam score are hidden by default | 0.6 | `src/lib/site.ts` |
| Jobs at or above this scam score show a warning | 0.4 | `src/lib/site.ts` |
| Adult posts, judged from the titles, summary and skills, are left out of every list: the board, `/all-jobs`, the role, remote and subreddit pages, the feed, the sitemap, the weekly email and the channel posts. Their own pages stay reachable but `noindex` | rule | `isAdultText()` in `src/lib/adult.ts` |
| Jobs, counts, stats and what counts as expired change | with every deploy | `scripts/deploy.mjs` |
| The newsletter popup shows once a visitor is 8 seconds into their second page of a visit, or has scrolled past the first 15 jobs on the home board. Never to a browser that signed up, never within 7 days of a dismissal, never in a visit that already had the account nudge or the feedback question, never over another dialog, never while an inline signup box is on screen | rule | `src/components/newsletter/NewsletterPrompt.tsx`, `src/lib/visit-prompt.ts` |

Filtering, search and sorting run in the browser, since the dataset is small. Filters are kept in the URL, so filtered views can be shared. "Applied" marks are stored in the visitor's `localStorage`, or in their account if they sign in. Accounts are optional (email and password, or Google, via [better-auth](https://www.better-auth.com)); signing in merges the browser's marks into the account. A signed-out visitor who marks a job or opens a post on Reddit is offered an account once, then not again for 14 days after dismissing it.

## Running it locally

Requirements: Node 22.18+ and npm.

```bash
npm install
cp .env.example .env.local   # then set what you need (all optional, except DATABASE_URL and BETTER_AUTH_SECRET for accounts)
npm run dev
```

The jobs come from `data/jobs.json` and `data/subreddit-stats.json`, which the pipeline writes (the fields are in `JobRow` in `src/lib/jobs.ts` and `parseStatsRow` in `src/lib/subreddits.ts`). Without them `npm run dev` renders a "the job list didn't load" state, and `npm run build` fails rather than publish a site without jobs.

`npm run dev` serves the pages. The routes that need a server (sign-in, applied marks, feedback, `/mcp`, filtered feeds, `/api/jobs/<id>`) are in the Worker: run `npm run build` once, then `npm run dev:worker` alongside, and `next dev` hands those routes to it. The Worker reads its settings from `.dev.vars` (the same keys as below, plus `EXTRA_HOSTS="localhost:*"`). `npm run preview` builds the site and serves all of it from the Worker, as Cloudflare would.

`DATABASE_URL` is a Postgres database for accounts and their applied marks, feedback and job reports, the only thing that uses a database (the weekly email's subscribers are kept in Resend instead); create its tables with `db/schema.sql`. `BETTER_AUTH_SECRET` signs session cookies (`openssl rand -base64 32`).

`GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are optional and turn on "Continue with Google". They come from an OAuth client of type "Web application" in Google Cloud Console, with `https://<your domain>/api/auth/callback/google` as an authorized redirect URI (add `http://localhost:3000/...` for local use). The button is shown only when both are set at build time.

`REMOVAL_EMAIL` is optional config: the address shown for removal requests in the footer and on the About page, read at build time, and where the Worker emails feedback. If it's unset, the site links to this repo's issue tracker instead.

`RESEND_API_KEY` is optional: it emails each message from the header's Feedback dialog to `REMOVAL_EMAIL`, sent from `feedback@hassandev.me` (a domain verified in Resend). Messages are also stored in the accounts database's `feedback` table, so a failed email loses nothing (`emailed` stays false). Each IP can send 5 an hour. The [weekly email](#weekly-email) needs it too, as a full-access key (it manages contacts, a segment and broadcasts), along with `RESEND_NEWSLETTER_SEGMENT_ID` and `NEWSLETTER_SECRET`: without any of the three, signups answer "Signups aren't working right now" and nothing is sent. `NEWSLETTER_FROM` is the newsletter's sender, `Only Hiring <newsletter@hassandev.me>` when unset; its domain must be verified in Resend.

### Weekly email

A free email, once a week, with the best new jobs. Visitors sign up on `/newsletter`, in a box on the home board (after the first day's jobs) and on `/remote`, or in a popup (rules in [Product rules](#product-rules)); the footer links to `/newsletter`. The browser remembers only whether it signed up and when it last dismissed the popup (`src/lib/newsletter-prompt.ts`). Google Analytics gets `newsletter_prompt` (`trigger`), `newsletter_prompt_dismiss`, `newsletter_signup` (`source`: popup, board, remote or page), and `newsletter_confirm`. Unsubscribes happen in Resend, so they're counted there.

The subscribers are kept in Resend, not in our database: each is a [contact](https://resend.com/docs/dashboard/contacts/introduction) (its email address and whether it's subscribed) in one [segment](https://resend.com/docs/dashboard/segments/introduction), "Only Hiring weekly jobs digest", whose ID is `RESEND_NEWSLETTER_SEGMENT_ID`. (Segments replaced Resend's audiences, which are deprecated.) No topics: a contact's own `unsubscribed` flag is the only preference.

- **Signup, double opt-in** (`worker/newsletter.ts`). `POST /api/subscribe` stores nothing. It emails the address a confirm link through Resend, `/api/subscribe/confirm?token=…`, where the token is the address and an expiry 7 days on, signed with `NEWSLETTER_SECRET` (HMAC-SHA256). The confirm link checks the signature and the expiry and shows a page with a button (mail scanners open links, so opening one changes nothing). The button creates the contact in Resend, or sets it subscribed again if it exists (it unsubscribed before, say), adds it to the segment, and lands on `/newsletter?status=confirmed`. The answer to a signup is the same whether or not the address is subscribed already, and nothing asks Resend, so the form can't be used to find out who is. A filled-in honeypot field answers "ok" and sends nothing.
- **Limits, without a database.** Each IP can sign up 5 addresses a minute: the `NEWSLETTER_SIGNUP_LIMIT` [rate limiting binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) in `wrangler.jsonc`, keyed on a salted hash of the IP. Its counts are kept separately in each Cloudflare location and are approximate, and its period can only be 10 or 60 seconds. An address gets a confirmation email at most every 15 minutes, however often it's entered, marked in the Cache API (also per location). `namespace_id` `1001` must not be used by another rate limiter in the Cloudflare account.
- **Unsubscribe.** Every digest is a Resend broadcast with Resend's own unsubscribe link (`{{{RESEND_UNSUBSCRIBE_URL}}}`) in its footer, and Resend adds the `List-Unsubscribe` and one-click `List-Unsubscribe-Post` headers, so mail apps can show their own Unsubscribe button. Either marks the contact unsubscribed in Resend, which leaves it out of later broadcasts; the Worker isn't involved. `/newsletter/unsubscribe` is a page that explains this, linked from `/newsletter` and from test copies of the email. To delete an address outright, delete the contact in Resend.
- **The digest** (`scripts/newsletter.mjs`). It takes the substantive jobs (`isSubstantive()`) posted in the last 7 days from `data/jobs.json`, minus adult posts: remote jobs open worldwide first, then the best paid of the rest (hourly to yearly US-dollar rates, compared per hour), then counts by role and a link to `/stats`. Every job links to its page on the site. HTML and plain text.

  ```bash
  npm run newsletter                           # dry run (the default): writes .newsletter/digest-<date>.html and .txt, calls no API
  npm run newsletter -- --to you@example.com   # one test copy, to that address only (Resend's emails API)
  npm run newsletter -- --send                 # creates the week's broadcast to the segment, then sends it
  npm run newsletter -- --setup                # once: creates the segment and prints its ID (finds it if it exists)
  ```

  `--send` names the broadcast after the ISO week (`Only Hiring weekly 2026-W50`) and first looks for one of that name already sent to the segment, so a rerun in the same week sends nothing (Resend's broadcasts take no idempotency key); `--force` sends anyway. Resend delivers it to every subscribed contact in the segment, and its API allows 10 requests a second, which the script stays well under (it retries a 429 after `retry-after`). With no new jobs, nothing is sent. Braces in posts are escaped, so Resend can't read a post as a `{{{…}}}` placeholder. It reads `RESEND_API_KEY`, `RESEND_NEWSLETTER_SEGMENT_ID` and `NEWSLETTER_FROM` from the environment or `.env.local`. Nothing runs it on a schedule yet: run it weekly with cron or the pipeline's scheduler, after a data export, e.g. `0 9 * * 1 cd /path/to/only-hiring && npm run newsletter -- --send`.

### Country channels leaderboard

"Which country gets its own daily remote jobs channel next?". On `/channels` and on each country's page, `/channels/<slug>`, people vote for their country with their email; `/remote/<country>` hubs have the same vote box. The board ranks the countries live, and a country's channel opens at 200 votes (`CHANNEL_THRESHOLD` in `src/lib/channels.ts`, which also lists the countries and the open channels). The country pages are what people share ("Help Kenya get its own remote jobs channel"), with WhatsApp, Telegram and copy buttons and their own link preview image.

- **Search engines.** A country's page is `noindex, follow` and left out of the sitemap until its channel opens (it's in `OPEN_CHANNELS`): before that the pages differ only by the country's name. `/channels` itself is indexable.
- **Votes are double opt-in** (`worker/channels.ts`). `POST /api/channels/join` stores nothing: it emails a confirm link signed with `NEWSLETTER_SECRET` under its own purpose (`worker/token.ts`, shared with the newsletter). The link opens a page with a button, so a mail scanner that opens every link can't vote or leave; the button writes the vote to `channel_signup` in the accounts database and lands on `/channels/<slug>?status=confirmed`. So every vote is a real inbox, and nobody can stuff the board with made-up addresses. One vote per address: voting for another country moves it.
- **Limits**: 5 signups a minute per IP (`CHANNEL_SIGNUP_LIMIT`, `namespace_id` `1002`), and one confirmation email per address and country every 15 minutes (Cache API), like the newsletter.
- **The board**: `GET /api/channels/leaderboard` counts the votes per country, cached a minute in each Cloudflare location (a confirm or leave clears it there).
- **Reaching 200**: the confirm that gets a country there writes a row to `channel_milestone` and emails `REMOVAL_EMAIL` once. Then make the channels, add them to `OPEN_CHANNELS` in `src/lib/channels.ts`, deploy, and email the voters: `npm run channels -- --notify <slug> --telegram <url> --whatsapp <url>` (a dry run; `--send` sends, once). `npm run channels` prints the votes.
- **Leaving**: every email has a signed leave link, `/api/channels/leave?token=…`, to a page whose button deletes the address. Mail apps' own one-click Unsubscribe works too.
- Google Analytics gets `channel_signup` (`source`, `country`), `channel_confirm` and `channel_share` (`via`, `country`).

Needs the `channel_signup` and `channel_milestone` tables from `db/schema.sql` in the production database before deploying.

### Monthly hiring report

`npm run monthly-report` (`scripts/monthly-report.mjs`) counts the latest complete month's hiring posts from `data/jobs.json` (and the reader reports from `npm run reports -- --json`) and writes a headline figure and a few facts to `src/lib/monthly-reports.json`. That file is committed: it holds counts and sentences only, so a month's figures don't drift as deleted posts leave the data. The site builds `/stats/YYYY-MM` and its chart (`/stats/YYYY-MM/chart.png`) from it, linked from `/stats` and `/press`.

Once it's committed and deployed:

```bash
npm run newsletter -- --monthly            # dry run of the monthly email
npm run newsletter -- --monthly --send     # sends it to the newsletter's segment, once per month
npm run monthly-report -- --announce       # then commit and deploy: the Worker posts it to Telegram and Bluesky
```

The social post goes out in the 15:00 UTC run, once per channel, and only while the month ended less than 45 days ago.

### Daily videos

`npm run video` makes the vertical videos (1080×1920, about 40 seconds) for TikTok and Instagram: a mascot talks through three remote jobs, or a made-up scam post and its red flags, with captions, and cards showing the pay and the math. Run it without arguments for the list of steps. In short: `new` collects the facts, someone writes `story.json`, `check` looks for mistakes, `record` speaks it, `render` draws it and `post` queues it on both platforms through [Buffer](https://buffer.com), or `fill` queues every approved video as far as Buffer's free plan has room (10 waiting posts per channel). The owner approves the script before it's recorded and the video before it's posted (`approve`), and editing either one cancels the approval.

Only two parts use AI: writing the script, and the voice (Gemini TTS, `gemini_tts.py`). The rest is plain code in `scripts/video/`:

- **`mascot.mjs`**: the steps. `check` fails if a number on screen isn't in the job post, in the quiz scenario, or in a sum listed under `math` that adds up. `record` compares the recording with the script, and does one retake if they differ.
- **`align.py`**: when each word is spoken (local Whisper), so the captions and scenes land on the right words.
- **`story.mjs`** and **`story.html`**: draw the frames in Chrome. Her mouth follows the audio. The format of a story file is described at the top of `story.mjs`.
- **`mascot_cut.py`**: turns new pictures of her into `mascot/*.webp`.
- **`quiz.json`**: the scam scenarios. Each is used once.

Everything it makes goes in `.videos/queue/` (not committed). Posts are labelled as AI-generated on both platforms. It needs Google Chrome, ffmpeg, the fonts (`npm run fonts`), a Gemini key that owns the voice, and, set up once, Whisper:

```bash
mkdir -p ~/.cache/onlyhiring-video && cd ~/.cache/onlyhiring-video
python3 -m venv venv && venv/bin/pip install faster-whisper numpy
```

### Quiet feedback

Few people write feedback, so the site also learns from what they do:

- **Job reports.** Each job page has three one-tap buttons under the apply box: "Already filled", "Not really hiring" and "Looks like a scam". The Worker (`/api/report`, `worker/report.ts`) stores them in the accounts database's `job_report` table: job ID, reason, a salted IP hash and the time, no account. A visitor has one report per job and can send 30 an hour: picking another reason replaces their earlier one, and tapping the marked report again takes it back (`DELETE /api/report`). Both delete the old row, so `npm run reports` stops counting it. `npm run reports` prints the last 30 days, most-reported jobs first (`-- --days 7`, `-- --json`).
- **Board events, in Google Analytics** (`src/components/board/tracking.ts`): `search` (`search_term`, `results`) for each search once typing settles, `board_no_results` (`search_term`, `filters`, `older_matches`, `hidden_scams`) when a search or filter finds nothing, `filter_change` (`filter`, `value`), `filters_clear`, `rss_click`, `older_posts_open`, `new_jobs_toggle`, `job_report` (`reason`, and `replaced` when it replaces an earlier report) and `job_report_undo` (`reason`). The site stores none of these itself. To see the parameters in GA's reports, register them as event-scoped custom dimensions (Admin, Custom definitions); `search_term` is built in.
- **Signed-in activity.** For each signed-in user, one row per UTC day in the accounts database's `user_activity` table: sign-ins (counted by a better-auth hook on every new session, `worker/auth.ts`), visits (a page after 30 minutes away), page views, and active seconds (the tab visible and touched in the last minute). The browser batches the last three in localStorage (`src/lib/activity.ts`) and posts them to `/api/activity` (`worker/activity.ts`) when the tab is hidden, at most once a minute, or every 15 minutes of use. Anonymous visitors send nothing. `npm run activity` prints each user's last sign-in and last visit, and their counts today and over the last 7 and 30 days (`-- --user EMAIL` adds a day-by-day table, `-- --all` includes users not seen in 30 days, `-- --json`).
- **Which channel sent them (UTM tags).** Links the site and its scripts send out carry `utm_source`, `utm_medium` and `utm_campaign` (`withUtm()` in `src/lib/utm.ts`; the values per channel are in `marketing/utm-conventions.md`): the Telegram and Bluesky posts, the weekly and monthly emails, the channel-open email, the share buttons and the RSS items. Canonical URLs and the sitemap stay clean. Google Analytics reads the tags itself. The site also counts them: the first page of a tagged visit posts its tags to `/api/visit` (`src/components/UtmCapture.tsx`, `worker/visit.ts`) once per browser session, and keeps them in the `oh_utm` session cookie so the accounts, newsletter signups and channel votes that follow are credited too. Counts per UTC day and tag set go in `traffic_source`; untagged visits never reach the database. `npm run sources` prints them (`-- --campaigns`, `-- --daily`, `-- --days 7`, `-- --json`), and `npm run activity` shows the 30-day totals above its users.
- **New since your last visit.** The board marks jobs that weren't there at the browser's last visit, and can show them alone. It's kept only in `localStorage` (`src/lib/new-since.ts`): a visit starts after 30 minutes away.

In production the Worker reads these as secrets (see [Hosting on Cloudflare](#hosting-on-cloudflare)), and the build reads `REMOVAL_EMAIL` and the Google pair from `.env.local`.

### Job alerts on Telegram and Bluesky

New jobs go to a Telegram channel and a Bluesky account, posted by the Worker's cron every 30 minutes (`triggers` in `wrangler.jsonc`, `worker/social.ts`). It runs on Cloudflare rather than in the pipeline.

- **What's posted.** Jobs from the board's list (`/api/board`) that are remote and open worldwide, state an amount of pay (not commission only), carry no scam warning (score under 0.4), aren't filled, expired or adult, and were posted in the last 48 hours. Oldest first, at most 5 per channel per run, so a channel never floods. The accounts database's `social_post` table records what each channel posted, so nothing goes out twice. A channel's first run posts only the 3 newest and records the rest as skipped, so it doesn't dump a backlog.
- **Formats**, plain text. Telegram: the title; the pay and "Remote, open worldwide"; the role and subreddit; the job's link (with Telegram's link preview). Bluesky: the title, pay and subreddit on one line, the job's link, then `#remotejobs #hiring` and a hashtag for the role, with link and hashtag facets and a link card. Long titles are cut at a word to keep Bluesky posts under 300 characters.
- **Daily summary.** The run in the 13:00 UTC hour also posts "Today on Only Hiring: N remote jobs open worldwide, M remote jobs in all", up to 3 jobs from the last 24 hours with their pay, and a link to `/remote`. It's recorded as `summary-YYYY-MM-DD`, so it goes out once a day.
- **Failures** are logged and reported to Sentry, and stop only that channel for the run; the job is tried again next run. A Telegram rate limit (429) stops Telegram until the next run.

To turn it on:

1. Telegram: create the channel (e.g. `@onlyhiringjobs`) and a bot with [@BotFather](https://t.me/BotFather), and add the bot to the channel as an administrator that can post messages.
2. Bluesky: create the account, and an app password for it (Settings, Privacy and security, App passwords).
3. Set the secrets. Each channel runs only when both of its secrets are set, and nothing runs without `DATABASE_URL`.

   ```bash
   npx wrangler secret put TELEGRAM_BOT_TOKEN --env=""     # the bot's token, from @BotFather
   npx wrangler secret put TELEGRAM_CHANNEL --env=""       # @onlyhiringjobs, or the channel's numeric ID
   npx wrangler secret put BLUESKY_HANDLE --env=""         # e.g. onlyhiring.bsky.social
   npx wrangler secret put BLUESKY_APP_PASSWORD --env=""   # the app password, never the account's own
   ```

4. Create the table: run the `create table social_post` statement from `db/schema.sql` on the accounts database (Neon's SQL editor, or `psql "$DATABASE_URL"`).
5. Deploy (`npm run deploy`). The first run after that posts the 3 newest jobs to each channel.

To try it locally without posting anything, add `SOCIAL_DRY_RUN="1"` to `.dev.vars` (with `DATABASE_URL`; the channel secrets aren't needed). Each channel's posts are then logged instead of sent, and nothing is recorded. It's off unless set.

```bash
npm run build
npx wrangler dev --test-scheduled
curl "http://localhost:8787/__scheduled?cron=*/30+*+*+*+*"
# The same run at a chosen time (ms since 1970; 13:00 UTC also posts the summary):
curl "http://localhost:8787/cdn-cgi/local/scheduled?cron=*/30+*+*+*+*&time=$(date -d '13:00 UTC' +%s000)"
```

`e2e/social.spec.ts` runs the cron against a fake Telegram and Bluesky (`TELEGRAM_API_BASE` and `BLUESKY_SERVICE` point the Worker at them), with the `e2esocial` jobs in `e2e/fixtures/jobs.json`.

Other scripts: `npm run build`, `npm run lint`, `npm run typecheck`.

### E2E tests

`npm run test:e2e` tests the whole app in a real browser (Playwright): the board, job pages, accounts, the weekly email, country channels, feeds, the API and MCP server, the cron's social posts and more, one `e2e/*.spec.ts` per area. How to write one: [`e2e/README.md`](e2e/README.md). Resend is faked: the Worker's emails are written down for the tests instead of sent, its contacts are kept in a file, and the script talks to a fake server (`RESEND_API_URL`). It needs Docker, and Chromium once (`npx playwright install chromium`). It never touches the real accounts database: `e2e/setup.ts` starts a fresh Postgres with `db/schema.sql` behind Neon's HTTP API in Docker, builds the working tree with made-up jobs (`e2e/fixtures/`) in `.e2e-build/`, and runs the Worker with wrangler on http://localhost:8788. Google is faked: an automated browser can't sign in to a real Google account, so the tests stand in for Google's sign-in page and token endpoint, and check what the site sends them. About a minute; `E2E_KEEP_BUILD=1` reuses the pages built last time.

They run on GitHub Actions for every push to `main` and every pull request (`.github/workflows/e2e.yml`), next to lint and type checks,, and `npm run deploy` runs them first when anything in `src`, `public`, `scripts`, `worker`, `e2e` or the build config changed since they last passed.

`npm run dev` and `npm run build` first run `scripts/fetch-fonts.mjs`, which downloads the Pilcrow Rounded font files from Fontshare into `src/app/fonts/`. That folder is gitignored on purpose; see [License](#license).

### Code map

```
src/
  app/
    page.tsx              home: masthead + job board (server component)
    jobs/[id]/page.tsx    job detail, prerendered for every job
    about/page.tsx        how it works, scam scores, limits, removal requests
    scam-checker/         the free job offer scam checker; [count]/ is a shared result (count of classic signs only)
    robots.ts, sitemap.ts, opengraph-image.tsx, icon.svg
  components/
    account/              sign-in dialog, header link, session sync
    FeedbackNav.tsx       header Feedback link and dialog (posts to /api/feedback, in the Worker)
    newsletter/           the weekly email's signup form, inline box, popup, and /newsletter's status messages
    channels/             the country channels' vote form, leaderboard and share buttons
    scam-checker/         the checker's form, result and share buttons (client-side: pasted text is never sent)
    JobReport.tsx         the job page's one-tap reports (posts to /api/report)
    board/                client-side filters, search, sorting, grouping
    JobItem.tsx           one job in the list
    JobDetail.tsx         the detail view
  lib/
    data.ts               reads the job data from data/*.json (server-only)
    jobs.ts               job type, defensive parsing, expiry and scam rules
    scam-rules.ts         scam bands shared by the board and the checker, and the checker's deterministic rules
    labels.ts             human labels for enum-like columns
    format.ts             pay, date and time formatting
    applied.ts            the "applied" store: localStorage, or the account when signed in
    activity.ts           counts a signed-in user's visits, page views and active time
    utm.ts                withUtm() and the UTM tag rules, shared with the Worker and the Node scripts
    newsletter.ts         the weekly email's paths and shared rules; newsletter-prompt.ts, what the browser remembers
    visit-prompt.ts       one unasked prompt per visit (account nudge, newsletter popup, feedback question)
    google-sign-in.ts     whether Google sign-in is set up, read at build time
    hubs.ts               the homepage's links to the role, remote and subreddit pages
    site.ts               site name, thresholds, removal contact
worker/
  index.ts                the Cloudflare Worker: routes the few requests that aren't static files
  social.ts               the cron: new jobs to Telegram and Bluesky, and a daily summary
  auth.ts                 better-auth config
  db.ts                   the accounts database over Neon's HTTP API
  visit.ts                tagged visits and the signups after them (traffic_source)
  activity.ts, applied.ts, channels.ts, feedback.ts, newsletter.ts, report.ts, mcp.ts, feed.ts
  token.ts                signed links (newsletter and channel confirm and leave links)
mcp-stdio/                the same MCP tools over stdio, reading the public JSON API (see "MCP server")
scripts/
  cloudflare-assets.mjs   after the build: writes out/_headers, trims out/ to fit the free plan
  deploy.mjs              builds and deploys to Cloudflare
  deploy.sh               ships a change: checks, rebase, push, deploy, smoke check, screenshots
  ship-check.mjs          the live smoke check and screenshots after a deploy (deploy.sh)
  reports.mjs             prints the job reports (npm run reports)
  activity.mjs            prints signed-in users' activity (npm run activity)
  sources.mjs             prints visits and signups per UTM source (npm run sources)
  newsletter.mjs          builds and sends the weekly email (npm run newsletter)
  channels.mjs            prints the country channel votes, emails a country's voters (npm run channels)
```

The site is a static export (`output: "export"` in `next.config.ts`): `next build` writes every page to `out/`, and nothing renders per request. A static export ignores `headers()`, `redirects()` and `rewrites()`, so `out/_headers` comes from `scripts/cloudflare-assets.mjs` and `out/_redirects` from `src/app/%5Fredirects`.

### Deploying

`npm run deploy` (`scripts/deploy.mjs`) builds the committed `main` branch plus `data/` in a temporary folder and deploys it to Cloudflare with wrangler. The pipeline runs it after every export, so uncommitted work is never deployed, and anything committed to `main` goes live with the next run. If the app code changed since the [e2e tests](#e2e-tests) last passed, it runs them first and stops if they fail (`--skip-auth-tests` to deploy anyway). It then checks that the live site has the new data and announces new jobs, and sitemap pages it has not announced before (such as a role page that just became indexable), to IndexNow; the first run only records the existing pages (`.wrangler/announced-pages.json`). Wrangler must be signed in (`npx wrangler login`) or `CLOUDFLARE_API_TOKEN` set.

`npm run deploy -- --test --ref <branch>` deploys a branch to a separate Worker, `onlyhiring-test` (`env.test` in `wrangler.jsonc`), at https://onlyhiring-test.hassanaziz0012.workers.dev, with `X-Robots-Tag: noindex`, no crons and no IndexNow. Production isn't touched. The test Worker has its own secrets (`npx wrangler secret put <NAME> --env test`): until they're set, sign-ins and signups there answer with errors. Never give it the production `DATABASE_URL`.

A Git push doesn't deploy: Git has no data.

`scripts/deploy.sh` ships a code change in one command, for agents: rebase onto `origin/main`, typecheck, lint, the whole e2e suite, push to `main`, `scripts/deploy.mjs` on that commit, then a live smoke check and desktop and mobile screenshots of `/` and the pages the change touched (`scripts/ship-check.mjs`), in `ship-screenshots/<short sha>/`. It prints about five lines and logs the rest to `ship-screenshots/last-deploy.log`. Every step can be skipped or adjusted (`--test`, `--commit MSG`, `--skip-e2e`, `--no-deploy`, `--pages /a,/b`, `--screenshots-only`, …): `scripts/deploy.sh --help`. Each deploy writes `/deploy.json` (the commit and data it serves), so the live check sees code-only changes too.

### Hosting on Cloudflare

Everything is a static file except what's listed in `run_worker_first` in `wrangler.jsonc`. Cloudflare serves static files without running the Worker, so they cost nothing, use no CPU and count toward no request limit.

| Path | Served by | CPU per request |
| --- | --- | --- |
| Pages, Open Graph images, `/feed.xml` without filters, `/api/jobs`, `/api/board`, sitemap, `llms.txt`, 404s | static files | none |
| `/api/jobs/<id>` | Worker, from one of 64 shard files | about 1 ms |
| `/feed.xml?…` with filters, `/mcp` | Worker, from the static JSON | 4–7 ms; 15–25 ms on a cold instance |
| `/api/auth/get-session`, `/api/applied` | Worker, Neon over HTTP | 2–4 ms; 15–30 ms on a cold instance |
| `/api/subscribe`, `/api/subscribe/confirm` | Worker, Resend's API | a few ms of CPU; the wait for Resend isn't CPU time |
| `/api/report`, `/api/feedback`, `/api/visit`, `/api/activity`, `/api/channels/*` | Worker, Neon over HTTP (Resend too, for feedback and votes) | not measured |
| `/_agents/home` (the homepage, for agents that ask for Markdown) | Worker, from static files | not measured |
| Email sign-up, sign-in, account deletion | Worker | 100–280 ms (scrypt password hashing) |

The free plan's limits that matter, and how the site stays inside them:

- **100,000 Worker requests a day.** Only the rows above that run the Worker count. Browsers only fetch the session if they were signed in.
- **10 ms of CPU per request.** Cloudflare lets occasional requests run over. The password routes always do, by design of the hash; if they start failing with error 1102, the Workers Paid plan ($5/month) raises the limit to 30 s.
- **20,000 files per deploy.** Each job costs two files (its page and its Open Graph image): job links are plain `<a>` links, so `scripts/cloudflare-assets.mjs` deletes the job pages' client-navigation files, and `/api/jobs/<id>` comes from 64 shard files. About 3,000 files in November 2026, plus about 70 a day. The script warns at 17,000 and fails above 20,000. Before that, stop building Open Graph images for jobs older than the list window, or drop old jobs.

The Worker runs in AWS us-east-1 (`placement` in `wrangler.jsonc`), next to the Neon database, since a sign-in makes several queries in a row.

**Secrets**, set once with `npx wrangler secret put <NAME> --env=""` (`--env=""` means production; or `wrangler secret bulk`): `DATABASE_URL`, `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `REMOVAL_EMAIL`, `RESEND_API_KEY`, `RESEND_NEWSLETTER_SEGMENT_ID`, `NEWSLETTER_SECRET`, and optionally `NEWSLETTER_FROM` and `SENTRY_DSN`. The build-time settings are in `.env.local`: `REMOVAL_EMAIL`, the Google pair, and `NEXT_PUBLIC_CF_ANALYTICS_TOKEN` for Cloudflare Web Analytics, `NEXT_PUBLIC_GA_ID` for Google Analytics, and `NEXT_PUBLIC_SENTRY_DSN` for browser error reports.

**Markdown for agents.** `/index.md` is the homepage as Markdown. Agents that prefer Markdown get it at `/` too: a URL rewrite rule on the hassandev.me zone (Rules → Transform Rules) rewrites `/` to `/_agents/home` when `any(lower(http.request.headers["accept"][*])[*] contains "text/markdown")`, and the Worker there parses the Accept header properly (`worker/markdown.ts`). A response header rule sets `Vary: Accept` on `/`. Browsers never send text/markdown, so they get the static homepage without running the Worker. Requests that match no file run the Worker (`not_found_handling` is `"none"`), which answers with the 404 page, or a Markdown 404 when the client prefers Markdown. So 404s, including bots probing for paths like `/wp-admin`, count toward the daily Worker requests, at under 1 ms of CPU each.

**Error reporting.** Errors go to Sentry when its DSN is set: `npx wrangler secret put SENTRY_DSN --env=""` for the Worker, and `NEXT_PUBLIC_SENTRY_DSN` in `.env.local` for the browser (read at build time). The Worker sends thrown errors and 5xx responses with one background request, and runs no extra code on requests that succeed (`worker/sentry.ts`). A request killed for running past the CPU limit (error 1102) can't report itself, so the browser reports this site's `/api/` and `/mcp` responses that come back 5xx (`src/components/ErrorReporting.tsx`). Sentry's loader script downloads the SDK only when there is something to report. Workers Logs (dashboard → Workers → onlyhiring → Logs) also list those requests, with outcome `exceededCpu`.

## Design direction

**One motif: the square bracket.** People on hiring subreddits mark a real job by starting the title with `[Hiring]`. That bracket is the site's only shape, and it appears in four places:

- The name, `only [hiring]`.
- The headline, which gets "tagged" by two large brackets when the page loads. This is the only animation on the page that runs without a click.
- The age of every job, shown in a bracket tag in the left gutter, like `[3h]`.
- Selected filters, which get bracketed like a post title.

**Colour.** One pair, each colour with one meaning. Mint is what we kept (the masthead, selected filters, the apply panel). Pink is what we flagged: scam warnings, the hidden-scams note, and the footer, which reminds you to check posts before you apply. Deep green is used only for actions. Everything else is near-white ground and near-black ink, with surfaces separated by tone instead of lines or shadows. Dark mode uses the same roles in a deep green-black, and follows `prefers-color-scheme`.

**Type.** One family, [Pilcrow Rounded](https://www.fontshare.com/fonts/pilcrow-rounded) by the Indian Type Foundry, self-hosted. It is set bold, tight and lowercase for display, with regular weight for reading. There are five sizes and no more: small, body, lead, head and display.

**Layout.** The list reads like a menu: day headings with counts, job titles on the left and pay right-aligned on the same line, like prices. There are no cards, borders or shadows. On desktop, filters sit in a sticky rail. On phones, they open in a bottom sheet from a sticky search bar.

**Motion.** It answers what the visitor does: toggles, the filter sheet, bracket marks on selection. All of it respects `prefers-reduced-motion`.

The art direction was chosen with the `frontend-design` and `taste-skill` design skills. Keep new work inside these rules. Don't add a second shape, a third colour, a second typeface or decorative motion.

## Known limitations

- **Deleted posts linger until the next pipeline run.** Each run re-checks the jobs from the last 14 days and removes any whose Reddit post was deleted or removed. Older jobs aren't re-checked, so their links can go dead.
- **Pay is not converted.** Amounts stay in the post's currency. Sorting by pay groups jobs by pay type and currency instead of comparing across them.
- **Grades can be wrong.** Summaries, fields and scam scores come from a language model. The site says so and asks visitors to verify posts on Reddit.

## Legal

This project is not affiliated with, endorsed by or sponsored by Reddit, Inc. Reddit is a trademark of Reddit, Inc. Only the opening lines of each Reddit post are stored and shown; every listing links to its original post. Removal requests go to the contact shown in the site footer.

## License

The code is released under the [MIT License](LICENSE).

The typeface, Pilcrow Rounded, is not covered by MIT. It belongs to the Indian Type Foundry and is licensed under the ITF Free Font License, which allows self-hosting on your own site but not redistributing the font files. That's why the files aren't in this repo: the build fetches your own copy from [Fontshare](https://www.fontshare.com/fonts/pilcrow-rounded), and that copy is subject to the same license.
