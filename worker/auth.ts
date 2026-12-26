import { waitUntil } from "cloudflare:workers";
import { betterAuth } from "better-auth";
import { recordSignIn } from "./activity";
import { accountsDb, NeonHttpDialect } from "./db";
import type { Env } from "./env";
import { RESET_LINK_SECONDS, sendPasswordReset } from "./password-reset";
import { recordSignup } from "./visit";

// Optional accounts, so "applied" marks survive cleared browser data and follow the visitor
// across devices. Email and password, plus Google when GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET
// are set. The only email accounts send is the password reset (worker/password-reset.ts); addresses
// aren't verified at sign-up. Users and their
// marks live in the accounts database (DATABASE_URL). Schema: db/schema.sql.
//
// Password accounts are never email-verified, so better-auth refuses to link a Google sign-in to
// one with the same email (error=account_not_linked). Otherwise anyone could pre-register
// someone's address with a password and keep access once its owner signs in with Google.
//
// The database is reached over Neon's HTTP API (worker/db.ts), which holds no connection, so one instance
// serves every request a Worker instance gets.

function allowedHosts(env: Env): string[] {
  const extra = (env.EXTRA_HOSTS ?? "").split(",").map((h) => h.trim());
  return [new URL(env.SITE_URL).host, ...extra].filter(Boolean);
}

export const googleEnabled = (env: Env) => Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);

/** better-auth takes a name and picture address of any length, so one account could fill the database. */
function shortened(user: { name?: string; image?: string | null }) {
  return {
    ...(user.name !== undefined && { name: user.name.slice(0, 200) }),
    ...(user.image && user.image.length > 2000 && { image: null }),
  };
}

function createAuth(env: Env) {
  return betterAuth({
    // No transactions over HTTP. better-auth only needs them on MySQL.
    database: { dialect: new NeonHttpDialect(env.DATABASE_URL), type: "postgres", transaction: false },
    secret: env.BETTER_AUTH_SECRET,
    baseURL: { allowedHosts: allowedHosts(env), fallback: new URL(env.SITE_URL).origin },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      autoSignIn: true,
      resetPasswordTokenExpiresIn: RESET_LINK_SECONDS,
      sendResetPassword: ({ user, token }) => sendPasswordReset(env, accountsDb(env.DATABASE_URL), user, token),
      // Whoever else knew the old password is signed out too (within a week: see cookieCache below).
      revokeSessionsOnPasswordReset: true,
    },
    socialProviders: googleEnabled(env)
      ? {
          google: {
            clientId: env.GOOGLE_CLIENT_ID!,
            clientSecret: env.GOOGLE_CLIENT_SECRET!,
            prompt: "select_account",
          },
        }
      : {},
    user: { deleteUser: { enabled: true } },
    // Each new session is a sign-in (email, Google, or the sign-up's automatic one), counted per day in
    // user_activity. Refreshing a session updates it rather than creating one, so it doesn't count. A failed count
    // never fails the sign-in.
    databaseHooks: {
      // A new account, by email or Google, credited to the tagged link that brought the visitor if one did: the
      // oh_utm session cookie reaches the sign-up request and Google's callback alike (worker/visit.ts).
      user: {
        create: {
          before: async (user) => ({ data: { ...user, ...shortened(user) } }),
          after: async (_user, context) => {
            const headers = context?.request?.headers ?? context?.headers;
            if (headers) await recordSignup(accountsDb(env.DATABASE_URL), headers, "accounts");
          },
        },
        update: { before: async (user) => ({ data: { ...user, ...shortened(user) } }) },
      },
      session: {
        create: {
          after: async (session) => {
            await recordSignIn(accountsDb(env.DATABASE_URL), session.userId).catch((error) =>
              console.error("[activity] sign-in not counted", error),
            );
          },
        },
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 60,
      updateAge: 60 * 60 * 24,
      // The session is read from this signed cookie, not the database, for a week at a time. Neon's free compute
      // runs for at least 5 minutes after any query, so with a 5-minute cache nearly every return to the site woke
      // it. The cost: a session revoked elsewhere (sign-out on another device, a deleted account) still reads as
      // signed in on this device until its cookie is a week old. Deleting the account checks the database itself.
      cookieCache: { enabled: true, maxAge: 7 * 24 * 60 * 60 },
    },
    // Worker instances don't share memory, so count attempts in the database. Not for reading the session, which
    // every signed-in page view does and which can't be abused: that would add two queries to each.
    rateLimit: { enabled: true, storage: "database", customRules: { "/get-session": false } },
    advanced: {
      // The reset email goes out after the answer, which would otherwise take longer for an address with an account.
      backgroundTasks: { handler: waitUntil },
      // On by default, and it inspects the whole schema when the instance is created, which would wake the Neon
      // compute on every request. After changing the options above, compare the tables with db/schema.sql by hand.
      database: { validateSchema: false },
      // Cloudflare's own header, which a visitor can't set.
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
    },
  });
}

let instance: ReturnType<typeof createAuth> | null = null;

/** The auth instance for this Worker's bindings, which don't change while it runs. */
export function auth(env: Env) {
  return (instance ??= createAuth(env));
}

/** The signed-in user's id for this request, or null. */
export async function sessionUserId(env: Env, headers: Headers): Promise<string | null> {
  const session = await auth(env).api.getSession({ headers });
  return session?.user.id ?? null;
}
