// The homepage when the full job list (/api/board) can't be fetched: the server's first jobs stay, a filtered link says
// the list didn't load, and a reload once the connection is back shows the filtered jobs. The sample jobs
// (sample-jobs.ts) are dated relative to the setup, so they're on the board.

import { expect, test, type Page } from "@playwright/test";
import { quietNewsletterPrompt, visitorIp } from "./env";
import { SAMPLE_JOBS } from "./sample-jobs";

let counter = 0;

test.beforeEach(async ({ context }, testInfo) => {
  const n = counter++;
  await context.setExtraHTTPHeaders({ "cf-connecting-ip": visitorIp(12, testInfo.workerIndex, n) });
  await quietNewsletterPrompt(context);
});

const BOARD_API = "**/api/board";
const jobLink = (page: Page, title: string) => page.getByRole("link", { name: title, exact: true });

/** Cuts off the job list, counting the requests that were refused. */
async function blockBoard(page: Page) {
  const blocked = { count: 0 };
  await page.route(BOARD_API, async (route) => {
    blocked.count++;
    await route.abort("connectionfailed");
  });
  return blocked;
}

test("the home page still shows its first jobs", async ({ page }) => {
  const blocked = await blockBoard(page);
  await page.goto("/");

  // The list is fetched on the first key press or after a while idle: wait until that has been tried and refused.
  await expect
    .poll(async () => {
      await page.keyboard.press("Shift");
      return blocked.count;
    })
    .toBeGreaterThan(0);

  await expect(jobLink(page, SAMPLE_JOBS.safeRemote.title)).toBeVisible();
  await expect(jobLink(page, SAMPLE_JOBS.safeHybrid.title)).toBeVisible();
});

test("a filtered link says the list didn't load, and works after reloading", async ({ page }) => {
  const blocked = await blockBoard(page);
  // Remote web development: the React job matches, the hybrid bike shop one doesn't.
  await page.goto("/?role=web_development&mode=remote");

  await expect(page.getByText("The rest of the list didn't load. Reload the page to try again.")).toBeVisible();
  expect(blocked.count).toBeGreaterThan(0);
  await expect(jobLink(page, SAMPLE_JOBS.safeRemote.title)).toBeHidden();

  await page.unroute(BOARD_API);
  await page.reload();

  await expect(page.getByText("match", { exact: true })).toBeVisible();
  await expect(jobLink(page, SAMPLE_JOBS.safeRemote.title)).toBeVisible();
  await expect(jobLink(page, SAMPLE_JOBS.safeWebHybrid.title)).toBeHidden();
});

test("a filtered link's headline doesn't go on saying it's loading", async ({ page }) => {
  await blockBoard(page);
  await page.goto("/?role=web_development");

  await expect(page.getByText("Couldn't load jobs", { exact: true })).toBeVisible();
  await expect(page.getByText("Loading jobs…")).toBeHidden();
});
