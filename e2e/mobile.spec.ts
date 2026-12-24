// The site on a phone (Playwright's Pixel 7), where the header's links are behind a menu button and the filters are in a
// bottom sheet: the menu, the sheet, opening a job from the board, and no sideways scrolling. The sample jobs
// (sample-jobs.ts) are dated relative to the setup, so they're on the board.

import { devices, expect, test, type Page } from "@playwright/test";
import { quietNewsletterPrompt, visitorIp } from "./env";
import { SAMPLE_JOBS } from "./sample-jobs";

// Everything about the phone but the browser type, which stays the config's Chromium.
const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = devices["Pixel 7"];
test.use({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch });

let counter = 0;

test.beforeEach(async ({ context }, testInfo) => {
  const n = counter++;
  await context.setExtraHTTPHeaders({ "cf-connecting-ip": visitorIp(11, testInfo.workerIndex, n) });
  await quietNewsletterPrompt(context);
});

const jobLink = (page: Page, title: string) => page.getByRole("link", { name: title, exact: true });
const menu = (page: Page) => page.getByRole("dialog", { name: "Menu" });
const sheet = (page: Page) => page.getByRole("dialog", { name: "Filters" });

/** Opens the homepage and waits for the full list, which replaces the server's preview and brings the older posts. */
async function openBoard(page: Page) {
  await page.goto("/");
  await expect(page.getByText("Show older posts")).toBeVisible();
}

/** Taps a button until its dialog shows: a tap before React has hydrated does nothing. */
async function openDialog(page: Page, button: "Menu" | "Filters") {
  const dialog = button === "Menu" ? menu(page) : sheet(page);
  await expect(async () => {
    if (!(await dialog.isVisible())) await page.getByRole("button", { name: button, exact: true }).tap();
    await expect(dialog).toBeVisible({ timeout: 1000 });
  }).toPass();
}

/** The page is no wider than the screen, so it can't be scrolled sideways. */
async function expectNoSidewaysScroll(page: Page) {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth))
    .toBeLessThanOrEqual(0);
}

test("the menu opens, and one of its links goes to the right page", async ({ page }) => {
  await openBoard(page);
  await expectNoSidewaysScroll(page);

  await openDialog(page, "Menu");
  await expectNoSidewaysScroll(page);
  // An open dialog sits above the page and doesn't widen it, so the menu's own width is checked too.
  await expect.poll(() => menu(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);

  await menu(page).getByRole("link", { name: "How it works" }).tap();
  await expect(page).toHaveURL(/\/about$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(menu(page)).toBeHidden();
});

test("the filter sheet opens, a filter changes the results, and the sheet closes", async ({ page }) => {
  await openBoard(page);
  await expect(jobLink(page, SAMPLE_JOBS.safeRemote.title)).toBeVisible();
  await expect(jobLink(page, SAMPLE_JOBS.safeHybrid.title)).toBeVisible();

  await openDialog(page, "Filters");
  const remote = sheet(page).getByRole("group", { name: "Work mode" }).getByRole("button", { name: /^Remote/ });
  await remote.tap();
  await expect(remote).toHaveAttribute("aria-pressed", "true");
  await sheet(page).getByRole("button", { name: /^Show \d[\d,]* jobs?$/ }).tap();
  await expect(sheet(page)).toBeHidden();

  await expect(page.getByText("match", { exact: true })).toBeVisible();
  await expect(jobLink(page, SAMPLE_JOBS.safeRemote.title)).toBeVisible();
  await expect(jobLink(page, SAMPLE_JOBS.safeHybrid.title)).toBeHidden();
});

test("a job opens from the board, and its Reddit button is visible", async ({ page }) => {
  await openBoard(page);
  await jobLink(page, SAMPLE_JOBS.safeRemote.title).tap();

  await expect(page).toHaveURL(new RegExp(`/jobs/${SAMPLE_JOBS.safeRemote.id}/?$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(SAMPLE_JOBS.safeRemote.title);
  const reddit = page.getByRole("complementary", { name: "Apply" }).getByRole("link", { name: /View on Reddit/ });
  await expect(reddit).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test("widening the screen closes the filter sheet and leaves the page usable", async ({ page }) => {
  await openBoard(page);
  await openDialog(page, "Filters");

  // A tablet turned sideways: the filters are beside the list here.
  await page.setViewportSize({ width: 1180, height: 820 });

  await expect(page.locator("dialog[open]")).toHaveCount(0);
  const remote = page
    .getByRole("complementary", { name: "Filters" })
    .getByRole("group", { name: "Work mode" })
    .getByRole("button", { name: /^Remote/ });
  await remote.click();
  await expect(remote).toHaveAttribute("aria-pressed", "true");
});
