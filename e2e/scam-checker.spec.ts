// The scam checker (/scam-checker, lib/scam-rules.ts): it scores pasted text in the browser, lists the red flags,
// and shares only the count of classic signs. The pasted text must never leave the page: not in a request, not in
// an analytics event, not in the share link.

import { expect, test, type Page } from "@playwright/test";
import { quietNewsletterPrompt } from "./env";

const SCAM = `Hello dear! We are hiring for simple online tasks, no experience needed. Earn $300 daily. To activate your account pay a small refundable deposit of 50 USDT. Contact me on Telegram @secret_marker_amy. Limited slots!`;
const REAL = `[Hiring] React developer to build a booking calendar for our yoga studio's website. Budget $600 fixed, paid through Upwork milestones. Share two React projects you've built. We never ask for fees or deposits.`;

type GaEvent = { name: string; params: Record<string, unknown> };

/** Stands in for Google Analytics, recording each event the page sends. */
async function fakeGtag(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { gtag: (...args: unknown[]) => void; __events: unknown[] };
    w.__events = [];
    w.gtag = (kind: unknown, name: unknown, params: unknown) => {
      if (kind === "event") w.__events.push({ name, params: params ?? {} });
    };
  });
}

test.beforeEach(async ({ context }) => {
  await quietNewsletterPrompt(context);
});

test("a scam offer gets a high score, its red flags and a share link that doesn't carry the text", async ({ page }) => {
  await fakeGtag(page);
  const sent: string[] = [];
  page.on("request", (req) => sent.push(`${req.url()} ${req.postData() ?? ""}`));

  await page.goto("/scam-checker");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("is this job a scam?");
  await page.getByLabel("Paste the job offer").fill(SCAM);
  await page.getByRole("button", { name: "Check this offer" }).click();

  const result = page.getByTestId("scam-result");
  await expect(result.getByTestId("verdict")).toHaveText("Likely a scam");
  await expect(result.getByTestId("classic-count")).toHaveText("This offer has 4 of the 5 classic scam signs.");
  const flags = result.getByTestId("flags");
  for (const id of ["fee", "chatOnly", "crypto", "vague", "tooGood", "pressure"]) {
    await expect(flags.locator(`[data-sign="${id}"]`)).toBeVisible();
  }
  await expect(flags.locator('[data-sign="rentAccount"]')).toHaveCount(0);
  await expect(flags.locator('[data-sign="fee"]')).toContainText("refundable deposit");

  // The share link carries the count and nothing else.
  const share = result.getByTestId("share-link");
  await expect(share).toHaveAttribute("href", "/scam-checker/4");
  const external = result.getByRole("link", { name: /WhatsApp/ });
  const href = decodeURIComponent((await external.getAttribute("href")) ?? "");
  expect(href).toContain("4 of the 5 classic scam signs");
  expect(href).not.toContain("secret_marker_amy");

  // Nothing the page sent or reported includes the pasted text.
  const events = await page.evaluate(() => (window as unknown as { __events: GaEvent[] }).__events);
  expect(events.find((e) => e.name === "scam_check")?.params).toEqual({ score: 0.92, signs: 6, classic: 4 });
  expect(JSON.stringify(events)).not.toContain("secret_marker_amy");
  expect(sent.join("\n")).not.toContain("secret_marker_amy");
  expect(sent.join("\n")).not.toContain("secret%5Fmarker");
});

test("a real job finds no warning signs, and a negated fee doesn't count", async ({ page }) => {
  await page.goto("/scam-checker");
  await page.getByLabel("Paste the job offer").fill(REAL);
  await page.getByRole("button", { name: "Check this offer" }).click();
  const result = page.getByTestId("scam-result");
  await expect(result.getByTestId("verdict")).toHaveText("No warning signs found");
  await expect(result.getByTestId("classic-count")).toHaveText("This offer has none of the 5 classic scam signs.");
  await expect(result.getByTestId("flags")).toHaveCount(0);
});

test("the examples run the check, and too little text asks for more", async ({ page }) => {
  await page.goto("/scam-checker");
  await page.getByRole("button", { name: "Check this offer" }).click();
  await expect(page.getByText("Paste the whole offer")).toBeVisible();
  await page.getByRole("button", { name: "a scam", exact: true }).click();
  await expect(page.getByTestId("verdict")).toHaveText("Likely a scam");
  await page.getByRole("button", { name: "a real job", exact: true }).click();
  await expect(page.getByTestId("verdict")).toHaveText("No warning signs found");
});

test("the page is described for search engines and assistants", async ({ page, request }) => {
  await page.goto("/scam-checker");
  await expect(page.getByRole("heading", { name: "Key facts" })).toBeVisible();
  const ld = await page.locator('script[type="application/ld+json"]').allTextContents();
  const graph = ld.join("\n");
  expect(graph).toContain('"FAQPage"');
  expect(graph).toContain('"WebApplication"');
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /\/scam-checker\/opengraph-image/);

  expect(await (await request.get("/sitemap.xml")).text()).toContain("/scam-checker</loc>");
  expect(await (await request.get("/llms.txt")).text()).toContain("/scam-checker");
  const guide = await request.get("/guides/reddit-job-scams");
  expect(await guide.text()).toContain('href="/scam-checker"');
});

test("a shared result has its own card and points back to the checker", async ({ page, request }) => {
  await page.goto("/scam-checker/4");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("This offer has 4 of the 5 classic scam signs.");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/scam-checker$/);
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /\/scam-checker\/4\/opengraph-image/);
  await expect(page.getByLabel("Paste the job offer")).toBeVisible();

  const card = await request.get("/scam-checker/4/opengraph-image");
  expect(card.status()).toBe(200);
  expect(card.headers()["content-type"]).toContain("image/png");
  expect((await request.get("/scam-checker/6")).status()).toBe(404);
});
