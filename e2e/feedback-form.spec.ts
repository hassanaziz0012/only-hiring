// Sending feedback from the header's Feedback dialog: it's saved in the feedback table and emailed once (to
// REMOVAL_EMAIL, through the fake Resend) with the message and any reply address. If the request fails, the dialog
// says so and keeps the typed message, and trying again works. Every message is unique, so the tests find only their
// own rows and emails.

import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { quietNewsletterPrompt, REMOVAL_EMAIL, sentEmails, sql, uniqueEmail, visitorIp } from "./env";
import { dialog } from "./helpers";

let counter = 0;

test.beforeEach(async ({ context }, testInfo) => {
  const n = counter++;
  await context.setExtraHTTPHeaders({ "cf-connecting-ip": visitorIp(14, testInfo.workerIndex, n) });
  await quietNewsletterPrompt(context);
  // Keep the dialog from opening by itself on a slow run.
  await context.addInitScript(() => localStorage.setItem("oh-feedback-prompted-at", String(Date.now())));
});

type FeedbackRow = { message: string; reply_email: string | null; emailed: boolean };
type FeedbackEmail = { text?: string; reply_to?: string };

const messageBox = (page: Page) => dialog(page).getByRole("textbox", { name: "What should I fix or improve on the website?" });
const emailBox = (page: Page) => dialog(page).getByRole("textbox", { name: /^Email/ });
const sendButton = (page: Page) => dialog(page).getByRole("button", { name: "Send feedback" });
const thanks = (page: Page) => dialog(page).getByRole("heading", { name: /Thanks/ });

const uniqueMessage = () => `The salary filter is hard to find. e2e ${randomUUID()}`;
const rows = (message: string) => sql<FeedbackRow>("SELECT message, reply_email, emailed FROM feedback WHERE message = $1", [message]);
const emails = (message: string) => sentEmails(REMOVAL_EMAIL).filter((email) => email.text?.includes(message)) as FeedbackEmail[];

/** Opens a page and its Feedback dialog. The button does nothing until the page hydrates, so it's clicked until it does. */
async function openFeedback(page: Page) {
  await page.goto("/about");
  await expect(async () => {
    await page.getByRole("button", { name: "Feedback", exact: true }).click();
    await expect(messageBox(page)).toBeVisible({ timeout: 1000 });
  }).toPass();
}

test("a message with a reply address is thanked, saved and emailed once", async ({ page }) => {
  const message = uniqueMessage();
  const reply = uniqueEmail("feedback");
  await openFeedback(page);
  await expect(messageBox(page)).toBeFocused();

  await messageBox(page).fill(message);
  await emailBox(page).fill(reply);
  await sendButton(page).click();

  await expect(thanks(page)).toBeFocused();
  // Focused for screen readers and the keyboard, without the ring that marks something to press.
  await expect(thanks(page)).toHaveCSS("outline-style", "none");
  // The Worker answers only after saving and emailing, so both are there once the thank-you is.
  expect(await rows(message)).toEqual([{ message, reply_email: reply, emailed: true }]);
  const sent = emails(message);
  expect(sent).toHaveLength(1);
  expect(sent[0].text).toContain(reply);
  expect(sent[0].reply_to).toBe(reply);
});

test("a message without a reply address is saved and emailed without one", async ({ page }) => {
  const message = uniqueMessage();
  await openFeedback(page);

  await messageBox(page).fill(message);
  await sendButton(page).click();

  await expect(thanks(page)).toBeVisible();
  expect(await rows(message)).toEqual([{ message, reply_email: null, emailed: true }]);
  const sent = emails(message);
  expect(sent).toHaveLength(1);
  expect(sent[0].reply_to).toBeUndefined();
});

test("a failed request shows an error, keeps the message, and trying again works", async ({ page }) => {
  const message = uniqueMessage();
  const reply = uniqueEmail("feedback-retry");
  await openFeedback(page);
  await messageBox(page).fill(message);
  await emailBox(page).fill(reply);

  await page.route("**/api/feedback", (route) => route.abort());
  await sendButton(page).click();

  await expect(dialog(page).getByRole("alert")).toContainText("Couldn't send that");
  await expect(messageBox(page)).toHaveValue(message);
  await expect(emailBox(page)).toHaveValue(reply);
  await expect(thanks(page)).toBeHidden();
  expect(await rows(message)).toEqual([]);
  expect(emails(message)).toHaveLength(0);

  await page.unroute("**/api/feedback");
  await sendButton(page).click();

  await expect(thanks(page)).toBeVisible();
  expect(await rows(message)).toEqual([{ message, reply_email: reply, emailed: true }]);
  expect(emails(message)).toHaveLength(1);
});

test("a drag that ends outside the box keeps the dialog; a click outside or Escape closes it", async ({ page }) => {
  await openFeedback(page);
  await messageBox(page).fill("Half a message");

  // Selecting text, and letting go over the backdrop.
  const box = (await messageBox(page).boundingBox())!;
  await page.mouse.move(box.x + 60, box.y + 16);
  await page.mouse.down();
  await page.mouse.move(5, 5, { steps: 5 });
  await page.mouse.up();
  await expect(messageBox(page)).toHaveValue("Half a message");

  await page.mouse.click(5, 5);
  await expect(dialog(page)).toBeHidden();

  await page.getByRole("button", { name: "Feedback", exact: true }).click();
  await expect(messageBox(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeHidden();
});

test("the dialog doesn't open by itself after feedback was sent", async ({ page }) => {
  // Not asked before, so the automatic question is waiting when the page loads.
  await page.addInitScript(() => localStorage.removeItem("oh-feedback-prompted-at"));
  await page.clock.install();
  await openFeedback(page);
  await messageBox(page).fill(uniqueMessage());
  await sendButton(page).click();
  await expect(thanks(page)).toBeVisible();
  await dialog(page).getByRole("button", { name: "Done" }).click();
  await expect(dialog(page)).toBeHidden();

  // Well past the active time it waits for.
  await page.clock.runFor(60_000);
  await expect(dialog(page)).toBeHidden();
});

test("the dialog says it isn't for applying, and never opens by itself on a job's page", async ({ page }) => {
  await page.addInitScript(() => localStorage.removeItem("oh-feedback-prompted-at"));
  await page.clock.install();
  await page.goto("/jobs/e2etest1");
  // Hydrated once the menu button works, so the timer is running.
  await expect(async () => {
    await page.getByRole("button", { name: "Feedback", exact: true }).click();
    await expect(messageBox(page)).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expect(dialog(page)).toContainText("Don't apply for jobs here.");
  await page.keyboard.press("Escape");
  await page.clock.runFor(120_000);
  await expect(dialog(page)).toBeHidden();

  // The time counted, so another page asks.
  await page.goto("/about");
  await page.clock.runFor(5_000);
  await expect(dialog(page).getByRole("heading", { name: /How's this website working/ })).toBeVisible();
  await expect(dialog(page)).toContainText("Don't apply for jobs here.");
});

test("messages sent all at once don't get past the limit", async ({ request }) => {
  const message = uniqueMessage();
  const answers = await Promise.all(Array.from({ length: 30 }, () => request.post("/api/feedback", { data: { message }, headers: { "cf-connecting-ip": visitorIp(14, 255, 255) } })));
  expect(answers.filter((res) => res.status() === 429).length).toBeGreaterThanOrEqual(20);
  expect((await rows(message)).length).toBeLessThanOrEqual(10);
});
