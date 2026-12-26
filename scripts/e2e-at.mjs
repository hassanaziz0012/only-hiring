// Runs a commit's own e2e tests on that commit: node scripts/e2e-at.mjs <commit>
//
// In a temporary worktree with the commit's own dependencies, so the site, the tests and the packages are all from the
// same commit, whatever is checked out here. scripts/deploy.mjs uses it.

import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { workDir } from "./work-dir.mjs";

const ROOT = join(import.meta.dirname, "..");
const commit = execFileSync("git", ["rev-parse", "--verify", `${process.argv[2]}^{commit}`], { cwd: ROOT, encoding: "utf8" }).trim();

const dir = workDir("e2e-");
const run = (command, ...args) => {
  const { status, error } = spawnSync(command, args, {
    cwd: dir,
    stdio: ["ignore", "inherit", "inherit"],
    env: { ...process.env, E2E_KEEP_BUILD: "" },
  });
  if (error) console.error(error.message);
  return status === 0;
};

execFileSync("git", ["worktree", "prune"], { cwd: ROOT });
let passed = false;
try {
  execFileSync("git", ["worktree", "add", "--quiet", "--detach", dir, commit], { cwd: ROOT, stdio: "inherit" });
  // Gitignored; the build downloads them if there's no local copy.
  const fonts = join(ROOT, "src/app/fonts");
  if (existsSync(fonts)) cpSync(fonts, join(dir, "src/app/fonts"), { recursive: true });
  passed =
    run("npm", "ci", "--prefer-offline", "--no-audit", "--no-fund") &&
    run("npx", "playwright", "install", "--only-shell", "chromium") &&
    run("npx", "playwright", "test");
} finally {
  rmSync(dir, { recursive: true, force: true });
  execFileSync("git", ["worktree", "prune"], { cwd: ROOT });
}
process.exit(passed ? 0 : 1);
