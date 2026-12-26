// Folders for builds of a clean copy of the repo. On disk (~/.cache/onlyhiring), not in /tmp, which is often memory:
// a copy with its node_modules and build takes over a gigabyte.

import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const CACHE = join(process.env.XDG_CACHE_HOME || join(homedir(), ".cache"), "onlyhiring");
const DAY_MS = 24 * 60 * 60 * 1000;

/** A new empty folder. Ones with the same prefix left by a run that was killed over a day ago are deleted. */
export function workDir(prefix) {
  mkdirSync(CACHE, { recursive: true });
  for (const name of readdirSync(CACHE)) {
    const path = join(CACHE, name);
    if (name.startsWith(prefix) && Date.now() - statSync(path).mtimeMs > DAY_MS) rmSync(path, { recursive: true, force: true });
  }
  return mkdtempSync(join(CACHE, prefix));
}
