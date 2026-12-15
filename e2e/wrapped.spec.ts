// Reddit Hiring Wrapped (/wrapped/<year>): the story of cards, each card's own page and its two images, and the links
// to it from the sitemap, llms.txt and the home page. The figures come from the committed src/lib/wrapped-<year>.json,
// not the fixture jobs, so they're read from there.

import { expect, test } from "@playwright/test";
import wrapped from "../src/lib/wrapped-2026.json";
import { quietNewsletterPrompt } from "./env";

const PATH = "/wrapped/2026";
const pct = (part: number, whole: number) => `${Math.round((part / whole) * 100)}%`;

test.beforeEach(async ({ context }) => {
  await quietNewsletterPrompt(context);
});

test("the story pages through its cards, with Key facts and an FAQ for search", async ({ page }) => {
  await page.goto(PATH);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("wrapped 2026");
  await expect(page.getByRole("heading", { name: "Key facts" })).toBeVisible();
  await expect(page.getByText(`${wrapped.read.toLocaleString("en-GB")} posts read`).first()).toBeVisible();

  const story = page.getByRole("region", { name: "Wrapped cards" });
  const slides = story.locator('[aria-roledescription="slide"]');
  const count = await slides.count();
  expect(count).toBeGreaterThanOrEqual(10);
  await expect(story.getByText(`1 / ${count}`)).toBeVisible();

  // The second card: the share of posts that were hiring.
  await story.getByRole("button", { name: "Next", exact: true }).click();
  await expect(story.getByText(`2 / ${count}`)).toBeVisible();
  await expect(slides.nth(1)).toBeInViewport();
  await expect(slides.nth(1).getByRole("heading")).toContainText(pct(wrapped.hiring, wrapped.read));

  // Jumping to the last card from the progress bar.
  await story.getByRole("button", { name: new RegExp(`^Card ${count} of ${count}`) }).click();
  await expect(story.getByText(`${count} / ${count}`)).toBeVisible();
  await expect(story.getByRole("button", { name: "Next", exact: true })).toBeDisabled();

  // Every card's Save image link is its phone-sized story image.
  const save = slides.first().getByRole("link", { name: "Save image" });
  await expect(save).toHaveAttribute("href", `${PATH}/intro/story.png`);

  await expect(page.getByRole("heading", { name: "the safest job subreddits of 2026" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "the scam scripts of 2026" })).toBeVisible();

  const graph = await page.locator('script[type="application/ld+json"]').allTextContents();
  const faq = graph.map((t) => JSON.parse(t)).flatMap((d) => d["@graph"] ?? [d]).find((n) => n["@type"] === "FAQPage");
  expect(faq?.mainEntity.length).toBeGreaterThanOrEqual(4);
});

test("each card has its own page, with the card as its link preview", async ({ page, request }) => {
  await page.goto(`${PATH}/safest-subreddit`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("had the fewest scams");
  const og = await page.locator('meta[property="og:image"]').getAttribute("content");
  expect(og).toMatch(/\/wrapped\/2026\/safest-subreddit\/og\.png$/);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await page.getByRole("link", { name: "See every card" }).click();
  await expect(page).toHaveURL(new RegExp(`${PATH}$`));

  for (const image of ["og.png", "story.png"]) {
    const res = await request.get(`${PATH}/safest-subreddit/${image}`);
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("image/png");
  }
  expect((await request.get(`${PATH}/no-such-card`)).status()).toBe(404);
});

test("the sitemap, llms.txt and the home page link to it", async ({ page, request }) => {
  expect(await (await request.get("/sitemap.xml")).text()).toContain(`${PATH}</loc>`);
  expect(await (await request.get("/llms.txt")).text()).toContain("Reddit Hiring Wrapped 2026");
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Reddit Hiring Wrapped 2026" })).toHaveAttribute("href", PATH);
});
