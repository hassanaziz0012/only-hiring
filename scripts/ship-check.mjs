// The live smoke check and screenshots after a deploy, for scripts/deploy.sh (which runs it). Prints two lines.
//
//   node scripts/ship-check.mjs --site URL --sha SHA --out DIR [--base REV] [--pages /a,/b] [--no-screenshots]
//
// 1. Checks that SITE serves commit SHA (/deploy.json, written by scripts/deploy.mjs) and a job list (/api/jobs).
// 2. Opens each page in Chromium, desktop and mobile, checks it answers 200 without a JavaScript error, and saves a
//    screenshot to DIR: <page>-desktop.png and <page>-mobile.png, the top 3000 CSS pixels.
//
// The pages: the homepage, every page whose src/app/**/page.tsx changed between BASE and SHA, and --pages. A page
// with a dynamic segment (/jobs/[id]) is shown with the first URL of that shape in the live sitemap. A change to a
// shared component can't be traced to its pages, so name those with --pages.
//
// The visits aren't counted: analytics, Sentry and the site's own visit and activity calls are blocked, and the
// newsletter popup is kept closed so it doesn't cover the page.
//
// Exits 1 if the site isn't serving SHA, or a page fails. CHROMIUM_PATH picks another Chromium binary.

import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium, devices } from "@playwright/test";

const ROOT = join(import.meta.dirname, "..");
const arg = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined);
const SITE = arg("--site");
const SHA = arg("--sha");
const OUT = arg("--out");
const BASE = arg("--base");
const EXTRA = (arg("--pages") ?? "").split(",").map((p) => p.trim()).filter(Boolean);
const SHOTS = !process.argv.includes("--no-screenshots");
const MAX_PAGES = 8;
const MAX_HEIGHT = 3000;
const BLOCKED = [/googletagmanager\.com/, /google-analytics\.com/, /cloudflareinsights\.com/, /sentry\.io/, /\/api\/(visit|activity)$/];

if (!SITE || !SHA || !OUT) {
  console.error("usage: node scripts/ship-check.mjs --site URL --sha SHA --out DIR [--base REV] [--pages /a,/b]");
  process.exit(2);
}

const fetchJson = (path) =>
  fetch(`${SITE}${path}?t=${Date.now()}`, { signal: AbortSignal.timeout(20_000) })
    .then((res) => (res.ok ? res.json() : null))
    .catch(() => null);

/** src/app/guides/safest-job-subreddits/[sub]/page.tsx → /guides/safest-job-subreddits/[sub] */
function routeOf(file) {
  const m = file.match(/^src\/app\/(.*?)\/?page\.tsx$/);
  if (!m) return null;
  const parts = m[1].split("/").filter((p) => p && !/^\(.*\)$/.test(p) && !/^\[\[\.\.\..+\]\]$/.test(p));
  return `/${parts.join("/")}`;
}

/** A route's pages: itself, or for a dynamic one the first sitemap URL of its shape. */
function resolve(route, sitemapPaths) {
  if (!route.includes("[")) return route;
  const pattern = new RegExp(
    `^${route.replace(/\[\.\.\.[^\]]+\]/g, "\0ALL").replace(/\[[^\]]+\]/g, "\0ONE").replace(/[.*+?^${}()|\\]/g, "\\$&").replaceAll("\0ALL", ".+").replaceAll("\0ONE", "[^/]+")}/?$`,
  );
  return sitemapPaths.find((p) => pattern.test(p)) ?? null;
}

async function pagesToShow() {
  let changed = [];
  if (BASE) {
    changed = execFileSync("git", ["diff", "--name-only", "--diff-filter=d", `${BASE}...${SHA}`, "--", "src/app"], { cwd: ROOT, encoding: "utf8" })
      .split("\n")
      .map(routeOf)
      .filter(Boolean);
  }
  const wanted = [...new Set(["/", ...EXTRA, ...changed])];
  const sitemap = wanted.some((r) => r.includes("["))
    ? await fetch(`${SITE}/sitemap.xml`, { signal: AbortSignal.timeout(20_000) }).then((r) => r.text()).catch(() => "")
    : "";
  const sitemapPaths = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  const pages = [];
  const skipped = [];
  for (const route of wanted) {
    const page = resolve(route, sitemapPaths);
    if (page) pages.push(page);
    else skipped.push(route);
  }
  return { pages: [...new Set(pages)].slice(0, MAX_PAGES), skipped };
}

const fileName = (path) => (path === "/" ? "home" : path.replace(/^\/|\/$/g, "").replace(/[^a-z0-9]+/gi, "-").toLowerCase());

// 1. Is the deploy live?
const [marker, list] = await Promise.all([fetchJson("/deploy.json"), fetchJson("/api/jobs")]);
if (marker?.commit !== SHA) {
  console.log(`live: FAIL ${SITE}/deploy.json is ${marker?.commit?.slice(0, 7) ?? "missing"}, expected ${SHA.slice(0, 7)}`);
  process.exit(1);
}

// 2. The pages.
if (SHOTS) mkdirSync(OUT, { recursive: true });
const { pages, skipped } = await pagesToShow();
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const failures = [];
const shots = [];
const viewports = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
  mobile: { ...devices["iPhone 13"] },
};
try {
  for (const [kind, options] of Object.entries(viewports)) {
    const context = await browser.newContext(options);
    await context.addInitScript(() => {
      localStorage.setItem("oh-newsletter-dismissed-at", String(Date.now()));
    });
    await context.route((url) => BLOCKED.some((re) => re.test(url.href)), (route) => route.abort());
    for (const path of pages) {
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      try {
        const res = await page.goto(`${SITE}${path}`, { waitUntil: "load", timeout: 30_000 });
        await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
        await page.evaluate(() => document.fonts.ready);
        if (res?.status() !== 200) failures.push(`${path} ${res?.status() ?? "no response"}`); // same for both sizes
        else if (errors.length) failures.push(`${path} (${kind}) JS error: ${errors[0].slice(0, 80)}`);
        if (SHOTS) {
          // Scroll through what the screenshot covers first: the board renders its jobs as they come into view.
          await page.evaluate(async (max) => {
            for (let y = 0; y < Math.min(document.documentElement.scrollHeight, max); y += innerHeight / 2) {
              scrollTo(0, y);
              await new Promise((r) => setTimeout(r, 120));
            }
            scrollTo(0, 0);
          }, MAX_HEIGHT);
          // Cards use content-visibility: auto (JobItem), which a full-page screenshot leaves blank below the fold.
          await page.addStyleTag({ content: "* { content-visibility: visible !important; }" });
          await page.waitForTimeout(300);
          const height = await page.evaluate(() => document.documentElement.scrollHeight);
          const width = page.viewportSize().width;
          const file = `${fileName(path)}-${kind}.png`;
          await page.screenshot({ path: join(OUT, file), fullPage: true, clip: { x: 0, y: 0, width, height: Math.min(height, MAX_HEIGHT) } });
          shots.push(file);
        }
      } catch (error) {
        failures.push(`${path} (${kind}) ${error.message.split("\n")[0]}`);
      }
      await page.close();
    }
    await context.close();
  }
} finally {
  await browser.close();
}

if (!Array.isArray(list?.jobs)) failures.push("/api/jobs has no job list");
const jobs = Array.isArray(list?.jobs) ? `${list.jobs.length} jobs, ` : "";
const pageWord = pages.length === 1 ? "page" : "pages";
console.log(
  failures.length
    ? `live: ${SHA.slice(0, 7)} served, but FAIL ${[...new Set(failures)].join("; ")}`
    : `live: ${SHA.slice(0, 7)} served (${jobs}data ${list?.syncedAt ?? "?"}); ${pages.length} ${pageWord} 200, no JS errors`,
);
const shown = pages.map((p) => fileName(p)).join(" ");
if (SHOTS) console.log(`screenshots: ${shots.length} in ${OUT}/ (<page>-desktop.png, <page>-mobile.png): ${shown}${skipped.length ? ` (no live URL for ${skipped.join(", ")})` : ""}`);
process.exit(failures.length ? 1 : 0);
