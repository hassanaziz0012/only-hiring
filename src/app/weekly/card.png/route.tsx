import { latestPack } from "@/lib/weekly-data";
import { packImage } from "@/lib/weekly-og";

// The newest worldwide pack's image, at an address that stays the same every week (for creators who embed it).

export const dynamic = "force-static";

export function GET() {
  const pack = latestPack();
  return pack ? packImage(pack) : new Response("Not found", { status: 404 });
}
