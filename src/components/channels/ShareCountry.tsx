"use client";

import { useState } from "react";
import { channelPath, channelShareText, type ChannelCountry } from "@/lib/channels";
import { siteUrl } from "@/lib/site";
import { track } from "@/lib/track";
import { shareUtm, withUtm } from "@/lib/utm";
import { useLeaderboard } from "./useLeaderboard";

/** Share buttons for a country's page: the post asks for help for the country, not for the site. */
export function ShareCountry({ country, className = "" }: { country: ChannelCountry; className?: string }) {
  const data = useLeaderboard();
  const [copied, setCopied] = useState(false);
  const count = data && data !== "error" ? (data.counts[country.slug] ?? 0) : 0;
  const url = new URL(channelPath(country.slug), siteUrl()).toString();
  // Each button shares a link tagged with where it went (src/lib/utm.ts), so the visits it sends can be counted.
  const link = (via: string) => withUtm(url, shareUtm(via, `channel-${country.slug}`));
  const text = channelShareText(country, count);
  const shared = (via: string) => track("channel_share", { via, country: country.slug });

  return (
    <div className={`grid grid-cols-2 gap-2 sm:flex sm:flex-wrap ${className}`}>
      <a
        className="btn btn-quiet"
        href={`https://wa.me/?text=${encodeURIComponent(`${text} ${link("whatsapp")}`)}`}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => shared("whatsapp")}
      >
        Share on WhatsApp
      </a>
      <a
        className="btn btn-quiet"
        href={`https://t.me/share/url?url=${encodeURIComponent(link("telegram"))}&text=${encodeURIComponent(text)}`}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => shared("telegram")}
      >
        Share on Telegram
      </a>
      <button
        type="button"
        className="btn btn-quiet col-span-2 sm:col-span-1"
        onClick={() => {
          navigator.clipboard
            ?.writeText(`${text} ${link("copy")}`)
            .then(() => setCopied(true))
            .catch(() => {});
          shared("copy");
        }}
      >
        {copied ? "Copied" : "Copy the post"}
      </button>
    </div>
  );
}
