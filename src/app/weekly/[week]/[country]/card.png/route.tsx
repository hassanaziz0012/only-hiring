import { getWeeklyPacks, findPack } from "@/lib/weekly-data";
import { packImage } from "@/lib/weekly-og";

// One week's pack for a country as a square image.

export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return getWeeklyPacks().countries.map((p) => ({ week: p.week, country: p.country!.slug }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ week: string; country: string }> }) {
  const { week, country } = await params;
  const pack = findPack(week, country);
  return pack ? packImage(pack) : new Response("Not found", { status: 404 });
}
