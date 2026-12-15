import { ImageResponse } from "next/og";
import { OG_FONTS, OG_SIZE, OgScamCard } from "@/lib/og";
import { CLASSIC_COUNT, RESULT_COUNTS, SCAM_CHECKER_PATH } from "@/lib/scam-rules";

export const dynamic = "force-static";

export const alt = "How many of the five classic scam signs a job offer has, from the Only Hiring scam checker";
export const size = OG_SIZE;
export const contentType = "image/png";

export function generateStaticParams() {
  return RESULT_COUNTS.map((n) => ({ count: String(n) }));
}

export default async function Image({ params }: { params: Promise<{ count: string }> }) {
  const n = Number((await params).count);
  if (!RESULT_COUNTS.includes(n)) return new Response("Not found", { status: 404 });
  return new ImageResponse(<OgScamCard classic={n} total={CLASSIC_COUNT} path={SCAM_CHECKER_PATH} />, { ...size, fonts: OG_FONTS });
}
