// Finding a job on the homepage board: searching, filtering by role and work mode, the URL that keeps those filters,
// and clearing them. The sample jobs (sample-jobs.ts) are dated relative to the setup, so they're on the board.

import { expect, test, type Page } from "@playwright/test";
import { BASE_URL, quietNewsletterPrompt, visitorIp } from "./env";
import { SAMPLE_JOBS, sampleJobs } from "./sample-jobs";
import { ROLE_LABELS, WORK_MODE_LABELS } from "../src/lib/labels";

let counter = 0;

test.beforeEach(async ({ context }, testInfo) => {
  const n = counter++;
  await context.setExtraHTTPHeaders({ "cf-connecting-ip": visitorIp(4, testInfo.workerIndex, n) });
  await quietNewsletterPrompt(context);
});

type SampleJob = { id: string; job_title: string; reddit_url: string; role_category: string; work_mode: string };
const sample = sampleJobs(new Date()) as unknown as SampleJob[];
const job = (id: string): SampleJob => {
  const found = sample.find((j) => j.id === id);
  if (!found) throw new Error(`No sample job ${id}`);
  return found;
};

const safeRemote = job(SAMPLE_JOBS.safeRemote.id);
const safeHybrid = job(SAMPLE_JOBS.safeHybrid.id);
const safeWebHybrid = job(SAMPLE_JOBS.safeWebHybrid.id);
const possibleScam = job(SAMPLE_JOBS.possibleScam.id);

const remoteRole = ROLE_LABELS[safeRemote.role_category];
const remoteMode = WORK_MODE_LABELS[safeRemote.work_mode];

const searchBox = (page: Page) => page.getByRole("searchbox", { name: "Search jobs" });
/** The filter panel beside the list (on a narrow screen it lives in a dialog, which this test doesn't open). */
const filters = (page: Page) => page.getByRole("complementary", { name: "Filters" });
const jobLink = (page: Page, title: string) => page.getByRole("link", { name: title, exact: true });
const card = (page: Page, title: string) => page.getByRole("article", { name: title, exact: true });
const facetButton = (page: Page, group: string, label: string) =>
  filters(page)
    .getByRole("group", { name: group, exact: true })
    .getByRole("button", { name: new RegExp(`^${label}`) });

/** Opens the homepage and waits for the board's search box. */
async function openBoard(page: Page) {
  await page.goto("/");
  await expect(searchBox(page)).toBeVisible();
}

/**
 * The server sends only an unfiltered preview; the list filters apply once /api/board has loaded and the summary says
 * the results match. Until then the filtered board is a loading message, so this waits for the real filtered list.
 */
async function filteredBoardReady(page: Page) {
  await expect(page.getByText("match", { exact: true })).toBeVisible();
}

/** Taps a filter option, opening the role list first if the option is behind "Show N more roles". */
async function pick(page: Page, group: string, label: string) {
  const option = facetButton(page, group, label);
  if ((await option.count()) === 0) {
    await filters(page)
      .getByRole("group", { name: group, exact: true })
      .getByRole("button", { name: /Show \d+ more/ })
      .click();
  }
  await option.click();
  await expect(option).toHaveAttribute("aria-pressed", "true");
}

test("searching a job's title shows it and hides an unrelated job", async ({ page }) => {
  await openBoard(page);

  await searchBox(page).fill(safeRemote.job_title);
  await filteredBoardReady(page);

  await expect(jobLink(page, safeRemote.job_title)).toBeVisible();
  await expect(jobLink(page, safeHybrid.job_title)).toBeHidden();
  // The card links to that job's own Reddit post. The address is checked, not opened: no real Reddit here.
  await expect(card(page, safeRemote.job_title).getByRole("link", { name: /View on Reddit/ })).toHaveAttribute(
    "href",
    safeRemote.reddit_url,
  );
});

test("role and work mode together show only jobs matching both", async ({ page }) => {
  await openBoard(page);

  // The role alone still shows the hybrid web job.
  await pick(page, "Role", remoteRole);
  await filteredBoardReady(page);
  await expect(jobLink(page, safeRemote.job_title)).toBeVisible();
  await expect(jobLink(page, safeWebHybrid.job_title)).toBeVisible();

  await pick(page, "Work mode", remoteMode);
  await filteredBoardReady(page);

  await expect(jobLink(page, safeRemote.job_title)).toBeVisible();
  // Web development, but hybrid: only the work mode filter excludes it.
  await expect(jobLink(page, safeWebHybrid.job_title)).toBeHidden();
  // Remote, but marketing: only the role filter excludes it.
  await expect(jobLink(page, possibleScam.job_title)).toBeHidden();
  // Excluded by both.
  await expect(jobLink(page, safeHybrid.job_title)).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`role=${safeRemote.role_category}`));
  await expect(page).toHaveURL(new RegExp(`mode=${safeRemote.work_mode}`));
});

test("reloading keeps the same filters and results", async ({ page }) => {
  await openBoard(page);
  await pick(page, "Role", remoteRole);
  await pick(page, "Work mode", remoteMode);
  await filteredBoardReady(page);
  await expect(jobLink(page, safeRemote.job_title)).toBeVisible();
  await expect(jobLink(page, safeWebHybrid.job_title)).toBeHidden();
  await expect(page).toHaveURL(/mode=/);

  await page.reload();
  await filteredBoardReady(page);

  await expect(facetButton(page, "Role", remoteRole)).toHaveAttribute("aria-pressed", "true");
  await expect(facetButton(page, "Work mode", remoteMode)).toHaveAttribute("aria-pressed", "true");
  await expect(jobLink(page, safeRemote.job_title)).toBeVisible();
  await expect(jobLink(page, safeWebHybrid.job_title)).toBeHidden();
  await expect(jobLink(page, possibleScam.job_title)).toBeHidden();
});

test("the same link in a fresh browser shows the same results", async ({ page, browser }, testInfo) => {
  await openBoard(page);
  await pick(page, "Role", remoteRole);
  await pick(page, "Work mode", remoteMode);
  await filteredBoardReady(page);
  await expect(jobLink(page, safeRemote.job_title)).toBeVisible();
  const shared = page.url();
  expect(shared).toContain("role=");
  expect(shared).toContain("mode=");

  const fresh = await browser.newContext();
  try {
    await fresh.setExtraHTTPHeaders({ "cf-connecting-ip": visitorIp(4, testInfo.workerIndex, counter++) });
    await quietNewsletterPrompt(fresh);
    const other = await fresh.newPage();
    await other.goto(shared);
    // Wait for the fresh browser's own copy of the list to load and apply the URL's filters.
    await filteredBoardReady(other);

    await expect(facetButton(other, "Role", remoteRole)).toHaveAttribute("aria-pressed", "true");
    await expect(facetButton(other, "Work mode", remoteMode)).toHaveAttribute("aria-pressed", "true");
    await expect(jobLink(other, safeRemote.job_title)).toBeVisible();
    // Web development, hybrid: only the URL's work mode filter hides it.
    await expect(jobLink(other, safeWebHybrid.job_title)).toBeHidden();
    // Remote, marketing: only the URL's role filter hides it.
    await expect(jobLink(other, possibleScam.job_title)).toBeHidden();
    await expect(jobLink(other, safeHybrid.job_title)).toBeHidden();
  } finally {
    await fresh.close();
  }
});

test("clear filters brings the hidden jobs back", async ({ page }) => {
  await openBoard(page);
  await pick(page, "Role", remoteRole);
  await pick(page, "Work mode", remoteMode);
  await filteredBoardReady(page);
  await expect(jobLink(page, safeWebHybrid.job_title)).toBeHidden();
  await expect(jobLink(page, safeHybrid.job_title)).toBeHidden();
  await searchBox(page).fill(safeRemote.job_title);
  await expect(jobLink(page, safeHybrid.job_title)).toBeHidden();

  await page.getByRole("button", { name: "Clear filters" }).click();

  await expect(searchBox(page)).toHaveValue("");
  await expect(jobLink(page, safeRemote.job_title)).toBeVisible();
  await expect(jobLink(page, safeWebHybrid.job_title)).toBeVisible();
  await expect(jobLink(page, safeHybrid.job_title)).toBeVisible();
  await expect(jobLink(page, possibleScam.job_title)).toBeVisible();
  await expect(page).not.toHaveURL(/role=/);
  await expect(page).not.toHaveURL(/mode=/);
  await expect(page).not.toHaveURL(/q=/);
});

test("a role filter is a link to the role's page that filters the board when clicked", async ({ page, request }) => {
  // What a crawler gets: the page's HTML, with no script run.
  const html = await (await request.get("/", { headers: { "cf-connecting-ip": visitorIp(4, 0, 250) } })).text();
  const links = new Set([...html.matchAll(/<a [^>]*href="(\/(?:roles|remote|r)(?:\/[^"]*)?)"/g)].map(([, href]) => href));
  expect([...links]).toEqual(expect.arrayContaining(["/roles/web-development", "/remote", "/remote/pakistan", "/r/forhire"]));
  expect(links.size).toBeGreaterThanOrEqual(30);
  expect(html).toMatch(/<a [^>]*href="\/roles\/web-development"[^>]*role="button"/);

  await openBoard(page);
  await pick(page, "Role", remoteRole);
  await filteredBoardReady(page);
  await expect(facetButton(page, "Role", remoteRole)).toHaveAttribute("href", "/roles/web-development");
  await expect(page).toHaveURL(/\/\?role=web_development$/);

  // Space works as it does on a button, and takes the filter off again.
  await facetButton(page, "Role", remoteRole).press("Space");
  await expect(facetButton(page, "Role", remoteRole)).toHaveAttribute("aria-pressed", "false");
  await expect(page).not.toHaveURL(/role=/);
});

test("the lists under the board open the hub pages", async ({ page }) => {
  await openBoard(page);
  const browse = page.getByRole("navigation", { name: "browse jobs by" });
  await expect(browse.getByRole("link", { name: "r/forhire", exact: true })).toHaveAttribute("href", "/r/forhire");
  await browse.getByRole("link", { name: "Web development jobs" }).click();
  await expect(page).toHaveURL(/\/roles\/web-development$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("web development jobs");
});

const logo = (page: Page) => page.getByRole("banner").getByRole("link", { name: /all jobs$/ });

test("the logo clears the filters and a search still being typed", async ({ page }) => {
  await openBoard(page);
  await pick(page, "Role", remoteRole);
  await filteredBoardReady(page);
  await expect(jobLink(page, safeHybrid.job_title)).toBeHidden();

  // Clicked before the search box has written what was typed to the URL.
  await searchBox(page).fill("nothing has this");
  await logo(page).click();

  await expect(searchBox(page)).toHaveValue("");
  await expect(jobLink(page, safeHybrid.job_title)).toBeVisible();
  // Longer than the search box waits before writing.
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 500)));
  await expect(page).toHaveURL(`${BASE_URL}/`);
  await expect(searchBox(page)).toHaveValue("");

  await page.goBack();
  await expect(facetButton(page, "Role", remoteRole)).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("contentinfo").getByRole("link", { name: "All jobs", exact: true }).click();
  await expect(page).toHaveURL(`${BASE_URL}/`);
  await expect(facetButton(page, "Role", remoteRole)).toHaveAttribute("aria-pressed", "false");
});

test("ctrl-clicking the logo opens a new tab and keeps the filters", async ({ page, context }) => {
  await openBoard(page);
  await pick(page, "Role", remoteRole);
  await filteredBoardReady(page);

  const opened = context.waitForEvent("page");
  await logo(page).click({ modifiers: ["ControlOrMeta"] });
  await (await opened).close();

  await expect(page).toHaveURL(/role=/);
  await expect(facetButton(page, "Role", remoteRole)).toHaveAttribute("aria-pressed", "true");
});

test("a chosen filter that no job has can be switched off", async ({ page }) => {
  await page.goto("/?lang=Klingon&mode=remote");
  await filteredBoardReady(page);
  const chosen = facetButton(page, "Language", "Klingon");
  await expect(chosen).toHaveAttribute("aria-pressed", "true");

  await chosen.click();

  await expect(page).not.toHaveURL(/lang=/);
  await expect(page).toHaveURL(/mode=remote/);
  await expect(jobLink(page, safeRemote.job_title)).toBeVisible();
});
