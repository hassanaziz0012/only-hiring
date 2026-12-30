// One of every kind of page opens: a 200, its own main heading still there once the page has hydrated, and no
// JavaScript errors. Then every other page in the sitemap, apart from the jobs, answers 200. The sitemap lists the
// live site's addresses, so only their paths are used: nothing here visits production.

import { expect, test } from "@playwright/test";
import { BASE_URL, quietNewsletterPrompt, REMOVAL_EMAIL, visitorIp } from "./env";
import { SAMPLE_JOBS } from "./sample-jobs";

let counter = 0;
let address = "";

test.beforeEach(async ({ context }, testInfo) => {
  address = visitorIp(13, testInfo.workerIndex, counter++);
  await context.setExtraHTTPHeaders({ "cf-connecting-ip": address });
  await quietNewsletterPrompt(context);
  // The site shows remote badge images: nothing outside the test site is fetched.
  await context.route(
    (url) => url.origin !== BASE_URL && url.protocol.startsWith("http"),
    (route) => route.abort(),
  );
});

// The role, country and subreddit pages are listed by hand: with few jobs they aren't in the sitemap.
const PAGES: { kind: string; path: string; heading: string | RegExp }[] = [
  { kind: "home page", path: "/", heading: /reddit.s job posts/i },
  { kind: "job", path: `/jobs/${SAMPLE_JOBS.safeRemote.id}`, heading: SAMPLE_JOBS.safeRemote.title },
  { kind: "all jobs", path: "/all-jobs", heading: /all jobs/i },
  { kind: "role", path: "/roles/web-development", heading: /web development jobs/i },
  { kind: "remote", path: "/remote", heading: /remote jobs/i },
  { kind: "country", path: "/remote/pakistan", heading: /remote jobs in pakistan/i },
  { kind: "subreddit", path: "/r/forhire", heading: /r\/forhire/i },
  { kind: "stats", path: "/stats", heading: /by the numbers/i },
  { kind: "monthly report", path: "/stats/2026-11", heading: /november 2026/i },
  { kind: "scam guide", path: "/guides/reddit-job-scams", heading: /reddit job scams/i },
  { kind: "best subreddits guide", path: "/guides/best-subreddits-for-jobs", heading: /best subreddits for jobs/i },
  { kind: "safest subreddits guide", path: "/guides/safest-job-subreddits", heading: /safest job subreddits/i },
  { kind: "Wrapped", path: "/wrapped/2026", heading: /wrapped 2026/i },
  { kind: "channels", path: "/channels", heading: /country channels/i },
  { kind: "country channel", path: "/channels/pakistan", heading: /jobs channel/i },
  { kind: "newsletter", path: "/newsletter", heading: /weekly email/i },
  { kind: "scam checker", path: "/scam-checker", heading: /is this job a scam/i },
  { kind: "press", path: "/press", heading: /press/i },
  { kind: "about", path: "/about", heading: /how it works/i },
  { kind: "privacy", path: "/privacy", heading: /privacy/i },
  { kind: "removal", path: "/removal", heading: /request removal/i },
];

for (const { kind, path, heading } of PAGES) {
  test(`the ${kind} page opens without errors`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));

    const response = await page.goto(path);
    expect(response?.status()).toBe(200);

    // The Feedback button only does something once React has hydrated the page. A component that throws while it
    // does so swaps the page for the error screen, which has no such button, so that ends the wait too.
    const failed = page.getByRole("heading", { name: "this page didn't load" });
    await expect(async () => {
      if (await failed.isVisible()) return;
      await page.getByRole("button", { name: "Feedback", exact: true }).click({ timeout: 1000 });
      await expect(page.getByRole("dialog", { name: "Feedback on this website" })).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 20_000 });
    await page.keyboard.press("Escape");

    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    expect(errors).toEqual([]);
  });
}

// The two lines of these headings are blocks, so without a space between them the text crawlers read runs together
// ("web development jobsfrom Reddit").
for (const { path, text } of [
  { path: "/", text: "reddit's job posts, minus the noise." },
  { path: "/roles/web-development", text: "web development jobs from Reddit, hiring posts only" },
  { path: "/r/forhire", text: "r/forhire hiring posts only" },
  { path: "/all-jobs", text: "all jobs Every open hiring post from Reddit" },
  { path: "/wrapped/2026", text: "reddit hiring wrapped 2026" },
]) {
  test(`the main heading on ${path} has a space between its lines`, async ({ page }) => {
    await page.goto(path);
    expect(await page.getByRole("heading", { level: 1 }).evaluate((h1) => h1.textContent)).toBe(text);
  });
}

test("the launch directories' badges are on the homepage and the press page only, with their size set", async ({ page }) => {
  for (const path of ["/", "/press"]) {
    await page.goto(path);
    const badges = page.getByRole("region", { name: "Listed on" }).getByRole("img");
    await expect(badges).toHaveCount(9);
    for (const badge of await badges.all()) {
      await expect(badge).toHaveAttribute("width", /^\d+$/);
      await expect(badge).toHaveAttribute("height", "32");
    }
    for (const link of await page.getByRole("region", { name: "Listed on" }).getByRole("link").all()) {
      await expect(link).toHaveAttribute("rel", "noopener");
    }
  }
  await page.goto("/about");
  await expect(page.getByRole("img", { name: /Featured on|PeerPush|Startups Lab|dropyoururl/ })).toHaveCount(0);
});

// Applicants took an address on a job page for the employer's, and sent it their CVs.
test("a job page shows no contact address, only a link to the removal page that has it", async ({ page }) => {
  await page.goto(`/jobs/${SAMPLE_JOBS.safeRemote.id}`);
  expect(await page.content()).not.toContain(REMOVAL_EMAIL);
  await page.getByRole("contentinfo").getByRole("link", { name: "Request removal" }).click();
  await expect(page).toHaveURL(/\/removal$/);
  await expect(page.getByRole("heading", { name: /not the employer/i })).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: REMOVAL_EMAIL })).toBeVisible();
});

test("every other page in the sitemap returns 200", async ({ request }) => {
  const headers = { "cf-connecting-ip": address };
  const sitemap = await request.get("/sitemap.xml", { headers });
  expect(sitemap.status()).toBe(200);
  const paths = [...(await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map(([, loc]) => new URL(loc).pathname)
    .filter((path) => !path.startsWith("/jobs/"));
  // So that a sitemap that lost its pages (or a pattern that stopped matching) can't pass with nothing to check.
  expect(paths).toEqual(expect.arrayContaining(["/", "/about", "/all-jobs", "/channels", "/stats"]));

  const bad: string[] = [];
  const queue = [...paths];
  const check = async () => {
    for (let path = queue.shift(); path !== undefined; path = queue.shift()) {
      // A redirect is a failure too: the sitemap should list each page's own address.
      const response = await request.get(path, { headers, maxRedirects: 0 });
      if (response.status() !== 200) bad.push(`${path} ${response.status()}`);
    }
  };
  await Promise.all(Array.from({ length: 4 }, check));
  expect(bad).toEqual([]);
});

test("the all jobs pages have a picture for shared links", async ({ request }) => {
  const html = await (await request.get("/all-jobs", { headers: { "cf-connecting-ip": address } })).text();
  expect(html).toMatch(/<meta property="og:image" content="[^"]*\/opengraph-image[^"]*"/);
});
