// The creators' weekly pack (/weekly): "10 remote jobs open worldwide this week", for YouTubers, Facebook groups and
// Telegram and WhatsApp channels to repost with credit (marketing/growth-plan-1000-a-day.md, section 6). Each pack
// comes as a page, a plain-text block for WhatsApp and Telegram, a square image and a credit line with a tagged link.
//
// Built at build time from the job data like every other page: the pipeline deploys after every export, so the first
// deploy after Monday 00:00 UTC publishes that week's pack. Past weeks are worked out again from the same data, which
// keeps every job, so the archive needs no stored state. A post removed from the data drops out of its old packs too.
//
// A week's pack lists the remote jobs still open at the start of its Monday: posted in the EXPIRY_DAYS days before,
// open to anyone anywhere, scored by the grader and with no scam warning. Jobs the previous week's pack already had go
// last, so a pack is mostly new jobs. Then jobs that state pay come first.
//
// The country variants (/weekly/<week>/<country>) use the /remote/<country> rule (openToPlace): jobs open worldwide
// plus the ones that name the country, with the named ones first. A variant exists only for weeks where some job
// names the country; otherwise it would be the worldwide pack again.

import { openToPlace, regionIncludes, type CategoryProfile } from "./categories";
import { COUNTRIES } from "./countries";
import { clip, formatPay } from "./format";
import { isFilled, isNsfw, isThin, type Job } from "./jobs";
import { ROLE_LABELS } from "./labels";
import { scamBand } from "./scam-rules";
import { EXPIRY_DAYS, SITE_NAME, SCAM_WARN_THRESHOLD } from "./site";
import { withUtm, type Utm } from "./utm";

export const WEEKLY_PATH = "/weekly";
export const WEEKLY_FEED_PATH = "/weekly/feed.xml";
/** The newest worldwide pack's image, at an address that never changes. */
export const WEEKLY_LATEST_CARD_PATH = "/weekly/card.png";
export const CREATORS_PATH = "/creators";

export const PACK_SIZE = 10;
/** Fewer open jobs than this and the week gets no pack. */
export const MIN_PACK = 5;

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

export type PackJob = {
  id: string;
  title: string;
  /** "$40–60/hr", or null when the post states no amount. */
  pay: string | null;
  currency: string | null;
  role: string | null;
  subreddit: string;
  postedAt: string;
  /** "Open worldwide", or "Open to Pakistan" on a country variant. */
  where: string;
  /** On a country variant: the job names the country (rather than being open worldwide). */
  named: boolean;
};

export type Pack = {
  /** ISO week, "2026-W51". */
  week: string;
  /** Monday 00:00 UTC of that week (ISO): the jobs are the ones still open then. */
  start: string;
  country: { slug: string; name: string } | null;
  jobs: PackJob[];
};

export type WeeklyPacks = {
  /** Newest first. */
  worldwide: Pack[];
  /** Country variants, newest first, keyed by week then country slug. */
  countries: Pack[];
};

// ISO weeks: Monday to Sunday, and week 1 is the one with the year's first Thursday.

function mondayOf(ms: number): number {
  const d = new Date(ms);
  const day = (d.getUTCDay() + 6) % 7;
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day);
}

/** "2026-W51" for the week starting on this Monday. */
export function weekId(monday: number): string {
  const thursday = new Date(monday + 3 * DAY_MS);
  const year = thursday.getUTCFullYear();
  const week = Math.floor((thursday.getTime() - Date.UTC(year, 0, 1)) / WEEK_MS) + 1;
  return `${year}-W${String(week).padStart(2, "0")}`;
}

/** Monday 00:00 UTC of "2026-W51", or null if it isn't a week. */
export function weekStart(id: string): number | null {
  const m = /^(\d{4})-W(\d{2})$/.exec(id);
  if (!m) return null;
  const year = Number(m[1]);
  const week = Number(m[2]);
  const monday = mondayOf(Date.UTC(year, 0, 4)) + (week - 1) * WEEK_MS;
  return weekId(monday) === id ? monday : null;
}

/** Remote, open now, graded with no scam warning, not adult content, not marked filled. */
function usable(job: Job, start: number): job is Job & { postedAt: string } {
  if (!job.postedAt || job.workMode !== "remote") return false;
  const at = Date.parse(job.postedAt);
  if (at >= start || start - at > EXPIRY_DAYS * DAY_MS) return false;
  if (job.scamScore == null || job.scamScore >= SCAM_WARN_THRESHOLD) return false;
  return !isNsfw(job) && !isFilled(job);
}

type Rank = number[];

function rank(job: Job, fresh: boolean, named: boolean): Rank {
  const pay = formatPay(job);
  return [
    fresh ? 0 : 1,
    named ? 0 : 1,
    pay.hasAmount ? 0 : pay.stated ? 1 : 2,
    scamBand(job.scamScore ?? 0) === "clean" ? 0 : 1,
    isThin(job) ? 1 : 0,
    -Date.parse(job.postedAt ?? ""),
  ];
}

function compare(a: Rank, b: Rank): number {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

const roleLabel = (job: Job) => (job.roleCategory ? (ROLE_LABELS[job.roleCategory] ?? null) : null);

function packJob(job: Job & { postedAt: string }, place: CategoryProfile["place"] | null): PackJob {
  const named = place != null && job.remoteScope !== "worldwide";
  const regions = named ? job.remoteRegions.filter((r) => regionIncludes(place, r)) : [];
  const pay = formatPay(job);
  return {
    id: job.id,
    title: job.jobTitle,
    pay: pay.hasAmount || pay.stated ? pay.text : null,
    currency: job.payCurrency,
    role: roleLabel(job),
    subreddit: job.subreddit,
    postedAt: job.postedAt,
    where: named ? `Open to ${regions.slice(0, 2).join(", ") || place.name}` : "Open worldwide",
    named,
  };
}

/** One week's pack, worldwide (no place) or for a country, avoiding the IDs in `previous` where it can. */
function buildPack(jobs: Job[], start: number, place: CategoryProfile["place"] | null, previous: ReadonlySet<string>) {
  const picked = jobs
    .filter((job): job is Job & { postedAt: string } => usable(job, start) && (place ? openToPlace(place, job) : job.remoteScope === "worldwide"))
    .map((job) => ({ job, rank: rank(job, !previous.has(job.id), place != null && job.remoteScope !== "worldwide") }))
    .sort((a, b) => compare(a.rank, b.rank))
    .slice(0, PACK_SIZE)
    .map(({ job }) => packJob(job, place));
  return picked;
}

/**
 * Every week's pack from the job data, worked out oldest first so each can skip the jobs its previous week had.
 * Weeks run from the first post to the latest Monday the data covers (the pipeline synced after it began).
 */
export function buildWeeklyPacks(jobs: Job[], syncedAt: string | null): WeeklyPacks {
  const times = jobs.map((j) => (j.postedAt ? Date.parse(j.postedAt) : NaN)).filter((t) => !Number.isNaN(t));
  if (!syncedAt || times.length === 0) return { worldwide: [], countries: [] };
  const first = mondayOf(Math.min(...times)) + WEEK_MS;
  const last = mondayOf(Date.parse(syncedAt));

  const worldwide: Pack[] = [];
  const countries: Pack[] = [];
  const places = COUNTRIES.filter((c) => c.place);
  let previous = new Set<string>();
  const previousByPlace = new Map<string, Set<string>>();

  for (let start = first; start <= last; start += WEEK_MS) {
    const week = weekId(start);
    const iso = new Date(start).toISOString();
    const picked = buildPack(jobs, start, null, previous);
    if (picked.length >= MIN_PACK) worldwide.push({ week, start: iso, country: null, jobs: picked });
    previous = new Set(picked.map((j) => j.id));

    for (const c of places) {
      const before = previousByPlace.get(c.slug) ?? new Set<string>();
      const variant = buildPack(jobs, start, c.place!, before);
      previousByPlace.set(c.slug, new Set(variant.map((j) => j.id)));
      if (variant.length >= MIN_PACK && variant.some((j) => j.named)) {
        countries.push({ week, start: iso, country: { slug: c.slug, name: c.place!.name }, jobs: variant });
      }
    }
  }

  // A country variant is only published for a week that has a worldwide pack, so it always has a page to sit under.
  const weeks = new Set(worldwide.map((p) => p.week));
  return { worldwide: worldwide.reverse(), countries: countries.filter((p) => weeks.has(p.week)).reverse() };
}

// Addresses

export const packPath = (week: string, country?: string | null) => `${WEEKLY_PATH}/${week}${country ? `/${country}` : ""}`;
export const packCardPath = (week: string, country?: string | null) => `${packPath(week, country)}/card.png`;
export const packFileName = (pack: Pack) => `only-hiring-remote-jobs-${pack.week.toLowerCase()}${pack.country ? `-${pack.country.slug}` : ""}`;

/** Tags on every link a creator reposts (marketing/utm-conventions.md). */
export function packUtm(pack: Pack): Utm {
  return { source: "creator", medium: "repost", campaign: `weekly-pack-${pack.week.toLowerCase()}${pack.country ? `-${pack.country.slug}` : ""}` };
}

// Words

const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** "14 Dec 2026". */
export const packDate = (pack: Pack) => DATE.format(new Date(pack.start));

/** "Week 51, 2026". */
export function weekLabel(week: string): string {
  const [year, w] = week.split("-W");
  return `Week ${Number(w)}, ${year}`;
}

/** "10 remote jobs open worldwide this week", or "… you can apply for from Pakistan …". */
export function packTitle(pack: Pack, when = "this week"): string {
  const n = pack.jobs.length;
  const jobs = `${n} remote job${n === 1 ? "" : "s"}`;
  return pack.country ? `${jobs} you can apply for from ${pack.country.name} ${when}` : `${jobs} open worldwide ${when}`;
}

/** The title with its week, for <title> and the archive: "10 remote jobs open worldwide, week of 14 Dec 2026". */
export const packFullTitle = (pack: Pack) => `${packTitle(pack, "").trim()}, week of ${packDate(pack)}`;

/** The credit line under a repost: who made the list, and a tagged link back. */
export function packCredit(pack: Pack, base: URL): string {
  const link = withUtm(new URL(pack.country ? packPath(pack.week, pack.country.slug) : WEEKLY_PATH, base), packUtm(pack));
  return `List by ${SITE_NAME}, remote jobs from Reddit, scam-checked: ${link}`;
}

/**
 * The pack as plain text for WhatsApp and Telegram: short lines, no markup (Telegram shows WhatsApp's *bold* as
 * asterisks), three emoji. Every link is tagged, so a repost's visits show up as source=creator.
 */
export function packText(pack: Pack, base: URL): string {
  const utm = packUtm(pack);
  const head = pack.country ? `🌍 Remote jobs you can apply for from ${pack.country.name}` : "🌍 Remote jobs open worldwide";
  const lines = [head, `Week of ${packDate(pack)} · scam-checked by ${SITE_NAME}`, ""];
  pack.jobs.forEach((job, i) => {
    lines.push(`${i + 1}. ${clip(job.title, 70)}`);
    const detail = [job.pay ?? "Pay not stated", pack.country ? job.where : job.role].filter(Boolean).join(" · ");
    lines.push(detail);
    lines.push(withUtm(new URL(`/jobs/${job.id}`, base), utm));
    lines.push("");
  });
  lines.push("⚠️ Read each post before you apply. Never pay anyone to get a job.");
  lines.push("");
  lines.push(`👉 ${packCredit(pack, base)}`);
  return lines.join("\n");
}

/** The address printed on the image: where the full list and links are. */
export const packCardAddress = (pack: Pack, base: URL) => `${base.host}${packPath(pack.week, pack.country?.slug)}`;
