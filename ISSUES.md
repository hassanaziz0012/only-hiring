# Code audit: issues

**Status: all fixed** in the pull request that adds this file, except #38, where the owner chose to leave the history as it is. File and line references are from before the fixes.

Audited at commit `bd62a37` (December 2026), ranked by severity and by impact versus effort.

**Counts:** 3 high, 14 medium, 21 low.

**How findings were checked.** "Browser" means reproduced in headless Chromium on a static export with made-up jobs. "Run" means the real source was executed in a scratch script. "Read" means traced in the code only. The full e2e suite, the live site, the real job data (`data/`) and the pipeline were not available, so anything that depends on them is marked.

**Business logic** says whether a fix changes what visitors or the owner experience. Where it says yes, ask the owner first.

---

## High

### #1 A "test" deploy replaces the live site and hides it from Google
- **Location:** `scripts/deploy.mjs:216-219`, `wrangler.jsonc` (`name`, `routes`, `triggers`), `scripts/deploy.sh:36`, `AGENTS.md`
- **Severity:** high
- **Plain English:** Trying out unfinished work with the "test deploy" option puts it on the real website for everyone, and tells search engines to drop the site, until the next normal deploy.
- **Details:** `--test` runs `wrangler deploy --var NOINDEX:1` with the same Worker name, custom-domain route, crons and secrets as production. `NOINDEX=1` also writes `X-Robots-Tag: noindex` for every static file. The smoke check looks only at workers.dev, so it reports success. `README.md:264` admits "once it is [on the custom domain], a test deploy replaces production", but `deploy.sh --help` and `AGENTS.md` present it as a separate address. Read; whether the custom domain is attached right now was not checked, but `routes` attaches it on deploy.
- **Suggested fix:** Add an `env.test` to `wrangler.jsonc` with its own name, no custom-domain route, no crons and its own rate-limit namespaces, and deploy tests with `--env test`. Named environments don't inherit vars, rate limits or secrets, so set those too, and keep test accounts away from the production database. Until then, make `--test` refuse to run. Update the README and help text.
- **Business logic:** No for visitors. The test address would change.

### #2 One failed request signs people out on screen, and they stay that way
- **Location:** `src/components/account/AccountLayer.tsx:30-35, 47-53`, `src/lib/session.ts` (`publishSession`)
- **Severity:** high
- **Plain English:** If the server hiccups once, or the connection drops while a page loads, a signed-in person appears signed out and their "applied" ticks vanish until they sign in again.
- **Details:** `SessionFetcher` passes on `data` and `isPending` but drops `error`. On a 5xx or network error during the first load, better-auth gives `data: null, isPending: false`, which `publishSession` takes as "signed out": it deletes the `only-hiring:signed-in` hint, and `disconnectAccount()` clears the cached marks. Later pages never ask for the session, although the cookie is still valid. The server marks are safe. Browser: get-session answering 503 removed the hint. The repo itself documents occasional 503s from the Worker's CPU limit.
- **Suggested fix:** Pass `error` through. Clear the hint and disconnect only when there was no error, or it was a 401. Otherwise keep the hint and cached marks. Add an e2e test with a 503.
- **Business logic:** No, it restores the intended behaviour.

### #3 The privacy page leaves out data the site collects and shares
- **Location:** `src/app/privacy/page.tsx`; collected in `worker/report.ts`, `src/components/board/tracking.ts`, `src/components/ErrorReporting.tsx`, `worker/sentry.ts`, `src/components/LaunchBadges.tsx`
- **Severity:** high
- **Plain English:** The privacy page doesn't tell visitors about several things the site records or shares, which is a trust and legal risk.
- **Details:** Read. Not mentioned:
  - Job reports are stored with a salted IP hash (`job_report`), with no expiry.
  - Search terms and chosen filters go to Google Analytics (`search`, `filter_change`, `board_no_results`), along with other events. The page mentions only page views and outbound links.
  - Sentry gets browser and Worker errors when its DSNs are set. Whether production sets them was not checked.
  - Badge images on the homepage and `/press` load from nine outside sites, which then see visitors' IP addresses.
- **Suggested fix:** Add a "Job reports" section, describe the analytics events, list Sentry if used, and mention the badge hosts or serve the badges locally (check each directory's rules first). Bump `UPDATED` and `UPDATED_ISO`.
- **Business logic:** Yes. The owner should approve the wording and the badge choice.

---

## Medium

### #4 Rotating a tablet with the filters open freezes the page
- **Location:** `src/components/board/JobBoard.tsx:431-433`
- **Severity:** medium
- **Plain English:** If someone opens the filters on a tablet and turns it sideways, the filters disappear and nothing on the page can be tapped.
- **Details:** The modal `<dialog>` has `lg:hidden`, so at 64rem it is `display: none` but still open, and the rest of the page stays inert. Browser: at 1024px the dialog was open and hidden, and clicks timed out.
- **Suggested fix:** Close it when `matchMedia("(min-width: 64rem)")` starts matching, as `src/components/MobileMenu.tsx:33` does for the menu.
- **Business logic:** No.

### #5 The scam checker can be fooled by an unrelated "no" or "not"
- **Location:** `src/lib/scam-rules.ts` (`negated`)
- **Severity:** medium
- **Plain English:** The scam checker can tell someone a scam message looks fine just because the scammer wrote "not a scam" or "no experience needed" first.
- **Details:** `negated()` drops a match if any negation appears in the 40 characters before it in the same sentence. Run:
  - "Not a scam, send us your passport copy." scores 0, no signs.
  - "No experience needed, just pay a small registration fee to start." scores 0.30 and misses the fee. With a full stop instead of the comma it scores 0.72.
- **Suggested fix:** Also end the lookback at `,`, `;`, `:`, "but" and "just", or require the negation within a few words of the match. Keep real negations working ("we never ask for a fee"). Add both strings as tests.
- **Business logic:** Yes, some offers will score higher.

### #6 The scam checker misses common scam wording
- **Location:** `src/lib/scam-rules.ts` (signs `tooGood`, `taskScam`)
- **Severity:** medium
- **Plain English:** Typical scam lines such as "like YouTube videos and get $5 each" get no warning at all.
- **Details:** Run. "Like youtube videos and get $5 each" scores 0, because `\b(?:…|\$|per)\b` can't match a `$` that follows a space. "$500 daily" misses `tooGood`, because the pattern needs "per", "a", "/", "each" or "every" before "daily".
- **Suggested fix:** Move `\$` outside the `\b…\b` group. Allow "daily" without "per". Add tests.
- **Business logic:** Yes, some offers will score higher.

### #7 Announcing a new country channel can email people twice
- **Location:** `scripts/channels.mjs:145-161`
- **Severity:** medium
- **Plain English:** If sending the "your channel is open" email fails halfway, running it again emails the first people a second time, though the email promises it's the only one.
- **Details:** Read. `notified_at` is written once, after every batch of 100 succeeds. A 429, 5xx, crash or failed final query leaves nothing recorded, so a rerun starts from the first voter. There is no retry, unlike `scripts/newsletter.mjs`. A country opens at 200 votes, so two or more batches is the normal case.
- **Suggested fix:** Add `notified_at` to `channel_signup`, set it after each batch, and select only rows where it is null. A stable Resend idempotency key per batch would cover a crash between sending and saving. Retry 429s.
- **Business logic:** No.

### #8 The site's own code can roll back after a deploy
- **Location:** `scripts/deploy.mjs:38`, `scripts/deploy.sh:264-266`
- **Severity:** medium (**impact unconfirmed**, depends on the pipeline)
- **Plain English:** A change shipped from a side branch may be undone by the next automatic update.
- **Details:** `deploy.sh` pushes `HEAD:main`, which moves `origin/main` but not local `main`. `npm run deploy`, which the pipeline runs, builds local `main`. If it runs in the same clone without pulling first, the older code goes live. The Git behaviour was confirmed in a scratch repo. The pipeline isn't in this repo.
- **Suggested fix:** Check the pipeline first. Safest: have `deploy.mjs` fetch and build `origin/main` by default, or refuse when local `main` is behind.
- **Business logic:** No.

### #9 Links in the vote email may be triggered by mail scanners
- **Location:** `worker/channels.ts` (`confirm`, `leave`, `sendConfirmation`), `worker/newsletter.ts` (`confirm`)
- **Severity:** medium (code confirmed, **real-world effect unconfirmed**)
- **Plain English:** Some mail systems open every link to check it for viruses, which could confirm a vote nobody made or delete a real one.
- **Details:** Read. Both confirm links and the channel leave link act on a plain GET. The vote email holds confirm and leave links together, so a scanner that follows all of them can confirm and then remove the vote. It also weakens the claim that "every row is a real inbox".
- **Suggested fix:** Have the links open a small page whose button POSTs the token. Support one-click unsubscribe through `List-Unsubscribe-Post` on a POST route.
- **Business logic:** Yes, it adds one click.

### #10 Clicking the logo doesn't clear the filters
- **Location:** `src/components/board/hooks.ts:10-35`; links in `SiteHeader.tsx`, `MobileMenu.tsx`, `SiteFooter.tsx`
- **Severity:** medium
- **Plain English:** On a filtered job list, clicking the logo looks like it does nothing, and then the list suddenly changes up to a minute later.
- **Details:** Next's router changes the URL without firing `popstate`, so `useUrlFilters` doesn't notice until the minute clock re-renders the board. Browser: `/?role=…` to `/` kept the filtered list for about 65 s. The comment on `showFilteredBoard` already describes this for another link.
- **Suggested fix:** Read the query with `useSearchParams()` (check the Suspense rule for static exports in `node_modules/next/dist/docs/`), or have these links call `showFilteredBoard({})` when already on `/`.
- **Business logic:** No.

### #11 Sign-in gets stuck when the connection drops
- **Location:** `src/components/account/AccountDialog.tsx` (`submit`, `signOut`, `confirmDelete`, `deleteAccount`, `GoogleButton.start`)
- **Severity:** medium
- **Plain English:** If the internet cuts out while signing in, the button says "One moment…" forever with no error.
- **Details:** The auth calls reject on a network failure and nothing catches it, so `pending` never resets. Browser for sign-in; the other four share the pattern by reading.
- **Suggested fix:** Wrap each in `try/catch/finally` and show a "check your connection" message.
- **Business logic:** No.

### #12 Selecting text in a pop-up can close it and lose what was typed
- **Location:** backdrop `onClick` in `FeedbackNav.tsx:121`, `AccountDialog.tsx`, `NewsletterPrompt.tsx`, `JobBoard.tsx:435`, `MobileMenu.tsx`
- **Severity:** medium
- **Plain English:** Dragging the mouse to select text and letting go just outside the box closes it and throws away the message.
- **Details:** Pressing inside and releasing on the backdrop fires `click` on the `<dialog>`. Browser for feedback. In the newsletter popup it would also count as a dismissal (read).
- **Suggested fix:** One shared helper that closes only if `pointerdown` also started on the backdrop. It replaces five copies.
- **Business logic:** No.

### #13 AI assistants are given jobs that are already filled
- **Location:** `src/lib/mcp.ts:89, 173`, `src/lib/api.ts` (`expired`)
- **Severity:** medium
- **Plain English:** People searching through an AI assistant can be sent to jobs already taken, with a wrong explanation.
- **Details:** `searchJobs` never checks `expired`, which is also true for filled posts. `renderJob` then says "Posted more than 14 days ago" about a post one day old. Run with a "Position Filled" flair.
- **Suggested fix:** Add a `filled` field to `ApiJob`, leave filled jobs out of `searchJobs`, word the two cases separately, and correct the comment on `expired`.
- **Business logic:** Yes, search results for assistants change.

### #14 New jobs are never announced to search engines after a failed attempt
- **Location:** `scripts/deploy.mjs:155-175, 232-236`
- **Severity:** medium
- **Plain English:** If the notice to Bing and others fails once, those new jobs are never announced.
- **Details:** Read. `announce()` swallows errors, then `last_sync.json` is renamed to `.sent.json` anyway, and job URLs come only from that file. The sitemap fetch also ignores `res.ok`, so an error page can record an empty page list as announced.
- **Suggested fix:** Return success from `announce()` and rename only then. Throw if the sitemap answer isn't OK.
- **Business logic:** No.

### #15 A forgotten file passes the tests but isn't shipped
- **Location:** `scripts/deploy.sh:182, 275`, `e2e/setup.ts` (`stage`)
- **Severity:** medium
- **Plain English:** If someone forgets to add a new file, all checks pass and then the real deploy breaks or goes out without it.
- **Details:** Read. The clean-tree checks use `--untracked-files=no`, and e2e copies untracked files into its build, but the deploy uses `git archive`. The commit is already on `main` by then and may be marked as tested.
- **Suggested fix:** Fail preflight when there are untracked, non-ignored files, unless `--commit` or `--allow-dirty` is given.
- **Business logic:** No.

### #16 One bad job can block all social posts for up to two days
- **Location:** `worker/social.ts` (`runChannel`, `publish`)
- **Severity:** medium
- **Plain English:** If Telegram or Bluesky rejects one job post, that channel gets no jobs, daily summary or monthly report until that job is two days old.
- **Details:** Read. Jobs go oldest first. Any error throws out of `runChannel`, the claim row is deleted, and the next run starts with the same job. The summary and report come after the jobs, so they're skipped too. Related: an unreadable answer to a post that did go through (`res.json()` failing on a 200) also deletes the row, so it is posted again. It needs a consistently rejected post, which wasn't observed.
- **Suggested fix:** Catch per job and carry on, stopping only on rate limits or auth failures. Record repeated failures and skip after a few. Treat an unclear success as posted.
- **Business logic:** No.

### #17 The automatic checks on GitHub skip lint and type checks
- **Location:** `.github/workflows/auth-tests.yml`
- **Severity:** medium
- **Plain English:** Pull requests can show a green tick while containing mistakes the project's own tools would catch.
- **Details:** Read. The workflow runs only the e2e suite. `npm run lint` and `npm run typecheck` run only in `scripts/deploy.sh`. Both pass today, with one lint warning (`scripts/video/story.mjs:76`).
- **Suggested fix:** Add a job with `npm ci`, `npx next typegen`, `npm run typecheck` and `npm run lint`. Add `permissions: contents: read` at the top.
- **Business logic:** No.

---

## Low

### #18 The feedback question pops up right after someone sent feedback
- **Location:** `src/components/FeedbackNav.tsx:76-106`
- **Severity:** low
- **Plain English:** Someone who just sent feedback can be asked for feedback seconds later.
- **Details:** The cooldown is read once at mount and never again in the interval. Browser.
- **Suggested fix:** Check `PROMPTED_KEY` again just before opening.
- **Business logic:** No.

### #19 The Philippines page can miss some jobs
- **Location:** `src/lib/categories.ts` (`regionIncludes`), `src/lib/countries.ts:119`
- **Severity:** low
- **Plain English:** Jobs marked "Manila, Philippines" don't appear on the Philippines page.
- **Details:** The place's name is "the Philippines", so the word search needs the "the". Run: "Manila, Philippines" and "Philippines only" are false, while "Lahore, Pakistan" is true for Pakistan. Whether real data has such values wasn't checked.
- **Suggested fix:** Strip a leading "the " before `wordIn`.
- **Business logic:** No.

### #20 The feed and Markdown homepage can list old jobs as open
- **Location:** `src/lib/feed.ts:39`, `src/app/index.md/route.ts` (`listed`)
- **Severity:** low
- **Plain English:** Feed readers can show jobs up to 30 days old, though the site treats anything over 14 days as expired.
- **Details:** Both use `isIndexable` (30 days), while their comments say expired posts are left out. Run for the feed with a 25-day-old post. It shows mostly in narrow filtered feeds, since lists stop at 50.
- **Suggested fix:** Also require `!isExpired(job, at)`. Leave the sitemap and `/all-jobs` at 30 days.
- **Business logic:** Yes, older items drop out of feeds.

### #21 Odd web addresses and cookies cause server errors
- **Location:** `worker/index.ts:39-44, 61`, `worker/report.ts:44`, `src/lib/mcp-tools.ts` (`get_job`), `src/lib/utm.ts` (`parseUtmCookie`)
- **Severity:** low
- **Plain English:** Nonsense requests, mostly from bots, cause errors and false alarms instead of a simple "not found".
- **Details:** `/api/jobs/constructor` finds `Object` on the shard and `Response.json` throws. A malformed `%` makes `decodeURIComponent` throw. `/api/jobs/__proto__` returns 200 with `{}`. A report for job "constructor" passes the "on the board" check and is stored. A cookie `oh_utm=%` throws from `recordSignup`, which says it never throws, after the email was already sent. The pieces were run in Node, not against a live Worker.
- **Suggested fix:** Use `Object.hasOwn(shard, id)` in all three lookups, and catch both decode errors.
- **Business logic:** No.

### #22 The headline says "Loading jobs…" after loading has failed
- **Location:** `src/components/board/JobBoard.tsx:298`
- **Severity:** low
- **Plain English:** When the job list can't load, a filtered page says it's still loading, forever.
- **Details:** `count` stays null and the headline doesn't look at `failed`. Browser.
- **Suggested fix:** Show a failure headline when `failed` is set.
- **Business logic:** No.

### #23 A chosen filter with no current jobs can't be switched off by itself
- **Location:** `src/components/board/filters.ts:264-268`
- **Severity:** low
- **Plain English:** An old bookmarked filter can show no jobs and no button to remove just that filter.
- **Details:** `keys` lacks selected languages or regions that no current job has, so `|| f[facet].includes(v)` can't bring them back. "Clear filters" still works. Read.
- **Suggested fix:** Add the selected values to `keys`, without duplicates.
- **Business logic:** No.

### #24 Shared links to the "all jobs" pages have no picture
- **Location:** `src/app/all-jobs/[[...page]]/page.tsx` (`openGraph`)
- **Severity:** low
- **Plain English:** Links to these pages look plain when shared.
- **Details:** The page's own `openGraph` replaces the inherited one and has no image. Confirmed in built HTML.
- **Suggested fix:** Add `images: ["/opengraph-image"]`.
- **Business logic:** No.

### #25 A stray invisible character could break the whole job feed
- **Location:** `src/lib/feed.ts:17-18`
- **Severity:** low
- **Plain English:** One odd character in a job title could stop the feed working in strict readers.
- **Details:** `escape()` keeps control characters that XML 1.0 forbids. Run with `\x0B`. Whether the pipeline ever emits them is unknown.
- **Suggested fix:** Strip `\x00-\x08\x0B\x0C\x0E-\x1F` in `escape`.
- **Business logic:** No.

### #26 Reddit text reaches AI assistants unescaped
- **Location:** `src/lib/mcp.ts:136-141, 160-185`
- **Severity:** low
- **Plain English:** A dishonest poster could write a post that looks like the site's own "scam check" to an AI assistant.
- **Details:** Title, summary, skills and excerpt go into Markdown as is, so a post can add its own headings. `/index.md` escapes them with `markdownText`. The real warning still comes first. Read.
- **Suggested fix:** Escape the fields, and quote the excerpt labelled as the poster's words.
- **Business logic:** No.

### #27 Starting a cloud session changes the dependency lockfile
- **Location:** `.claude/hooks/session-start.sh`
- **Severity:** low
- **Plain English:** Every cloud coding session starts with an accidental change that can get committed.
- **Details:** The hook runs `npm install`, which rewrote `package-lock.json` in this session (27 lines added, 114 removed). `deploy.sh --commit` uses `git add -A` and would commit it; without it, preflight refuses the tree.
- **Suggested fix:** Use `npm ci`.
- **Business logic:** No.

### #28 Some packages have known security flaws
- **Location:** `package.json`, `package-lock.json`
- **Severity:** low
- **Plain English:** A few building blocks need routine updates; none looks exploitable on the live site.
- **Details:** `npm audit`: 13 advisories (1 critical, 4 high, 8 moderate). `better-auth` 1.7.7 is the only one the live Worker uses, and its advisory concerns phone sign-in, which isn't enabled. `cross-spawn` (critical, Windows only) and `ws` come from development tools.
- **Suggested fix:** Run `npm audit fix`, bump `better-auth` to 1.7.32 or later, compare its tables with `db/schema.sql` (schema validation is off), then run e2e.
- **Business logic:** No.

### #29 Withheld from this public copy
- **Severity:** low
- **Details:** The owner has the full text. Ask them before working on it.

### #30 Video tools can report success after a crash
- **Location:** `scripts/video/mascot.mjs:42`, `scripts/video/story.mjs:91`
- **Severity:** low
- **Plain English:** If video or voice making is killed partway, an old file can pass as the new one.
- **Details:** Both check only for a truthy exit code. A killed process gives `null`, as does a missing command in `mascot.mjs`. The check was confirmed; the result was read.
- **Suggested fix:** Require `status === 0` and handle `error`.
- **Business logic:** No.

### #31 Small faults in the deploy script and its checks
- **Location:** `scripts/deploy.sh:209-214`, `scripts/ship-check.mjs:65, 88, 150-156`
- **Severity:** low
- **Plain English:** The deploy tool sometimes reports a problem that isn't there, or misses one that is.
- **Details:**
  - `--allow-dirty` with changed files fails with a false "conflicts" message, because `git rebase` refuses a dirty tree.
  - Deleting a page makes a good deploy report "FAILED at smoke", because deleted files are visited.
  - `--screenshots-only` reports success even if `/api/jobs` is broken.
- **Suggested fix:** Use `git rebase --autostash`, `git diff --diff-filter=d`, and fail when `list?.jobs` isn't an array.
- **Business logic:** No.

### #32 Local development can't reach some server features
- **Location:** `next.config.ts` (`WORKER_ROUTES`)
- **Severity:** low
- **Plain English:** Developers can't try job reports or visit counting with the normal dev command.
- **Details:** `/api/activity`, `/api/visit`, `/api/report` and `/api/jobs/*` are in `wrangler.jsonc`'s `run_worker_first` but not here. The README says `/api/jobs/<id>` works in dev. Read.
- **Suggested fix:** Add the four, and a small test that compares the two lists.
- **Business logic:** No.

### #33 Tests that can't catch the bug they describe
- **Location:** `e2e/utm.spec.ts` ("an untagged visit counts nothing…"), `e2e/scam-checker.spec.ts:61`, `e2e/newsletter.spec.ts` ("stays away once dismissed")
- **Severity:** low
- **Plain English:** A few safety checks would stay green even if the feature broke.
- **Details:** The UTM test allows a rise of 1, exactly what the bug would cause. The scam-checker line looks for `%5F`, which `encodeURIComponent` never produces. The newsletter test says "within 7 days" but moves the clock only seconds. Read.
- **Suggested fix:** Check for unexpected source rows, delete the dead line, and jump to day 6 (hidden) and day 8 (shown).
- **Business logic:** No.

### #34 README and comments that are wrong or out of date
- **Location:** `README.md`, `db/schema.sql:3`, `scripts/deploy.mjs:15`, `marketing/utm-conventions.md:90`, `.gitignore`
- **Severity:** low
- **Plain English:** People and AI agents following the instructions will be misled in a few places.
- **Details:**
  - `README.md:51` says the newsletter popup waits for "75% of the home board" and "14 days". The code uses 15 jobs and 7 days.
  - `README.md:57` says Node 20+. Wrangler needs 22.12 or later, and scripts that import `.ts` files need about 22.18.
  - `README.md:197` and `deploy.mjs:15` describe the e2e suite as sign-in tests. It covers the whole app.
  - The Worker table under "Hosting on Cloudflare" omits `/api/visit`, `/api/activity`, `/api/report`, `/api/feedback` and `/api/channels/*`.
  - `README.md:99` cites a "growth plan, section 9" that isn't in the repo.
  - `db/schema.sql:3` cites `src/lib/auth.ts`, now `worker/auth.ts`.
  - `utm-conventions.md:90` cites a file that isn't published, and `.gitignore` cites `scripts/video/make.mjs`, now `mascot.mjs`.
- **Suggested fix:** Correct each, and add `"engines"` to `package.json`.
- **Business logic:** No.

### #35 Leftover agent files to remove, and rules to automate
- **Location:** `e2e-orch/` (34 files), `e2e_tests.md`, `AGENTS.md`
- **Severity:** low
- **Plain English:** Old instructions for AI helpers are still in the project, costing time and confusing new sessions.
- **Details:** `e2e_tests.md` is a finished plan, and `e2e-orch/` holds its prompts. Only `e2e_tests.md` refers to that folder, and its scripts need a private skill. `AGENTS.md` is short and matches the scripts, apart from the test-deploy pointer (#1).
- **Suggested fix:**
  - **Delete:** both. Move the few lasting test rules to a short `e2e/README.md`.
  - **Cut from `AGENTS.md`:** the sentence describing the script's output ("It prints about five lines…"), since the script explains itself.
  - **Automate:** "no fixed sleeps" and "no CSS class selectors" with `eslint-plugin-playwright`; "only one Playwright run at a time" with a lock in `e2e/setup.ts`; route lists with the test in #32; README numbers with a test against the constants.
- **Business logic:** No.

### #36 Unused and repeated code
- **Location:** see details
- **Severity:** low
- **Plain English:** Leftover and copied code makes changes slower and easier to get wrong.
- **Details:**
  - **Unused:** `resultSummary` (`src/components/board/filters.ts:333`), `orderedKeys` (`src/lib/labels.ts:88`), `signById` (`src/lib/scam-rules.ts:323`), `GROUP_LABELS` (`src/lib/subreddits.ts:146`), `withoutUtm` (`src/lib/utm.ts:68`), `JobItem`'s `headingLevel` (always 3), `NewSince.since`.
  - **Repeated:** `pct` in five files; `ROLE_LABELS` in three scripts (in step today, apart from a deliberate missing "Other"); `databaseUrl()` in four scripts; the security headers in `worker/index.ts` and `scripts/cloudflare-assets.mjs`; e2e helpers for the header button, dialog and sign-up in four specs.
- **Suggested fix:** Delete the unused code, share the rest, and consider `knip` in CI. Keep `pct`'s rounding, because the version in `src/lib/stats.ts` shows "<1%".
- **Business logic:** No.

### #37 Activity report can print "1h 60m"
- **Location:** `scripts/activity.mjs` (`duration`)
- **Severity:** low
- **Plain English:** A time in the owner's usage report sometimes looks wrong.
- **Details:** Minutes are rounded after the hours are split off, so 7199 seconds prints "1h 60m". Run.
- **Suggested fix:** Round to whole minutes first, then split.
- **Business logic:** No.

### #38 Withheld from this public copy
- **Severity:** low
- **Details:** The owner has the full text. Ask them before working on it.

---

## Not covered

- **The live site and its settings:** Cloudflare rules, which secrets are set, the real database, Resend, Telegram and Bluesky.
- **The pipeline and real job data:** neither is in the repo. #8, #19 and #25 depend on them.
- **The e2e suite was not run.** Lint and type checks were, and pass.
- **Git history before the partial clone** (67 commits were available), so older secrets can't be ruled out.
- **Skimmed only:** the long text of the guide and press pages, the content tables in `src/lib/categories.ts`, `countries.ts` and `subreddits.ts`, the layout of the generated share images, `wrapped-2026.json` and `monthly-reports.json`.
- **Not built or run:** `mcp-stdio/`, and the newsletter, video, wrapped and report scripts, which were read only.
- **Not measured:** page speed, Worker CPU time and a full accessibility check.
