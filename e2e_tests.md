# End-to-end tests to write

Ten new Playwright tests for the core of the app: finding a job, trusting it, applying and keeping an account. DeepSeek writes and checks them. Claude orchestrates.

**Status:** in progress. Step A, step B and tests 1 to 3 are done and committed on the branch `e2e-core-journeys` (pushed, no pull request yet). Next: test 4. Written 19 December 2026 against commit `a0b1af3`.

## Handoff (22 December 2026)

**Done, on `e2e-core-journeys`:**

| Commit | What |
|---|---|
| `d364434` | Step B. Workflow renamed "E2E tests" and runs on every PR and push to `main`; `deploy.mjs` fingerprints all of `src`, `public`, `scripts` and the rest; README updated. |
| `38ea025` | Step A. `e2e/sample-jobs.ts` exports `SAMPLE_JOBS`; `setup.ts` adds them dated relative to now; `REMOVAL_EMAIL=owner@example.com`; `feedback.spec.ts` and `newsletter.spec.ts` check specific jobs instead of totals. |
| `a588ada` | Test 1, `e2e/board.spec.ts`. Needed one fix round: the fresh-browser check passed before the list loaded. Added the `safeWebHybrid` sample job so work mode is proven on its own. |
| `d7d6df2` | Test 2, `e2e/job-page.spec.ts`. Passed first round. |
| `fa9668f` | Test 3, `e2e/scam-protection.spec.ts`. Passed first round; Claude removed one marketing-copy assertion. |

Full suite last passed on a fresh build at test 1 (62 tests). Tests 2 and 3 were checked with their related specs only, so run the full suite once before test 4.

**Decisions:** Hassan chose not to make GitHub block merges to `main` until the tests pass. Nothing else is waiting on him.

**Environment notes:**
- Playwright's Chromium for this version (`chromium_headless_shell-1255`) had to be installed with `npx playwright install chromium`. It is installed now.
- `e2e-orch/` (untracked, don't commit) holds the driver scripts. `e2e-orch/loop.sh N` runs the writer then a fresh verifier for test N and prints only both summaries. `e2e-orch/fix.sh N` resumes the writer with the verifier's problems and verifies again. Run either in the background; each takes 10 to 20 minutes. The `secN`, `fileN` and `breakN` files are the test sections cut from this file, and `rules.txt` is the worker rules. Outputs are written to `e2e-orch/wN.out` and `vN.out`.
- After a PASS: run the quick check (use the full suite if `sample-jobs.ts` changed), then commit the spec and any `sample-jobs.ts` change.

**Next:** test 4 (`e2e-orch/loop.sh 4`), then 5 to 10, then step 6 of the plan (two full runs, typecheck, lint, push, PR, check GitHub, report).


## Implementation plan

### Who does what

| Role | Does | Never does |
|---|---|---|
| **Claude (orchestrator)** | Writes each worker's prompt, reads the short summaries, runs the quick check, commits, reports to Hassan | Reads full diffs, test files or logs when the summaries and quick check are clean |
| **DeepSeek writer** | Writes one spec file and gets it passing | Commits, pushes, deploys, or changes app code |
| **DeepSeek verifier** | A fresh run that tries to prove the writer's test is weak | Fixes or edits the test |

### Steps

1. **Set up.** Create the branch `e2e-core-journeys`. Run `npm run test:e2e` before any changes and confirm it passes.
2. **Sample jobs and setup (step A below).** Every other test depends on this, so finish and commit it first.
3. **Write tests 1 to 6**, one at a time, using the loop below.
4. **Run tests on every change (step B below).**
5. **Write tests 7 to 10**, using the same loop.
6. **Finish.** Run the full suite twice from a fresh build, plus `npm run typecheck` and `npm run lint`. Push the branch, open a pull request, and confirm the tests pass on GitHub. Then report to Hassan.

### The loop for each test

1. **Write.** Start a writer with the prompt template below. Claude reads only its summary.
2. **Verify.** Start a **new** verifier run, not a resume of the writer. It reads the code so Claude doesn't have to. It must:
   - run the new spec three times, to catch flaky tests
   - check every item under "Must check" is really asserted
   - check the writer changed only the files it should have
   - break the feature on purpose, confirm the test fails, then undo the break. Each test lists a break to try.
3. **Fix.** If the verdict is FAIL, resume the writer with the verifier's `PROBLEMS` line, then verify again. After two failed rounds, Claude takes over.
4. **Quick check.** Claude runs the command below, then commits. DeepSeek sometimes overclaims, and this catches it for a few lines of output.

### Keep Claude's reading small

- Claude normally reads three things per test: the writer's summary, the verifier's summary and the quick check.
- Each summary is 10 lines at most, with no code, diffs or logs.
- Claude opens a diff, spec or log only if a summary reports a problem, the two summaries disagree, or the quick check fails. Even then, it reads only the relevant part.
- **One exception:** Claude reads the small diff for step B, because it changes the deploy script.

The quick check lists the changed files and prints PASS or FAIL. Everything else goes to a log:

```bash
git status --short; npx playwright test e2e/board.spec.ts --trace off > /tmp/e2e-last.log 2>&1 && echo PASS || { echo FAIL; tail -n 20 /tmp/e2e-last.log; }
```

Only the expected files should be listed. An unexpected file under `src/` or `worker/` means a deliberate break wasn't undone. Use the same pattern for the full suite, type check and lint.

### Running DeepSeek

```bash
DS=~/.claude/skills/opencode-deepseek/scripts/ds
$DS run -C /home/hassan/Desktop/programming/onlyhiring -t 25 "PROMPT"
```

- Start runs in the background. `-t 25` allows 25 minutes, because each fresh run builds the site.
- Don't use `--browser`. Playwright starts its own browser, not Hassan's Chrome.
- **Run one worker at a time.** All test runs share port 8788, one Docker database and the `.e2e-build/` folder, so two at once break each other.
- If a run exits with 75 (free limit used up), continue with a Sonnet or Haiku subagent. Don't switch DeepSeek accounts.

### Rules for every worker (paste into each prompt)

- Read `AGENTS.md`, `e2e/setup.ts`, `e2e/env.ts` and `e2e/auth.spec.ts` first. Reuse their helpers and style.
- Find things the way a person does: `getByRole`, `getByLabel` and visible text. No CSS classes.
- Check outcomes, not exact job totals, styling or marketing copy.
- Wait with `expect(...)` or `expect.poll(...)`. Never use fixed sleeps.
- Give each test its own visitor address with `visitorIp`, using a file number no other spec uses. Use `uniqueEmail` for accounts, and `quietNewsletterPrompt` to keep the popup away.
- Never call a real outside service. Check the Reddit link's address without opening it.
- Don't change app code. If the app looks broken, stop and report it: the test may have found a real bug.
- Don't commit, push or deploy. Leave `feedback-modal-live.png` and other untracked files alone.

Useful commands:

```bash
npx playwright test e2e/board.spec.ts --trace off
```

```bash
E2E_KEEP_BUILD=1 npx playwright test e2e/board.spec.ts --trace off
```

The second reuses the last build, so it's faster. Use it only when nothing in `src/` or `e2e/fixtures/` changed. When breaking a feature in `src/` on purpose, use the first, then rebuild after undoing it.

### Writer prompt template

```text
Write one Playwright test file in this repo: <FILE>.
Goal and required checks: <PASTE THE TEST'S SECTION>
Rules: <PASTE THE RULES ABOVE>
Run it until it passes, then run it twice more.
Output ONLY this summary, 10 lines at most, with no code, diffs or logs:
STATUS: <DONE or BLOCKED>
CHANGED: <each file | what changed, in a few words>
COVERS: <what the test now checks, in one or two sentences>
NOT COVERED: <"Must check" items left out and why, or "none">
RUNS: <pass or fail, three times>
APP BUGS: <possible bugs in the app, or "none">
```

### Verifier prompt template

```text
Check a Playwright test someone else wrote: <FILE>. Do not edit it.
It must cover: <PASTE THE TEST'S SECTION>
Only these files should have changed: <FILES>
1. Run it three times.
2. For each "Must check" item, find the line that asserts it.
3. Make this temporary change to the app: <BREAK>. Run the test with a fresh build. It must fail.
4. Undo only your change and show `git status --short`.
Output ONLY this summary, 10 lines at most, with no code, diffs or logs:
VERDICT: <PASS or FAIL>
RUNS: <pass or fail, three times>
MISSING: <"Must check" items not really asserted, or "none">
BREAK TEST: <what you broke, and whether the test failed as it should>
UNEXPECTED FILES: <changed files not on the list, or "none">
PROBLEMS: <what the writer must fix, or "none">
```

## Do before the tests

### A. Sample jobs and test setup

**In plain English:** Gives the tests realistic made-up jobs that never go out of date, so tests don't start failing just because time passed.

Today's sample jobs have fixed dates, include no likely scam, and are too short to appear in the RSS feed or sitemap.

- When `e2e/setup.ts` copies `jobs.json` into the build, add new jobs dated relative to now. Keep the existing jobs, their dates and `synced_at` unchanged.
- Use lowercase letters and digits for IDs, 12 characters at most. MCP rejects longer ones.
- Add at least these jobs:
  - two detailed, safe jobs with different roles and work modes. To reach the feed and sitemap, each needs stated pay and a `body_excerpt` of 50 words or more.
  - one likely scam, with `scam_score` 0.9 and red flags. Make it just as detailed, so only its score can keep it out of the feed.
  - one possible scam, with `scam_score` 0.45
  - one job marked as filled, and one posted 20 days ago
- Set a made-up `REMOVAL_EMAIL` for the Worker, such as `owner@example.com`. Test 8 needs it, and the emails are faked.
- `e2e/feedback.spec.ts` expects exactly three current jobs, so it will fail. Make those checks independent of the total without weakening them.

**Done when:** the whole existing suite passes with the new jobs.

### B. Run the tests on every change

**In plain English:** Makes GitHub run the tests every time code changes, so a mistake can't slip through because it was in a file nobody listed.

- In `.github/workflows/auth-tests.yml`, remove both `paths` filters, so it runs on every pull request and every push to `main`. Rename the workflow to "E2E tests".
- In `scripts/deploy.mjs`, widen `AUTH_PATHS` to all of `src`, `public` and `scripts`, keeping the other entries. The pipeline's scheduled deploy then can't ship untested app code.
- Update the matching comments and the "Auth tests" section of `README.md`.

**Hassan to decide:** whether GitHub should block merges to `main` until the tests pass. It's a repository setting, and `scripts/deploy.sh` pushes straight to `main`, so that script would need to change too.

## Tests to write first

### 1. Find a job

**In plain English:** Checks that searching and filtering show the right jobs, because finding a job is the main reason people visit.

- **File:** `e2e/board.spec.ts`
- **Must check:**
  - searching for a job's title shows that job and hides an unrelated one
  - filtering by role and work mode together shows only jobs that match both
  - reloading keeps the same filters and results
  - opening the same link in a fresh browser shows the same results
  - "Clear filters" brings the hidden jobs back
- **Break to try:** in `src/components/board/filters.ts`, make `matches` ignore the selected filters.

### 2. Open a job and apply

**In plain English:** Checks that clicking a job opens its page and the apply button leads to the right Reddit post, because a broken link here means nobody can apply.

- **File:** `e2e/job-page.spec.ts`
- **Must check:**
  - clicking a job on the board opens the page for that job, with its title, pay and summary
  - "View on Reddit" has that job's exact Reddit address and opens in a new tab
  - a filled job says it's probably no longer open
  - a job that doesn't exist returns a 404 and shows the not-found page
- **Setup:** give the sample job a unique Reddit address, so a link to the wrong post can't pass.
- **Break to try:** in `src/components/JobDetail.tsx`, point the main Reddit link at the subreddit instead of the post.

### 3. Protect people from scams

**In plain English:** Checks that likely scams stay hidden and carry a clear warning, because showing one as a normal job could cost someone money.

- **File:** `e2e/scam-protection.spec.ts`
- **Must check:**
  - the likely scam isn't on the board by default, and a note says posts are hidden
  - choosing to show likely scams reveals it, labelled "Likely scam"
  - its own page shows the warning and every red flag
  - it's missing from `/feed.xml`, `/sitemap.xml` and a default MCP `search_jobs` call, while a safe job appears in all three
- **Break to try:** in `src/lib/jobs.ts`, make `isLikelyScam` always return `false`.

### 4. Keep applied jobs after signing up

**In plain English:** Checks that jobs you marked as applied are still there after you create an account and on your other devices, because saving them is the main reason to sign up.

- **File:** `e2e/applied.spec.ts`
- **Must check:**
  - a job marked while signed out stays marked after a reload
  - after creating an account, the mark is still there and is saved in the `applied_job` table
  - signing in from a second, clean browser shows the same mark
  - unmarking the job removes it from the account
  - if saving fails while signed in, the tick is undone
- **Watch for:** marking a job while signed out can open a sign-up prompt. Use it to sign up, or close it.
- **Break to try:** in `src/lib/applied.ts`, send an empty list instead of the browser's marks when the account connects.

### 5. Use the site on a phone

**In plain English:** Checks that the menu, filters and job pages work on a small screen, because phones get a different layout that no test covers today.

- **File:** `e2e/mobile.spec.ts`
- **Must check:**
  - the menu opens, and one of its links goes to the right page
  - the filter sheet opens, a filter changes the results, and the sheet closes
  - a job opens from the board, and its Reddit button is visible
  - the board, job page and menu don't scroll sideways
- **Setup:** use Playwright's `Pixel 7` device, because only Chromium is installed in CI.
- **Break to try:** in `src/components/MobileMenu.tsx`, stop the menu button from opening the menu.

### 6. Every kind of page opens

**In plain English:** Opens one of every kind of page and checks it loads without errors, because a small change can quietly break a page nobody looked at.

- **File:** `e2e/pages.spec.ts`
- **Must check:**
  - each page returns 200, has a visible main heading and throws no JavaScript errors
  - the list includes the home page, a job, all jobs, a role, remote, a country, a subreddit, stats, a monthly report, every guide, Wrapped, channels, newsletter, scam checker, press, about and privacy
  - every other page in `/sitemap.xml`, apart from individual jobs, also returns 200
- **Setup:** the sitemap lists the live site's addresses, so keep only each path and open it on the test site. Never visit production. Role, country and subreddit pages with few jobs aren't in the sitemap, so list those by hand.
- **Break to try:** throw an error from a `useEffect` in `src/components/StatsShare.tsx`.

## Tests to write next

### 7. Delete an account

**In plain English:** Checks that deleting an account really removes the person's data and needs the right password, because this is a privacy promise.

- **File:** `e2e/delete-account.spec.ts`
- **Must check:**
  - a wrong password shows an error, and the account still exists
  - the right password signs the person out
  - the user, their sign-in details and their applied jobs are gone from the database
  - the old email and password no longer work
- **Watch for:** sign-in attempts are limited for each visitor address. Wait for the app's response between attempts.
- **Break to try:** in `src/components/account/AccountDialog.tsx`, close the dialog without calling `deleteUser`.

### 8. Send feedback

**In plain English:** Checks that feedback reaches you and isn't lost when sending fails, because it's how users tell you something is wrong.

- **File:** `e2e/feedback-form.spec.ts`
- **Must check:**
  - sending a message shows a thank-you, saves it in the `feedback` table and emails it once
  - the email includes the message and the reply address, if one was given
  - if the request fails, an error appears and the typed message is still there
  - trying again then works
- **Setup:** needs `REMOVAL_EMAIL` from step A. Use a unique message to find the right email, and Playwright's `page.route` to make the request fail.
- **Break to try:** in `worker/feedback.ts`, skip the database insert but still report success.

### 9. Job feeds and AI assistants

**In plain English:** Checks that RSS readers and AI assistants get the right jobs, because people rely on these without opening the site, so nobody would notice them breaking.

- **File:** `e2e/feeds-and-api.spec.ts`
- **Must check:**
  - `/feed.xml` is valid RSS and lists a detailed sample job
  - a filtered feed includes a matching job and leaves out one that doesn't match
  - `/api/jobs` lists a sample job, `/api/jobs/<id>` returns it, and an unknown ID returns 404
  - through `/mcp`, `search_jobs` finds a job and `get_job` opens it with its Reddit link
- **Setup:** the feed deliberately leaves out short posts and jobs without pay, so it won't match the board exactly. Call MCP with plain JSON requests and add no new package.
- **Break to try:** in `worker/feed.ts`, always return the unfiltered feed.

### 10. The job list fails to load

**In plain English:** Checks that people still see jobs or a clear message when the connection fails, because a blank page looks like the site is dead.

- **File:** `e2e/board-offline.spec.ts`
- **Must check, with `/api/board` blocked:**
  - the home page still shows its first jobs
  - a filtered link says the list didn't load and suggests reloading
  - after unblocking it and reloading, the filtered jobs appear
- **Break to try:** in `src/components/board/JobBoard.tsx`, ignore the failure, so the page says "Loading" forever.

## What not to test

- **Screenshot comparisons:** they fail on every design change.
- **Exact marketing copy and job totals:** they change often without anything being broken.
- **Share-image designs:** checking that they load is enough.
- **Real Google, Reddit, Resend, Telegram or Bluesky:** their outages would fail our tests. Use the existing fakes.

## Finished when

- [x] Step A is done and the existing suite still passes
- [ ] Tests 1 to 6 are written, verified and committed (1 to 3 done)
- [x] Step B is done
- [ ] Tests 7 to 10 are written, verified and committed
- [ ] Every test failed when its feature was broken on purpose, and every break was undone
- [ ] The full suite passes twice in a row locally, and once on GitHub
- [ ] Hassan has a short report: what was added, any real bugs found, and anything skipped
