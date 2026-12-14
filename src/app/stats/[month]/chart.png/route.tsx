import { ImageResponse } from "next/og";
import { MONTHLY_REPORTS } from "@/lib/monthly";
import { OG_COLORS, OG_FONTS_WITH_REGULAR, OG_SIZE, OgWordmark } from "@/lib/og";
import { siteUrl } from "@/lib/site";
import { num } from "@/lib/stats";

// One month's report as an image: the headline figure and the most asked-for roles. It's the page's share image, the
// picture in the monthly email and the thumbnail on the social post.

export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return MONTHLY_REPORTS.map((r) => ({ month: r.month }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ month: string }> }) {
  const { month } = await params;
  const report = MONTHLY_REPORTS.find((r) => r.month === month);
  if (!report) return new Response("Not found", { status: 404 });
  const max = Math.max(1, ...report.roles.map((r) => r.n));
  const BAR = 400;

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
          padding: "52px 64px",
          fontFamily: "Pilcrow",
          fontWeight: 400,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <OgWordmark size={40} />
          <span style={{ fontSize: 30, fontWeight: 700 }}>{report.title}</span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <div style={{ display: "flex", flexDirection: "column", width: 440 }}>
            <span style={{ fontSize: 180, fontWeight: 700, letterSpacing: "-0.05em", lineHeight: 1 }}>{report.headline.value}</span>
            <span style={{ marginTop: 16, fontSize: 36, fontWeight: 700, lineHeight: 1.2 }}>{report.headline.text}</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", width: 560 }}>
            <span style={{ fontSize: 24, marginBottom: 14 }}>Most asked-for roles, by hiring posts</span>
            {report.roles.map((role) => (
              <div key={role.label} style={{ display: "flex", flexDirection: "column", marginBottom: 14 }}>
                <span style={{ fontSize: 22 }}>{role.label}</span>
                <div style={{ display: "flex", alignItems: "center", marginTop: 4 }}>
                  <div style={{ display: "flex", height: 18, width: Math.round((role.n / max) * BAR), background: OG_COLORS.accent }} />
                  <span style={{ marginLeft: 12, fontSize: 22, fontWeight: 700 }}>{num(role.n)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
        <span style={{ fontSize: 22 }}>
          From {num(report.jobs)} hiring posts · {siteUrl().host}/stats/{report.month}
        </span>
      </div>
    ),
    { ...OG_SIZE, fonts: OG_FONTS_WITH_REGULAR },
  );
}
