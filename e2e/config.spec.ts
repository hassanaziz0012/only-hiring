// Rules about the repo itself, checked by reading its files.
//
// The Worker's routes are listed in three places: wrangler.jsonc (which paths run the Worker first), worker/index.ts
// (which handler answers each) and next.config.ts (what `next dev` hands to `wrangler dev`). These keep them in step.
// No browser needed.

import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import ts from "typescript";
import { WORKER_ROUTES } from "../next.config";

const read = (path: string) => readFileSync(join(__dirname, "..", path), "utf8");

/** Behind a rewrite rule on the zone (src/lib/markdown.ts), so there's nothing for `next dev` to hand over. */
const PRODUCTION_ONLY = ["/_agents/home"];

const wrangler = ts.parseConfigFileTextToJson("wrangler.jsonc", read("wrangler.jsonc")).config as {
  assets: { run_worker_first: string[] };
  ratelimits: { namespace_id: string }[];
  env: { test: { ratelimits: { namespace_id: string }[] } };
};
const workerFirst = wrangler.assets.run_worker_first.filter((path) => !PRODUCTION_ONLY.includes(path)).sort();

test("next dev hands the Worker the same paths it runs first in production", () => {
  // "/api/auth/:path*" in Next is "/api/auth/*" to Cloudflare.
  expect(WORKER_ROUTES.map((route) => route.replace(/:path[*+]/, "*")).sort()).toEqual(workerFirst);
});

test("the Worker has a handler for each path it runs first", () => {
  const routes = read("worker/index.ts").matchAll(/pathname(?: === |\.startsWith\()"([^"]+)"/g);
  // A prefix ends with a slash.
  const handled = new Set(Array.from(routes, ([, path]) => path.replace(/\/$/, "/*")));
  expect([...handled].sort()).toEqual(workerFirst);
});

test("every rate limiter counts on its own", () => {
  const ids = [...wrangler.ratelimits, ...wrangler.env.test.ratelimits].map((limit) => limit.namespace_id);
  expect(new Set(ids).size).toBe(ids.length);
});

test("no private note is committed", () => {
  const files = execFileSync("git", ["ls-files", "*.md", "marketing"], { cwd: join(__dirname, ".."), encoding: "utf8" }).trim().split("\n");
  const atRoot = files.filter((file) => !file.includes("/"));
  expect(atRoot.sort()).toEqual(["AGENTS.md", "README.md"]);
  expect(files.filter((file) => file.startsWith("marketing/"))).toEqual(["marketing/utm-conventions.md"]);
});

test("no two spec files share a visitor address range", () => {
  const owners = new Map<string, string>();
  for (const file of readdirSync(__dirname).filter((name) => name.endsWith(".spec.ts"))) {
    const numbers = new Set(Array.from(read(`e2e/${file}`).matchAll(/visitorIp\((\d+)/g), ([, n]) => n));
    for (const n of numbers) {
      expect(owners.get(n), `${file} and ${owners.get(n)} both use visitorIp(${n})`).toBeUndefined();
      owners.set(n, file);
    }
  }
});

test("the UTM guide lists the tags the code uses", () => {
  const guide = read("marketing/utm-conventions.md");
  const files = execFileSync("git", ["ls-files", "src", "worker", "scripts"], { cwd: join(__dirname, ".."), encoding: "utf8" }).trim().split("\n");
  const code = files.filter((file) => /\.(tsx?|mjs)$/.test(file)).map(read).join("\n");
  const tags = [...code.matchAll(/source: "([\w-]+)", medium: "([\w-]+)"/g)].flatMap(([, source, medium]) => [source, medium]);
  const shared = Array.from(code.matchAll(/shareUtm\("([\w-]+)"/g), ([, source]) => source);
  expect(tags.length).toBeGreaterThan(0);
  for (const tag of [...tags, ...shared]) expect(guide).toContain(`\`${tag}\``);
});
