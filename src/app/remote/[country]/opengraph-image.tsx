import { ImageResponse } from "next/og";
import { countryCategory, COUNTRIES } from "@/lib/countries";
import { OG_FONTS, OG_SIZE, OgCategoryCard } from "@/lib/og";

export const dynamic = "force-static";

export const alt = "Remote jobs open to this country, from Reddit, scam-checked";
export const size = OG_SIZE;
export const contentType = "image/png";

export function generateStaticParams() {
  return COUNTRIES.map((c) => ({ country: c.slug }));
}

export default async function Image({ params }: { params: Promise<{ country: string }> }) {
  const cat = countryCategory((await params).country);
  if (!cat) return new Response("Not found", { status: 404 });
  return new ImageResponse(<OgCategoryCard noun={cat.noun} />, { ...size, fonts: OG_FONTS });
}
