// The country channels' leaderboard (worker/channels.ts, /channels): a vote counts only once its confirm link is
// clicked, one vote per address, the leave link, the board's counts, and the milestone row at the threshold. Resend
// is faked by setup.ts, which writes each email down. Each test uses its own countries, since tests run side by side
// on one database and the counts are per country.

import { execFile } from "node:child_process";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join as joinPath } from "node:path";
import { expect, test as base, type APIRequestContext } from "@playwright/test";
import { BASE_URL, DATABASE_URL, quietNewsletterPrompt, sentEmails, sql, uniqueEmail } from "./env";

const test = base.extend<{ api: APIRequestContext }>({
  api: async ({ playwright }, provide) => {
    const octet = () => Math.floor(Math.random() * 256);
    const api = await playwright.request.newContext({ baseURL: BASE_URL, extraHTTPHeaders: { "cf-connecting-ip": `10.160.${octet()}.${octet()}` } });
    await provide(api);
    await api.dispose();
  },
});

const join = (api: APIRequestContext, email: string, country: string) => api.post("/api/channels/join", { data: { email, country } });

function link(email: string, kind: "confirm" | "leave"): string {
  const mail = sentEmails(email).at(-1);
  const found = mail?.text?.match(new RegExp(`https?://\\S+/api/channels/${kind}\\?token=[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+`))?.[0];
  if (!found) throw new Error(`No ${kind} link in the newest email to ${email}`);
  return found;
}

/** Where the button on a confirm or leave link's page lands. A link that doesn't work has no page, so no button. */
async function landing(api: APIRequestContext, url: string, method: "get" | "post" = "post"): Promise<string> {
  const res = await api[method](url, { maxRedirects: 0 });
  expect(res.status()).toBe(303);
  const location = new URL(res.headers().location);
  return `${location.pathname}?${location.searchParams.toString()}`;
}

async function votes(country: string): Promise<number> {
  const [row] = await sql<{ count: string }>("SELECT count(*) FROM channel_signup WHERE country = $1", [country]);
  return Number(row.count);
}

async function board(api: APIRequestContext): Promise<Record<string, number>> {
  const res = await api.get("/api/channels/leaderboard");
  expect(res.status()).toBe(200);
  return (await res.json()).counts;
}

test("a vote counts once confirmed, moves with a new country, and leaves with the leave link", async ({ api }) => {
  const email = uniqueEmail("channel");
  expect((await join(api, `  ${email.toUpperCase()} `, "kenya")).status()).toBe(200);
  expect(sentEmails(email)).toHaveLength(1);
  expect(sentEmails(email)[0].subject).toContain("Kenya");
  expect(await votes("kenya")).toBe(0);

  expect(await landing(api, link(email, "confirm"))).toBe("/channels/kenya?status=confirmed");
  expect(await votes("kenya")).toBe(1);
  expect((await board(api)).kenya).toBe(1);
  // Clicking again changes nothing.
  expect(await landing(api, link(email, "confirm"))).toBe("/channels/kenya?status=confirmed");
  expect(await votes("kenya")).toBe(1);

  // Another country moves the vote.
  expect((await join(api, email, "uganda")).status()).toBe(200);
  expect(await landing(api, link(email, "confirm"))).toBe("/channels/uganda?status=confirmed");
  expect(await votes("kenya")).toBe(0);
  expect(await votes("uganda")).toBe(1);

  expect(await landing(api, link(email, "leave"))).toBe("/channels?status=left");
  expect(await votes("uganda")).toBe(0);
});

test("one inbox has one vote, however its address is written", async ({ api }) => {
  const email = uniqueEmail("channel-plus");
  const [first, second] = ["+1@", "+2@"].map((plus) => email.replace("@", plus));
  await join(api, first, "cameroon");
  expect(await landing(api, link(first, "confirm"))).toBe("/channels/cameroon?status=confirmed");
  await join(api, second, "cameroon");
  expect(await landing(api, link(second, "confirm"))).toBe("/channels/cameroon?status=confirmed");
  expect(await votes("cameroon")).toBe(1);
  // The link in the first spelling's email still takes the vote away.
  expect(await landing(api, link(first, "leave"))).toBe("/channels?status=left");
  expect(await votes("cameroon")).toBe(0);
});

test("an inbox gets at most three emails in a while, whichever countries they're for", async ({ api }) => {
  const email = uniqueEmail("channel-flood");
  for (const country of ["kenya", "ghana", "uganda", "zambia"]) expect((await join(api, email, country)).status()).toBe(200);
  expect(sentEmails(email)).toHaveLength(3);
});

test("a form another website could send is refused", async ({ api }) => {
  const email = uniqueEmail("channel-csrf");
  for (const url of ["/api/channels/join", "/api/subscribe", "/api/feedback", "/api/report", "/api/visit"]) {
    const res = await api.post(url, { data: JSON.stringify({ email, country: "kenya", message: email }), headers: { "Content-Type": "text/plain" } });
    expect(res.status(), url).toBe(415);
  }
  expect(sentEmails(email)).toHaveLength(0);
});

test("opening a link changes nothing until its button is pressed", async ({ api, page }) => {
  const email = uniqueEmail("channel-scanner");
  await join(api, email, "ethiopia");
  const confirm = link(email, "confirm");
  const leave = link(email, "leave");

  // What a mail scanner does: opens every link.
  const res = await api.get(confirm, { maxRedirects: 0 });
  expect(res.status()).toBe(200);
  expect(res.headers()).toMatchObject({ "cache-control": "no-store", "referrer-policy": "no-referrer", "x-robots-tag": "noindex" });
  expect(await votes("ethiopia")).toBe(0);
  await page.goto(confirm);
  await page.getByRole("button", { name: "Confirm my vote for Ethiopia" }).click();
  await expect(page).toHaveURL(/\/channels\/ethiopia\/?\?status=confirmed$/);
  expect(await votes("ethiopia")).toBe(1);

  expect((await api.get(leave, { maxRedirects: 0 })).status()).toBe(200);
  expect(await votes("ethiopia")).toBe(1);
  await page.goto(leave);
  await page.getByRole("button", { name: "Take my address off the list" }).click();
  await expect(page).toHaveURL(/\/channels\/?\?status=left$/);
  expect(await votes("ethiopia")).toBe(0);
});

test("a mail app's one-click unsubscribe takes the address off", async ({ api }) => {
  const email = uniqueEmail("channel-oneclick");
  await join(api, email, "tanzania");
  expect(sentEmails(email)[0].headers).toEqual({
    "List-Unsubscribe": `<${link(email, "leave")}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  });
  await landing(api, link(email, "confirm"));
  expect(await votes("tanzania")).toBe(1);

  const res = await api.post(link(email, "leave"), { form: { "List-Unsubscribe": "One-Click" }, maxRedirects: 0 });
  expect(res.status()).toBe(200);
  expect(await votes("tanzania")).toBe(0);
});

test("bad input and bad links are refused", async ({ api }) => {
  expect((await join(api, uniqueEmail("channel"), "atlantis")).status()).toBe(400);
  expect((await join(api, "not-an-email", "ghana")).status()).toBe(400);
  for (const method of ["get", "post"] as const) {
    expect(await landing(api, "/api/channels/confirm?token=abc.def", method)).toBe("/channels?status=invalid");
  }
  for (const method of ["get", "post"] as const) {
    expect(await landing(api, "/api/channels/leave?token=abc.def", method)).toBe("/channels?status=invalid");
  }
  // A confirm token isn't a leave token, though both are signed with the same secret.
  const email = uniqueEmail("channel");
  await join(api, email, "zambia");
  const token = new URL(link(email, "confirm")).searchParams.get("token");
  expect(await landing(api, `/api/channels/leave?token=${token}`)).toBe("/channels?status=invalid");
  // The honeypot answers ok and sends nothing.
  const bot = uniqueEmail("channel-bot");
  expect((await api.post("/api/channels/join", { data: { email: bot, country: "ghana", website: "x" } })).status()).toBe(200);
  expect(sentEmails(bot)).toHaveLength(0);
});

test("the vote that reaches the threshold records the milestone once", async ({ api }) => {
  await sql(
    "INSERT INTO channel_signup (email, inbox, country) SELECT a, a, 'rwanda' FROM (SELECT 'seed-' || g || '-' || gen_random_uuid() || '@example.com' AS a FROM generate_series(1, 199) g) s",
  );
  const email = uniqueEmail("channel");
  await join(api, email, "rwanda");
  expect(await landing(api, link(email, "confirm"))).toBe("/channels/rwanda?status=confirmed");
  expect(await sql("SELECT country FROM channel_milestone WHERE country = 'rwanda'")).toHaveLength(1);
});

test("voting from a country's page", async ({ page, context }) => {
  await quietNewsletterPrompt(context);
  await page.goto("/channels/ghana");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Help Ghana get its own remote jobs channel");
  const email = uniqueEmail("channel-page");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Vote for Ghana" }).click();
  await expect(page.getByRole("status")).toContainText("One more step");
  expect(sentEmails(email)).toHaveLength(1);
});

test("a country's page stays out of search results and the sitemap until its channel opens", async ({ page, request }) => {
  await page.goto("/channels/kenya");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, follow");
  await page.goto("/channels");
  await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);

  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).toContain("/channels</loc>");
  expect(sitemap).not.toContain("/channels/");
});

test.describe("telling voters their channel is open (scripts/channels.mjs)", () => {
  // One after the other: they share a country, and each clears its votes.
  test.describe.configure({ mode: "default" });
  const COUNTRY = "zimbabwe";
  const LINK = "https://t.me/onlyhiring_test";
  let server: Server;
  let api: string;
  /** The addresses in each batch Resend took, and how many more batches it takes before failing. */
  let batches: string[][];
  let accept: number;

  test.beforeEach(async () => {
    batches = [];
    accept = Infinity;
    server = createServer(async (req, res) => {
      let body = "";
      for await (const chunk of req) body += chunk;
      if (accept-- <= 0) return void res.writeHead(500).end("{}");
      batches.push((JSON.parse(body) as { to: string[] }[]).map((email) => email.to[0]));
      res.writeHead(200, { "Content-Type": "application/json" }).end("{}");
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    api = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  test.afterEach(async () => {
    await new Promise((resolve) => server.close(resolve));
    await sql("DELETE FROM channel_signup WHERE country = $1", [COUNTRY]);
    await sql("DELETE FROM channel_milestone WHERE country = $1", [COUNTRY]);
  });

  const vote = (count: number) =>
    sql(
      "INSERT INTO channel_signup (email, inbox, country) SELECT a, a, $1 FROM (SELECT gen_random_uuid() || '@example.com' AS a FROM generate_series(1, $2::int)) s",
      [COUNTRY, count],
    );
  const run = (...args: string[]) =>
    new Promise<{ code: number; out: string }>((resolve) =>
      execFile(
        process.execPath,
        ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "scripts/channels.mjs", "--notify", COUNTRY, ...args],
        {
          cwd: joinPath(__dirname, ".."),
          env: { PATH: process.env.PATH, NODE_ENV: "test", DATABASE_URL, NEWSLETTER_SECRET: "e2e", NEWSLETTER_FROM: "e2e@example.com", RESEND_API_KEY: "e2e", RESEND_API_URL: api },
        },
        (error, stdout, stderr) => resolve({ code: error ? Number(error.code) : 0, out: stdout + stderr }),
      ),
    );

  test("each voter once: after a failure only the rest, and later only new votes", async () => {
    await vote(101);
    accept = 1;
    expect((await run("--telegram", LINK, "--send")).code).toBe(1);
    expect(batches.map((batch) => batch.length)).toEqual([100]);

    // A vote that arrives between the two runs waits for the next one, so the failed batch stays the same.
    await vote(1);
    accept = Infinity;
    expect((await run("--telegram", LINK, "--send")).out).toContain("Sent to 1 voters");
    expect((await run("--telegram", LINK, "--send")).out).toContain("Sent to 1 voters");
    expect((await run("--telegram", LINK, "--send")).out).toContain("nothing was sent");
    expect(new Set(batches.flat()).size).toBe(102);
    expect(batches.flat()).toHaveLength(102);
  });

  test("a missing or wrong link sends nothing", async () => {
    await vote(1);
    for (const args of [["--telegram", "--send"], ["--telegram", "https://example.com/x", "--send"], ["--telegram", LINK, "--whatsapp", "--send"], ["--send"]]) {
      expect((await run(...args)).code, args.join(" ")).toBe(1);
    }
    expect(batches).toHaveLength(0);
  });
});
