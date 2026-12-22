// "Applied" marks: kept in the browser while signed out, moved into the account on sign-up, shown on every device
// signed in to it, and undone on screen when the account can't be saved to. The real Worker and accounts database.

import { expect, test, type Page } from "@playwright/test";
import { quietNewsletterPrompt, sql, uniqueEmail, visitorIp } from "./env";
import { SAMPLE_JOBS } from "./sample-jobs";

let counter = 0;
const PASSWORD = "correct horse battery";
const job = SAMPLE_JOBS.safeRemote;

test.beforeEach(async ({ context }, testInfo) => {
  await context.setExtraHTTPHeaders({ "cf-connecting-ip": visitorIp(9, testInfo.workerIndex, counter++) });
  await quietNewsletterPrompt(context);
});

const dialog = (page: Page) => page.getByRole("dialog");
const headerButton = (page: Page, name: "Sign in" | "Account") =>
  page.getByRole("banner").getByRole("button", { name, exact: true }).filter({ visible: true });
const card = (page: Page) => page.getByRole("article", { name: job.title, exact: true });
const tick = (page: Page) => card(page).getByRole("checkbox", { name: `Applied to ${job.title}` });
/** The checkbox itself is visually hidden; a person clicks its label. */
const clickTick = (page: Page) => card(page).getByText("Applied", { exact: false }).last().click();

/** The older posts section only appears once the full list has loaded, so the board's controls work. */
async function boardReady(page: Page) {
  await expect(page.getByText("Show older posts")).toBeVisible();
}

async function openBoard(page: Page) {
  await page.goto("/");
  await boardReady(page);
}

async function submitCredentials(page: Page, email: string, button: "Create account" | "Sign in") {
  await dialog(page).getByLabel("Email").fill(email);
  await dialog(page).getByLabel("Password").fill(PASSWORD);
  await dialog(page).getByRole("button", { name: button, exact: true }).click();
  await expect(dialog(page)).toContainText(`Signed in as ${email}`);
}

/** Waits until the page has loaded the account's marks: until then a tick would only be kept in the browser. */
async function accountConnected(page: Page) {
  await expect.poll(() => page.evaluate(() => localStorage.getItem("only-hiring:account-applied"))).not.toBeNull();
}

async function signUp(page: Page, email: string) {
  await headerButton(page, "Sign in").click();
  await dialog(page).getByRole("button", { name: "Create an account" }).click();
  await submitCredentials(page, email, "Create account");
  await accountConnected(page);
  await dialog(page).getByRole("button", { name: "Close" }).click();
  await expect(dialog(page)).toBeHidden();
}

async function savedMarks(email: string) {
  const rows = await sql<{ job_id: string }>(
    `select m.job_id from applied_job m join "user" u on u.id = m.user_id where u.email = $1`,
    [email],
  );
  return rows.map((r) => r.job_id);
}

test("a mark made signed out survives sign-up, reaches another browser and can be removed", async ({ page, browser }, testInfo) => {
  await openBoard(page);
  await expect(tick(page)).not.toBeChecked();
  await clickTick(page);
  await expect(tick(page)).toBeChecked();
  // The nudge to sign up that follows the first mark.
  await expect(dialog(page).getByRole("heading", { name: "Save the jobs you apply to" })).toBeVisible();
  await dialog(page).getByRole("button", { name: "Not now" }).click();
  await expect(dialog(page)).toBeHidden();

  await page.reload();
  await boardReady(page);
  await expect(tick(page)).toBeChecked();

  const email = uniqueEmail("applied");
  await signUp(page, email);
  await expect.poll(() => savedMarks(email)).toEqual([job.id]);
  await expect(tick(page)).toBeChecked();
  await page.reload();
  await boardReady(page);
  await expect(headerButton(page, "Account")).toBeVisible();
  await expect(tick(page)).toBeChecked();

  const second = await browser.newContext();
  try {
    await second.setExtraHTTPHeaders({ "cf-connecting-ip": visitorIp(9, testInfo.workerIndex, counter++) });
    await quietNewsletterPrompt(second);
    const other = await second.newPage();
    await openBoard(other);
    await expect(tick(other)).not.toBeChecked();
    await headerButton(other, "Sign in").click();
    await submitCredentials(other, email, "Sign in");
    await dialog(other).getByRole("button", { name: "Close" }).click();
    await expect(tick(other)).toBeChecked();

    await clickTick(other);
    await expect(tick(other)).not.toBeChecked();
    await expect.poll(() => savedMarks(email)).toEqual([]);
    await other.reload();
    await boardReady(other);
    await expect(headerButton(other, "Account")).toBeVisible();
    await expect(tick(other)).not.toBeChecked();
  } finally {
    await second.close();
  }
});

test("unticking a job sticks when the page reloads before the server answers", async ({ page }) => {
  await openBoard(page);
  const email = uniqueEmail("applied-reload");
  await signUp(page, email);
  await clickTick(page);
  await expect.poll(() => savedMarks(email)).toEqual([job.id]);
  await page.reload();
  await boardReady(page);
  await expect(tick(page)).toBeChecked();

  // The server gets the change, but its answer never reaches the page.
  await page.route("**/api/applied", async (route) => void (await route.fetch()));
  await clickTick(page);
  await expect(tick(page)).not.toBeChecked();
  await expect.poll(() => savedMarks(email)).toEqual([]);
  await page.reload();
  await boardReady(page);
  await expect(headerButton(page, "Account")).toBeVisible();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("only-hiring:account-applied"))).not.toContain(job.id);
  await expect(tick(page)).not.toBeChecked();
});

test("a tick the account couldn't save is undone", async ({ page }) => {
  await openBoard(page);
  const email = uniqueEmail("applied-fail");
  await signUp(page, email);
  await expect(tick(page)).not.toBeChecked();

  // Holds the save until the tick has been seen on screen, then fails it.
  let fail = () => {};
  const held = new Promise<void>((resolve) => (fail = resolve));
  const attempts: unknown[] = [];
  await page.route("**/api/applied", async (route) => {
    attempts.push(route.request().postDataJSON());
    await held;
    await route.fulfill({ status: 500, json: { error: "down" } });
  });

  await clickTick(page);
  await expect(tick(page)).toBeChecked();
  await expect.poll(() => attempts).toEqual([{ add: [job.id] }]);
  fail();

  await expect(tick(page)).not.toBeChecked();
  expect(await savedMarks(email)).toEqual([]);
});
