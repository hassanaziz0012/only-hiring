import { safestListImage } from "@/lib/safest-og";

// The safest job subreddits guide as a link preview (1200×630): its title and the top five.

export const dynamic = "force-static";

export function GET() {
  return safestListImage();
}
