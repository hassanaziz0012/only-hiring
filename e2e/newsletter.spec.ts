// The weekly email (worker/newsletter.ts, scripts/newsletter.mjs). Subscribers are kept in Resend:
// subscribe, the confirmation email, the confirm link adding the contact to Resend's segment, the one reminder, the limits, the popup's
// rules, and the weekly send as a Resend broadcast. Resend is faked: setup.ts answers the Worker (each email is written
// down instead of sent, and contacts are kept in a file), and the script's tests below run their own fake.

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test as base, type APIRequestContext, type BrowserContext, type Page } from "@playwright/test";
import {
  BASE_URL,
  NEWSLETTER_SECRET,
  NEWSLETTER_SEGMENT_ID,
  RESEND_CONTACT_FAILS,
  RESEND_FAILS,
  confirmToken,
  quietNewsletterPrompt,
  resendContact,
  sentEmails,
  sql,
  uniqueEmail as anyEmail,
  unsubscribeInResend,
} from "./env";
import { SAMPLE_JOBS } from "./sample-jobs";

// The popup's tests pin the browser clock to a fixed time. The board's signup box uses the real clock: the sample
// jobs (e2e/sample-jobs.ts) are dated relative to when setup ran, so the board always has current jobs.
const FIXTURE_NOW = new Date("2026-12-08T12:00:00Z");

const uniqueEmail = (label: string) => anyEmail(`news-${label}`);

// Each test is a different visitor, so the signup rate limit (per IP) doesn't carry from one to the next: the browser
// and `api`, a request context of its own (Playwright's `request` would share one address across tests), send the
// same made-up address.
const test = base.extend<{ ip: string; api: APIRequestContext }>({
  // Random, so a rerun within the rate limit's minute isn't over the limit already.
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

const subscribe = (request: APIRequestContext, email: string) => request.post("/api/subscribe", { data: { email } });

/** The confirm link in the newest confirmation email to `email`. */
function confirmLink(email: string): string {
  const mail = sentEmails(email).at(-1);
  const link = mail?.text?.match(/https?:\/\/\S+\/api\/subscribe\/confirm\?token=[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/)?.[0];
  if (!link) throw new Error(`No confirmation email to ${email}`);
  return link;
}

/** Where the button on a confirm link's page lands: /newsletter?status=… */
async function confirmStatus(request: APIRequestContext, link: string, method: "get" | "post" = "post"): Promise<string | null> {
  const res = await request[method](link, { maxRedirects: 0 });
  expect(res.status()).toBe(303);
  const location = new URL(res.headers().location);
  expect(location.pathname).toBe("/newsletter");
  return location.searchParams.get("status");
}

test.describe("signing up through the API", () => {
  test("subscribe, confirm, unsubscribe in Resend, and confirm again", async ({ api: request }) => {
    const email = uniqueEmail("api");

    // Addresses are trimmed and lowercased.
    const res = await subscribe(request, `  ${email.toUpperCase()} `);
    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual({ ok: true });

    // One confirmation email, from the newsletter address, with a signed link. Nothing is in Resend's list yet.
    const mails = sentEmails(email);
    expect(mails).toHaveLength(1);
    expect(mails[0].from).toBe("Only Hiring <newsletter@hassandev.me>");
    expect(mails[0].subject).toBe("Confirm your Only Hiring weekly email");
    expect(mails[0].html).toContain(new URL(confirmLink(email)).search.replace(/&/g, "&amp;"));
    expect(mails[0].text).toContain("The link works for 7 days.");
    expect(resendContact(email)).toBeUndefined();

    // Entering it again soon after sends no second email, and answers the same.
    expect(await (await subscribe(request, email)).json()).toEqual({ ok: true });
    expect(sentEmails(email)).toHaveLength(1);

    // Opening the link, as a mail scanner does, only shows the button.
    const opened = await request.get(confirmLink(email), { maxRedirects: 0 });
    expect(opened.status()).toBe(200);
    expect(opened.headers()).toMatchObject({ "cache-control": "no-store", "referrer-policy": "no-referrer", "x-robots-tag": "noindex" });
    expect(await opened.text()).toContain("Confirm my email</button>");
    expect(resendContact(email)).toBeUndefined();

    // The button adds the address to Resend: a subscribed contact in the newsletter's segment.
    expect(await confirmStatus(request, confirmLink(email))).toBe("confirmed");
    expect(resendContact(email)).toMatchObject({ email, unsubscribed: false, segments: [NEWSLETTER_SEGMENT_ID] });

    // Clicking it twice is fine: the contact exists and is in the segment already (the Worker's fallbacks).
    expect(await confirmStatus(request, confirmLink(email))).toBe("confirmed");
    expect(resendContact(email)?.segments).toEqual([NEWSLETTER_SEGMENT_ID]);

    // Resend's own unsubscribe link marks the contact unsubscribed. Confirming a new signup subscribes it again.
    unsubscribeInResend(email);
    expect(resendContact(email)?.unsubscribed).toBe(true);
    expect(await confirmStatus(request, `/api/subscribe/confirm?token=${confirmToken(email, new Date(Date.now() + 60_000))}`)).toBe(
      "confirmed",
    );
    expect(resendContact(email)).toMatchObject({ unsubscribed: false, segments: [NEWSLETTER_SEGMENT_ID] });
  });

  test("confirm links that are expired, altered or signed with another secret don't work", async ({ api: request }) => {
    const email = uniqueEmail("tokens");
    const later = new Date(Date.now() + 60_000);
    expect(await confirmStatus(request, `/api/subscribe/confirm?token=${confirmToken(email, new Date(Date.now() - 1000))}`)).toBe("invalid");
    expect(await confirmStatus(request, `/api/subscribe/confirm?token=${confirmToken(email, later, "another-secret")}`)).toBe("invalid");
    // Someone else's address with this link's signature.
    const [, signature] = confirmToken(email, later).split(".");
    const other = confirmToken(uniqueEmail("other"), later).split(".")[0];
    expect(await confirmStatus(request, `/api/subscribe/confirm?token=${other}.${signature}`)).toBe("invalid");
    expect(await confirmStatus(request, "/api/subscribe/confirm?token=nope")).toBe("invalid");
    expect(await confirmStatus(request, "/api/subscribe/confirm")).toBe("invalid");
    expect(await confirmStatus(request, "/api/subscribe/confirm?token=nope", "get")).toBe("invalid");
    expect(resendContact(email)).toBeUndefined();
  });

  test("the Worker refuses bad input, and quietly ignores bots", async ({ api: request }) => {
    expect((await subscribe(request, "not an email")).status()).toBe(400);
    expect((await request.post("/api/subscribe", { data: "{", headers: { "Content-Type": "application/json" } })).status()).toBe(400);
    expect((await request.get("/api/subscribe")).status()).toBe(405);
    expect((await request.put("/api/subscribe/confirm")).status()).toBe(405);
    // Unsubscribing is Resend's now, so the Worker has no unsubscribe endpoint.
    expect((await request.post("/api/unsubscribe", { maxRedirects: 0 })).status()).toBe(404);

    // The honeypot: a filled-in "website" field looks like it worked, but nothing is sent.
    const bot = uniqueEmail("bot");
    const res = await request.post("/api/subscribe", { data: { email: bot, website: "https://spam.example" } });
    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(sentEmails(bot)).toHaveLength(0);
  });

  test("one IP can sign up five addresses a minute", async ({ api: request }) => {
    for (let i = 0; i < 5; i++) expect((await subscribe(request, uniqueEmail(`limit${i}`))).status()).toBe(200);
    const sixth = await subscribe(request, uniqueEmail("limit5"));
    expect(sixth.status()).toBe(429);
    expect((await sixth.json()).error).toContain("Try again in a minute");
  });

  test("a confirmation email that fails to send can be asked for again straight away", async ({ api: request }) => {
    const email = uniqueEmail(RESEND_FAILS);
    for (let i = 0; i < 2; i++) {
      const res = await subscribe(request, email);
      expect(res.status()).toBe(502);
      expect((await res.json()).error).toContain("Couldn't send the confirmation email");
    }
  });

  test("a confirm link says so when Resend can't take the contact", async ({ api: request }) => {
    const email = uniqueEmail(RESEND_CONTACT_FAILS);
    expect(await confirmStatus(request, `/api/subscribe/confirm?token=${confirmToken(email, new Date(Date.now() + 60_000))}`)).toBe("error");
    expect(resendContact(email)).toBeUndefined();
  });
});

test.describe("the reminder", () => {
  // The tests share the cron and its clock, set a year ahead: every other test's signup is long past its reminder then.
  test.describe.configure({ mode: "serial" });
  const DAY = 86_400_000;
  // 10:15 UTC, when the cron's daily jobs don't run.
  const NOW = Math.floor(Date.now() / DAY) * DAY + 365 * DAY + 10.25 * 3_600_000;
  const REMINDER = "Reminder: confirm your Only Hiring weekly email";

  async function runCron(request: APIRequestContext, time = NOW) {
    const res = await request.get(`/cdn-cgi/local/scheduled?cron=${encodeURIComponent("*/30 * * * *")}&time=${time}&format=json`);
    expect(res.status(), await res.text()).toBe(200);
    expect((await res.json()).outcome).toBe("ok");
  }
  /** Signs up, as if `days` before the cron's clock. Returns the signup's key. */
  async function signUp(request: APIRequestContext, email: string, days: number): Promise<string> {
    expect((await subscribe(request, email)).status()).toBe(200);
    const [row] = await sql<{ key: string }>("UPDATE newsletter_signup SET requested_at = $2 WHERE email = $1 RETURNING key", [
      email,
      new Date(NOW - days * DAY).toISOString(),
    ]);
    return row.key;
  }
  const signup = async (key: string) =>
    (await sql<{ email: string | null; reminded: boolean; confirmed: boolean }>(
      "SELECT email, reminded_at IS NOT NULL AS reminded, confirmed_at IS NOT NULL AS confirmed FROM newsletter_signup WHERE key = $1",
      [key],
    ))[0];
  const subjects = (email: string) => sentEmails(email).map((mail) => mail.subject);

  test("goes out once, 3 days after signing up, and its link confirms", async ({ api: request }) => {
    const email = uniqueEmail("remind");
    const early = uniqueEmail("early");
    const key = await signUp(request, email, 3.01);
    const earlyKey = await signUp(request, early, 2.9);
    await runCron(request);
    expect(subjects(email)).toEqual(["Confirm your Only Hiring weekly email", REMINDER]);
    expect(subjects(early)).toHaveLength(1);
    expect(await signup(earlyKey)).toEqual({ email: early, reminded: false, confirmed: false });
    // The address isn't needed any more.
    expect(await signup(key)).toEqual({ email: null, reminded: true, confirmed: false });

    // Never a second one, even after asking again.
    await sql("UPDATE newsletter_signup SET requested_at = $2 WHERE key = $1", [key, new Date(NOW - 4 * DAY).toISOString()]);
    await runCron(request, NOW + 1_800_000);
    expect(subjects(email)).toHaveLength(2);

    expect(await confirmStatus(request, confirmLink(email))).toBe("confirmed");
    expect(resendContact(email)).toMatchObject({ unsubscribed: false, segments: [NEWSLETTER_SEGMENT_ID] });
    expect(await signup(key)).toEqual({ email: null, reminded: true, confirmed: true });
  });

  test("isn't sent to someone who confirmed, subscribed before, or signed up over a week ago", async ({ api: request }) => {
    const confirmed = uniqueEmail("confirmed");
    const confirmedKey = await signUp(request, confirmed, 4);
    expect(await confirmStatus(request, confirmLink(confirmed))).toBe("confirmed");
    expect(await signup(confirmedKey)).toEqual({ email: null, reminded: false, confirmed: true });

    // Subscribed before signups were recorded: only Resend knows.
    const subscriber = uniqueEmail("subscriber");
    expect(await confirmStatus(request, `/api/subscribe/confirm?token=${confirmToken(subscriber, new Date(Date.now() + 60_000))}`)).toBe("confirmed");
    const recorded = createHash("sha256").update(`${NEWSLETTER_SECRET}:newsletter-signup:${subscriber}`).digest("hex");
    expect(await sql("DELETE FROM newsletter_signup WHERE key = $1 RETURNING key", [recorded])).toHaveLength(1);
    const subscriberKey = await signUp(request, subscriber, 4);

    const old = uniqueEmail("old");
    const oldKey = await signUp(request, old, 8);

    await runCron(request);
    for (const email of [confirmed, subscriber, old]) expect(subjects(email)).not.toContain(REMINDER);
    for (const key of [subscriberKey, oldKey]) expect(await signup(key)).toEqual({ email: null, reminded: false, confirmed: false });
  });

  test("reaches a signup added with a placeholder key, and its confirmation finds the row", async ({ api: request }) => {
    const email = uniqueEmail("placeholder");
    const key = await signUp(request, email, 4);
    await sql("UPDATE newsletter_signup SET key = $2 WHERE key = $1", [key, `before-${email}`]);
    await runCron(request);
    expect(subjects(email)).toContain(REMINDER);
    expect(await signup(`before-${email}`)).toBeUndefined();
    expect(await confirmStatus(request, confirmLink(email))).toBe("confirmed");
    expect(await signup(key)).toEqual({ email: null, reminded: true, confirmed: true });
  });

  test("is tried again when Resend refuses it", async ({ api: request }) => {
    const email = uniqueEmail("retry");
    const key = await signUp(request, email, 4);
    // The address the cron will use, one the fake Resend refuses.
    const failing = uniqueEmail(RESEND_FAILS);
    await sql("UPDATE newsletter_signup SET email = $2 WHERE key = $1", [key, failing]);
    await runCron(request);
    expect(await signup(key)).toEqual({ email: failing, reminded: false, confirmed: false });
    await sql("UPDATE newsletter_signup SET email = $2 WHERE key = $1", [key, email]);
    await runCron(request, NOW + 1_800_000);
    expect(subjects(email)).toContain(REMINDER);
  });
});

test.describe("signing up on the site", () => {
  test.beforeEach(visitor);
  // The popup has its own tests below.
  test.beforeEach(({ context }) => quietNewsletterPrompt(context));

  test("the box on the board signs up, and the link confirms", async ({ page }) => {
    const email = uniqueEmail("board");
    await page.goto("/");
    // Older posts only show once React is running, and the button does nothing useful before that.
    await expect(page.getByText("Show older posts")).toBeVisible();
    const box = page.getByRole("region", { name: "The best new jobs, once a week" });
    await box.getByLabel("Email").fill(email);
    await box.getByRole("button", { name: "Get the weekly email" }).click();
    await expect(box.getByRole("status")).toContainText(`We sent a link to ${email}`);
    await expect(box.getByRole("status")).toContainText("Check your spam folder.");
    expect(await page.evaluate(() => localStorage.getItem("oh-newsletter-subscribed"))).not.toBeNull();

    await page.goto(confirmLink(email));
    await page.getByRole("button", { name: "Confirm my email" }).click();
    await expect(page).toHaveURL(/\/newsletter\/?\?status=confirmed$/);
    await expect(page.getByRole("status")).toContainText("You're in.");
    // Confirmed, so the page doesn't offer the form again.
    await expect(page.getByRole("button", { name: "Get the weekly email" })).toHaveCount(0);
    expect(resendContact(email)).toMatchObject({ unsubscribed: false, segments: [NEWSLETTER_SEGMENT_ID] });

    // The board now says so instead of asking.
    await page.goto("/");
    await expect(page.getByText("You're signed up for the weekly email.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Get the weekly email" })).toHaveCount(0);
  });

  test("the box on the board keeps an email typed before the page is ready", async ({ browser }, testInfo) => {
    // The server groups jobs by UTC day, and the page regroups them by the visitor's own day once React is running,
    // which can recreate the box. Whatever the time a job was posted, its day differs from UTC's in one of these zones.
    let recreated = 0;
    for (const [n, timezoneId] of ["Pacific/Kiritimati", "Pacific/Pago_Pago"].entries()) {
      const context = await browser.newContext({ timezoneId });
      try {
        await context.setExtraHTTPHeaders({ "cf-connecting-ip": `10.151.${testInfo.workerIndex % 256}.${n}` });
        await quietNewsletterPrompt(context);
        const page = await context.newPage();
        // Hold the page's scripts back until some of the email is typed.
        let release = () => {};
        const typed = new Promise<void>((resolve) => (release = resolve));
        await page.route("**/_next/static/chunks/*.js", async (route) => {
          await typed;
          await route.continue();
        });
        const email = uniqueEmail("typing");
        await page.goto("/", { waitUntil: "commit" });

        const box = page.getByRole("region", { name: "The best new jobs, once a week" });
        const field = box.getByLabel("Email");
        await field.pressSequentially(email.slice(0, 10));
        const before = await field.elementHandle();
        release();
        // Older posts only show once React is running and the full list is here.
        await expect(page.getByText("Show older posts")).toBeVisible();
        if (!(await before!.evaluate((el) => el.isConnected))) recreated++;
        await expect(field).toHaveValue(email.slice(0, 10));
        await expect(field).toBeFocused();

        // Carrying on typing, without clicking the field again, picks up where it was.
        await page.keyboard.type(email.slice(10));
        await box.getByRole("button", { name: "Get the weekly email" }).click();
        await expect(box.getByRole("status")).toContainText(`We sent a link to ${email}`);
      } finally {
        await context.close();
      }
    }
    // Otherwise this didn't test anything.
    expect(recreated).toBeGreaterThan(0);
  });

  test("the newsletter page links to the page that explains unsubscribing", async ({ page }) => {
    await page.goto("/newsletter");
    await page.getByRole("link", { name: "link to unsubscribe" }).click();
    await expect(page).toHaveURL(/\/newsletter\/unsubscribe\/?$/);
    await expect(page.getByRole("heading", { name: "unsubscribe", level: 1 })).toBeVisible();
    await expect(page.getByText("use the Unsubscribe link at the bottom of any of them")).toBeVisible();
    await page.getByRole("link", { name: "Sign up again" }).click();
    await expect(page).toHaveURL(/\/newsletter\/?$/);
  });

  test("the remote jobs page has the signup box, and the footer links to the newsletter page", async ({ page }) => {
    await page.goto("/remote");
    await expect(page.getByRole("region", { name: "Remote jobs open worldwide, once a week" })).toBeVisible();
    await page.getByRole("contentinfo").getByRole("link", { name: "Weekly email" }).click();
    await expect(page).toHaveURL(/\/newsletter\/?$/);
    await expect(page.getByRole("heading", { name: "weekly email", level: 1 })).toBeVisible();
  });

  test("someone can sign up from a job, a role and a subreddit page", async ({ page }) => {
    for (const path of [`/jobs/${SAMPLE_JOBS.safeRemote.id}`, "/roles/web-development", "/r/forhire"]) {
      const email = uniqueEmail("inline");
      await page.goto(path);
      const box = page.getByRole("region", { name: "The best new jobs, once a week" });
      await box.getByLabel("Email").fill(email);
      await box.getByRole("button", { name: "Get the weekly email" }).click();
      await expect(box.getByRole("status")).toContainText(`We sent a link to ${email}`);
      expect(sentEmails(email)).toHaveLength(1);
      // Otherwise the next page shows the note for someone who signed up already.
      await page.evaluate(() => localStorage.clear());
    }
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

    // Not again later in this visit.
    await page.goto("/about");
    await page.clock.runFor(20_000);
    await expect(popup(page)).toHaveCount(0);

    /** A new visit this many days after the first one: two pages, the second kept open. */
    const visitOnDay = async (days: number) => {
      await page.clock.setSystemTime(new Date(FIXTURE_NOW.getTime() + days * 86_400_000));
      await page.evaluate(() => sessionStorage.clear());
      await page.goto("/privacy");
      await page.goto("/about");
      await page.clock.runFor(20_000);
    };
    // Still away on day 6, and back once the 7 days are over.
    await visitOnDay(6);
    await expect(popup(page)).toHaveCount(0);
    await visitOnDay(8);
    await expect(popup(page)).toBeVisible();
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

// ---------------------------------------------------------------------------------------------------------------
// The weekly send: scripts/newsletter.mjs against a fake Resend (RESEND_API_URL). It needs no browser or Worker.

type Call = { method: string; path: string; body: Record<string, unknown> | null };

/** A fake of the Resend endpoints the script uses: segments, broadcasts and emails. Records every call. */
class FakeResend {
  calls: Call[] = [];
  segments: { id: string; name: string }[] = [];
  broadcasts: { id: string; name: string; segment_id: string; status: string }[] = [];
  private server: Server = createServer((req, res) => void this.answer(req).then(([status, body]) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  }));

  async start(): Promise<string> {
    await new Promise<void>((resolve) => this.server.listen(0, "127.0.0.1", resolve));
    const address = this.server.address();
    if (!address || typeof address === "string") throw new Error("No port");
    return `http://127.0.0.1:${address.port}`;
  }

  stop() {
    this.server.close();
  }

  private async answer(req: IncomingMessage): Promise<[number, unknown]> {
    let text = "";
    for await (const chunk of req) text += chunk;
    const url = new URL(req.url ?? "/", "http://fake");
    const call: Call = { method: req.method ?? "GET", path: url.pathname, body: text ? JSON.parse(text) : null };
    this.calls.push(call);
    if (req.headers.authorization !== "Bearer e2e-script-key") return [401, { name: "validation_error" }];
    const list = (data: unknown[]) => [200, { object: "list", has_more: false, data }] as [number, unknown];

    if (call.path === "/segments" && call.method === "GET") return list(this.segments);
    if (call.path === "/segments" && call.method === "POST") {
      const segment = { id: `seg-${this.segments.length + 1}`, name: String(call.body?.name) };
      this.segments.push(segment);
      return [200, { object: "segment", ...segment }];
    }
    if (call.path === "/broadcasts" && call.method === "GET") return list(this.broadcasts);
    if (call.path === "/broadcasts" && call.method === "POST") {
      const broadcast = { id: `bc-${this.broadcasts.length + 1}`, name: String(call.body?.name), segment_id: String(call.body?.segment_id), status: "draft" };
      this.broadcasts.push(broadcast);
      return [200, { object: "broadcast", id: broadcast.id }];
    }
    const send = call.path.match(/^\/broadcasts\/([^/]+)\/send$/);
    if (send && call.method === "POST") {
      const broadcast = this.broadcasts.find((b) => b.id === send[1]);
      if (!broadcast) return [404, { name: "not_found" }];
      broadcast.status = "sent";
      return [200, { id: broadcast.id }];
    }
    if (call.path === "/emails" && call.method === "POST") return [200, { id: "email-1" }];
    return [404, { name: "not_found" }];
  }
}

test.describe("the weekly send (scripts/newsletter.mjs)", () => {
  let resend: FakeResend;
  let api: string;
  let out: string;

  test.beforeEach(async () => {
    resend = new FakeResend();
    api = await resend.start();
    out = mkdtempSync(join(tmpdir(), "onlyhiring-newsletter-"));
  });
  test.afterEach(() => {
    resend.stop();
    rmSync(out, { recursive: true, force: true });
  });

  /** Runs the script on the newsletter fixture, a day after its jobs were posted. */
  async function run(...args: string[]): Promise<string> {
    const { stdout } = await promisify(execFile)(
      process.execPath,
      ["scripts/newsletter.mjs", "--data", "e2e/fixtures/newsletter-jobs.json", "--now", "2026-12-08T12:00:00Z", "--out", out, ...args],
      {
        cwd: join(__dirname, ".."),
        env: {
          PATH: process.env.PATH,
          NODE_ENV: "test",
          RESEND_API_URL: api,
          RESEND_API_KEY: "e2e-script-key",
          RESEND_NEWSLETTER_SEGMENT_ID: "seg-weekly",
          NEWSLETTER_FROM: "Only Hiring <newsletter@hassandev.me>",
        },
      },
    );
    return stdout;
  }

  test("a dry run writes the email and calls no API", async () => {
    const stdout = await run();
    expect(stdout).toContain("Dry run, nothing sent and no API called.");
    expect(resend.calls).toHaveLength(0);
    const html = readFileSync(join(out, "digest-2026-12-08.html"), "utf8");
    expect(html).toContain("React developer");
    expect(html).toContain('href="https://onlyhiring.hassandev.me/newsletter/unsubscribe"');
  });

  test("--setup creates the segment once and prints its ID", async () => {
    expect(await run("--setup")).toContain('Created the segment: "Only Hiring weekly jobs digest", ID seg-1');
    expect(await run("--setup")).toContain("The segment exists already");
    expect(resend.calls.filter((c) => c.method === "POST")).toHaveLength(1);
  });

  test("--send creates the week's broadcast to the segment, sends it, and doesn't send it twice", async () => {
    expect(await run("--send")).toContain("Sent: Resend is delivering it");
    const create = resend.calls.find((c) => c.method === "POST" && c.path === "/broadcasts")!;
    expect(create.body).toMatchObject({
      segment_id: "seg-weekly",
      name: "Only Hiring weekly 2026-W50",
      from: "Only Hiring <newsletter@hassandev.me>",
      subject: "2 new jobs this week, 1 open worldwide",
    });
    const html = String(create.body?.html);
    const text = String(create.body?.text);
    // Resend's own unsubscribe link, once each, and nothing else for Resend to read as a placeholder: a post's braces
    // are made harmless.
    expect(html.split("{{{RESEND_UNSUBSCRIBE_URL}}}")).toHaveLength(2);
    expect(text.split("{{{RESEND_UNSUBSCRIBE_URL}}}")).toHaveLength(2);
    expect(html).toContain("Copywriter &#123;&#123;&#123;contact.email&#125;&#125;&#125;");
    expect(text).not.toContain("{{{contact.email}}}");
    expect(resend.calls.some((c) => c.method === "POST" && c.path === "/broadcasts/bc-1/send")).toBe(true);

    // The same week again: already sent, so nothing new is created.
    expect(await run("--send")).toContain("went to the segment already");
    expect(resend.calls.filter((c) => c.method === "POST" && c.path === "/broadcasts")).toHaveLength(1);
    // Unless it's forced.
    await run("--send", "--force");
    expect(resend.broadcasts.map((b) => b.status)).toEqual(["sent", "sent"]);
  });

  test("--to sends one test copy through the emails API", async () => {
    expect(await run("--to", "me@example.com")).toContain("Sent a test copy to me@example.com");
    expect(resend.calls.map((c) => `${c.method} ${c.path}`)).toEqual(["POST /emails"]);
    const email = resend.calls[0].body!;
    expect(email).toMatchObject({ to: ["me@example.com"], subject: "[Test] 2 new jobs this week, 1 open worldwide" });
    expect(String(email.html)).not.toContain("RESEND_UNSUBSCRIBE_URL}}}");
    expect(String(email.html)).toContain("/newsletter/unsubscribe");
  });
});
