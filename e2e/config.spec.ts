// The Worker's routes are listed in three places: wrangler.jsonc (which paths run the Worker first), worker/index.ts
// (which handler answers each) and next.config.ts (what `next dev` hands to `wrangler dev`). These keep them in step.
// No browser needed.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import ts from "typescript";
import { WORKER_ROUTES } from "../next.config";

const read = (path: string) => readFileSync(join(__dirname, "..", path), "utf8");

/** Behind a rewrite rule on the zone (src/lib/markdown.ts), so there's nothing for `next dev` to hand over. */
const PRODUCTION_ONLY = ["/_agents/home"];

const wrangler = ts.parseConfigFileTextToJson("wrangler.jsonc", read("wrangler.jsonc")).config as {
  assets: { run_worker_first: string[] };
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
