import "server-only";

import { getAllJobs } from "./data";
import { buildWeeklyPacks, type Pack, type WeeklyPacks } from "./weekly";

// The weekly packs, worked out once per build process from the job data (lib/weekly.ts).

let cached: { jobs: unknown; packs: WeeklyPacks } | null = null;

export function getWeeklyPacks(): WeeklyPacks {
  const data = getAllJobs();
  if (!data) return { worldwide: [], countries: [] };
  if (cached?.jobs === data.jobs) return cached.packs;
  const packs = buildWeeklyPacks(data.jobs, data.syncedAt);
  cached = { jobs: data.jobs, packs };
  return packs;
}

/** The newest worldwide pack, or null if there's none yet. */
export const latestPack = (): Pack | null => getWeeklyPacks().worldwide[0] ?? null;

/** One week's pack, worldwide or for a country. */
export function findPack(week: string, country?: string | null): Pack | null {
  const packs = getWeeklyPacks();
  return country
    ? (packs.countries.find((p) => p.week === week && p.country?.slug === country) ?? null)
    : (packs.worldwide.find((p) => p.week === week) ?? null);
}

/** The country variants of one week. */
export const packCountries = (week: string): Pack[] => getWeeklyPacks().countries.filter((p) => p.week === week);
