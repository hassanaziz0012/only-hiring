import { ImageResponse } from "next/og";
import { CHANNEL_COUNTRIES, CHANNEL_THRESHOLD, channelCountry } from "@/lib/channels";
import { OG_COLORS, OG_FONTS, OG_SIZE, OgWordmark } from "@/lib/og";

export const dynamic = "force-static";

export const alt = "Help this country get its own daily remote jobs channel";
export const size = OG_SIZE;
export const contentType = "image/png";

export function generateStaticParams() {
  return CHANNEL_COUNTRIES.map((c) => ({ country: c.slug }));
}

// What a shared link shows on WhatsApp and Telegram: the ask, about the country. No live count: the image is built once.
export default async function Image({ params }: { params: Promise<{ country: string }> }) {
  const c = channelCountry((await params).country);
  if (!c) return new Response("Not found", { status: 404 });
  const name = c.name.replace(/^the /, "").toLowerCase();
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
          padding: "72px 80px",
          fontFamily: "Pilcrow",
        }}
      >
        <OgWordmark size={52} />
        <div style={{ display: "flex", flexDirection: "column" }}>
          <span style={{ fontSize: 64, letterSpacing: "-0.03em" }}>help</span>
          <span style={{ fontSize: name.length > 12 ? 110 : 150, lineHeight: 1, letterSpacing: "-0.05em" }}>{name}</span>
          <span style={{ marginTop: 24, fontSize: 54, letterSpacing: "-0.03em" }}>
            get a daily remote jobs channel: {CHANNEL_THRESHOLD} votes
          </span>
        </div>
      </div>
    ),
    { ...size, fonts: OG_FONTS },
  );
}
