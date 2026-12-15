// A weekly pack as a square image (1080×1080), for Instagram, Facebook and WhatsApp Status: the jobs and their pay,
// with the pack's address at the bottom, so the image leads back to the links wherever it's posted.

import { ImageResponse } from "next/og";
import { drawable, OG_COLORS, OG_FONTS_WITH_REGULAR, OgWordmark } from "./og";
import { siteUrl } from "./site";
import { packCardAddress, packDate, packTitle, type Pack } from "./weekly";

const SIZE = 1080;
const PAD = 72;
const WIDTH = SIZE - 2 * PAD;
/** About how wide a character is, in em: the bold face and the regular one. */
const BOLD_EM = 0.58;
const REGULAR_EM = 0.52;

/** Cut text to about `width` pixels at this size, with an ellipsis. */
function fitLine(text: string, size: number, width: number, em: number): string {
  const max = Math.floor(width / (size * em));
  return text.length <= max ? text : `${text.slice(0, Math.max(1, max - 1)).trimEnd()}…`;
}

export function packImage(pack: Pack): Response {
  const title = drawable(packTitle(pack)).toLowerCase();
  // Two lines at most, as large as fits.
  const titleSize = Math.min(68, Math.floor((WIDTH * 2) / (title.length * BOLD_EM)));
  const rowSize = pack.jobs.length > 8 ? 30 : 34;
  const numberWidth = rowSize * 1.6;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: OG_COLORS.mint,
          color: OG_COLORS.ink,
          padding: PAD,
          fontFamily: "Pilcrow",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column" }}>
          <OgWordmark size={40} />
          <span style={{ marginTop: 36, fontSize: titleSize, lineHeight: 1, letterSpacing: "-0.04em" }}>{title}</span>
          <span style={{ marginTop: 16, fontSize: 30, fontWeight: 400 }}>week of {packDate(pack).toLowerCase()} · scam-checked</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          {pack.jobs.map((job, i) => {
            const pay = drawable(job.pay ?? "pay not stated", job.currency);
            const payWidth = Math.min(WIDTH * 0.42, pay.length * rowSize * REGULAR_EM + 8);
            const name = fitLine(drawable(job.title), rowSize, WIDTH - numberWidth - payWidth - 24, BOLD_EM);
            return (
              <div
                key={job.id}
                style={{
                  display: "flex",
                  alignItems: "baseline",
                  padding: "10px 0",
                  borderTop: `3px solid rgba(10, 10, 10, 0.12)`,
                  fontSize: rowSize,
                  lineHeight: 1.2,
                }}
              >
                <span style={{ width: numberWidth, flexShrink: 0, opacity: 0.55 }}>{i + 1}</span>
                <span style={{ flexGrow: 1, overflow: "hidden", whiteSpace: "nowrap" }}>{name}</span>
                <span style={{ marginLeft: 24, flexShrink: 0, fontWeight: 400, maxWidth: WIDTH * 0.42, overflow: "hidden", whiteSpace: "nowrap" }}>
                  {fitLine(pay, rowSize, WIDTH * 0.42, REGULAR_EM)}
                </span>
              </div>
            );
          })}
        </div>
        <span style={{ fontSize: 30, letterSpacing: "-0.01em" }}>
          links and more: <span style={{ marginLeft: 10, textDecoration: "underline" }}>{packCardAddress(pack, siteUrl())}</span>
        </span>
      </div>
    ),
    { width: SIZE, height: SIZE, fonts: OG_FONTS_WITH_REGULAR },
  );
}
