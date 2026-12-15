// The safest job subreddits drawn as link previews (1200×630): one card per listed subreddit ("r/X made the safest
// job subreddits of 2026"), for its moderators to share, and one for the guide itself with the top of the list.
// Both print the guide's address, so a card posted anywhere points back here.

import { ImageResponse } from "next/og";
import { OG_FONTS_WITH_REGULAR, OgWordmark, ogAddress } from "./og";
import { num, pct } from "./stats";
import { WRAPPED_THEMES } from "./wrapped";
import { SAFEST_DATA, SAFEST_PATH, safestAnchorPath, safestEntry, safestListed, safestTitle, subSlug } from "./safest-subreddits";

const SIZE = { width: 1200, height: 630 };

/** Every listed subreddit, for generateStaticParams. */
export const safestEntryParams = () => safestListed().map((s) => ({ sub: subSlug(s.name) }));

const base = {
  width: "100%",
  height: "100%",
  display: "flex",
  flexDirection: "column" as const,
  justifyContent: "space-between",
  fontFamily: "Pilcrow",
  fontWeight: 700,
  padding: "50px 64px",
};

/** The biggest font size at which a one-word name fits `width`, at most `cap` (the bold face is about 0.58em a character). */
const fit = (text: string, width: number, cap: number) => Math.floor(Math.min(cap, width / (text.length * 0.58)));

/** One listed subreddit's card, or a 404 if it isn't on the list. */
export function safestEntryImage(sub: string): Response {
  const s = safestEntry(sub);
  if (!s || !s.listed) return new Response("Not found", { status: 404 });
  const theme = WRAPPED_THEMES.mint;
  const name = `r/${s.name}`;
  const rows = [
    { label: "Hiring posts with a scam warning", value: pct(s.warned, s.hiring) },
    { label: "Hiring posts read", value: num(s.hiring) },
    { label: "Posts that were someone hiring", value: pct(s.hiring, s.read) },
  ];
  return new ImageResponse(
    (
      <div style={{ ...base, background: theme.bg, color: theme.ink }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: 30, color: theme.accent }}>
            #{s.place} of {s.listedCount}
          </span>
          <OgWordmark size={34} color={theme.ink} />
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <span style={{ fontSize: fit(name, 1070, 130), lineHeight: 0.95, letterSpacing: "-0.04em" }}>{name}</span>
          <span style={{ marginTop: 18, fontSize: 44, lineHeight: 1.15 }}>made {safestTitle().replace(/^The/, "the")}</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", gap: 28 }}>
            {rows.map((r) => (
              <div key={r.label} style={{ display: "flex", flexDirection: "column", flex: 1, borderTop: `3px solid ${theme.soft}`, paddingTop: 10 }}>
                <span style={{ fontSize: 40 }}>{r.value}</span>
                <span style={{ fontSize: 22, fontWeight: 400 }}>{r.label}</span>
              </div>
            ))}
          </div>
          <span style={{ marginTop: 22, fontSize: 24 }}>{ogAddress(safestAnchorPath(s.name))}</span>
        </div>
      </div>
    ),
    { ...SIZE, fonts: OG_FONTS_WITH_REGULAR },
  );
}

/** The guide's own card: its title and the top five. */
export function safestListImage(): Response {
  const theme = WRAPPED_THEMES.ink;
  const top = safestListed().slice(0, 5);
  return new ImageResponse(
    (
      <div style={{ ...base, background: theme.bg, color: theme.ink }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: 28, color: theme.accent }}>Fewest scams per hiring post</span>
          <OgWordmark size={34} color={theme.ink} />
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ width: 520, fontSize: 84, lineHeight: 0.98, letterSpacing: "-0.04em" }}>
            the safest job subreddits of {SAFEST_DATA.year}
          </span>
          <div style={{ display: "flex", flexDirection: "column", width: 500 }}>
            {top.map((s) => (
              <div
                key={s.name}
                style={{ display: "flex", justifyContent: "space-between", padding: "9px 0", borderTop: `3px solid ${theme.soft}`, fontSize: 28 }}
              >
                <span>
                  {s.place}. r/{s.name}
                </span>
                <span style={{ fontWeight: 400 }}>{pct(s.warned, s.hiring)}</span>
              </div>
            ))}
          </div>
        </div>
        <span style={{ fontSize: 24 }}>{ogAddress(SAFEST_PATH)}</span>
      </div>
    ),
    { ...SIZE, fonts: OG_FONTS_WITH_REGULAR },
  );
}
