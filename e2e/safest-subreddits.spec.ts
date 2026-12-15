// The safest job subreddits of 2026 (/guides/safest-job-subreddits): the ranking, each listed subreddit's anchor and
// share page with its card, and the links to it. The figures come from the committed src/lib/wrapped-2026.json, the
// same snapshot as /wrapped/2026, so the expected order is worked out from there.

import { expect, test } from "@playwright/test";
import wrapped from "../src/lib/wrapped-2026.json";
import { quietNewsletterPrompt } from "./env";

const PATH = "/guides/safest-job-subreddits";

// The ranking as src/lib/wrapped.ts defines it, recomputed so a change there that breaks the guide is caught.
const ranked = wrapped.subreddits
  .filter((s) => s.hiring >= wrapped.thresholds.minSubHiring)
  .sort((a, b) => a.warned / a.hiring - b.warned / b.hiring || b.hiring - a.hiring || a.name.localeCompare(b.name));
const average = wrapped.scam.warned / wrapped.hiring;
const listed = ranked.filter((s) => s.warned / s.hiring <= average && s.hiring / s.read >= 0.25).slice(0, 10);
const [top] = listed;
const slug = top.name.toLowerCase();

test.beforeEach(async ({ context }) => {
  await quietNewsletterPrompt(context);
});

test("ranks the subreddits, with Key facts, a method and an FAQ for search", async ({ page }) => {
  await page.goto(PATH);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("the safest job subreddits");
  await expect(page.getByRole("heading", { name: "Key facts" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "How we ranked them" })).toBeVisible();

  // The list, in order, each with an anchor.
  const items = page.getByRole("region", { name: "The list" }).locator("ol > li");
  await expect(items).toHaveCount(listed.length);
  for (const [i, s] of listed.entries()) {
    await expect(items.nth(i)).toHaveAttribute("id", `r-${s.name.toLowerCase()}`);
    await expect(items.nth(i).getByRole("heading")).toContainText(`${i + 1}. r/${s.name}`);
  }

  // Every ranked subreddit is in the table, in the same order as Wrapped.
  const rows = page.getByRole("table").locator("tbody tr");
  await expect(rows).toHaveCount(ranked.length);
  await expect(rows.first().getByRole("rowheader")).toContainText(`r/${ranked[0].name}`);
  await expect(rows.last().getByRole("rowheader")).toContainText(`r/${ranked.at(-1)!.name}`);

  const graph = await page.locator('script[type="application/ld+json"]').allTextContents();
  const faq = graph.map((t) => JSON.parse(t)).flatMap((d) => d["@graph"] ?? [d]).find((n) => n["@type"] === "FAQPage");
  expect(faq?.mainEntity.length).toBeGreaterThanOrEqual(4);
  const og = await page.locator('meta[property="og:image"]').getAttribute("content");
  expect(og).toMatch(/\/guides\/safest-job-subreddits\/og\.png$/);
});

test("each listed subreddit has a share page with its own card", async ({ page, request }) => {
  await page.goto(`${PATH}/${slug}`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(`r/${top.name}`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("made the safest job subreddits of 2026");
  const og = await page.locator('meta[property="og:image"]').getAttribute("content");
  expect(og).toMatch(new RegExp(`/guides/safest-job-subreddits/${slug}/og\\.png$`));
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  const reddit = page.getByRole("link", { name: "Reddit", exact: true });
  await expect(reddit).toHaveAttribute("href", /utm_campaign%3Dsafest-subreddits-2026/);

  await page.getByRole("link", { name: "See the whole list" }).click();
  await expect(page).toHaveURL(new RegExp(`${PATH}#r-${slug}$`));
  await expect(page.locator(`#r-${slug}`)).toBeInViewport();

  for (const image of [`${PATH}/${slug}/og.png`, `${PATH}/og.png`]) {
    const res = await request.get(image);
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("image/png");
  }
  const unlisted = ranked.find((s) => !listed.includes(s));
  if (unlisted) expect((await request.get(`${PATH}/${unlisted.name.toLowerCase()}`)).status()).toBe(404);
});

test("the sitemap, llms.txt, press, Wrapped and subreddit pages link to it", async ({ page, request }) => {
  expect(await (await request.get("/sitemap.xml")).text()).toContain(`${PATH}</loc>`);
  expect(await (await request.get("/llms.txt")).text()).toContain("The safest job subreddits of 2026");

  await page.goto("/press");
  await expect(page.getByRole("heading", { name: "Safest job subreddits" })).toBeVisible();

  await page.goto("/wrapped/2026");
  await expect(page.locator("#safest").locator("..").getByRole("link", { name: "the safest job subreddits of 2026" })).toHaveAttribute(
    "href",
    PATH,
  );

  await page.goto("/r/hiring");
  await expect(page.getByRole("link", { name: "the safest job subreddits of 2026" })).toHaveAttribute("href", `${PATH}#r-hiring`);
});
