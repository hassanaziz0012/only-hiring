// The ways job posts and people write a place, for the MCP server's region filter (src/lib/mcp.ts): "United States" for
// jobs that say "US", and the wider regions a country belongs to. Pure, safe anywhere.

import { AFRICAN_COUNTRIES, LATAM, LATAM_COUNTRIES, SOUTH_ASIA } from "./countries";

/** Names of the same place: `names` are what posts use, `asked` is only understood ("America" is also in "Latin America"). */
const SAME: { names: string[]; asked?: string[] }[] = [
  { names: ["US", "USA", "U.S.", "United States"], asked: ["America", "United States of America", "U.S.A.", "the US", "the United States"] },
  { names: ["UK", "U.K.", "United Kingdom", "Great Britain"], asked: ["Britain", "the UK", "the United Kingdom"] },
  { names: ["EU", "European Union"], asked: ["the EU"] },
  { names: ["UAE", "United Arab Emirates"], asked: ["the UAE"] },
  { names: ["Philippines"], asked: ["the Philippines"] },
  { names: ["Czechia", "Czech Republic"] },
  { names: ["Latin America", "LATAM"] },
];

const EU = ["EU", "European Union", "Europe", "EMEA"];
const EU_COUNTRIES = [
  "Austria", "Belgium", "Bulgaria", "Croatia", "Cyprus", "Czechia", "Czech Republic", "Denmark", "Estonia", "Finland",
  "France", "Germany", "Greece", "Hungary", "Ireland", "Italy", "Latvia", "Lithuania", "Luxembourg", "Malta",
  "Netherlands", "Poland", "Portugal", "Romania", "Slovakia", "Slovenia", "Spain", "Sweden",
];
const OTHER_EUROPEAN_COUNTRIES = ["UK", "Norway", "Switzerland", "Iceland", "Serbia", "Ukraine"];

/** The wider regions that include each of these countries. */
const WIDER: { countries: string[]; regions: string[] }[] = [
  { countries: EU_COUNTRIES, regions: EU },
  { countries: [...OTHER_EUROPEAN_COUNTRIES, "EU"], regions: ["Europe", "EMEA"] },
  { countries: ["US", "Canada"], regions: ["North America", "Americas"] },
  { countries: LATAM_COUNTRIES, regions: LATAM },
  { countries: ["Mexico"], regions: ["North America"] },
  { countries: AFRICAN_COUNTRIES, regions: ["Africa", "EMEA"] },
  { countries: ["Pakistan", "India", "Bangladesh", "Sri Lanka", "Nepal"], regions: SOUTH_ASIA },
  {
    countries: ["Philippines", "Indonesia", "Vietnam", "Malaysia", "Thailand", "Singapore"],
    regions: ["Southeast Asia", "South East Asia", "SEA", "Asia", "APAC", "Asia Pacific", "Asia-Pacific"],
  },
  { countries: ["Australia", "New Zealand"], regions: ["APAC", "Asia Pacific", "Asia-Pacific", "Oceania"] },
];

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const includes = (list: string[], name: string) => list.some((item) => same(item, name));

/** What to look for when someone asks for a region: its own names, and the wider regions that include it. */
export function regionNames(asked: string): { names: string[]; wider: string[] } {
  const place = SAME.find((s) => includes([...s.names, ...(s.asked ?? [])], asked));
  const names = place?.names ?? [asked];
  const wider = WIDER.filter((w) => names.some((name) => includes(w.countries, name))).flatMap((w) => w.regions);
  return { names, wider: [...new Set(wider)] };
}
