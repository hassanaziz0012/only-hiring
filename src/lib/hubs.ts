// The homepage's links to the hub pages: the role, remote and subreddit pages. They're the pages built to be found in
// search, so the homepage links to all of them: from the board's Role and Remote region filters, which are links that
// filter the board when clicked (FilterPanel.tsx), and from the "browse jobs by" lists under the board.

import { CATEGORIES, REMOTE } from "./categories";
import { COUNTRIES } from "./countries";
import { SUBREDDITS, subredditPath } from "./subreddits";

/** The hub page behind a filter option, by facet and then by the option's value in lower case. */
export type FilterHubs = { roles: Record<string, string>; regions: Record<string, string> };

export function filterHubs(): FilterHubs {
  const roles = CATEGORIES.flatMap((c) => (c.role ? [[c.role, c.path]] : []));
  const regions = COUNTRIES.map((c) => [placeName(c.place!.name).toLowerCase(), c.path]);
  return {
    roles: Object.fromEntries(roles),
    // The jobs name some regions by another name. /remote covers the ones open worldwide.
    regions: { ...Object.fromEntries(regions), latam: "/remote/latin-america", worldwide: REMOTE.path },
  };
}

const placeName = (name: string) => name.replace(/^the /, "");

export type HubGroup = { title: string; links: { href: string; label: string }[] };

/** Every hub page, for the lists under the board. */
export const HUB_GROUPS: HubGroup[] = [
  {
    title: "Kind of work",
    links: CATEGORIES.filter((c) => c.role !== null).map((c) => ({ href: c.path, label: c.name })),
  },
  {
    title: "Where you live",
    links: [{ href: REMOTE.path, label: REMOTE.name }, ...COUNTRIES.map((c) => ({ href: c.path, label: c.name }))],
  },
  { title: "Subreddit", links: SUBREDDITS.map((s) => ({ href: subredditPath(s.name), label: `r/${s.name}` })) },
];
