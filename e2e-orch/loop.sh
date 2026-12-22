#!/bin/bash
# usage: loop.sh N  -> writer then verifier; prints both summaries
set -u
N=$1; O=/home/hassan/Desktop/programming/onlyhiring/e2e-orch; DS=~/.claude/skills/opencode-deepseek/scripts/ds; R=/home/hassan/Desktop/programming/onlyhiring
F=$(cat $O/file$N.txt)
{
echo "Write one Playwright test file in this repo: $F."
echo "Goal and required checks:"; cat $O/sec$N.txt
echo "Sample jobs: e2e/sample-jobs.ts exports SAMPLE_JOBS (safeRemote, safeHybrid, likelyScam, possibleScam, filled, old) with ids and titles; e2e/setup.ts adds them to the build dated relative to now. Import from there rather than hardcoding. Read sample-jobs.ts for their fields (role, work mode, pay, reddit_url). You may add fields to sample-jobs.ts only if the test needs it, and then rerun the whole suite once."
cat $O/rules.txt
cat <<'T'
Run it until it passes, then run it twice more.
Output ONLY this summary, 10 lines at most, with no code, diffs or logs:
STATUS: <DONE or BLOCKED>
CHANGED: <each file | what changed, in a few words>
COVERS: <what the test now checks, in one or two sentences>
NOT COVERED: <"Must check" items left out and why, or "none">
RUNS: <pass or fail, three times>
APP BUGS: <possible bugs in the app, or "none">
T
} > $O/w$N.txt
$DS run -C $R -t 25 - < $O/w$N.txt > $O/w$N.out 2>&1; WE=$?
echo "== WRITER exit $WE"; tail -n 14 $O/w$N.out
[ $WE -ne 0 ] && exit $WE
CH="$F (and optionally e2e/sample-jobs.ts)"
{
echo "Check a Playwright test someone else wrote: $F. Do not edit it."
echo "It must cover:"; cat $O/sec$N.txt
echo "Only these files should have changed (vs git HEAD): $CH"
cat <<T
1. Run it three times: E2E_KEEP_BUILD=1 npx playwright test $F --trace off > /tmp/v.log 2>&1 (read only the tail). Only one playwright run at a time.
2. For each "Must check" item, find the line that asserts it. Also flag: CSS-class selectors, fixed sleeps/waitForTimeout, exact job totals, calls to real outside services, assertions that would pass even if the feature were broken.
3. Make this temporary change to the app: $(cat $O/break$N.txt). Run the test with a fresh build (npx playwright test $F --trace off, no E2E_KEEP_BUILD). It must fail.
4. Undo only your change with git checkout on that one file, confirm with git status --short, then rebuild once with a fresh run of the test so the build is clean.
Do not commit. Do not run sleeps longer than a few seconds.
Output ONLY this summary, 10 lines at most, with no code, diffs or logs:
VERDICT: <PASS or FAIL>
RUNS: <pass or fail, three times>
MISSING: <"Must check" items not really asserted, or "none">
BREAK TEST: <what you broke, and whether the test failed as it should>
UNEXPECTED FILES: <changed files not on the list, or "none">
PROBLEMS: <what the writer must fix, or "none">
T
} > $O/v$N.txt
$DS run -C $R -t 25 - < $O/v$N.txt > $O/v$N.out 2>&1; VE=$?
echo "== VERIFIER exit $VE"; tail -n 12 $O/v$N.out
echo "== STATUS"; cd $R && git status --short
