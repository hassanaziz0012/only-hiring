// Sign-up and sign-in, with an email and password and with Google, in a real browser against the real Worker and a
// local copy of the accounts database. setup.ts starts them. Google itself is faked (see fakeGoogle below).

import { expect, test, type Page } from "@playwright/test";
import { BASE_URL, GOOGLE_CLIENT_ID, googleCode, quietNewsletterPrompt, sql, type GoogleUser } from "./env";

let counter = 0;
/** An address no other test uses, in this run or an earlier one against the same database. */
const uniqueEmail = (label: string) => `e2e-${label}-${Date.now()}-${counter++}@example.com`;
const PASSWORD = "correct horse battery";

// Sign-up and sign-in are rate-limited per IP address (3 tries in 10 seconds), read from Cloudflare's header. Each test
// is a different visitor, so tests running side by side don't use up each other's tries.
test.beforeEach(async ({ context }, testInfo) => {
  const n = counter++;
  await context.setExtraHTTPHeaders({ "cf-connecting-ip": `10.${testInfo.workerIndex % 256}.${(n >> 8) % 256}.${n % 256}` });
  await quietNewsletterPrompt(context);
});

const dialog = (page: Page) => page.getByRole("dialog");
const headerButton = (page: Page, name: "Sign in" | "Account") =>
  page.getByRole("banner").getByRole("button", { name, exact: true }).filter({ visible: true });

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

async function submitCredentials(page: Page, email: string, password: string, button: "Create account" | "Sign in") {
  await dialog(page).getByLabel("Email").fill(email);
  await dialog(page).getByLabel("Password").fill(password);
  await dialog(page).getByRole("button", { name: button, exact: true }).click();
}

async function signUpWithEmail(page: Page, email: string, password = PASSWORD) {
  await page.goto("/");
  await openDialog(page, "Sign in");
  await dialog(page).getByRole("button", { name: "Create an account" }).click();
  await expect(dialog(page).getByRole("heading", { name: "Create an account" })).toBeVisible();
  await submitCredentials(page, email, password, "Create account");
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
    await submitCredentials(page, email, PASSWORD, "Sign in");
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
    await submitCredentials(page, email, "not the password", "Sign in");
    await expect(dialog(page).getByRole("alert")).toHaveText("That email and password don't match an account.");

    await submitCredentials(page, uniqueEmail("nobody"), PASSWORD, "Sign in");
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

  test("a short password is refused", async ({ page }) => {
    await signUpWithEmail(page, uniqueEmail("short"), "short");
    // The browser's own check stops the form; the dialog stays on the sign-up form.
    await expect(dialog(page).getByRole("heading", { name: "Create an account" })).toBeVisible();
    await expect(headerButton(page, "Sign in")).toBeVisible();
  });
});

test.describe("Google", () => {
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
