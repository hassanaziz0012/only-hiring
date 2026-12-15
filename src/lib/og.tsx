// Shared pieces of the generated Open Graph images: the font, the colours and the bracket shape.

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { PRODUCTION_URL } from "./site";

export const OG_SIZE = { width: 1200, height: 630 };

export const OG_COLORS = { mint: "#c3edce", ink: "#0a0a0a", pink: "#f8c7c9", accent: "#1f6b3a" };

// The image renderer needs TTF (it can't read WOFF2). Only these two weights are fetched as TTF.
const [bold, regular] = await Promise.all(
  [700, 400].map((weight) => readFile(join(process.cwd(), `src/app/fonts/PilcrowRounded-${weight}.ttf`))),
);

/** Bold only, so text in the Open Graph images is bold whatever its weight. */
export const OG_FONTS = [{ name: "Pilcrow", data: bold, style: "normal" as const, weight: 700 as const }];

/** Both weights, for images with body text (the stats image). */
export const OG_FONTS_WITH_REGULAR = [
  ...OG_FONTS,
  { name: "Pilcrow", data: regular, style: "normal" as const, weight: 400 as const },
];

/** One side of the square bracket from "[Hiring]" post titles. */
export function Bracket({ side, height, stroke, color = OG_COLORS.ink }: { side: "left" | "right"; height: number; stroke: number; color?: string }) {
  return (
    <div
      style={{
        width: height * 0.28,
        height,
        borderTop: `${stroke}px solid ${color}`,
        borderBottom: `${stroke}px solid ${color}`,
        [side === "left" ? "borderLeft" : "borderRight"]: `${stroke}px solid ${color}`,
      }}
    />
  );
}

/** "only [hiring]" at the given font size, in ink unless `color` says otherwise (for dark backgrounds). */
export function OgWordmark({ size, color }: { size: number; color?: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", fontSize: size, letterSpacing: "-0.05em", lineHeight: 1, ...(color && { color }) }}>
      <span>only</span>
      <div style={{ display: "flex", alignItems: "center", marginLeft: size * 0.24 }}>
        <Bracket side="left" height={size} stroke={Math.max(3, Math.round(size * 0.1))} color={color} />
        <span style={{ margin: `0 ${Math.round(size * 0.13)}px` }}>hiring</span>
        <Bracket side="right" height={size} stroke={Math.max(3, Math.round(size * 0.1))} color={color} />
      </div>
    </div>
  );
}

/**
 * Text the bundled font can draw. It has no glyphs for most currency signs (₹, ₱) or for emoji, and the
 * renderer can't fetch a fallback at build time, so those would come out blank: currency signs become
 * the ISO code, and emoji are dropped.
 */
export function drawable(text: string, currency: string | null = null): string {
  return text
    .replace(/[^\P{Sc}$€£]/gu, currency ? `${currency} ` : "")
    .replace(/\p{Extended_Pictographic}\uFE0F?/gu, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** A category page's image (/remote, /roles/<slug>): the category, as large as fits, over the tagline. */
export function OgCategoryCard({ noun }: { noun: string }) {
  // The bold face runs at about 0.46em a character; long names wrap onto two lines instead of shrinking.
  const fontSize = noun.length > 18 ? 110 : 150;
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        background: OG_COLORS.mint,
        color: OG_COLORS.ink,
        padding: "72px 80px",
        fontFamily: "Pilcrow",
      }}
    >
      <OgWordmark size={52} />
      <div style={{ display: "flex", flexDirection: "column" }}>
        <span style={{ fontSize, lineHeight: 1, letterSpacing: "-0.05em" }}>{noun.toLowerCase()}</span>
        <span style={{ marginTop: 24, fontSize: 54, letterSpacing: "-0.03em" }}>from reddit, scam-checked</span>
      </div>
    </div>
  );
}

/** The site's address without the scheme, for images that print it ("onlyhiring.hassandev.me/scam-checker"). */
export function ogAddress(path: string): string {
  return `${PRODUCTION_URL.replace(/^https?:\/\//, "")}${path}`;
}

/**
 * The scam checker's images. With a count, a shared result: "4 of 5", pink when any classic sign was found. Without
 * one, the checker's own card. Both print the checker's address, so a shared image leads back to it.
 */
export function OgScamCard({ classic, total, path }: { classic?: number; total: number; path: string }) {
  const flagged = classic != null && classic > 0;
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        background: flagged ? OG_COLORS.pink : OG_COLORS.mint,
        color: OG_COLORS.ink,
        padding: "64px 80px",
        fontFamily: "Pilcrow",
      }}
    >
      <OgWordmark size={48} />
      {classic == null ? (
        <div style={{ display: "flex", flexDirection: "column" }}>
          <span style={{ fontSize: 132, lineHeight: 1, letterSpacing: "-0.05em" }}>is this job a scam?</span>
          <span style={{ marginTop: 28, fontSize: 50, letterSpacing: "-0.03em" }}>paste any job offer, get the red flags. free.</span>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column" }}>
          <span style={{ fontSize: 50, letterSpacing: "-0.03em" }}>this job offer has</span>
          <span style={{ fontSize: 190, lineHeight: 1, letterSpacing: "-0.05em", marginTop: 8 }}>
            {classic === 0 ? `0 of ${total}` : `${classic} of ${total}`}
          </span>
          <span style={{ marginTop: 8, fontSize: 50, letterSpacing: "-0.03em" }}>classic scam signs</span>
        </div>
      )}
      <span style={{ fontSize: 40, letterSpacing: "-0.02em", textDecoration: "underline" }}>{ogAddress(path)}</span>
    </div>
  );
}
