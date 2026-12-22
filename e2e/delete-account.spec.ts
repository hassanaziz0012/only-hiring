// Deleting an account: it needs the right password, signs the person out, and removes the user, their sign-in details
// and their applied marks from the accounts database.

import { expect, test, type Page } from "@playwright/test";
import { quietNewsletterPrompt, sql, uniqueEmail, visitorIp } from "./env";
import { SAMPLE_JOBS } from "./sample-jobs";

let counter = 0;
const PASSWORD = "correct horse battery";
const job = SAMPLE_JOBS.safeRemote;

test.beforeEach(async ({ context }, testInfo) => {
  await context.setExtraHTTPHeaders({ "cf-connecting-ip": visitorIp(10, testInfo.workerIndex, counter++) });
  await quietNewsletterPrompt(context);
});

const dialog = (page: Page) => page.getByRole("dialog");
const headerButton = (page: Page, name: "Sign in" | "Account") =>
  page.getByRole("banner").getByRole("button", { name, exact: true }).filter({ visible: true });
const card = (page: Page) => page.getByRole("article", { name: job.title, exact: true });

async function submitCredentials(page: Page, email: string, button: "Create account" | "Sign in") {
  await dialog(page).getByLabel("Email").fill(email);
  await dialog(page).getByLabel("Password").fill(PASSWORD);
  await dialog(page).getByRole("button", { name: button, exact: true }).click();
}

/** How many rows each table holds for this user. */
async function rowsFor(userId: string) {
  const [counts] = await sql<{ users: number; accounts: number; sessions: number; marks: number }>(
    `select (select count(*) from "user" where id = $1)::int as users,
            (select count(*) from account where "userId" = $1)::int as accounts,
            (select count(*) from session where "userId" = $1)::int as sessions,
            (select count(*) from applied_job where user_id = $1)::int as marks`,
    [userId],
  );
  return counts;
}

test("deleting an account needs the password and removes the person's data", async ({ page }) => {
  await page.goto("/");
  // Only appears once the full list has loaded, so the board's controls work.
  await expect(page.getByText("Show older posts")).toBeVisible();

  const email = uniqueEmail("delete");
  await headerButton(page, "Sign in").click();
  await dialog(page).getByRole("button", { name: "Create an account" }).click();
  await submitCredentials(page, email, "Create account");
  await expect(dialog(page)).toContainText(`Signed in as ${email}`);
  // Until the account's marks have loaded, a tick would only be kept in the browser.
  await expect.poll(() => page.evaluate(() => localStorage.getItem("only-hiring:account-applied"))).not.toBeNull();
  await dialog(page).getByRole("button", { name: "Close" }).click();

  // The checkbox itself is visually hidden; a person clicks its label.
  await card(page).getByText("Applied", { exact: false }).last().click();
  const [{ id: userId }] = await sql<{ id: string }>(`select id from "user" where email = $1`, [email]);
  await expect.poll(async () => (await rowsFor(userId)).marks).toBe(1);
  const before = await rowsFor(userId);
  expect(before).toMatchObject({ users: 1, accounts: 1, marks: 1 });
  expect(before.sessions).toBeGreaterThan(0);

  await headerButton(page, "Account").click();
  await dialog(page).getByRole("button", { name: "Delete account" }).click();
  await dialog(page).getByLabel("Password").fill("not the password");
  await dialog(page).getByRole("button", { name: "Delete account" }).click();
  await expect(dialog(page).getByRole("alert")).toHaveText("That password isn't right.");
  expect(await rowsFor(userId)).toEqual(before);

  await dialog(page).getByLabel("Password").fill(PASSWORD);
  await dialog(page).getByRole("button", { name: "Delete account" }).click();
  await expect(dialog(page)).toBeHidden();
  await expect(headerButton(page, "Sign in")).toBeVisible();
  await expect.poll(() => rowsFor(userId)).toEqual({ users: 0, accounts: 0, sessions: 0, marks: 0 });
  expect((await page.request.get("/api/applied")).status()).toBe(401);
  await page.reload();
  await expect(headerButton(page, "Sign in")).toBeVisible();

  await headerButton(page, "Sign in").click();
  await submitCredentials(page, email, "Sign in");
  await expect(dialog(page).getByRole("alert")).toHaveText("That email and password don't match an account.");
  expect(await sql(`select id from "user" where email = $1`, [email])).toEqual([]);
});
