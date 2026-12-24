// UTM tags: which channel sent a visitor. Every link the site or its scripts send out (social posts, emails, share
// buttons, launch posts) is tagged with withUtm(), so a visit says where it came from. Google Analytics reads the
// tags on its own. The site also counts tagged visits, and the signups that follow, in the accounts database
// (traffic_source in db/schema.sql; src/components/UtmCapture.tsx, worker/visit.ts), printed by `npm run sources`.
// The values to use per channel are in marketing/utm-conventions.md.
//
// Only links that leave the site are tagged. Canonical URLs, the sitemap and links between the site's own pages stay
// clean, so the tags never make a second copy of a page for search engines.
//
// No imports and only erasable TypeScript: the Node scripts import this file directly (Node strips the types).

export type Utm = {
  /** Who sent the visit: reddit, hn, bluesky, newsletter, whatsapp… */
  source: string;
  /** What kind of link: social, email, share, comment, launch, referral… */
  medium: string;
  /** Which post, email or launch: wrapped-2026, weekly-2026-12-14, channel-nigeria… */
  campaign?: string;
};

export const UTM_PARAMS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"] as const;

const MAX_LENGTH = 64;

/** A tag value as it's stored: lower case, letters, digits, dots, dashes and underscores, at most 64 characters. */
export function cleanUtmValue(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .trim()
    .toLowerCase()
    .replace(/[\s+]+/g, "-")
    .replace(/[^a-z0-9._-]/g, "")
    .slice(0, MAX_LENGTH);
}

/** The tags cleaned, or null if there's no source (a medium or campaign alone says nothing). */
export function cleanUtm(value: { source?: unknown; medium?: unknown; campaign?: unknown } | null | undefined): Utm | null {
  const source = cleanUtmValue(value?.source);
  if (!source) return null;
  const campaign = cleanUtmValue(value?.campaign);
  return { source, medium: cleanUtmValue(value?.medium), ...(campaign && { campaign }) };
}

/** The tags on an address (its query string), or null if it has none. */
export function readUtm(search: string | URLSearchParams): Utm | null {
  const params = typeof search === "string" ? new URLSearchParams(search) : search;
  return cleanUtm({ source: params.get("utm_source"), medium: params.get("utm_medium"), campaign: params.get("utm_campaign") });
}

/**
 * The address with these tags, replacing any it had. Keeps the path, the rest of the query and the #fragment.
 * A relative address stays relative.
 */
export function withUtm(url: string | URL, utm: Utm): string {
  const relative = typeof url === "string" && !/^[a-z][a-z0-9+.-]*:/i.test(url);
  const parsed = new URL(url, "https://relative.invalid");
  for (const name of UTM_PARAMS) parsed.searchParams.delete(name);
  const clean = cleanUtm(utm);
  if (clean) {
    parsed.searchParams.set("utm_source", clean.source);
    if (clean.medium) parsed.searchParams.set("utm_medium", clean.medium);
    if (clean.campaign) parsed.searchParams.set("utm_campaign", clean.campaign);
  }
  return relative ? `${parsed.pathname}${parsed.search}${parsed.hash}` : parsed.toString();
}

/** The address without any UTM tags. */
export function withoutUtm(url: string | URL): string {
  const parsed = new URL(url);
  for (const name of UTM_PARAMS) parsed.searchParams.delete(name);
  return parsed.toString();
}

// The cookie that carries a visit's tags to the Worker, so a signup later in the same browser session is credited
// to the channel that brought the visitor. A session cookie: it goes when the browser closes. "source|medium|campaign",
// each value already clean (no "|" in them).
export const UTM_COOKIE = "oh_utm";

export const utmCookieValue = (utm: Utm) => [utm.source, utm.medium, utm.campaign ?? ""].join("|");

export function parseUtmCookie(value: string | null | undefined): Utm | null {
  if (!value) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    // A malformed % escape: not a cookie we wrote.
    return null;
  }
  const [source, medium, campaign] = decoded.split("|");
  return cleanUtm({ source, medium, campaign });
}

/** The tags in a Cookie header, or null. */
export function utmFromCookieHeader(header: string | null | undefined): Utm | null {
  const match = (header ?? "").match(new RegExp(`(?:^|;\\s*)${UTM_COOKIE}=([^;]*)`));
  return parseUtmCookie(match?.[1]);
}

/** Tags for a share button: source is the app it's shared to (whatsapp, telegram, x, bluesky, linkedin, copy…). */
export const shareUtm = (source: string, campaign: string): Utm => ({ source, medium: "share", campaign });
