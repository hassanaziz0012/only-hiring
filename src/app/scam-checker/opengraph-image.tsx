import { ImageResponse } from "next/og";
import { OG_FONTS, OG_SIZE, OgScamCard } from "@/lib/og";
import { CLASSIC_COUNT, SCAM_CHECKER_PATH } from "@/lib/scam-rules";

export const dynamic = "force-static";

export const alt = "Is this job a scam? Paste any job offer and get the red flags, free";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(<OgScamCard total={CLASSIC_COUNT} path={SCAM_CHECKER_PATH} />, { ...size, fonts: OG_FONTS });
}
