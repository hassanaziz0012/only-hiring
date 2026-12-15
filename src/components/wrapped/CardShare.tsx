"use client";

import { useState } from "react";
import { shareUtm, withUtm } from "@/lib/utm";

/**
 * A card's two buttons: Share (the phone's share sheet, or the link copied where there's none) and Save image (the
 * card as a 1080×1920 story PNG). Save is a plain link, so it works before the page hydrates.
 */
export function CardShare({
  url,
  campaign,
  title,
  text,
  image,
  fileName,
  colors,
}: {
  /** The card's own page, absolute. Its link preview is the card. */
  url: string;
  /** The UTM campaign the shared link is tagged with (src/lib/utm.ts), e.g. wrapped-2026. */
  campaign: string;
  title: string;
  text: string;
  image: string;
  fileName: string;
  colors: { bg: string; ink: string };
}) {
  const [message, setMessage] = useState("");

  async function share() {
    setMessage("");
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({ title, text, url: withUtm(url, shareUtm("native-share", campaign)) });
        return;
      }
      await navigator.clipboard.writeText(`${text} ${withUtm(url, shareUtm("copy", campaign))}`);
      setMessage("Link copied");
    } catch (error) {
      // Closing the share sheet isn't a failure.
      if (error instanceof DOMException && error.name === "AbortError") return;
      setMessage("Couldn't share. Copy the address instead.");
    }
  }

  // The card's own colours, inverted, so the buttons stand out on every theme.
  const button = { background: colors.ink, color: colors.bg };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" onClick={share} className="btn" style={button}>
        Share
      </button>
      <a href={image} download={fileName} className="btn" style={button}>
        Save image
      </a>
      <span role="status" className="text-small font-bold">
        {message}
      </span>
    </div>
  );
}
