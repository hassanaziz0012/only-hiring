import { wrappedCardImage, wrappedCardParams } from "@/lib/wrapped-og";

// One Wrapped card as a phone story (1080×1920): what the card's Save image button downloads.

export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return wrappedCardParams();
}

export async function GET(_request: Request, { params }: { params: Promise<{ year: string; card: string }> }) {
  const { year, card } = await params;
  return wrappedCardImage(year, card, "story");
}
