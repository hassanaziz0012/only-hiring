// Starts everything the e2e tests need, and stops it afterwards (Playwright's globalSetup):
//
// 1. The accounts database: Postgres in Docker with db/schema.sql, behind Neon's HTTP API (docker-compose.yml).
//    Never the real Neon database. Fresh and empty on every run.
// 2. A build of the site in .e2e-build/: the working tree (committed or not, minus gitignored files), with the
//    made-up jobs in fixtures/ instead of data/, and Google sign-in turned on. The repo's own out/ is untouched.
// 3. The Worker, run by wrangler as `wrangler dev` would, serving that build on BASE_URL. Its requests to Google's
//    token endpoint are answered here (fakeGoogleToken), since real Google can't sign in from an automated browser.
//    So are its requests to Resend: nothing is emailed, and each email is written down for the tests (recordSentEmail).
//    The newsletter's contacts and segment are faked the same way, kept in a file the tests read (readResendContacts).
//
// E2E_KEEP_BUILD=1 reuses the pages built last time (faster when only the tests or the Worker changed).
// E2E_KEEP_DB=1 leaves the database running afterwards, to look at what the tests wrote.

import { execFileSync, spawn, type SpawnOptions } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, join } from "node:path";
import { SOCIAL } from "./social-fakes";
import * as miniflare from "miniflare";
import { unstable_startWorker } from "wrangler";
import {
  BASE_URL,
  DATABASE_URL,
  GOOGLE_CLIENT_ID,
  NEWSLETTER_SECRET,
  NEWSLETTER_SEGMENT_ID,
  PORT,
  REMOVAL_EMAIL,
  RESEND_CONTACT_FAILS,
  RESEND_FAILS,
  clearSentEmails,
  fakeGoogleToken,
  readResendContacts,
  recordSentEmail,
  writeResendContacts,
  type SentEmail,
} from "./env";
import { sampleJobs } from "./sample-jobs";

const ROOT = join(__dirname, "..");
const E2E = __dirname;
const KEEP = process.env.E2E_KEEP_BUILD === "1";
// Inside the repo (gitignored): Turbopack only follows the node_modules symlink to a folder under the build's root.
const BUILD_DIR = join(ROOT, ".e2e-build");
// Turbopack's cache (on by default), which stays between runs so the next build only compiles what changed. CI saves it.
const BUILD_CACHE = join(".next", "cache");

/** Empties the build folder, all but its build cache. */
function clear(dir: string) {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    if (name !== ".next") rmSync(join(dir, name), { recursive: true, force: true });
  }
  const next = join(dir, ".next");
  if (!existsSync(next)) return;
  for (const name of readdirSync(next)) {
    if (join(".next", name) !== BUILD_CACHE) rmSync(join(next, name), { recursive: true, force: true });
  }
}

/** Runs a command to its end, showing its output. Doesn't block, so the database can start while the site builds. */
function run(command: string, args: string[], options: SpawnOptions = {}): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { ...options, stdio: "inherit" });
    child.on("error", reject);
    child.on("exit", (code, signal) => (code === 0 ? resolve() : reject(new Error(`${command} ${args.join(" ")} failed (exit ${code ?? signal}).`))));
  });
}

const compose = (...args: string[]) => run("docker", ["compose", "-f", join(E2E, "docker-compose.yml"), ...args]);

/**
 * CI starts the database itself, before the dependencies are installed, to save the wait: when it's up, the workflow
 * writes the exit status of `docker compose up` to `file`, and its output to `file`.log.
 */
async function waitForDatabase(file: string) {
  const deadline = Date.now() + 3 * 60 * 1000;
  while (!existsSync(file) || !readFileSync(file, "utf8").trim()) {
    if (Date.now() > deadline) throw new Error("The database CI started didn't come up in 3 minutes.");
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  if (readFileSync(file, "utf8").trim() !== "0") throw new Error(`The database didn't start:\n${readFileSync(`${file}.log`, "utf8")}`);
}

/** Put the source to test in dir: the working tree, minus gitignored files. */
function stage(dir: string) {
  const files = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { cwd: ROOT, encoding: "utf8" })
    .split("\0")
    .filter((f) => f && existsSync(join(ROOT, f)));
  for (const file of files) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    cpSync(join(ROOT, file), join(dir, file));
  }
  if (!existsSync(join(dir, "node_modules"))) symlinkSync(join(ROOT, "node_modules"), join(dir, "node_modules"), "dir");
  // Gitignored, and licensed for self-hosting only. The build fetches them if there's no local copy.
  if (existsSync(join(ROOT, "src/app/fonts"))) cpSync(join(ROOT, "src/app/fonts"), join(dir, "src/app/fonts"), { recursive: true });
  mkdirSync(join(dir, "data"), { recursive: true });
  for (const name of ["subreddit-stats.json"]) cpSync(join(E2E, "fixtures", name), join(dir, "data", name));
  // Keep the fixed fixture jobs and synced_at as written, and add the sample jobs dated relative to now.
  const fixture = JSON.parse(readFileSync(join(E2E, "fixtures", "jobs.json"), "utf8")) as { synced_at: string; jobs: unknown[] };
  writeFileSync(
    join(dir, "data", "jobs.json"),
    JSON.stringify({ ...fixture, jobs: [...fixture.jobs, ...sampleJobs(new Date())] }, null, 1),
  );
  // wrangler reads .dev.vars next to its config. The real one is gitignored, so it's never copied; this keeps it so.
  writeFileSync(join(dir, ".dev.vars"), "");
}

/** Stage the source in BUILD_DIR and build the pages there. The Worker is bundled from it when it starts. */
async function build(): Promise<string> {
  const dir = BUILD_DIR;
  const reuse = KEEP && existsSync(join(dir, "out/index.html"));
  if (!reuse) clear(dir);
  mkdirSync(dir, { recursive: true });
  stage(dir);
  if (reuse) {
    console.log(`[e2e] reusing the pages built in ${dir} (the Worker is always current)`);
    return dir;
  }

  console.log(`[e2e] building the working tree in ${dir}`);
  await run("npm", ["run", "build"], {
    cwd: dir,
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      NODE_ENV: "production",
      NEXT_TELEMETRY_DISABLED: "1",
      NOINDEX: "1",
      // The types are checked by `npm run typecheck`, in CI and before a deploy: no need to check them again here.
      E2E_BUILD: "1",
      // Only whether they're set matters to the build: it shows the Google button.
      GOOGLE_CLIENT_ID,
      GOOGLE_CLIENT_SECRET: "e2e-secret",
      REMOVAL_EMAIL,
    },
  });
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

const json = (body: unknown, status = 200) => miniflare.Response.json(body, { status }) as unknown as Response;
const resendError = (status: number, name: string, message: string) => json({ statusCode: status, name, message }, status);

/**
 * Resend's contacts API, as the newsletter uses it (worker/newsletter.ts): create a contact, read or update one by its address,
 * add one to a segment and list its segments. A contact that exists already can't be created again, and adding one to
 * a segment it's in already is refused, so the Worker's fallbacks are exercised too.
 */
async function fakeResendContacts(request: miniflare.Request, path: string): Promise<Response> {
  const contacts = readResendContacts();
  const parts = path.split("/").slice(2).map(decodeURIComponent); // "/contacts/a%40b.c/segments/x" → [a@b.c, segments, x]
  const failing = (email: string) => email.includes(RESEND_CONTACT_FAILS);

  if (parts.length === 0 && request.method === "POST") {
    const { email, unsubscribed } = (await request.json()) as { email: string; unsubscribed?: boolean };
    if (failing(email)) return resendError(500, "application_error", "The fake Resend is down");
    if (contacts[email]) return resendError(409, "validation_error", "Contact already exists");
    contacts[email] = { id: `e2e-contact-${Object.keys(contacts).length + 1}`, email, unsubscribed: Boolean(unsubscribed), segments: [] };
    writeResendContacts(contacts);
    return json({ object: "contact", id: contacts[email].id });
  }
  const contact = contacts[parts[0]];
  if (!contact) return resendError(404, "not_found", "Contact not found");
  if (parts.length === 1 && request.method === "PATCH") {
    if (failing(contact.email)) return resendError(500, "application_error", "The fake Resend is down");
    const { unsubscribed } = (await request.json()) as { unsubscribed?: boolean };
    if (unsubscribed !== undefined) contact.unsubscribed = unsubscribed;
    writeResendContacts(contacts);
    return json({ object: "contact", id: contact.id });
  }
  if (parts.length === 1 && request.method === "GET") return json({ object: "contact", ...contact });
  if (parts[1] === "segments" && parts.length === 2 && request.method === "GET") {
    return json({ object: "list", has_more: false, data: contact.segments.map((id) => ({ id, name: "Only Hiring weekly jobs digest" })) });
  }
  if (parts[1] === "segments" && parts.length === 3 && request.method === "POST") {
    if (parts[2] !== NEWSLETTER_SEGMENT_ID) return resendError(404, "not_found", "Segment not found");
    if (contact.segments.includes(parts[2])) return resendError(409, "validation_error", "Contact is already in this segment");
    contact.segments.push(parts[2]);
    writeResendContacts(contacts);
    return json({ id: parts[2] });
  }
  return resendError(405, "method_not_allowed", `The fake Resend doesn't answer ${request.method} ${path}`);
}

/**
 * The Worker's outgoing requests: Google's token endpoint and Resend are faked, local addresses (the database, and
 * the tests' own servers) go through, and anything else is refused, so a test never calls a real service.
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
  if (url.origin === "https://api.resend.com" && (url.pathname === "/contacts" || url.pathname.startsWith("/contacts/"))) {
    return fakeResendContacts(request, url.pathname);
  }
  if (!["localhost", "127.0.0.1", "db.localtest.me"].includes(url.hostname)) {
    return new miniflare.Response(`The e2e tests don't expect a request to ${url.href}`, { status: 501 }) as unknown as Response;
  }
  return (await miniflare.fetch(request)) as unknown as Response;
}

/**
 * One run at a time on this machine, in any worktree: they share the port, the database and the fake Resend's files.
 * Holds a socket for as long as this process lives, so there's nothing to clean up. An abstract one (Linux only).
 */
function lock(): Promise<void> {
  if (process.platform !== "linux") return Promise.resolve();
  return new Promise((resolve, reject) => {
    const server = createServer().once("error", (error: NodeJS.ErrnoException) =>
      reject(error.code === "EADDRINUSE" ? new Error("Another e2e run is going on this machine. Wait for it to finish.") : error),
    );
    server.listen("\0onlyhiring-e2e", () => {
      server.unref();
      resolve();
    });
  });
}

export default async function globalSetup() {
  await lock();
  clearSentEmails();
  writeResendContacts({});

  const startDatabase = async () => {
    const started = process.env.E2E_DATABASE_STARTED;
    if (started) return waitForDatabase(started);
    await compose("down", "--volumes", "--remove-orphans");
    await compose("up", "--detach", "--wait");
  };
  // Side by side, as neither needs the other. If one fails, the other still finishes before the error is thrown.
  const [database, built] = await Promise.allSettled([startDatabase(), build()]);
  if (database.status === "rejected") throw database.reason;
  if (built.status === "rejected") throw built.reason;
  const dir = built.value;

  const worker = await unstable_startWorker({
    config: join(dir, "wrangler.jsonc"),
    bindings: {
      // Telegram and Bluesky, faked by social.spec.ts (social-fakes.ts). The cron only runs when a test triggers it.
      ...Object.fromEntries(Object.entries(SOCIAL).map(([name, value]) => [name, { type: "plain_text" as const, value }])),
      SITE_URL: { type: "plain_text", value: BASE_URL },
      EXTRA_HOSTS: { type: "plain_text", value: "localhost:*,127.0.0.1:*" },
      NOINDEX: { type: "plain_text", value: "1" },
      DATABASE_URL: { type: "plain_text", value: DATABASE_URL },
      BETTER_AUTH_SECRET: { type: "plain_text", value: "e2e-secret-e2e-secret-e2e-secret-e2e" },
      GOOGLE_CLIENT_ID: { type: "plain_text", value: GOOGLE_CLIENT_ID },
      GOOGLE_CLIENT_SECRET: { type: "plain_text", value: "e2e-secret" },
      // Answered by fakeResend.
      RESEND_API_KEY: { type: "plain_text", value: "e2e-resend-key" },
      REMOVAL_EMAIL: { type: "plain_text", value: REMOVAL_EMAIL },
      NEWSLETTER_SECRET: { type: "plain_text", value: NEWSLETTER_SECRET },
      RESEND_NEWSLETTER_SEGMENT_ID: { type: "plain_text", value: NEWSLETTER_SEGMENT_ID },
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
    if (!KEEP) clear(dir);
    // A CI runner is thrown away after the run, so stopping the containers there only takes time.
    if (process.env.E2E_KEEP_DB !== "1" && !process.env.GITHUB_ACTIONS) await compose("down", "--volumes", "--remove-orphans");
  };
}
