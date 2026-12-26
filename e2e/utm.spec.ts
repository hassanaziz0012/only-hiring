// UTM attribution (src/lib/utm.ts, src/components/UtmCapture.tsx, worker/visit.ts): a visit through a tagged link is
// counted once per browser session in traffic_source, and the signups that follow are credited to its tags. Plus the
// tags on the share buttons, and the canonical URL that stays clean.

import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { quietNewsletterPrompt, sql, uniqueEmail, visitorIp } from "./env";
import { headerButton } from "./helpers";
import { SAMPLE_JOBS } from "./sample-jobs";

let counter = 0;

test.beforeEach(async ({ context }, testInfo) => {
  await context.setExtraHTTPHeaders({ "cf-connecting-ip": visitorIp(7, testInfo.workerIndex, counter++) });
  await quietNewsletterPrompt(context);
});

type Row = { visits: number; accounts: number; newsletter_signups: number; channel_signups: number };

async function counts(source: string): Promise<Row | undefined> {
  const rows = await sql<Row>(
    `SELECT sum(visits)::int AS visits, sum(accounts)::int AS accounts, sum(newsletter_signups)::int AS newsletter_signups,
            sum(channel_signups)::int AS channel_signups
       FROM traffic_source WHERE source = $1 HAVING count(*) > 0`,
    [source],
  );
  return rows[0];
}

const uniqueSource = () => `e2e-${randomUUID().slice(0, 8)}`;

test("a tagged visit is counted once per session, and the signups after it are credited to it", async ({ page, context }) => {
  const source = uniqueSource();
  await page.goto(`/?utm_source=${source}&utm_medium=Verify&utm_campaign=launch%20day`);
  await expect.poll(() => counts(source)).toMatchObject({ visits: 1, accounts: 0 });
  // Stored clean: lower case, spaces as dashes.
  expect(await sql("SELECT medium, campaign FROM traffic_source WHERE source = $1", [source])).toEqual([{ medium: "verify", campaign: "launch-day" }]);
  const cookie = (await context.cookies()).find((c) => c.name === "oh_utm");
  expect(decodeURIComponent(cookie!.value)).toBe(`${source}|verify|launch-day`);
  expect(cookie!.expires).toBe(-1);

  // A reload, and a page reached in the site, aren't new visits. The tags stay in the address for Google Analytics,
  // but the canonical URL is clean.
  await page.reload();
  await page.goto("/remote");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/remote$/);

  // An account made later in the session is credited to the tags.
  const email = uniqueEmail("utm");
  await headerButton(page, "Sign in").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Create an account" }).click();
  await dialog.getByLabel("Email").fill(email);
  await dialog.getByLabel("Password").fill("correct horse battery");
  await dialog.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(dialog).toContainText(`Signed in as ${email}`);
  await expect.poll(() => counts(source)).toMatchObject({ visits: 1, accounts: 1 });

  // So is a newsletter signup and a country channel vote, sent with the browser's cookies.
  expect((await page.request.post("/api/subscribe", { data: { email: uniqueEmail("utm-news") } })).ok()).toBe(true);
  expect((await page.request.post("/api/channels/join", { data: { email: uniqueEmail("utm-vote"), country: "ghana" } })).ok()).toBe(true);
  expect(await counts(source)).toEqual({ visits: 1, accounts: 1, newsletter_signups: 1, channel_signups: 1 });
});

test("an untagged visit counts nothing, and a signup without tags isn't credited", async ({ page }) => {
  await page.goto("/");
  expect((await page.context().cookies()).some((c) => c.name === "oh_utm")).toBe(false);
  expect((await page.request.post("/api/subscribe", { data: { email: uniqueEmail("utm-none") } })).ok()).toBe(true);
  // Every tagged test here makes up an "e2e-…" source, so a signup counted under any other was made up by the site.
  expect(await sql("SELECT source FROM traffic_source WHERE newsletter_signups > 0 AND source NOT LIKE 'e2e-%'")).toEqual([]);
});

test("/api/visit refuses a visit without a source", async ({ request }) => {
  expect((await request.post("/api/visit", { data: { medium: "social" } })).status()).toBe(400);
  expect((await request.get("/api/visit")).status()).toBe(405);
});

test("share buttons share tagged links", async ({ page }) => {
  await page.goto("/channels/ghana");
  const whatsapp = await page.getByRole("link", { name: "Share on WhatsApp" }).getAttribute("href");
  expect(decodeURIComponent(whatsapp!)).toContain("/channels/ghana?utm_source=whatsapp&utm_medium=share&utm_campaign=channel-ghana");
  const telegram = await page.getByRole("link", { name: "Share on Telegram" }).getAttribute("href");
  expect(new URL(telegram!).searchParams.get("url")).toMatch(/\/channels\/ghana\?utm_source=telegram&utm_medium=share&utm_campaign=channel-ghana$/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/channels\/ghana$/);

  await page.goto("/wrapped/2026/safest-subreddit");
  const x = await page.getByRole("link", { name: /^X/ }).first().getAttribute("href");
  expect(new URL(x!).searchParams.get("url")).toMatch(/\/wrapped\/2026\/safest-subreddit\?utm_source=x&utm_medium=share&utm_campaign=wrapped-2026$/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/wrapped\/2026\/safest-subreddit$/);
});

test("a job's share buttons share tagged links, except on a filled job", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const path = `/jobs/${SAMPLE_JOBS.safeRemote.id}`;
  await page.goto(path);
  const share = page.getByRole("region", { name: "Know someone who'd fit?" });
  const whatsapp = await share.getByRole("link", { name: /WhatsApp/ }).getAttribute("href");
  expect(new URL(whatsapp!).searchParams.get("text")).toContain(`${path}?utm_source=whatsapp&utm_medium=share&utm_campaign=job`);
  const telegram = await share.getByRole("link", { name: /Telegram/ }).getAttribute("href");
  expect(new URL(telegram!).searchParams.get("url")).toContain(`${path}?utm_source=telegram&utm_medium=share&utm_campaign=job`);
  await share.getByRole("button", { name: "Copy link" }).click();
  await expect(share.getByRole("status")).toHaveText("Link copied.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(`${path}?utm_source=copy&utm_medium=share&utm_campaign=job`);

  await page.goto(`/jobs/${SAMPLE_JOBS.filled.id}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(share).toHaveCount(0);
});
