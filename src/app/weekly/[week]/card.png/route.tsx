import { getWeeklyPacks, findPack } from "@/lib/weekly-data";
import { packImage } from "@/lib/weekly-og";

// One week's worldwide pack as a square image: what the pack page's Download image button saves.

export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return getWeeklyPacks().worldwide.map((p) => ({ week: p.week }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ week: string }> }) {
  const pack = findPack((await params).week);
  return pack ? packImage(pack) : new Response("Not found", { status: 404 });
}
