import { wrappedCardImage, wrappedCardParams } from "@/lib/wrapped-og";

// One Wrapped card as a link preview (1200×630): the card page's share image.

export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return wrappedCardParams();
}

export async function GET(_request: Request, { params }: { params: Promise<{ year: string; card: string }> }) {
  const { year, card } = await params;
  return wrappedCardImage(year, card, "og");
}
