// Site-wide constants. Product rules live here so they're easy to find and change.

export const SITE_NAME = "Only Hiring";

export const SITE_DESCRIPTION =
  "Hiring posts only, from r/forhire, r/hiring, r/RemoteJobs and other job subreddits. Self-promotion and spam are filtered out, and every job gets a scam score.";

/**
 * Contact for removal requests, from the REMOVAL_EMAIL env var. Server-side only:
 * call it from server components. Null when unset.
 */
export function removalEmail(): string | null {
  return process.env.REMOVAL_EMAIL?.trim() || null;
}

/** Where to ask for a post to be taken down. The footer links here rather than showing the address. */
export const REMOVAL_PATH = "/removal";

/** Public source repository. Set to null if the repo goes private: that hides every source link and note. */
export const SOURCE_URL: string | null = "https://github.com/hassanaziz0012/only-hiring";

/** Who builds the site. `id` is the Person node hassandev.me publishes, so search engines see one entity. */
export const MAKER = {
  name: "Hassan Aziz",
  url: "https://www.hassandev.me",
  id: "https://www.hassandev.me/#person",
  /** Profiles that confirm who the maker is. hassandev.me lists the same ones. */
  sameAs: [
    "https://github.com/hassanaziz0012",
    "https://www.linkedin.com/in/hassan-aziz-web",
    "https://x.com/nothassanaziz",
    "https://dev.to/hassan_aziz_88b11714fef8b",
  ],
} as const;

/** Jobs posted longer ago than this move to the collapsed "older posts" section. */
export const EXPIRY_DAYS = 14;
/**
 * Substantive jobs (see isSubstantive in jobs.ts) stay indexable this long, past EXPIRY_DAYS, because Google
 * takes longer than two weeks to crawl job URLs on this host. The page says plainly that the post is older.
 */
export const INDEX_DAYS_SUBSTANTIVE = 30;
/** The job list holds only jobs posted this recently; older jobs stay reachable by their own URL. */
export const LIST_WINDOW_DAYS = 60;

/** Jobs at or above this scam score are hidden unless the visitor chooses to see them. */
export const SCAM_HIDE_THRESHOLD = 0.6;

/** Jobs at or above this scam score carry a visible warning. */
export const SCAM_WARN_THRESHOLD = 0.4;

/** Hiring posts at or under this scam score count as clean. Must match SCAM_CLEAN in the pipeline's site_stats.py. */
export const SCAM_CLEAN_THRESHOLD = 0.2;

/** The production site, which canonical URLs, the sitemap and Open Graph tags point at. */
export const PRODUCTION_URL = "https://onlyhiring.hassandev.me";

/**
 * Absolute base URL for metadata (Open Graph, sitemap), and the Worker's sign-in. NEXT_PUBLIC_SITE_URL overrides
 * it; production builds default to PRODUCTION_URL, development to localhost.
 */
export function siteUrl(): URL {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL;
  if (explicit) return new URL(explicit);
  return new URL(process.env.NODE_ENV === "production" ? PRODUCTION_URL : "http://localhost:3000");
}

/** Where the link in a password reset email lands. */
export const RESET_PASSWORD_PATH = "/reset-password";
