// The weekly email's signups (worker/newsletter.ts, the subscriber table in db/schema.sql): subscribe, the
// confirmation email, the confirm link, unsubscribing (the page's button and mail apps' one-click POST), and the
// popup's rules. Resend is faked in setup.ts, which writes down each email instead of sending it (sentEmails).

import { expect, test as base, type APIRequestContext, type BrowserContext, type Page } from "@playwright/test";
import { BASE_URL, RESEND_FAILS, quietNewsletterPrompt, sentEmails, sql } from "./env";

// The fixture jobs were posted on 2026-12-07. A browser a day later sees them on the board, not in "older posts".
const FIXTURE_NOW = new Date("2026-12-08T12:00:00Z");

let counter = 0;
const uniqueEmail = (label: string) => `e2e-news-${label}-${Date.now()}-${counter++}@example.com`;

// Each test is a different visitor, so the signup rate limit (per IP) doesn't carry from one to the next: the browser
// and `api`, a request context of its own (Playwright's `request` would share one address across tests), send the
// same made-up address.
const test = base.extend<{ ip: string; api: APIRequestContext }>({
  // Random, so a rerun against a database kept from the last run (E2E_KEEP_DB=1) isn't over the limit already.
  ip: async ({}, provide) => {
    const octet = () => Math.floor(Math.random() * 256);
    await provide(`10.150.${octet()}.${octet()}`);
  },
  api: async ({ playwright, ip }, provide) => {
    const api = await playwright.request.newContext({ baseURL: BASE_URL, extraHTTPHeaders: { "cf-connecting-ip": ip } });
    await provide(api);
    await api.dispose();
  },
});

/** For the tests in a browser. Only they ask for `context`, so the API tests run without one. */
async function visitor({ context, ip }: { context: BrowserContext; ip: string }) {
  await context.setExtraHTTPHeaders({ "cf-connecting-ip": ip });
}

type Subscriber = { token: string; ip_hash: string; confirmed_at: string | null; confirm_sent_at: string | null };

async function subscriber(email: string): Promise<Subscriber | undefined> {
  const rows = await sql<Subscriber>("SELECT token, ip_hash, confirmed_at, confirm_sent_at FROM subscriber WHERE email = $1", [email]);
  return rows[0];
}

const subscribe = (request: APIRequestContext, email: string) => request.post("/api/subscribe", { data: { email } });

/** The confirm link in the newest confirmation email to `email`. */
function confirmLink(email: string): string {
  const mail = sentEmails(email).at(-1);
  const link = mail?.text?.match(/https?:\/\/\S+\/api\/subscribe\/confirm\?token=[0-9a-f]{64}/)?.[0];
  if (!link) throw new Error(`No confirmation email to ${email}`);
  return link;
}

test.describe("signing up through the API", () => {
  test("subscribe, confirm, then unsubscribe with one click", async ({ api: request, ip }) => {
    const email = uniqueEmail("api");

    // Addresses are stored trimmed and lowercased.
    const res = await subscribe(request, `  ${email.toUpperCase()} `);
    expect(res.status()).toBe(200);
    const row = await subscriber(email);
    expect(row?.token).toMatch(/^[0-9a-f]{64}$/);
    expect(row?.ip_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(row?.ip_hash).not.toContain(ip);
    expect(row?.confirmed_at).toBeNull();
    expect(row?.confirm_sent_at).not.toBeNull();

    // One confirmation email, from the newsletter address, with a link holding the token.
    const mails = sentEmails(email);
    expect(mails).toHaveLength(1);
    expect(mails[0].from).toBe("Only Hiring <newsletter@hassandev.me>");
    expect(mails[0].subject).toBe("Confirm your Only Hiring weekly email");
    expect(confirmLink(email)).toContain(`token=${row!.token}`);
    expect(mails[0].html).toContain(`token=${row!.token}`);

    // Entering it again soon after sends no second email.
    expect((await subscribe(request, email)).status()).toBe(200);
    expect(sentEmails(email)).toHaveLength(1);

    // The confirm link confirms, then shows the newsletter page.
    const confirm = await request.get(confirmLink(email), { maxRedirects: 0 });
    expect(confirm.status()).toBe(303);
    expect(new URL(confirm.headers().location).pathname + new URL(confirm.headers().location).search).toBe(
      "/newsletter?status=confirmed",
    );
    expect((await subscriber(email))?.confirmed_at).not.toBeNull();

    // Subscribing a confirmed address answers the same, and sends nothing.
    expect((await subscribe(request, email)).status()).toBe(200);
    expect(sentEmails(email)).toHaveLength(1);

    // Opening the unsubscribe link (a GET, as mail scanners do) changes nothing: it shows the page with the button.
    const page = await request.get(`/api/unsubscribe?token=${row!.token}`, { maxRedirects: 0 });
    expect(page.status()).toBe(303);
    expect(page.headers().location).toContain(`/newsletter/unsubscribe?token=${row!.token}`);
    expect(await subscriber(email)).toBeDefined();

    // A mail app's one-click unsubscribe (RFC 8058): a form POST to the List-Unsubscribe URL.
    const oneClick = await request.post(`/api/unsubscribe?token=${row!.token}`, { form: { "List-Unsubscribe": "One-Click" } });
    expect(oneClick.status()).toBe(200);
    expect(await subscriber(email)).toBeUndefined();

    // Again is fine, and the old confirm link no longer confirms anything.
    expect((await request.post(`/api/unsubscribe?token=${row!.token}`, { form: { "List-Unsubscribe": "One-Click" } })).status()).toBe(200);
    const stale = await request.get(confirmLink(email), { maxRedirects: 0 });
    expect(stale.headers().location).toContain("/newsletter?status=invalid");
  });

  test("the Worker refuses bad input, and quietly ignores bots", async ({ api: request }) => {
    expect((await subscribe(request, "not an email")).status()).toBe(400);
    expect((await request.post("/api/subscribe", { data: "{" , headers: { "Content-Type": "application/json" } })).status()).toBe(400);
    expect((await request.get("/api/subscribe")).status()).toBe(405);
    expect((await request.post("/api/subscribe/confirm")).status()).toBe(405);
    expect((await request.delete("/api/unsubscribe")).status()).toBe(405);
    expect((await request.post("/api/unsubscribe?token=nope")).status()).toBe(400);
    expect((await request.post("/api/unsubscribe", { data: { token: "nope" } })).status()).toBe(400);

    const badConfirm = await request.get("/api/subscribe/confirm?token=nope", { maxRedirects: 0 });
    expect(badConfirm.headers().location).toContain("/newsletter?status=invalid");

    // The honeypot: a filled-in "website" field looks like it worked, but nothing is stored or sent.
    const bot = uniqueEmail("bot");
    expect((await request.post("/api/subscribe", { data: { email: bot, website: "https://spam.example" } })).status()).toBe(200);
    expect(await subscriber(bot)).toBeUndefined();
    expect(sentEmails(bot)).toHaveLength(0);
  });

  test("one IP can sign up five new addresses an hour", async ({ api: request }) => {
    for (let i = 0; i < 5; i++) expect((await subscribe(request, uniqueEmail(`limit${i}`))).status()).toBe(200);
    const sixth = await subscribe(request, uniqueEmail("limit5"));
    expect(sixth.status()).toBe(429);
    expect((await sixth.json()).error).toContain("Try again in an hour");
  });

  test("a confirmation email that fails to send can be asked for again", async ({ api: request }) => {
    const email = uniqueEmail(RESEND_FAILS);
    const res = await subscribe(request, email);
    expect(res.status()).toBe(502);
    expect((await res.json()).error).toContain("Couldn't send the confirmation email");
    // Not marked as sent, so the next try sends one rather than waiting 15 minutes.
    expect((await subscriber(email))?.confirm_sent_at).toBeNull();
  });
});

test.describe("signing up on the site", () => {
  test.beforeEach(visitor);
  // The popup has its own tests below.
  test.beforeEach(({ context }) => quietNewsletterPrompt(context));

  test("the box on the board signs up, the link confirms, and the unsubscribe page unsubscribes", async ({ page }) => {
    await page.clock.setFixedTime(FIXTURE_NOW);
    const email = uniqueEmail("board");
    await page.goto("/");

    const box = page.getByRole("region", { name: "The best new jobs, once a week" });
    await box.getByLabel("Email").fill(email);
    await box.getByRole("button", { name: "Get the weekly email" }).click();
    await expect(box.getByRole("status")).toContainText(`We sent a link to ${email}`);
    expect(await page.evaluate(() => localStorage.getItem("oh-newsletter-subscribed"))).not.toBeNull();

    await page.goto(confirmLink(email));
    await expect(page).toHaveURL(/\/newsletter\/?\?status=confirmed$/);
    await expect(page.getByRole("status")).toContainText("You're in.");
    // Confirmed, so the page doesn't offer the form again.
    await expect(page.getByRole("button", { name: "Get the weekly email" })).toHaveCount(0);
    expect((await subscriber(email))?.confirmed_at).not.toBeNull();

    // The board now says so instead of asking.
    await page.goto("/");
    await expect(page.getByText("You're signed up for the weekly email.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Get the weekly email" })).toHaveCount(0);

    const { token } = (await subscriber(email))!;
    await page.goto(`/api/unsubscribe?token=${token}`);
    await expect(page).toHaveURL(new RegExp(`/newsletter/unsubscribe/?\\?token=${token}$`));
    expect(await subscriber(email)).toBeDefined();
    await page.getByRole("button", { name: "Unsubscribe" }).click();
    await expect(page.getByRole("status")).toContainText("You're unsubscribed.");
    expect(await subscriber(email)).toBeUndefined();
  });

  test("the remote jobs page has the signup box, and the footer links to the newsletter page", async ({ page }) => {
    await page.goto("/remote");
    await expect(page.getByRole("region", { name: "Remote jobs open worldwide, once a week" })).toBeVisible();
    await page.getByRole("contentinfo").getByRole("link", { name: "Weekly email" }).click();
    await expect(page).toHaveURL(/\/newsletter\/?$/);
    await expect(page.getByRole("heading", { name: "weekly email", level: 1 })).toBeVisible();
  });

  test("a confirm link that doesn't work says so, and offers the form", async ({ page }) => {
    await page.goto("/api/subscribe/confirm?token=nope");
    await expect(page.getByRole("status")).toContainText("That confirm link didn't work.");
    await expect(page.getByRole("button", { name: "Get the weekly email" })).toBeVisible();
  });
});

test.describe("the popup", () => {
  test.beforeEach(visitor);
  const popup = (page: Page) => page.getByRole("dialog", { name: "Get the best new jobs by email" });

  test("shows a while into the second page, and stays away once dismissed", async ({ page }) => {
    await page.clock.install({ time: FIXTURE_NOW });
    await page.goto("/about");
    await page.clock.runFor(20_000);
    await expect(popup(page)).toHaveCount(0);

    await page.goto("/privacy");
    await page.clock.runFor(3_000);
    await expect(popup(page)).toHaveCount(0);
    await page.clock.runFor(6_000);
    await expect(popup(page)).toBeVisible();

    await popup(page).getByRole("button", { name: "Not now" }).click();
    await expect(popup(page)).toHaveCount(0);
    expect(Number(await page.evaluate(() => localStorage.getItem("oh-newsletter-dismissed-at")))).toBeGreaterThan(0);

    // Not again: neither later in this visit, nor in the next one within 14 days.
    await page.goto("/about");
    await page.clock.runFor(20_000);
    await expect(popup(page)).toHaveCount(0);
    await page.evaluate(() => sessionStorage.clear());
    await page.goto("/privacy");
    await page.goto("/about");
    await page.clock.runFor(20_000);
    await expect(popup(page)).toHaveCount(0);
  });

  test("signs up from the popup", async ({ page }) => {
    const email = uniqueEmail("popup");
    await page.goto("/about?newsletter-prompt=now");
    await popup(page).getByLabel("Email").fill(email);
    await popup(page).getByRole("button", { name: "Get the weekly email" }).click();
    await expect(popup(page).getByRole("status")).toContainText(`We sent a link to ${email}`);
    await popup(page).getByRole("button", { name: "Done" }).click();
    await expect(popup(page)).toHaveCount(0);
    expect(sentEmails(email)).toHaveLength(1);
    // Signed up, not dismissed: it never asks this browser again.
    expect(await page.evaluate(() => localStorage.getItem("oh-newsletter-dismissed-at"))).toBeNull();
    expect(await page.evaluate(() => localStorage.getItem("oh-newsletter-subscribed"))).not.toBeNull();
  });

  test("never shows in a visit that already had the account nudge", async ({ page }) => {
    await page.clock.install({ time: FIXTURE_NOW });
    await page.addInitScript(() => sessionStorage.setItem("oh-visit-prompt", "account"));
    await page.goto("/about");
    await page.goto("/privacy");
    await page.clock.runFor(20_000);
    await expect(popup(page)).toHaveCount(0);
  });
});
