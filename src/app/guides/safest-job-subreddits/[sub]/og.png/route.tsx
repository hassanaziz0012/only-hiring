import { safestEntryImage, safestEntryParams } from "@/lib/safest-og";

// One listed subreddit's card as a link preview (1200×630): "r/X made the safest job subreddits of 2026".

export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return safestEntryParams();
}

export async function GET(_request: Request, { params }: { params: Promise<{ sub: string }> }) {
  return safestEntryImage((await params).sub);
}
