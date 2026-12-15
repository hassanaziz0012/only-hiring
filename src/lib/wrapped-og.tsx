// A Wrapped card drawn as an image, in two shapes: a link preview (1200×630, og.png) and a phone story
// (1080×1920, story.png). Both carry the site's address, so a card posted anywhere points back here.

import { ImageResponse } from "next/og";
import { OG_FONTS_WITH_REGULAR, OgWordmark } from "./og";
import { siteUrl } from "./site";
import { WRAPPED_THEMES, wrappedCard, wrappedCards, wrappedFor, wrappedPath, WRAPPED, type WrappedCard } from "./wrapped";

/** Every card of every year, for generateStaticParams. */
export const wrappedCardParams = () =>
  WRAPPED.flatMap((w) => wrappedCards(w).map((c) => ({ year: String(w.year), card: c.slug })));

/**
 * The biggest font size at which `text` fits `width`, at most `cap`. The bold face runs at about 0.56em a character;
 * text with spaces may wrap, so only its longest word must fit on a line, and it's kept to about `lines` lines.
 */
function fit(text: string, width: number, cap: number, lines = 2): number {
  const em = 0.58;
  const longest = Math.max(...text.split(" ").map((w) => w.length));
  const byWord = width / (longest * em);
  const byTotal = (width * lines) / (text.length * em);
  return Math.floor(Math.min(cap, byWord, byTotal));
}

function Rows({ rows, theme, size, gap }: { rows: NonNullable<WrappedCard["rows"]>; theme: (typeof WRAPPED_THEMES)[WrappedCard["theme"]]; size: number; gap: number }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", width: "100%" }}>
      {rows.map((row) => (
        <div
          key={row.label}
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "baseline",
            padding: `${gap}px 0`,
            borderTop: `3px solid ${theme.soft}`,
            fontSize: size,
          }}
        >
          <span style={{ fontWeight: 400, marginRight: 24 }}>{row.label}</span>
          <span style={{ fontWeight: 700 }}>{row.value}</span>
        </div>
      ))}
    </div>
  );
}

/** The image of one card, or a 404 if there's no such card. */
export function wrappedCardImage(yearParam: string, slug: string, format: "og" | "story"): Response {
  const w = wrappedFor(yearParam);
  const card = w && wrappedCard(w, slug);
  if (!w || !card) return new Response("Not found", { status: 404 });
  const theme = WRAPPED_THEMES[card.theme];
  const url = `${siteUrl().host}${wrappedPath(w.year)}`;
  const label = `Reddit Hiring Wrapped ${w.year}`;
  const base = {
    width: "100%",
    height: "100%",
    display: "flex",
    flexDirection: "column" as const,
    justifyContent: "space-between",
    background: theme.bg,
    color: theme.ink,
    fontFamily: "Pilcrow",
    fontWeight: 700,
  };

  if (format === "og") {
    const rows = card.rows?.slice(0, 5) ?? [];
    const valueWidth = rows.length > 0 ? 600 : 1070;
    return new ImageResponse(
      (
        <div style={{ ...base, padding: "50px 64px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 28, color: theme.accent }}>{card.kicker}</span>
            <span style={{ fontSize: 24, fontWeight: 400 }}>{label}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ display: "flex", flexDirection: "column", width: valueWidth }}>
              <span style={{ fontSize: fit(card.value, valueWidth, rows.length > 0 ? 150 : 190), lineHeight: 0.95, letterSpacing: "-0.04em" }}>
                {card.value}
              </span>
              <span style={{ marginTop: 22, fontSize: 34, lineHeight: 1.2 }}>{card.text}</span>
            </div>
            {rows.length > 0 && (
              <div style={{ display: "flex", width: 420, marginLeft: 40 }}>
                <Rows rows={rows} theme={theme} size={24} gap={9} />
              </div>
            )}
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 24 }}>{url}</span>
            <OgWordmark size={34} color={theme.ink} />
          </div>
        </div>
      ),
      { width: 1200, height: 630, fonts: OG_FONTS_WITH_REGULAR },
    );
  }

  const rows = card.rows?.slice(0, 6) ?? [];
  return new ImageResponse(
    (
      <div style={{ ...base, padding: "110px 80px 100px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <OgWordmark size={52} color={theme.ink} />
          <span style={{ fontSize: 34, fontWeight: 400 }}>Wrapped {w.year}</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <span style={{ fontSize: 44, color: theme.accent }}>{card.kicker}</span>
          <span style={{ marginTop: 28, fontSize: fit(card.value, 920, 300, 3), lineHeight: 0.95, letterSpacing: "-0.04em" }}>{card.value}</span>
          <span style={{ marginTop: 36, fontSize: 56, lineHeight: 1.15 }}>{card.text}</span>
          {card.detail && <span style={{ marginTop: 32, fontSize: 36, fontWeight: 400, lineHeight: 1.3 }}>{card.detail}</span>}
          {rows.length > 0 && (
            <div style={{ display: "flex", marginTop: 40 }}>
              <Rows rows={rows} theme={theme} size={36} gap={16} />
            </div>
          )}
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <span style={{ fontSize: 30, fontWeight: 400 }}>{label}</span>
          <span style={{ marginTop: 8, fontSize: 34 }}>{url}</span>
        </div>
      </div>
    ),
    { width: 1080, height: 1920, fonts: OG_FONTS_WITH_REGULAR },
  );
}
