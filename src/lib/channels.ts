// The country leaderboard (marketing/growth-plan-1000-a-day.md, section 9): "Which country gets its own daily remote
// jobs channel next?" People sign up for their country's channel with their email, a public board ranks the countries,
// and once a country has CHANNEL_THRESHOLD confirmed signups we open its Telegram/WhatsApp channel and email everyone
// who signed up for it (scripts/channels.mjs). What the pages, the Worker (worker/channels.ts) and that script agree
// on. Pure, safe anywhere.

export const CHANNELS_PATH = "/channels";

/** Confirmed signups a country needs before its channel opens. */
export const CHANNEL_THRESHOLD = 200;

/** How long the link in the confirmation email works. Nothing is stored until it's clicked. */
export const CHANNEL_CONFIRM_DAYS = 7;

export type ChannelRegion = "south-asia" | "southeast-asia" | "africa" | "latin-america" | "middle-east" | "europe";

export type ChannelCountry = {
  slug: string;
  name: string;
  flag: string;
  region: ChannelRegion;
  /** Its /remote hub, where there is one. */
  hub?: string;
};

/**
 * The countries on the board. The places our readers apply from most, by the job data and the Reddit threads where the
 * site was shared. Add one when people ask for it; a slug, once used, must never change (signups are stored by it).
 */
export const CHANNEL_COUNTRIES: ChannelCountry[] = [
  { slug: "pakistan", name: "Pakistan", flag: "🇵🇰", region: "south-asia", hub: "/remote/pakistan" },
  { slug: "india", name: "India", flag: "🇮🇳", region: "south-asia", hub: "/remote/india" },
  { slug: "bangladesh", name: "Bangladesh", flag: "🇧🇩", region: "south-asia" },
  { slug: "sri-lanka", name: "Sri Lanka", flag: "🇱🇰", region: "south-asia" },
  { slug: "nepal", name: "Nepal", flag: "🇳🇵", region: "south-asia" },
  { slug: "philippines", name: "the Philippines", flag: "🇵🇭", region: "southeast-asia", hub: "/remote/philippines" },
  { slug: "indonesia", name: "Indonesia", flag: "🇮🇩", region: "southeast-asia" },
  { slug: "vietnam", name: "Vietnam", flag: "🇻🇳", region: "southeast-asia" },
  { slug: "malaysia", name: "Malaysia", flag: "🇲🇾", region: "southeast-asia" },
  { slug: "nigeria", name: "Nigeria", flag: "🇳🇬", region: "africa", hub: "/remote/nigeria" },
  { slug: "kenya", name: "Kenya", flag: "🇰🇪", region: "africa" },
  { slug: "ghana", name: "Ghana", flag: "🇬🇭", region: "africa" },
  { slug: "uganda", name: "Uganda", flag: "🇺🇬", region: "africa" },
  { slug: "cameroon", name: "Cameroon", flag: "🇨🇲", region: "africa" },
  { slug: "south-africa", name: "South Africa", flag: "🇿🇦", region: "africa" },
  { slug: "egypt", name: "Egypt", flag: "🇪🇬", region: "africa" },
  { slug: "morocco", name: "Morocco", flag: "🇲🇦", region: "africa" },
  { slug: "ethiopia", name: "Ethiopia", flag: "🇪🇹", region: "africa" },
  { slug: "tanzania", name: "Tanzania", flag: "🇹🇿", region: "africa" },
  { slug: "rwanda", name: "Rwanda", flag: "🇷🇼", region: "africa" },
  { slug: "zimbabwe", name: "Zimbabwe", flag: "🇿🇼", region: "africa" },
  { slug: "zambia", name: "Zambia", flag: "🇿🇲", region: "africa" },
  { slug: "brazil", name: "Brazil", flag: "🇧🇷", region: "latin-america" },
  { slug: "mexico", name: "Mexico", flag: "🇲🇽", region: "latin-america" },
  { slug: "argentina", name: "Argentina", flag: "🇦🇷", region: "latin-america" },
  { slug: "colombia", name: "Colombia", flag: "🇨🇴", region: "latin-america" },
  { slug: "peru", name: "Peru", flag: "🇵🇪", region: "latin-america" },
  { slug: "venezuela", name: "Venezuela", flag: "🇻🇪", region: "latin-america" },
  { slug: "turkey", name: "Turkey", flag: "🇹🇷", region: "middle-east" },
  { slug: "jordan", name: "Jordan", flag: "🇯🇴", region: "middle-east" },
  { slug: "lebanon", name: "Lebanon", flag: "🇱🇧", region: "middle-east" },
  { slug: "ukraine", name: "Ukraine", flag: "🇺🇦", region: "europe" },
  { slug: "serbia", name: "Serbia", flag: "🇷🇸", region: "europe" },
  { slug: "romania", name: "Romania", flag: "🇷🇴", region: "europe" },
];

/**
 * Countries whose channel is open, by slug: where to join. Fill in when a country passes the threshold and its channel
 * is made, then run `npm run channels -- --notify <slug>` to email the people who signed up.
 */
export const OPEN_CHANNELS: Record<string, { telegram?: string; whatsapp?: string }> = {};

export function channelCountry(slug: unknown): ChannelCountry | undefined {
  return typeof slug === "string" ? CHANNEL_COUNTRIES.find((c) => c.slug === slug) : undefined;
}

export const channelPath = (slug: string) => `${CHANNELS_PATH}/${slug}`;

/** The countries a /remote hub offers: its own country, or a region's countries. */
export function hubChannelCountries(hubSlug: string): ChannelCountry[] {
  if (hubSlug === "africa") return CHANNEL_COUNTRIES.filter((c) => c.region === "africa");
  if (hubSlug === "latin-america") return CHANNEL_COUNTRIES.filter((c) => c.region === "latin-america");
  return CHANNEL_COUNTRIES.filter((c) => c.hub === `/remote/${hubSlug}`);
}

/** Capitalised for the start of a sentence or a heading: "The Philippines". */
export const placeName = (c: ChannelCountry) => c.name.charAt(0).toUpperCase() + c.name.slice(1);

/** What GET /api/channels/leaderboard answers. Countries with no signups are left out. */
export type LeaderboardResponse = { threshold: number; total: number; updatedAt: string; counts: Record<string, number> };

export type LeaderboardRow = ChannelCountry & { count: number; open: boolean; rank: number };

/** Every country, most signups first (open channels first of all), ties by name. Rank 0 for no signups. */
export function leaderboardRows(counts: Record<string, number>): LeaderboardRow[] {
  const rows = CHANNEL_COUNTRIES.map((c) => ({ ...c, count: counts[c.slug] ?? 0, open: Boolean(OPEN_CHANNELS[c.slug]), rank: 0 }));
  rows.sort((a, b) => Number(b.open) - Number(a.open) || b.count - a.count || a.name.replace(/^the /, "").localeCompare(b.name.replace(/^the /, "")));
  let rank = 0;
  rows.forEach((r, i) => {
    if (r.count > 0) rank = i > 0 && rows[i - 1].count === r.count && rows[i - 1].open === r.open ? rank : i + 1;
    r.rank = r.count > 0 ? rank : 0;
  });
  return rows;
}

/** What the confirm and leave links report back (?status=… on a channels page). */
export const CHANNEL_STATUSES = ["confirmed", "invalid", "error", "left"] as const;
export type ChannelStatus = (typeof CHANNEL_STATUSES)[number];

/** The post people share: about their country, not about the site, which subreddit mods tolerate better. */
export function channelShareText(c: ChannelCountry, count: number): string {
  const left = Math.max(0, CHANNEL_THRESHOLD - count);
  return left > 0
    ? `Help ${c.name} get its own daily channel of remote jobs open to us, scam-checked. ${left} more signups and it opens:`
    : `${placeName(c)} has its own daily channel of remote jobs open to us, scam-checked:`;
}
