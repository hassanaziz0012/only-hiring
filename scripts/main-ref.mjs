// Which commit `npm run deploy` ships when it isn't told: main, or origin/main when that's ahead of it.
// scripts/deploy.sh pushes to origin/main and leaves local main where it was, so local main alone is often old.

import { spawnSync } from "node:child_process";

/** { ref, warning? }. Throws when the two have diverged, since either one would drop commits. */
export function mainRef(root) {
  const git = (...args) =>
    spawnSync("git", args, { cwd: root, encoding: "utf8", timeout: 60_000, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } });
  const isAncestor = (a, b) => git("merge-base", "--is-ancestor", a, b).status === 0;

  const fetched = git("fetch", "--quiet", "origin", "main");
  const failed = fetched.status !== 0;
  if (failed && git("rev-parse", "--verify", "--quiet", "origin/main").status !== 0) {
    return { ref: "main", warning: `can't fetch origin main and have no copy of it, so using the local main (${reason(fetched)})` };
  }
  // After a failed fetch, origin/main as last seen: older than GitHub's perhaps, but never older than what was shipped.
  const warning = failed ? `can't fetch origin main, so using the last one seen (${reason(fetched)})` : undefined;
  if (isAncestor("main", "origin/main")) return { ref: "origin/main", warning };
  if (isAncestor("origin/main", "main")) return { ref: "main", warning };
  throw new Error("main and origin/main have diverged, so nothing was deployed. Rebase or merge main, then deploy again (or pass --ref).");
}

const reason = (result) => (result.error?.message ?? result.stderr).trim();
