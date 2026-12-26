#!/usr/bin/env bash
# Ship the current commit in one command: checks, rebase, push, deploy, live smoke check, screenshots. Prints about
# five lines; everything else goes to ship-screenshots/last-deploy.log. Made for agents: one call, one short answer.
#
#   scripts/deploy.sh                      # ship HEAD to main and production
#   scripts/deploy.sh --help               # every option
#
# Steps, in order (each can be skipped, see --help):
#   1. preflight   the tree is clean, data/ exists, wrangler is signed in, Docker is up (for e2e)
#   2. rebase      git fetch, then rebase HEAD onto origin/main, so the checks run on exactly what ships
#   3. typecheck   next typegen, then npm run typecheck
#   4. lint        npm run lint
#   5. e2e         npm run test:e2e (the whole suite; needs Docker)
#   6. push        git push origin HEAD:main (fast-forward only, never forced)
#   7. deploy      scripts/deploy.mjs on that commit: build, wrangler deploy, wait until it's live, IndexNow
#   8. smoke       scripts/ship-check.mjs: the site serves the commit, the pages answer 200 with no JS errors
#   9. screenshots desktop and mobile, of / and the pages the shipped commits changed, to ship-screenshots/<sha>/
#
# Works from main or any branch: the branch's commits go onto main. --test deploys the branch to the separate test
# Worker instead (env.test in wrangler.jsonc), and leaves main alone. Exits 0 when everything passed, 1 when a step failed (the output says
# which step, what already happened, and the end of the log), 2 for a bad option.

set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT" || exit 1

PROD_SITE="https://onlyhiring.hassandev.me"
TEST_SITE="https://onlyhiring-test.hassanaziz0012.workers.dev"

usage() {
  cat <<'EOF'
Usage: scripts/deploy.sh [options] [-- extra args for scripts/deploy.mjs]

What to ship
  --test               deploy the current branch to the test Worker, onlyhiring-test.hassanaziz0012.workers.dev
                       (noindex, no IndexNow, no crons); push the branch, not main, and don't rebase it.
                       Production isn't touched. The test Worker has its own secrets, set with
                       `npx wrangler secret put NAME --env test` (never the production DATABASE_URL); until
                       then sign-ups and sign-ins there answer with errors
  --commit MSG         stage every change (git add -A) and commit it with MSG first
  --allow-dirty        go ahead with uncommitted or untracked files (the checks see them, but they are NOT shipped)
  --no-rebase          don't rebase onto origin/main (the push fails if main moved)
  --no-push            don't push (deploys the local commit anyway; with --test or for an already-pushed HEAD)
  --no-deploy          stop after the push (the pipeline's next scheduled deploy ships it); no smoke or screenshots

Checks
  --skip-typecheck     --skip-lint     --skip-e2e
  --skip-checks        all three
  --e2e-grep PATTERN   run only the e2e tests matching PATTERN (deploy.mjs then still runs the auth tests if
                       the auth code changed)
  --e2e-keep-build     reuse the e2e build from last time (E2E_KEEP_BUILD=1; only when src/ didn't change)

After the deploy
  --site URL           smoke-check and screenshot this address instead (default: production, or the test Worker)
  --pages /a,/b        screenshot these pages too (for changes to shared components, which can't be traced to pages)
  --base REV           screenshot the pages changed since REV (default: the commit live before this deploy)
  --no-screenshots     smoke check only
  --no-smoke           skip the smoke check and screenshots
  --screenshots-only   skip everything else: smoke-check and screenshot what's live now (use with --pages/--base)

Output
  --verbose            stream every step's output too (still logged)
  --dry-run            print the steps that would run, and stop
  -h, --help           this help

Anything after -- goes to scripts/deploy.mjs (e.g. -- --skip-auth-tests).
Log: ship-screenshots/last-deploy.log. Screenshots: ship-screenshots/<short sha>/.
EOF
}

# --- options -------------------------------------------------------------------------------------------------------
ALREADY_PUSHED=false TEST=false COMMIT_MSG="" ALLOW_DIRTY=false REBASE=true PUSH=true DEPLOY=true
TYPECHECK=true LINT=true E2E=true E2E_GREP="" E2E_KEEP=false
SITE_OVERRIDE="" PAGES="" BASE="" SCREENSHOTS=true SMOKE=true ONLY_SCREENSHOTS=false VERBOSE=false DRY_RUN=false
EXTRA=()
need() { [[ $# -ge 2 && -n "$2" ]] || { echo "deploy.sh: $1 needs a value (see --help)" >&2; exit 2; }; }
while [[ $# -gt 0 ]]; do
  case "$1" in
    --test) TEST=true ;;
    --commit) need "$@"; COMMIT_MSG="$2"; shift ;;
    --allow-dirty) ALLOW_DIRTY=true ;;
    --no-rebase) REBASE=false ;;
    --no-push) PUSH=false ;;
    --no-deploy) DEPLOY=false ;;
    --skip-typecheck) TYPECHECK=false ;;
    --skip-lint) LINT=false ;;
    --skip-e2e) E2E=false ;;
    --skip-checks) TYPECHECK=false LINT=false E2E=false ;;
    --e2e-grep) need "$@"; E2E_GREP="$2"; shift ;;
    --e2e-keep-build) E2E_KEEP=true ;;
    --pages) need "$@"; PAGES="$2"; shift ;;
    --site) need "$@"; SITE_OVERRIDE="${2%/}"; shift ;;
    --base) need "$@"; BASE="$2"; shift ;;
    --no-screenshots) SCREENSHOTS=false ;;
    --no-smoke) SMOKE=false ;;
    --screenshots-only) ONLY_SCREENSHOTS=true ;;
    --verbose) VERBOSE=true ;;
    --dry-run) DRY_RUN=true ;;
    -h|--help) usage; exit 0 ;;
    --) shift; EXTRA=("$@"); break ;;
    *) echo "deploy.sh: unknown option $1 (see --help)" >&2; exit 2 ;;
  esac
  shift
done
if $ONLY_SCREENSHOTS; then
  TYPECHECK=false LINT=false E2E=false REBASE=false PUSH=false DEPLOY=false SMOKE=true
  ALLOW_DIRTY=true COMMIT_MSG=""
fi
$TEST && REBASE=false
$DEPLOY || SMOKE=false
$SMOKE || SCREENSHOTS=false
SITE=${SITE_OVERRIDE:-$($TEST && echo "$TEST_SITE" || echo "$PROD_SITE")}

# --- logging and steps ---------------------------------------------------------------------------------------------
mkdir -p ship-screenshots
LOG="ship-screenshots/last-deploy.log"
: >"$LOG"
START=$SECONDS
DONE=()       # what has happened, for the failure message
RESULTS=()    # "typecheck ok" etc. for the summary
E2E_TIME=""

elapsed() { local s=$(($1)); ((s >= 60)) && printf '%dm%02ds' $((s / 60)) $((s % 60)) || printf '%ds' "$s"; }

fail() {
  local step="$1" why="${2:-}"
  local state="nothing was pushed or deployed"
  if [[ " ${DONE[*]} " == *" deployed "* ]]; then state="it IS deployed to $SITE"
  elif [[ " ${DONE[*]} " == *" pushed "* ]]; then
    state=$($TEST && echo "the branch was pushed, not deployed" || echo "it was pushed to main but NOT deployed (the pipeline's next scheduled deploy will ship it)")
  fi
  echo "FAILED at $step${why:+: $why}. So far: $state. ($(elapsed $((SECONDS - START))))"
  if [[ -s "$LOG" ]] && ! $VERBOSE; then
    echo "--- last 25 lines of $LOG ---"
    tail -n 25 "$LOG"
  fi
  echo "log: $LOG"
  exit 1
}

# step NAME CMD...: run CMD with its output in the log (and the terminal with --verbose); stop the script if it fails.
step() {
  local name="$1"; shift
  printf '\n=== %s: %s\n' "$name" "$*" >>"$LOG"
  local rc
  if $VERBOSE; then "$@" 2>&1 | tee -a "$LOG"; rc=${PIPESTATUS[0]}; else "$@" >>"$LOG" 2>&1; rc=$?; fi
  # deploy.mjs exits 3 when it uploaded the site but couldn't confirm that it's live.
  [[ "$name" == deploy && $rc == 3 ]] && DONE+=(deployed)
  ((rc == 0)) || fail "$name" "exit $rc"
}

if $DRY_RUN; then
  plan=()
  [[ -n "$COMMIT_MSG" ]] && plan+=("commit \"$COMMIT_MSG\"")
  $REBASE && plan+=("rebase onto origin/main")
  $TYPECHECK && plan+=(typecheck)
  $LINT && plan+=(lint)
  $E2E && plan+=("e2e${E2E_GREP:+ (grep $E2E_GREP)}")
  $PUSH && plan+=("push $($TEST && echo "branch" || echo "HEAD:main")")
  $DEPLOY && plan+=("deploy to $SITE${EXTRA[*]:+ (deploy.mjs ${EXTRA[*]})}")
  $SMOKE && plan+=("smoke check")
  $SCREENSHOTS && plan+=("screenshots${PAGES:+ (+$PAGES)}")
  echo "dry run, would: $(IFS=,; echo "${plan[*]}" | sed 's/,/ → /g')"
  exit 0
fi

# --- screenshots only ----------------------------------------------------------------------------------------------
if $ONLY_SCREENSHOTS; then
  LIVE=$(curl -fsS --max-time 20 "$SITE/deploy.json?t=$(date +%s)" 2>>"$LOG" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{process.stdout.write(JSON.parse(s).commit||"")}catch{}})')
  [[ -n "$LIVE" ]] || fail "smoke" "$SITE/deploy.json has no commit (deployed before deploy.json existed?)"
  OUT="ship-screenshots/${LIVE:0:7}"
  args=(--site "$SITE" --sha "$LIVE" --out "$OUT")
  if [[ -n "$BASE" ]]; then args+=(--base "$BASE"); elif git cat-file -e "$LIVE~1^{commit}" 2>/dev/null; then args+=(--base "$LIVE~1"); fi
  [[ -n "$PAGES" ]] && args+=(--pages "$PAGES")
  OUTPUT=$(node scripts/ship-check.mjs "${args[@]}" 2>>"$LOG"); rc=$?
  echo "$OUTPUT" >>"$LOG"
  echo "checked what's live at $SITE: $(git log -1 --format='%h "%s"' "$LIVE" 2>/dev/null || echo "${LIVE:0:7}")"
  echo "$OUTPUT"
  echo "done in $(elapsed $((SECONDS - START))), log $LOG"
  exit $rc
fi

# --- 1. preflight --------------------------------------------------------------------------------------------------
BRANCH=$(git symbolic-ref --short -q HEAD || echo "")
[[ -n "$BRANCH" ]] || fail "preflight" "HEAD is detached; check out a branch"
# --test pushes the branch it's on, and whatever is on main gets deployed to production by the pipeline.
if $TEST && $PUSH && [[ "$BRANCH" == main ]]; then
  fail "preflight" "--test would push main, which the pipeline deploys to production; make a branch first (git switch -c NAME), or pass --no-push"
fi
[[ -z "$(git status --porcelain --untracked-files=no 2>/dev/null)" ]] || [[ -n "$COMMIT_MSG" ]] || $ALLOW_DIRTY ||
  fail "preflight" "uncommitted changes ($(git status --porcelain --untracked-files=no | wc -l | tr -d ' ') changed files); commit them, or pass --commit MSG (or --allow-dirty to ship without them)"
UNTRACKED=$(git ls-files --others --exclude-standard)
[[ -z "$UNTRACKED" ]] || [[ -n "$COMMIT_MSG" ]] || $ALLOW_DIRTY ||
  fail "preflight" "untracked files, which the checks see but the deploy leaves out: $(head -n 10 <<<"$UNTRACKED" | paste -sd ' ' -)$( (($(wc -l <<<"$UNTRACKED") > 10)) && echo " and more"); commit them (or pass --commit MSG), ignore them, or pass --allow-dirty to ship without them"
if [[ -n "$(git ls-files -u)" ]] || [[ -d .git/rebase-merge || -d .git/rebase-apply ]]; then
  fail "preflight" "a rebase or merge is in progress; finish or abort it"
fi
if $DEPLOY; then
  [[ -s data/jobs.json && -s data/subreddit-stats.json ]] || fail "preflight" "no data/ (the pipeline's export); deploy from the machine that has it, or use --no-deploy"
  if [[ -z "${CLOUDFLARE_API_TOKEN:-}" ]] && ! grep -q "^CLOUDFLARE_API_TOKEN=." .env.local 2>/dev/null; then
    who=$(npx --no-install wrangler whoami 2>&1); who_rc=$?; echo "$who" >>"$LOG"
    [[ $who_rc -eq 0 ]] && ! grep -qi "not authenticated" <<<"$who" ||
      fail "preflight" "wrangler isn't signed in (npx wrangler login, or set CLOUDFLARE_API_TOKEN)"
  fi
fi
if $E2E; then docker info >/dev/null 2>&1 || fail "preflight" "Docker isn't running (e2e needs it); start it, or pass --skip-e2e"; fi

# The commit live before this deploy: the screenshots show the pages changed since then.
PREV_LIVE=""
if $SCREENSHOTS && [[ -z "$BASE" ]]; then
  PREV_LIVE=$(curl -fsS --max-time 15 "$SITE/deploy.json?t=$(date +%s)" 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{process.stdout.write(JSON.parse(s).commit||"")}catch{}})')
fi

# --- 2. commit and rebase ------------------------------------------------------------------------------------------
if [[ -n "$COMMIT_MSG" ]] && [[ -n "$(git status --porcelain)" ]]; then
  step "commit" git add -A
  step "commit" git commit -q -m "$COMMIT_MSG"
fi
if $PUSH || $REBASE; then step "fetch" git fetch -q origin main; fi
if $REBASE; then
  printf '\n=== rebase: git rebase --autostash origin/main\n' >>"$LOG"
  if ! git rebase --autostash origin/main >>"$LOG" 2>&1; then
    git rebase --abort >>"$LOG" 2>&1
    fail "rebase" "conflicts with origin/main, or an untracked file is in the way (rebase aborted, branch unchanged); rebase by hand, then run this again"
  fi
  # git exits 0 when the rebase worked but putting the uncommitted changes back (--autostash) didn't.
  [[ -z "$(git ls-files -u)" ]] ||
    fail "rebase" "the branch was rebased, but your uncommitted changes conflict with origin/main. They're kept in git stash, and the conflicted files have conflict markers: resolve them, run \`git stash drop\`, then run this again"
fi
SHA=$(git rev-parse HEAD)
SHORT=${SHA:0:7}
if ! $TEST && git rev-parse -q --verify origin/main >/dev/null; then
  NEW_COMMITS=$(git rev-list --count origin/main..HEAD)
else
  NEW_COMMITS=""
fi
if [[ -z "$BASE" ]]; then
  if [[ -n "$PREV_LIVE" ]] && git cat-file -e "$PREV_LIVE^{commit}" 2>/dev/null; then BASE="$PREV_LIVE"
  elif git rev-parse -q --verify origin/main >/dev/null; then BASE=$(git rev-parse origin/main)
  fi
fi
[[ "$BASE" == "$SHA" ]] && BASE="$SHA~1"

# Dependencies, if the lockfile changed since the last install (a rebase can bring a new one).
if [[ ! -d node_modules ]] || [[ package-lock.json -nt node_modules/.package-lock.json ]]; then
  step "npm ci" npm ci --no-audit --no-fund
fi

# --- 3-5. checks ---------------------------------------------------------------------------------------------------
# The route types (PageProps and the like) are generated into .next/types, which a fresh checkout doesn't have.
if $TYPECHECK; then step "typecheck" npx --no-install next typegen; step "typecheck" npm run -s typecheck; RESULTS+=("typecheck ok"); else RESULTS+=("typecheck skipped"); fi
if $LINT; then step "lint" npm run -s lint; RESULTS+=("lint ok"); else RESULTS+=("lint skipped"); fi
E2E_FULL=false
if $E2E; then
  t=$SECONDS
  e2e_env=(env)
  $E2E_KEEP && e2e_env+=(E2E_KEEP_BUILD=1)
  if [[ -n "$E2E_GREP" ]]; then
    step "e2e" "${e2e_env[@]}" npx playwright test --trace off --grep "$E2E_GREP"
  else
    step "e2e" "${e2e_env[@]}" npx playwright test --trace off
    # A reused build may be of other code, so it doesn't count as this commit having passed.
    $E2E_KEEP || E2E_FULL=true
  fi
  E2E_TIME=$(elapsed $((SECONDS - t)))
  RESULTS+=("e2e ok${E2E_GREP:+ (grep $E2E_GREP)} ($E2E_TIME)")
else
  RESULTS+=("e2e skipped")
fi

# --- 6. push -------------------------------------------------------------------------------------------------------
if $PUSH; then
  if $TEST; then
    step "push" git push -q -u origin HEAD
    DONE+=(pushed)
  elif [[ "$(git rev-parse origin/main)" == "$SHA" ]]; then
    PUSH=false ALREADY_PUSHED=true
  else
    step "push" git push -q origin HEAD:main
    DONE+=(pushed)
    git fetch -q origin main >>"$LOG" 2>&1
  fi
fi

# --- 7. deploy -----------------------------------------------------------------------------------------------------
if $DEPLOY; then
  deploy_args=(--ref "$SHA")
  $TEST && deploy_args+=(--test)
  # The full suite just passed on this exact commit (clean tree), so deploy.mjs needn't run it again.
  if $E2E_FULL && [[ -z "$(git status --porcelain --untracked-files=normal)" ]]; then deploy_args+=(--e2e-passed)
  elif ! $E2E && [[ -z "$E2E_GREP" ]]; then deploy_args+=(--skip-auth-tests)
  fi
  step "deploy" node scripts/deploy.mjs "${deploy_args[@]}" ${EXTRA[@]+"${EXTRA[@]}"}
  DONE+=(deployed)
fi

# --- 8-9. smoke check and screenshots ------------------------------------------------------------------------------
OUT="ship-screenshots/$SHORT"
LIVE_LINE="" SHOTS_LINE=""
if $SMOKE; then
  args=(--site "$SITE" --sha "$SHA" --out "$OUT")
  [[ -n "$BASE" ]] && args+=(--base "$BASE")
  [[ -n "$PAGES" ]] && args+=(--pages "$PAGES")
  $SCREENSHOTS || args+=(--no-screenshots)
  printf '\n=== smoke: node scripts/ship-check.mjs %s\n' "${args[*]}" >>"$LOG"
  OUTPUT=$(node scripts/ship-check.mjs "${args[@]}" 2>>"$LOG"); rc=$?
  echo "$OUTPUT" >>"$LOG"
  LIVE_LINE=$(grep '^live:' <<<"$OUTPUT")
  SHOTS_LINE=$(grep '^screenshots:' <<<"$OUTPUT")
  if ((rc != 0)); then
    [[ -n "$LIVE_LINE" ]] && echo "$LIVE_LINE"
    [[ -n "$SHOTS_LINE" ]] && echo "$SHOTS_LINE"
    fail "smoke"
  fi
fi

# --- summary -------------------------------------------------------------------------------------------------------
SUBJECT=$(git log -1 --format='%s' "$SHA")
if $DEPLOY; then
  where=$($TEST && echo "test deploy of $BRANCH" || echo "main${NEW_COMMITS:+ (+$NEW_COMMITS commit$([[ $NEW_COMMITS == 1 ]] || echo s))}")
  echo "shipped $SHORT \"$SUBJECT\" → $SITE, $where"
elif $PUSH; then
  echo "pushed $SHORT \"$SUBJECT\" to $($TEST && echo "$BRANCH" || echo main), NOT deployed (--no-deploy)"
elif $ALREADY_PUSHED; then
  echo "$SHORT \"$SUBJECT\" was already on main, NOT deployed (--no-deploy)"
else
  echo "checked $SHORT \"$SUBJECT\", not pushed or deployed"
fi
echo "checks: $(IFS=,; echo "${RESULTS[*]}" | sed 's/,/, /g')"
[[ -n "$LIVE_LINE" ]] && echo "$LIVE_LINE"
[[ -n "$SHOTS_LINE" ]] && echo "$SHOTS_LINE"
$ALLOW_DIRTY && [[ -n "$(git status --porcelain --untracked-files=normal)" ]] && echo "note: uncommitted and untracked files were NOT shipped"
echo "done in $(elapsed $((SECONDS - START))), log $LOG"
