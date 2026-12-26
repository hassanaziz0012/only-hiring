// Sign-up and sign-in, with an email and password and with Google, in a real browser against the real Worker and a
// local copy of the accounts database. setup.ts starts them. Google itself is faked (see fakeGoogle below).

import { expect, test, type Page } from "@playwright/test";
import { BASE_URL, GOOGLE_CLIENT_ID, googleCode, quietNewsletterPrompt, sentEmails, sql, uniqueEmail, visitorIp, type GoogleUser } from "./env";
import { PASSWORD, dialog, headerButton, submitCredentials } from "./helpers";

let counter = 0;

// Sign-up and sign-in are rate-limited per IP address (3 tries in 10 seconds), read from Cloudflare's header. Each test
// is a different visitor, so tests running side by side don't use up each other's tries.
test.beforeEach(async ({ context }, testInfo) => {
  const n = counter++;
  await context.setExtraHTTPHeaders({ "cf-connecting-ip": visitorIp(1, testInfo.workerIndex, n) });
  await quietNewsletterPrompt(context);
});

async function openDialog(page: Page, from: "Sign in" | "Account") {
  await headerButton(page, from).click();
  await expect(dialog(page)).toBeVisible();
}

async function expectSignedInAs(page: Page, email: string) {
  await expect(dialog(page).getByRole("heading", { name: "Your account" })).toBeVisible();
  await expect(dialog(page)).toContainText(`Signed in as ${email}`);
}

async function signOut(page: Page) {
  await dialog(page).getByRole("button", { name: "Sign out" }).click();
  await expect(dialog(page)).toBeHidden();
  await expect(headerButton(page, "Sign in")).toBeVisible();
}

async function signUpWithEmail(page: Page, email: string, password = PASSWORD) {
  await page.goto("/");
  await openDialog(page, "Sign in");
  await dialog(page).getByRole("button", { name: "Create an account" }).click();
  await expect(dialog(page).getByRole("heading", { name: "Create an account" })).toBeVisible();
  await submitCredentials(page, email, "Create account", password);
}

/**
 * Stands in for Google's sign-in page: checks the request the site sends there, then sends the browser straight back
 * to the site's callback as `user` would after choosing their account. The site then swaps the code for a token at
 * Google's token endpoint, which setup.ts answers for this user.
 */
async function fakeGoogle(page: Page, user: GoogleUser) {
  await page.route("https://accounts.google.com/**", async (route) => {
    const url = new URL(route.request().url());
    expect(url.pathname).toBe("/o/oauth2/v2/auth");
    const params = url.searchParams;
    expect(params.get("client_id")).toBe(GOOGLE_CLIENT_ID);
    expect(params.get("redirect_uri")).toBe(`${BASE_URL}/api/auth/callback/google`);
    expect(params.get("response_type")).toBe("code");
    expect(params.get("scope")?.split(" ")).toEqual(expect.arrayContaining(["openid", "email", "profile"]));
    expect(params.get("prompt")).toBe("select_account");
    expect(params.get("code_challenge_method")).toBe("S256");
    expect(params.get("state")).toBeTruthy();
    const back = new URL(params.get("redirect_uri")!);
    back.searchParams.set("code", googleCode(user));
    back.searchParams.set("state", params.get("state")!);
    await route.fulfill({ status: 302, headers: { location: back.href } });
  });
}

async function continueWithGoogle(page: Page, user: GoogleUser) {
  await fakeGoogle(page, user);
  await page.goto("/");
  await openDialog(page, "Sign in");
  await dialog(page).getByRole("button", { name: "Continue with Google" }).click();
  // Back on the page it started from, signed in.
  await page.waitForURL(`${BASE_URL}/`);
}

const googleUser = (label: string): GoogleUser => {
  const email = uniqueEmail(label);
  return { sub: `e2e-${email}`, email, name: "E2E Google User" };
};

async function accountsFor(email: string) {
  return sql<{ userId: string; providerId: string; accountId: string; password: string | null }>(
    `select a."userId", a."providerId", a."accountId", a.password from account a join "user" u on u.id = a."userId" where u.email = $1`,
    [email],
  );
}

test.describe("email and password", () => {
  test("sign up, stay signed in, sign out, sign back in", async ({ page }) => {
    // Stands in for Google Analytics, which isn't loaded in this build, to see the events the dialog reports.
    await page.addInitScript(() => {
      const w = window as unknown as { gtagCalls: unknown[][]; gtag: (...args: unknown[]) => void };
      w.gtagCalls = [];
      w.gtag = (...args) => void w.gtagCalls.push(args);
    });
    const gtagCalls = () => page.evaluate(() => (window as unknown as { gtagCalls: unknown[][] }).gtagCalls);

    const email = uniqueEmail("signup");
    await signUpWithEmail(page, email);
    await expectSignedInAs(page, email);
    expect(await gtagCalls()).toEqual([["event", "sign_up", { method: "email" }]]);

    const accounts = await accountsFor(email);
    expect(accounts).toHaveLength(1);
    expect(accounts[0].providerId).toBe("credential");
    expect(accounts[0].password).toBeTruthy();
    expect(accounts[0].password).not.toContain(PASSWORD);

    // The session survives a reload.
    await page.reload();
    await openDialog(page, "Account");
    await expectSignedInAs(page, email);

    await signOut(page);
    await page.reload();
    await expect(headerButton(page, "Sign in")).toBeVisible();

    await openDialog(page, "Sign in");
    await submitCredentials(page, email, "Sign in");
    await expectSignedInAs(page, email);
    // The page reloaded after signing out, so only this sign-in's event is in the list.
    expect(await gtagCalls()).toEqual([["event", "login", { method: "email" }]]);
    await page.reload();
    await expect(headerButton(page, "Account")).toBeVisible();
  });

  test("a wrong password or unknown email doesn't sign in", async ({ page }) => {
    const email = uniqueEmail("wrongpass");
    await signUpWithEmail(page, email);
    await expectSignedInAs(page, email);
    await signOut(page);

    await openDialog(page, "Sign in");
    await submitCredentials(page, email, "Sign in", "not the password");
    await expect(dialog(page).getByRole("alert")).toHaveText("That email and password don't match an account.");

    await submitCredentials(page, uniqueEmail("nobody"), "Sign in");
    await expect(dialog(page).getByRole("alert")).toHaveText("That email and password don't match an account.");

    await page.reload();
    await expect(headerButton(page, "Sign in")).toBeVisible();
  });

  test("an email that already has an account can't sign up again", async ({ page }) => {
    const email = uniqueEmail("dupe");
    await signUpWithEmail(page, email);
    await expectSignedInAs(page, email);
    await signOut(page);

    await signUpWithEmail(page, email, "another password");
    await expect(dialog(page).getByRole("alert")).toContainText("There's already an account with that email.");
    expect(await accountsFor(email)).toHaveLength(1);
  });

  test("a short password is refused, by the form and by the server", async ({ page }) => {
    const email = uniqueEmail("short");
    await signUpWithEmail(page, email, "short");
    const tooShort = await dialog(page).getByLabel("Password").evaluate((input: HTMLInputElement) => input.validity.tooShort);
    expect(tooShort).toBe(true);

    const response = await page.request.post("/api/auth/sign-up/email", { data: { email, password: "short", name: "Short" }, headers: { Origin: BASE_URL } });
    expect(response.status()).toBe(400);
    expect(await accountsFor(email)).toHaveLength(0);
  });
});

test.describe("a forgotten password", () => {
  const RESET_LINK = /https?:\/\/\S+\/reset-password#token=[\w-]+/;
  const links = (email: string) => sentEmails(email).map((mail) => mail.text?.match(RESET_LINK)?.[0] ?? "");

  async function askForLink(page: Page, email: string) {
    await page.goto("/");
    await openDialog(page, "Sign in");
    await dialog(page).getByRole("button", { name: "Forgot your password?" }).click();
    await dialog(page).getByLabel("Email").fill(email);
    await dialog(page).getByRole("button", { name: "Send the link" }).click();
    await expect(dialog(page).getByRole("status")).toContainText("If there's an account for");
  }

  test("is replaced through the emailed link, which works once and signs out other devices", async ({ page, browser }) => {
    const email = uniqueEmail("forgot");
    await signUpWithEmail(page, email);
    await expectSignedInAs(page, email);

    const context = await browser.newContext({ baseURL: BASE_URL, extraHTTPHeaders: { "cf-connecting-ip": visitorIp(1, 200, 1) } });
    await quietNewsletterPrompt(context);
    const other = await context.newPage();
    await askForLink(other, email.toUpperCase());
    await expect.poll(() => links(email).length).toBe(1);
    const [link] = links(email);

    await other.goto(link);
    await expect(other).toHaveURL(`${BASE_URL}/reset-password`);
    await other.getByLabel("New password").fill("a brand new password");
    await other.getByRole("button", { name: "Save password" }).click();
    await expect(other.getByRole("status")).toContainText("Your password is changed");
    expect(await sql(`select 1 from session s join "user" u on u.id = s."userId" where u.email = $1`, [email])).toHaveLength(0);

    await other.getByRole("main").getByRole("button", { name: "Sign in" }).click();
    await submitCredentials(other, email, "Sign in");
    await expect(dialog(other).getByRole("alert")).toContainText("don't match an account");
    await submitCredentials(other, email, "Sign in", "a brand new password");
    await expectSignedInAs(other, email);

    await page.goto(link);
    await page.getByLabel("New password").fill("yet another password");
    await page.getByRole("button", { name: "Save password" }).click();
    await expect(page.getByRole("status")).toContainText("This link doesn't work");
    await context.close();
  });

  test("an address without an account gets the same answer and no email", async ({ page }) => {
    const email = uniqueEmail("forgot-nobody");
    await askForLink(page, email);
    expect(sentEmails(email)).toHaveLength(0);
  });

  test("the page without a link offers a new one", async ({ page }) => {
    await page.goto("/reset-password");
    await expect(page.getByRole("status")).toContainText("This link doesn't work");
    await page.getByRole("button", { name: "Send a new link" }).click();
    await expect(dialog(page).getByRole("heading", { name: "Forgot your password?" })).toBeVisible();
  });

  test("one account gets at most three links in a while", async ({ page }) => {
    const email = uniqueEmail("forgot-flood");
    await signUpWithEmail(page, email);
    await expectSignedInAs(page, email);
    for (let i = 0; i < 5; i++) {
      const res = await page.request.post("/api/auth/request-password-reset", {
        data: { email },
        headers: { Origin: BASE_URL, "cf-connecting-ip": visitorIp(1, 201, i) },
      });
      expect(res.status()).toBe(200);
    }
    await expect.poll(() => sentEmails(email).length).toBe(3);
  });
});

test.describe("Google", () => {
  test("signing in works with the site open in another tab", async ({ page, context }) => {
    const other = await context.newPage();
    await other.goto("/");
    await expect(other.getByText("Show older posts")).toBeVisible();
    // While this tab is at Google, the other one mustn't ask who's signed in: "nobody" would undo the sign-in.
    const asked: string[] = [];
    other.on("request", (request) => request.url().includes("/api/auth/get-session") && asked.push(request.url()));
    let askedMeanwhile = -1;
    page.on("request", async (request) => {
      if (!request.url().startsWith("https://accounts.google.com")) return;
      await other.evaluate(() => fetch("/robots.txt"));
      askedMeanwhile = asked.length;
    });

    const user = googleUser("google-two-tabs");
    await continueWithGoogle(page, user);
    await expect(headerButton(page, "Account")).toBeVisible();
    await expect(headerButton(other, "Account")).toBeVisible();
    expect(askedMeanwhile).toBe(0);
  });

  test("sign up with Google, then sign in again to the same account", async ({ page }) => {
    const user = googleUser("google");
    await continueWithGoogle(page, user);
    await expect(headerButton(page, "Account")).toBeVisible();
    await openDialog(page, "Account");
    await expectSignedInAs(page, user.email);

    const accounts = await accountsFor(user.email);
    expect(accounts).toHaveLength(1);
    expect(accounts[0]).toMatchObject({ providerId: "google", accountId: user.sub, password: null });

    await signOut(page);
    await continueWithGoogle(page, user);
    await expect(headerButton(page, "Account")).toBeVisible();
    await openDialog(page, "Account");
    await expectSignedInAs(page, user.email);
    // Signed in to the same user, not a second one.
    expect(await accountsFor(user.email)).toEqual(accounts);
  });

  test("Google can't take over an account made with a password", async ({ page }) => {
    const email = uniqueEmail("takeover");
    await signUpWithEmail(page, email);
    await expectSignedInAs(page, email);
    await signOut(page);

    await fakeGoogle(page, { sub: `e2e-${email}`, email, name: "Someone Else" });
    await openDialog(page, "Sign in");
    await dialog(page).getByRole("button", { name: "Continue with Google" }).click();
    await expect(dialog(page).getByRole("alert")).toContainText("made with a password. Sign in with your email and password instead.");
    await expect(headerButton(page, "Sign in")).toBeVisible();

    const accounts = await accountsFor(email);
    expect(accounts.map((a) => a.providerId)).toEqual(["credential"]);
  });
});

const GET_SESSION = "**/api/auth/get-session**";
const OFFLINE = "Couldn't reach the server. Check your connection and try again.";

const stored = (page: Page, key: "signed-in" | "account-applied") =>
  page.evaluate((k) => localStorage.getItem(`only-hiring:${k}`), key);

/** Signs up and waits until the account's marks are cached in the browser. */
async function signedUp(page: Page, label: string) {
  const email = uniqueEmail(label);
  await signUpWithEmail(page, email);
  await expectSignedInAs(page, email);
  await expect.poll(() => stored(page, "account-applied")).not.toBeNull();
  return email;
}

test.describe("when the server can't be reached", () => {
  test("a session that fails to load doesn't sign anyone out", async ({ page }) => {
    const email = await signedUp(page, "session-fail");

    // A server error with a fresh copy of the account's marks, then a dropped connection with a stale one.
    for (const cache of ["fresh", "stale"]) {
      if (cache === "stale") {
        await page.evaluate(() => {
          const key = "only-hiring:account-applied";
          localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)!), at: 0 }));
        });
      }
      const before = await stored(page, "account-applied");
      await page.unrouteAll();
      await page.route(GET_SESSION, (route) =>
        cache === "fresh" ? route.fulfill({ status: 503, body: "Service Unavailable" }) : route.abort("connectionfailed"),
      );
      await page.reload();
      await expect(page.getByText("Show older posts")).toBeVisible();
      await openDialog(page, "Account");
      await expect(dialog(page)).toContainText("Couldn't load your account.");
      await dialog(page).getByRole("button", { name: "Close" }).click();
      expect(await stored(page, "signed-in")).toBe("1");
      expect(await stored(page, "account-applied")).toBe(before);

      // Marking a job doesn't bring up the nudge to sign up.
      // A different job each time round: the first is still ticked.
      const card = page.getByRole("article").nth(cache === "fresh" ? 0 : 1);
      await card.getByText("Applied", { exact: false }).last().click();
      await expect(card.getByRole("checkbox")).toBeChecked();
      await expect(dialog(page)).toBeHidden();
    }

    await page.unrouteAll();
    await page.reload();
    await openDialog(page, "Account");
    await expectSignedInAs(page, email);
  });

  test("the account's ticks stay while the session can't be loaded", async ({ page }) => {
    await signedUp(page, "ticks-503");
    await page.goto("/");
    await expect(page.getByText("Show older posts")).toBeVisible();
    const card = page.getByRole("article").first();
    const saved = page.waitForResponse("**/api/applied");
    await card.getByText("Applied", { exact: false }).last().click();
    await saved;
    await expect(card.getByRole("checkbox")).toBeChecked();

    await page.route(GET_SESSION, (route) => route.fulfill({ status: 503, body: "Service Unavailable" }));
    await page.reload();
    await expect(page.getByText("Show older posts")).toBeVisible();
    await expect(card.getByRole("checkbox")).toBeChecked();
  });

  test("a session the server refuses is signed out", async ({ page }) => {
    await signedUp(page, "session-401");
    await page.route(GET_SESSION, (route) => route.fulfill({ status: 401, json: { message: "Unauthorized" } }));
    await page.reload();
    await expect(headerButton(page, "Sign in")).toBeVisible();
    await expect.poll(() => stored(page, "signed-in")).toBeNull();
    expect(await stored(page, "account-applied")).toBeNull();
  });

  test("signing out clears everything even if the session can't be checked afterwards", async ({ page }) => {
    await signedUp(page, "signout-session-fail");
    await page.route(GET_SESSION, (route) => route.fulfill({ status: 503, body: "Service Unavailable" }));
    const checked = page.waitForResponse(GET_SESSION);
    await signOut(page);
    await checked;
    await expect(headerButton(page, "Sign in")).toBeVisible();
    expect(await stored(page, "signed-in")).toBeNull();
    expect(await stored(page, "account-applied")).toBeNull();
  });

  test("signing in says so, and can be tried again", async ({ page }) => {
    await page.route("**/api/auth/sign-in/**", (route) => route.abort("connectionfailed"));
    await page.goto("/");
    await openDialog(page, "Sign in");
    await submitCredentials(page, uniqueEmail("offline"), "Sign in");
    await expect(dialog(page).getByRole("alert")).toHaveText(OFFLINE);
    await expect(dialog(page).getByRole("button", { name: "Sign in", exact: true })).toBeEnabled();

    await dialog(page).getByRole("button", { name: "Continue with Google" }).click();
    await expect(dialog(page)).toContainText("Couldn't reach Google.");
    await expect(dialog(page).getByRole("button", { name: "Continue with Google" })).toBeEnabled();
  });

  test("closing the dialog while signing in keeps it closed", async ({ page }) => {
    const email = await signedUp(page, "closed-pending");
    await signOut(page);

    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/api/auth/sign-in/email", async (route) => {
      await held;
      await route.continue();
    });
    await openDialog(page, "Sign in");
    await submitCredentials(page, email, "Sign in");
    await dialog(page).getByRole("button", { name: "Close" }).click();
    await expect(dialog(page)).toBeHidden();
    release();

    await expect(headerButton(page, "Account")).toBeVisible();
    await expect(dialog(page)).toBeHidden();
  });

  test("a failed sign-out or delete check says so and changes nothing", async ({ page }) => {
    const email = await signedUp(page, "signout-fail");
    await page.route("**/api/auth/sign-out", (route) => route.fulfill({ status: 500, json: {} }));
    await dialog(page).getByRole("button", { name: "Sign out" }).click();
    await expect(dialog(page).getByRole("alert")).toHaveText("Couldn't sign out. Try again.");
    await expectSignedInAs(page, email);

    await page.route("**/api/auth/list-accounts", (route) => route.abort("connectionfailed"));
    await dialog(page).getByRole("button", { name: "Delete account" }).click();
    await expect(dialog(page).getByRole("alert")).toHaveText(OFFLINE);
    await expect(dialog(page).getByText("Delete your account?")).toBeHidden();
    await expect(dialog(page).getByRole("button", { name: "Sign out" })).toBeEnabled();
    expect(await stored(page, "signed-in")).toBe("1");
  });
});
