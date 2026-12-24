import { formatPay } from "@/lib/format";
import { monthlyChartPath, monthlyPath, MONTHLY_REPORTS, type MonthlyReport } from "@/lib/monthly";
import { hasScamWarning, isExpired, isFilled, isLikelyScam, isNsfw, type Job } from "@/lib/jobs";
import { labelFor, ROLE_LABELS } from "@/lib/labels";
import { withUtm } from "@/lib/utm";
import { assetJson } from "./assets";
import { accountsDb, type Db } from "./db";
import type { Env } from "./env";
import { reportError } from "./sentry";

// New jobs on the Telegram channel and the Bluesky account, from the Worker's cron (every 30 minutes,
// wrangler.jsonc's triggers). It runs here rather than in the pipeline, which can't reach Telegram.
//
// Each run reads the board's job list (/api/board, a static file of this deploy) and posts, per channel, the
// eligible jobs that channel hasn't posted yet: oldest first, at most PER_RUN, so a channel never floods. The
// accounts database's social_post table records what each channel posted (db/schema.sql). A channel's first run
// posts only the FIRST_RUN newest and marks the rest as skipped, so it doesn't dump a backlog. Once a day, in the
// run that falls in SUMMARY_HOUR_UTC, each channel also gets a summary of the day.
//
// Once a month it also posts the hiring report (lib/monthly.ts), in the run at REPORT_HOUR_UTC, if that report has
// `announce` set and its month ended less than REPORT_DAYS days ago.
//
// A channel runs only when its secrets are set, and nothing runs without DATABASE_URL. Failures are logged and
// reported to Sentry, and one failed post doesn't hold up the rest: a job the service refuses (a 4xx) is recorded
// and never tried again, and one that failed any other way (a 5xx, the network) is tried again next run. A rate
// limit or refused credentials stop that channel for this run, since every other post would fail too. Nothing stops
// the other channel or throws out of the handler. SOCIAL_DRY_RUN="1" logs what each channel would post, with or
// without its secrets, and posts and records nothing.

export type Channel = "telegram" | "bluesky";

/** Only jobs posted this recently are posted. */
const WINDOW_MS = 48 * 60 * 60 * 1000;
/** At most this many jobs per channel per run. */
const PER_RUN = 5;
/** A channel's first run posts only this many, the newest. */
const FIRST_RUN = 3;
/** The daily summary goes out in the run that falls in this hour (UTC). */
const SUMMARY_HOUR_UTC = 13;
/** The monthly report goes out in the run that falls in this hour (UTC), its own so the two don't arrive together. */
const REPORT_HOUR_UTC = 15;
/** A report older than this isn't news. */
const REPORT_DAYS = 45;
/** The summary's "new since yesterday" lists jobs posted this recently. */
const SUMMARY_NEW_MS = 24 * 60 * 60 * 1000;
const SUMMARY_TITLES = 3;

/** Strictly under Bluesky's 300-grapheme limit for a post. */
const BLUESKY_MAX = 299;
const TELEGRAM_TITLE_MAX = 200;

type Board = { jobs: Job[] };

const posted = (job: Job) => (job.postedAt ? Date.parse(job.postedAt) : NaN);
const byOldest = (a: Job, b: Job) => posted(a) - posted(b) || (a.id < b.id ? -1 : 1);

/** On the board now, as a visitor sees it by default: posted, not in "older posts", not hidden as a likely scam. */
function isCurrent(job: Job, now: number): boolean {
  return posted(job) <= now && !isExpired(job, now) && !isLikelyScam(job);
}

/**
 * A job the channels post: remote and open worldwide, an amount of pay stated (so the post can show it, and not
 * commission only), no scam warning, not filled, not adult, and posted in the last 48 hours.
 */
export function isSocialEligible(job: Job, now: number): boolean {
  const age = now - posted(job);
  return (
    age >= 0 &&
    age <= WINDOW_MS &&
    job.workMode === "remote" &&
    job.remoteScope === "worldwide" &&
    job.payType !== "commission_only" &&
    formatPay(job).hasAmount &&
    !hasScamWarning(job) &&
    !isFilled(job) &&
    !isExpired(job, now) &&
    !isNsfw(job)
  );
}

// ---- Text ----

const segmenter = new Intl.Segmenter("en", { granularity: "grapheme" });
const segments = (s: string) => Array.from(segmenter.segment(s), (seg) => seg.segment);
export const graphemes = (s: string) => segments(s).length;

/** s cut to at most max graphemes, at a word if one ends near the cut, with an ellipsis. */
function truncate(s: string, max: number): string {
  const parts = segments(s.trim());
  if (parts.length <= max) return s.trim();
  if (max <= 1) return "…".slice(0, max);
  let cut = parts.slice(0, max - 1).join("");
  const space = cut.lastIndexOf(" ");
  if (space > 0 && cut.length - space <= 15) cut = cut.slice(0, space);
  return `${cut.replace(/[\s,.;:!?–—-]+$/, "")}…`;
}

const jobUrl = (env: Env, job: Job) => new URL(`/jobs/${encodeURIComponent(job.id)}`, env.SITE_URL).toString();
// Links in posts carry UTM tags (src/lib/utm.ts, marketing/utm-conventions.md), so each channel's visits can be told
// apart. Bluesky posts show the clean address and link to the tagged one; Telegram's plain text shows the tagged one.
const tagged = (url: string, channel: Channel, campaign: string) => withUtm(url, { source: channel, medium: "social", campaign });
const payText = (job: Job) => formatPay(job).text;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function telegramJobText(env: Env, job: Job): string {
  const role = labelFor(ROLE_LABELS, job.roleCategory);
  return [
    truncate(job.jobTitle, TELEGRAM_TITLE_MAX),
    `${payText(job)} · Remote, open worldwide`,
    role ? `${role} · from r/${job.subreddit}` : `From r/${job.subreddit}`,
    `Details and the original post: ${tagged(jobUrl(env, job), "telegram", "job-alert")}`,
  ].join("\n");
}

/** A short hashtag for each role, the one after #remotejobs #hiring. Roles without one get none. */
const ROLE_TAGS: Record<string, string> = {
  software_engineering: "softwaredev",
  web_development: "webdev",
  mobile_development: "mobiledev",
  data_ml_ai: "datascience",
  devops_it: "devops",
  qa_testing: "qa",
  game_development: "gamedev",
  design: "design",
  art_illustration: "illustration",
  video_animation: "animation",
  audio_music_voice: "voiceover",
  writing_content: "writing",
  marketing_seo: "marketing",
  sales_business_development: "sales",
  virtual_assistant_admin: "virtualassistant",
  customer_support: "customersupport",
  finance_accounting: "accounting",
  education_tutoring: "tutoring",
};

type LinkPiece = { link: string; text?: string };

type Facet = {
  index: { byteStart: number; byteEnd: number };
  features: ({ $type: "app.bsky.richtext.facet#link"; uri: string } | { $type: "app.bsky.richtext.facet#tag"; tag: string })[];
};

export type BlueskyPost = {
  text: string;
  facets: Facet[];
  embed?: { $type: "app.bsky.embed.external"; external: { uri: string; title: string; description: string; thumb?: unknown } };
};

/** Text built from pieces, with a link or tag facet for some of them (their offsets are in UTF-8 bytes). */
/** A link piece shows `text` (the clean address) when it has one, and links to `link`. */
function richText(pieces: (string | LinkPiece | { tag: string })[]): Pick<BlueskyPost, "text" | "facets"> {
  const encoder = new TextEncoder();
  let text = "";
  const facets: Facet[] = [];
  for (const piece of pieces) {
    const s = typeof piece === "string" ? piece : "link" in piece ? (piece.text ?? piece.link) : `#${piece.tag}`;
    const byteStart = encoder.encode(text).length;
    text += s;
    const index = { byteStart, byteEnd: byteStart + encoder.encode(s).length };
    if (typeof piece === "object" && "link" in piece) facets.push({ index, features: [{ $type: "app.bsky.richtext.facet#link", uri: piece.link }] });
    if (typeof piece === "object" && "tag" in piece) facets.push({ index, features: [{ $type: "app.bsky.richtext.facet#tag", tag: piece.tag }] });
  }
  return { text, facets };
}

export function blueskyJobPost(env: Env, job: Job): BlueskyPost {
  const url = jobUrl(env, job);
  const link = tagged(url, "bluesky", "job-alert");
  const roleTag = job.roleCategory ? ROLE_TAGS[job.roleCategory] : undefined;
  const tags = ["remotejobs", "hiring", ...(roleTag ? [roleTag] : [])];
  const tail = `, ${payText(job)} (r/${job.subreddit})`;
  const build = (title: string) =>
    richText([
      `Remote, open worldwide: ${title}${tail}\n`,
      { link, text: url },
      "\n",
      ...tags.flatMap((tag, i) => (i ? [" ", { tag }] : [{ tag }])),
    ]);
  const room = BLUESKY_MAX - graphemes(build("").text);
  const post = build(truncate(job.jobTitle, Math.max(room, 1)));
  return {
    ...post,
    embed: {
      $type: "app.bsky.embed.external",
      external: { uri: link, title: truncate(job.jobTitle, 300), description: truncate(job.summary, 300) },
    },
  };
}

type Summary = { date: string; worldwide: number; remote: number; fresh: Job[] };

function summarize(jobs: Job[], now: number): Summary {
  const remote = jobs.filter((job) => job.workMode === "remote" && isCurrent(job, now));
  const fresh = jobs
    .filter((job) => isSocialEligible(job, now) && now - posted(job) <= SUMMARY_NEW_MS)
    .sort(byOldest)
    .reverse()
    .slice(0, SUMMARY_TITLES);
  return {
    date: new Date(now).toISOString().slice(0, 10),
    worldwide: remote.filter((job) => job.remoteScope === "worldwide").length,
    remote: remote.length,
    fresh,
  };
}

const summaryHead = (s: Summary) =>
  `Today on Only Hiring: ${plural(s.worldwide, "remote job")} open worldwide, ${plural(s.remote, "remote job")} in all.`;
const remoteUrl = (env: Env) => new URL("/remote", env.SITE_URL).toString();

export function telegramSummaryText(env: Env, s: Summary): string {
  const lines = [summaryHead(s)];
  if (s.fresh.length) lines.push("", "New since yesterday:", ...s.fresh.map((job) => `- ${truncate(job.jobTitle, 120)}, ${payText(job)}`));
  lines.push("", `Filter by role and country: ${tagged(remoteUrl(env), "telegram", "daily-summary")}`);
  return lines.join("\n");
}

/**
 * The titles cut to share `room` graphemes: short ones whole, the rest evenly. Null if a title would get fewer than
 * MIN_TITLE graphemes.
 */
function fitTitles(titles: string[], room: number): string[] | null {
  const MIN_TITLE = 15;
  const lengths = titles.map(graphemes);
  const shortestFirst = titles.map((_, i) => i).sort((a, b) => lengths[a] - lengths[b]);
  const out = [...titles];
  let left = room;
  shortestFirst.forEach((i, done) => {
    const share = Math.floor(left / (titles.length - done));
    out[i] = share >= MIN_TITLE ? truncate(titles[i], share) : "";
    left -= graphemes(out[i]);
  });
  return out.every(Boolean) ? out : null;
}

export function blueskySummaryPost(env: Env, s: Summary): BlueskyPost {
  const build = (fresh: Job[], titles: string[]) =>
    richText([
      `${summaryHead(s)}\n`,
      ...(fresh.length ? [`\nNew since yesterday:\n${fresh.map((job, i) => `- ${titles[i]}, ${payText(job)}`).join("\n")}\n`] : []),
      "\nFilter by role and country: ",
      { link: tagged(remoteUrl(env), "bluesky", "daily-summary"), text: remoteUrl(env) },
    ]);
  // As many of the new jobs as fit, with their titles cut to share the room.
  for (let n = s.fresh.length; n > 0; n--) {
    const fresh = s.fresh.slice(0, n);
    const room = BLUESKY_MAX - graphemes(build(fresh, fresh.map(() => "")).text);
    const titles = fitTitles(fresh.map((job) => job.jobTitle), room);
    if (titles) return build(fresh, titles);
  }
  return build([], []);
}

// ---- The monthly report ----

/** The report to announce at this time, if any. */
export function dueReport(now: number): MonthlyReport | undefined {
  return MONTHLY_REPORTS.find((r) => {
    const end = Date.UTC(Number(r.month.slice(0, 4)), Number(r.month.slice(5)), 1);
    return r.announce && now >= end && now - end < REPORT_DAYS * 86_400_000;
  });
}

const reportUrl = (env: Env, r: MonthlyReport) => new URL(monthlyPath(r.month), env.SITE_URL).toString();

export function telegramReportText(env: Env, r: MonthlyReport): string {
  return [`Reddit hiring report, ${r.title}`, "", `${r.headline.value} ${r.headline.text}.`, "", ...r.facts.map((f) => `- ${f}`), "", tagged(reportUrl(env, r), "telegram", `monthly-report-${r.month}`)].join("\n");
}

export function blueskyReportPost(env: Env, r: MonthlyReport): BlueskyPost {
  const url = reportUrl(env, r);
  const link = tagged(url, "bluesky", `monthly-report-${r.month}`);
  const title = `Reddit hiring report, ${r.title}`;
  const description = `${r.headline.value} ${r.headline.text}.`;
  const post = richText([`${title}: ${description}\n`, { link, text: url }, "\n", { tag: "hiring" }, " ", { tag: "remotejobs" }]);
  return { ...post, embed: { $type: "app.bsky.embed.external", external: { uri: link, title, description } } };
}

// ---- Channels ----

/** The service asked us to slow down: stop this channel until the next run. */
class RateLimited extends Error {}
/** Our credentials or the channel itself were refused, so nothing would post: stop this channel until the next run. */
class ChannelDown extends Error {}
/** The service refused this post, and would again. */
class Rejected extends Error {}

/** A 4xx that the same post would get again. A timeout or "too early" (408, 425) is worth another try. */
const refused = (status: number) => status >= 400 && status < 500 && status !== 408 && status !== 425;
/** Telegram's 400s that are about the channel or the bot's rights in it, not about the message. */
const TELEGRAM_CHANNEL_ERRORS = /chat not found|not enough rights|administrator|CHAT_WRITE_FORBIDDEN|CHAT_ADMIN_REQUIRED/i;

type Poster = {
  channel: Channel;
  postJob(job: Job): Promise<string>;
  postSummary(summary: Summary): Promise<string>;
  postReport(report: MonthlyReport): Promise<string>;
};

type TelegramAnswer = { ok?: boolean; result?: { message_id?: number }; error_code?: number; description?: string; parameters?: { retry_after?: number } };

function telegram(env: Env): Poster {
  const base = (env.TELEGRAM_API_BASE || "https://api.telegram.org").replace(/\/+$/, "");
  async function send(text: string): Promise<string> {
    // The token is in the URL, so the URL is never logged or put in an error.
    const res = await fetch(`${base}/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: env.TELEGRAM_CHANNEL, text, disable_notification: false, link_preview_options: { is_disabled: false } }),
    });
    const body = (await res.json().catch(() => null)) as TelegramAnswer | null;
    if (res.status === 429 || body?.error_code === 429) {
      throw new RateLimited(`Telegram asked to wait ${body?.parameters?.retry_after ?? "?"} s`);
    }
    // A 2xx with an unreadable body: the message is out, only its ID is lost.
    if (res.ok && !body) return "";
    if (!res.ok || !body?.ok) {
      const message = `Telegram sendMessage answered ${res.status}: ${body?.description ?? "no description"}`;
      // 404 is what a wrong bot token gets.
      if ([401, 403, 404].includes(res.status) || TELEGRAM_CHANNEL_ERRORS.test(body?.description ?? "")) throw new ChannelDown(message);
      throw refused(res.status) ? new Rejected(message) : new Error(message);
    }
    return String(body.result?.message_id ?? "");
  }
  return {
    channel: "telegram",
    postJob: (job) => send(telegramJobText(env, job)),
    postSummary: (summary) => send(telegramSummaryText(env, summary)),
    postReport: (r) => send(telegramReportText(env, r)),
  };
}

function bluesky(env: Env): Poster {
  const service = (env.BLUESKY_SERVICE || "https://bsky.social").replace(/\/+$/, "");
  // One session per run, made at the first post.
  let session: { accessJwt: string; did: string } | null = null;

  /** The answer, or null for a 2xx whose body can't be read. */
  async function xrpc<T>(method: string, body: unknown, token?: string): Promise<T | null> {
    const res = await fetch(`${service}/xrpc/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }) },
      body: JSON.stringify(body),
    });
    const answer = (await res.json().catch(() => null)) as (T & { error?: string; message?: string }) | null;
    if (res.status === 429) throw new RateLimited(`Bluesky ${method} was rate limited`);
    if (res.ok) return answer;
    const message = `Bluesky ${method} answered ${res.status}: ${answer?.error ?? ""} ${answer?.message ?? ""}`.trim();
    // An expired or bad session token comes as a 400.
    if (res.status === 401 || res.status === 403 || answer?.error === "ExpiredToken" || answer?.error === "InvalidToken") {
      throw new ChannelDown(message);
    }
    throw refused(res.status) ? new Rejected(message) : new Error(message);
  }

  /** The run's session. Without one nothing can post, so any failure here stops the channel. */
  async function login(): Promise<{ accessJwt: string; did: string }> {
    if (session) return session;
    try {
      session = await xrpc<{ accessJwt: string; did: string }>("com.atproto.server.createSession", {
        identifier: env.BLUESKY_HANDLE,
        password: env.BLUESKY_APP_PASSWORD,
      });
    } catch (error) {
      if (error instanceof RateLimited) throw error;
      throw new ChannelDown(error instanceof Error ? error.message : String(error));
    }
    if (!session) throw new ChannelDown("Bluesky createSession's answer couldn't be read");
    return session;
  }

  async function post(content: BlueskyPost): Promise<string> {
    const { did, accessJwt } = await login();
    const record = { $type: "app.bsky.feed.post", ...content, langs: ["en"], createdAt: new Date().toISOString() };
    const created = await xrpc<{ uri: string }>("com.atproto.repo.createRecord", { repo: did, collection: "app.bsky.feed.post", record }, accessJwt);
    // Null means the record was made, only its address is lost.
    return created?.uri ?? "";
  }

  return {
    channel: "bluesky",
    postJob: (job) => post(blueskyJobPost(env, job)),
    postSummary: (summary) => post(blueskySummaryPost(env, summary)),
    async postReport(r) {
      const content = blueskyReportPost(env, r);
      // The chart as the link card's picture. Without it the card still posts.
      const chart = await env.ASSETS.fetch(new URL(monthlyChartPath(r.month), env.SITE_URL).toString());
      if (chart.ok && content.embed) {
        const { accessJwt } = await login();
        const uploaded = await fetch(`${service}/xrpc/com.atproto.repo.uploadBlob`, {
          method: "POST",
          headers: { "Content-Type": "image/png", Authorization: `Bearer ${accessJwt}` },
          body: await chart.arrayBuffer(),
        });
        const blob = uploaded.ok ? ((await uploaded.json().catch(() => null)) as { blob?: unknown } | null)?.blob : undefined;
        if (blob) content.embed.external.thumb = blob;
      }
      return post(content);
    },
  };
}

/** Logs what a channel would post, and posts nothing. */
function dryRun(env: Env, channel: Channel): Poster {
  const show = (what: string, content: string | BlueskyPost) => {
    const text = typeof content === "string" ? content : `${content.text}\n[facets ${JSON.stringify(content.facets)}]`;
    console.log(`[social] dry run, ${channel} would post ${what}:\n${text}`);
    return Promise.resolve("dry-run");
  };
  return {
    channel,
    postJob: (job) => show(`job ${job.id}`, channel === "telegram" ? telegramJobText(env, job) : blueskyJobPost(env, job)),
    postReport: (r) => show(`the report for ${r.month}`, channel === "telegram" ? telegramReportText(env, r) : blueskyReportPost(env, r)),
    postSummary: (s) => show(`the summary for ${s.date}`, channel === "telegram" ? telegramSummaryText(env, s) : blueskySummaryPost(env, s)),
  };
}

// ---- The run ----

type Run = { env: Env; ctx: ExecutionContext; db: Db; jobs: Job[]; eligible: Job[]; now: number; dry: boolean };

function report(env: Env, ctx: ExecutionContext, what: string, error: unknown) {
  console.error(`[social] ${what}:`, error);
  // Sentry's event wants a request; a cron run has none, so it gets a made-up path that says which channel failed.
  const where = { url: new URL(`/cron/social/${what}`, env.SITE_URL).toString(), method: "CRON", cf: undefined };
  reportError(env, ctx, where, error instanceof Error ? error : new Error(String(error)));
}

/** Writes the row first, so an overlapping run can't post the same thing; false if it's already there. */
async function claim(run: Run, channel: Channel, id: string): Promise<boolean> {
  if (run.dry) return true;
  const { rows } = await run.db.query(
    "INSERT INTO social_post (job_id, channel) VALUES ($1, $2) ON CONFLICT (job_id, channel) DO NOTHING RETURNING job_id",
    [id, channel],
  );
  return rows.length > 0;
}

/**
 * Posts one thing whose row claim() wrote. If the post fails, the row goes, so the next run tries again; but a
 * rejected post's row stays when `keepRejected`, so it's never tried again (it reads as skipped: no remote ID).
 */
async function publish(run: Run, channel: Channel, id: string, send: () => Promise<string>, keepRejected = false): Promise<void> {
  let remoteId: string;
  try {
    remoteId = await send();
  } catch (error) {
    if (!run.dry && !(keepRejected && error instanceof Rejected)) {
      await run.db.query("DELETE FROM social_post WHERE job_id = $1 AND channel = $2", [id, channel]);
    }
    throw error;
  }
  if (!run.dry) {
    await run.db.query("UPDATE social_post SET remote_id = $3, posted_at = now() WHERE job_id = $1 AND channel = $2", [id, channel, remoteId]);
  }
}

async function runChannel(run: Run, poster: Poster): Promise<void> {
  const { channel } = poster;
  const ids = run.eligible.map((job) => job.id);
  const { rows } = await run.db.query<{ started: boolean; done: string[] }>(
    `SELECT EXISTS (SELECT 1 FROM social_post WHERE channel = $1) AS started,
            ARRAY(SELECT job_id FROM social_post WHERE channel = $1 AND job_id = ANY($2::text[])) AS done`,
    [channel, ids],
  );
  const done = new Set(rows[0]?.done ?? []);
  let queue = run.eligible.filter((job) => !done.has(job.id));

  if (!rows[0]?.started && queue.length > FIRST_RUN) {
    const skipped = queue.slice(0, queue.length - FIRST_RUN);
    queue = queue.slice(-FIRST_RUN);
    if (!run.dry) {
      await run.db.query(
        "INSERT INTO social_post (job_id, channel) SELECT unnest($1::text[]), $2 ON CONFLICT (job_id, channel) DO NOTHING",
        [skipped.map((job) => job.id), channel],
      );
    }
    console.log(`[social] ${channel}: first run, skipping ${skipped.length} older jobs`);
  }

  /** One post's failure is reported and passed over; one that would hit every post stops the channel. */
  async function attempt(what: string, post: () => Promise<void>): Promise<boolean> {
    try {
      await post();
      return true;
    } catch (error) {
      if (error instanceof RateLimited || error instanceof ChannelDown) throw error;
      report(run.env, run.ctx, channel, new Error(`${what}: ${error instanceof Error ? error.message : String(error)}`, { cause: error }));
      return false;
    }
  }

  let count = 0;
  for (const job of queue.slice(0, PER_RUN)) {
    if (!(await claim(run, channel, job.id))) continue;
    if (await attempt(`job ${job.id}`, () => publish(run, channel, job.id, () => poster.postJob(job), true))) count++;
  }
  if (count) console.log(`[social] ${channel}: ${run.dry ? "would have posted" : "posted"} ${plural(count, "job")}`);

  const monthly = new Date(run.now).getUTCHours() === REPORT_HOUR_UTC ? dueReport(run.now) : undefined;
  if (monthly && (await claim(run, channel, `report-${monthly.month}`))) {
    const id = `report-${monthly.month}`;
    if (await attempt(id, () => publish(run, channel, id, () => poster.postReport(monthly)))) {
      console.log(`[social] ${channel}: ${run.dry ? "would have posted" : "posted"} the report for ${monthly.month}`);
    }
  }

  if (new Date(run.now).getUTCHours() === SUMMARY_HOUR_UTC) {
    const summary = summarize(run.jobs, run.now);
    const id = `summary-${summary.date}`;
    if (await claim(run, channel, id)) {
      if (await attempt(id, () => publish(run, channel, id, () => poster.postSummary(summary)))) {
        console.log(`[social] ${channel}: ${run.dry ? "would have posted" : "posted"} the summary for ${summary.date}`);
      }
    }
  }
}

/** The cron's handler. Never throws. */
export async function socialJobFeed(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
  const dry = env.SOCIAL_DRY_RUN === "1";
  const channels: Poster[] = [];
  if (dry) channels.push(dryRun(env, "telegram"), dryRun(env, "bluesky"));
  else {
    if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHANNEL) channels.push(telegram(env));
    if (env.BLUESKY_HANDLE && env.BLUESKY_APP_PASSWORD) channels.push(bluesky(env));
  }
  if (!channels.length) return;
  if (!env.DATABASE_URL) {
    console.log("[social] DATABASE_URL isn't set, so nothing is posted");
    return;
  }

  const now = controller.scheduledTime || Date.now();
  let run: Run;
  try {
    const board = await assetJson<Board>(env, "/api/board");
    if (!board?.jobs) throw new Error("The job list (/api/board) couldn't be read");
    const eligible = board.jobs.filter((job) => isSocialEligible(job, now)).sort(byOldest);
    run = { env, ctx, db: accountsDb(env.DATABASE_URL), jobs: board.jobs, eligible, now, dry };
  } catch (error) {
    report(env, ctx, "setup", error);
    return;
  }

  await Promise.all(
    channels.map(async (poster) => {
      try {
        await runChannel(run, poster);
      } catch (error) {
        if (error instanceof RateLimited) console.warn(`[social] ${poster.channel}: ${error.message}; stopping until the next run`);
        else report(env, ctx, poster.channel, error);
      }
    }),
  );
}
