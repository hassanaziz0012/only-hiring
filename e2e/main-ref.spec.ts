// What `npm run deploy` ships by default (scripts/main-ref.mjs), in throwaway Git repos. No browser needed.

import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { mainRef } from "../scripts/main-ref.mjs";

let dir: string;
let clone: string;
const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=e2e", "-c", "user.email=e2e@example.com", ...args], { cwd, encoding: "utf8" }).trim();
const commit = (cwd: string, message: string) => git(cwd, "commit", "--quiet", "--allow-empty", "-m", message);

test.beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "onlyhiring-main-ref-"));
  clone = join(dir, "clone");
  git(dir, "init", "--quiet", "--bare", "-b", "main", "origin.git");
  git(dir, "clone", "--quiet", "origin.git", "clone");
  git(clone, "switch", "--quiet", "-C", "main");
  commit(clone, "first");
  git(clone, "push", "--quiet", "-u", "origin", "main");
});
test.afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** Ships a commit the way scripts/deploy.sh does: origin/main moves, local main doesn't. */
function shipFromBranch() {
  git(clone, "switch", "--quiet", "-c", "work");
  commit(clone, "shipped");
  git(clone, "push", "--quiet", "origin", "HEAD:main");
}

test("origin/main when local main is behind it", () => {
  shipFromBranch();
  expect(mainRef(clone)).toEqual({ ref: "origin/main", warning: undefined });
});

test("still origin/main when GitHub can't be reached, so the site isn't rolled back", () => {
  shipFromBranch();
  git(clone, "remote", "set-url", "origin", join(dir, "gone.git"));
  const { ref, warning } = mainRef(clone);
  expect(ref).toBe("origin/main");
  expect(warning).toContain("can't fetch");
});

test("local main when it has commits of its own", () => {
  commit(clone, "local");
  expect(mainRef(clone).ref).toBe("main");
});

test("neither when they've diverged", () => {
  shipFromBranch();
  git(clone, "switch", "--quiet", "main");
  commit(clone, "local");
  expect(() => mainRef(clone)).toThrow("diverged");
});
