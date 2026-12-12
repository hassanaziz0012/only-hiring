// Starts everything the auth tests need, and stops it afterwards (Playwright's globalSetup):
//
// 1. The accounts database: Postgres in Docker with db/schema.sql, behind Neon's HTTP API (docker-compose.yml).
//    Never the real Neon database. Fresh and empty on every run.
// 2. A build of the site in .e2e-build/: the working tree (committed or not, minus gitignored files), or the commit
//    E2E_REF names, with the made-up jobs in fixtures/ instead of data/, and Google sign-in turned on. The repo's own
//    out/ is untouched.
// 3. The Worker, run by wrangler as `wrangler dev` would, serving that build on BASE_URL. Its requests to Google's
//    token endpoint are answered here (fakeGoogleToken), since real Google can't sign in from an automated browser.
//    So are its requests to Resend: nothing is emailed, and each email is written down for the tests (recordSentEmail).
//
// E2E_KEEP_BUILD=1 reuses the pages built last time (faster when only the tests or the Worker changed).
// E2E_KEEP_DB=1 leaves the database running afterwards, to look at what the tests wrote.

import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import * as miniflare from "miniflare";
import { unstable_startWorker } from "wrangler";
import { BASE_URL, DATABASE_URL, GOOGLE_CLIENT_ID, PORT, RESEND_FAILS, clearSentEmails, fakeGoogleToken, recordSentEmail, type SentEmail } from "./env";

const ROOT = join(__dirname, "..");
const E2E = __dirname;
const KEEP = process.env.E2E_KEEP_BUILD === "1";
const REF = process.env.E2E_REF || null;
// Inside the repo (gitignored): Turbopack only follows the node_modules symlink to a folder under the build's root.
const BUILD_DIR = join(ROOT, ".e2e-build");

function compose(...args: string[]) {
  execFileSync("docker", ["compose", "-f", join(E2E, "docker-compose.yml"), ...args], { stdio: "inherit" });
}

/** Put the source to test in dir: a commit (E2E_REF) or else the working tree, minus gitignored files. */
function stage(dir: string) {
  if (REF) {
    const archive = execFileSync("git", ["archive", REF], { cwd: ROOT, maxBuffer: 256 * 1024 * 1024 });
    execFileSync("tar", ["-x", "-C", dir], { input: archive });
  } else {
    const files = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { cwd: ROOT, encoding: "utf8" })
      .split("\0")
      .filter((f) => f && existsSync(join(ROOT, f)));
    for (const file of files) {
      mkdirSync(dirname(join(dir, file)), { recursive: true });
      cpSync(join(ROOT, file), join(dir, file));
    }
  }
  if (!existsSync(join(dir, "node_modules"))) symlinkSync(join(ROOT, "node_modules"), join(dir, "node_modules"), "dir");
  // Gitignored, and licensed for self-hosting only. The build fetches them if there's no local copy.
  if (existsSync(join(ROOT, "src/app/fonts"))) cpSync(join(ROOT, "src/app/fonts"), join(dir, "src/app/fonts"), { recursive: true });
  mkdirSync(join(dir, "data"), { recursive: true });
  for (const name of ["jobs.json", "subreddit-stats.json"]) cpSync(join(E2E, "fixtures", name), join(dir, "data", name));
  // wrangler reads .dev.vars next to its config. The real one is gitignored, so it's never copied; this keeps it so.
  writeFileSync(join(dir, ".dev.vars"), "");
}

/** Stage the source in BUILD_DIR and build the pages there. The Worker is bundled from it when it starts. */
function build(): string {
  const dir = BUILD_DIR;
  const reuse = KEEP && existsSync(join(dir, "out/index.html"));
  if (!reuse) rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  stage(dir);
  if (reuse) {
    console.log(`[e2e] reusing the pages built in ${dir} (the Worker is always current)`);
    return dir;
  }

  console.log(`[e2e] building ${REF ?? "the working tree"} in ${dir}`);
  const result = spawnSync("npm", ["run", "build"], {
    cwd: dir,
    stdio: "inherit",
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      NODE_ENV: "production",
      NEXT_TELEMETRY_DISABLED: "1",
      NOINDEX: "1",
      // Only whether they're set matters to the build: it shows the Google button.
      GOOGLE_CLIENT_ID,
      GOOGLE_CLIENT_SECRET: "e2e-secret",
    },
  });
  if (result.status !== 0) throw new Error(`The test build failed (exit ${result.status}).`);
  return dir;
}

let emailCount = 0;

/** Resend's send endpoints: records each email instead of sending it, or fails for an address with RESEND_FAILS. */
async function fakeResend(request: miniflare.Request, path: string): Promise<Response> {
  const body: unknown = await request.json();
  const emails = (path === "/emails/batch" ? body : [body]) as SentEmail[];
  if (emails.some((email) => email.to.some((to) => to.includes(RESEND_FAILS)))) {
    return miniflare.Response.json({ name: "application_error", message: "The fake Resend is down" }, { status: 500 }) as unknown as Response;
  }
  for (const email of emails) recordSentEmail(email);
  const ids = emails.map(() => ({ id: `e2e-email-${++emailCount}` }));
  return miniflare.Response.json(path === "/emails/batch" ? { data: ids } : ids[0]) as unknown as Response;
}

/**
 * The Worker's outgoing requests: Google's token endpoint and Resend are faked, everything else (the database) goes out.
 * wrangler hands over Miniflare's own Request and expects its Response, which its types call the global ones.
 */
async function outbound(globalRequest: Request): Promise<Response> {
  const request = globalRequest as unknown as miniflare.Request;
  const url = new URL(request.url);
  if (url.origin === "https://oauth2.googleapis.com" && url.pathname === "/token") {
    const body = new URLSearchParams(await request.text());
    return miniflare.Response.json(fakeGoogleToken(body.get("code") ?? "")) as unknown as Response;
  }
  if (url.origin === "https://api.resend.com" && (url.pathname === "/emails" || url.pathname === "/emails/batch")) {
    return fakeResend(request, url.pathname);
  }
  if (url.hostname.endsWith("google.com") || url.hostname.endsWith("googleapis.com") || url.hostname.endsWith("resend.com")) {
    return new miniflare.Response(`The auth tests don't expect a request to ${url.href}`, { status: 501 }) as unknown as Response;
  }
  return (await miniflare.fetch(request)) as unknown as Response;
}

export default async function globalSetup() {
  compose("down", "--volumes", "--remove-orphans");
  compose("up", "--detach", "--wait");
  clearSentEmails();

  const dir = build();

  const worker = await unstable_startWorker({
    config: join(dir, "wrangler.jsonc"),
    bindings: {
      SITE_URL: { type: "plain_text", value: BASE_URL },
      EXTRA_HOSTS: { type: "plain_text", value: "localhost:*,127.0.0.1:*" },
      NOINDEX: { type: "plain_text", value: "1" },
      DATABASE_URL: { type: "plain_text", value: DATABASE_URL },
      BETTER_AUTH_SECRET: { type: "plain_text", value: "e2e-secret-e2e-secret-e2e-secret-e2e" },
      GOOGLE_CLIENT_ID: { type: "plain_text", value: GOOGLE_CLIENT_ID },
      GOOGLE_CLIENT_SECRET: { type: "plain_text", value: "e2e-secret" },
      // Answered by fakeResend. REMOVAL_EMAIL stays unset, so feedback isn't emailed.
      RESEND_API_KEY: { type: "plain_text", value: "e2e-resend-key" },
    },
    dev: {
      server: { hostname: "localhost", port: PORT },
      inspector: false,
      // Otherwise requests reach the Worker addressed to the production domain in wrangler.jsonc's routes.
      inferOriginFromRoutes: false,
      watch: false,
      persist: join(dir, ".wrangler/state"),
      outboundService: outbound,
    },
  });
  await worker.ready;
  console.log(`[e2e] the site is up at ${await worker.url}`);

  return async () => {
    await worker.dispose();
    if (!KEEP) rmSync(dir, { recursive: true, force: true });
    if (process.env.E2E_KEEP_DB !== "1") compose("down", "--volumes", "--remove-orphans");
  };
}
