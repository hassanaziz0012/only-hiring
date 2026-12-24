// The country channels' leaderboard (worker/channels.ts, /channels): a vote counts only once its confirm link is
// clicked, one vote per address, the leave link, the board's counts, and the milestone row at the threshold. Resend
// is faked by setup.ts, which writes each email down. Each test uses its own countries, since tests run side by side
// on one database and the counts are per country.

import { expect, test as base, type APIRequestContext } from "@playwright/test";
import { BASE_URL, quietNewsletterPrompt, sentEmails, sql, uniqueEmail } from "./env";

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
    "INSERT INTO channel_signup (email, country) SELECT 'seed-' || g || '-' || gen_random_uuid() || '@example.com', 'rwanda' FROM generate_series(1, 199) g",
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
