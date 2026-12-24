// Signed-in activity (user_activity, db/schema.sql): sign-ins counted by the auth hook, and the visits, page views
// and active time the browser sends to /api/activity (src/lib/activity.ts).

import { expect, test, type Page } from "@playwright/test";
import { quietNewsletterPrompt, sql, uniqueEmail as anyEmail, visitorIp } from "./env";

let counter = 0;
const uniqueEmail = () => anyEmail("activity");
const PASSWORD = "correct horse battery";

test.beforeEach(async ({ context }, testInfo) => {
  const n = counter++;
  await context.setExtraHTTPHeaders({ "cf-connecting-ip": visitorIp(2, testInfo.workerIndex, n) });
  await quietNewsletterPrompt(context);
});

type Row = { sign_ins: number; visits: number; page_views: number; active_seconds: number; last_sign_in_at: string | null; last_seen_at: string | null };

async function activity(email: string): Promise<Row | undefined> {
  const rows = await sql<Row>(
    `SELECT a.sign_ins, a.visits, a.page_views, a.active_seconds, a.last_sign_in_at, a.last_seen_at
       FROM user_activity a JOIN "user" u ON u.id = a.user_id
      WHERE u.email = $1 AND a.day = (now() AT TIME ZONE 'UTC')::date`,
    [email],
  );
  return rows[0];
}

const dialog = (page: Page) => page.getByRole("dialog");
const headerButton = (page: Page, name: "Sign in" | "Account") =>
  page.getByRole("banner").getByRole("button", { name, exact: true }).filter({ visible: true });

async function signUp(page: Page, email: string) {
  await page.goto("/");
  await headerButton(page, "Sign in").click();
  await dialog(page).getByRole("button", { name: "Create an account" }).click();
  await dialog(page).getByLabel("Email").fill(email);
  await dialog(page).getByLabel("Password").fill(PASSWORD);
  await dialog(page).getByRole("button", { name: "Create account", exact: true }).click();
  await expect(dialog(page)).toContainText(`Signed in as ${email}`);
}

/** What the browser does when the tab is switched away from or closed. */
async function hideTab(page: Page) {
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

test("counts each sign-in, and when it was", async ({ page }) => {
  const email = uniqueEmail();
  await signUp(page, email);
  await expect.poll(async () => (await activity(email))?.sign_ins).toBe(1);

  await dialog(page).getByRole("button", { name: "Sign out" }).click();
  await expect(headerButton(page, "Sign in")).toBeVisible();
  await headerButton(page, "Sign in").click();
  await dialog(page).getByLabel("Email").fill(email);
  await dialog(page).getByLabel("Password").fill(PASSWORD);
  await dialog(page).getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(dialog(page)).toContainText(`Signed in as ${email}`);

  await expect.poll(async () => (await activity(email))?.sign_ins).toBe(2);
  const row = await activity(email);
  expect(Date.now() - new Date(row!.last_sign_in_at!).getTime()).toBeLessThan(60_000);
});

test("sends visits, page views and active time when the tab is hidden", async ({ page }) => {
  const email = uniqueEmail();
  await signUp(page, email);
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeHidden();

  // A second page, reached in the page (a full load would hide the first page as it unloads, and send its counts
  // then), and a few seconds of use (counted in 5-second steps while there's input).
  await page.getByRole("banner").getByRole("link", { name: "How it works" }).filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/about\/?$/);
  for (let i = 0; i < 7; i++) {
    await page.mouse.move(100 + i * 10, 200);
    // eslint-disable-next-line playwright/no-wait-for-timeout -- it measures active seconds, so real time has to pass
    await page.waitForTimeout(1000);
  }
  await hideTab(page);

  await expect.poll(async () => (await activity(email))?.page_views ?? 0).toBeGreaterThanOrEqual(2);
  const row = (await activity(email))!;
  expect(row.visits).toBe(1);
  expect(row.active_seconds).toBeGreaterThanOrEqual(5);
  expect(row.last_seen_at).toBeTruthy();
});

test("an anonymous visitor can't send activity", async ({ request }) => {
  const res = await request.post("/api/activity", { data: { views: 5, seconds: 60 } });
  expect(res.status()).toBe(401);
});
