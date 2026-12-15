"use client";

import { useEffect, useSyncExternalStore } from "react";
import { CHANNEL_CONFIRM_DAYS, CHANNEL_STATUSES, type ChannelStatus } from "@/lib/channels";
import { track } from "@/lib/track";

// What the confirm and leave links did. The pages are static files, so ?status=… is only known in the browser.

const noSubscribe = () => () => {};

const MESSAGES: Record<ChannelStatus, { title: string; text: string; good: boolean }> = {
  confirmed: { title: "Your vote counts.", text: "Now share it: every vote brings the channel closer.", good: true },
  left: { title: "You're off the list.", text: "Your address is deleted and your vote no longer counts. You won't hear from us about channels again.", good: true },
  invalid: {
    title: "That link didn't work.",
    text: `It may have been cut short, or it's more than ${CHANNEL_CONFIRM_DAYS} days old. Vote again and use the link in the newest email.`,
    good: false,
  },
  error: { title: "Couldn't save that just now.", text: "Try the link in the email again in a few minutes.", good: false },
};

export function ChannelStatusNotice() {
  const raw = useSyncExternalStore(
    noSubscribe,
    () => new URLSearchParams(window.location.search).get("status"),
    () => null,
  );
  const status = CHANNEL_STATUSES.find((s) => s === raw) ?? null;
  useEffect(() => {
    if (status === "confirmed") track("channel_confirm");
  }, [status]);
  if (!status) return null;
  const m = MESSAGES[status];
  return (
    <div role="status" className={`mt-10 max-w-[44rem] p-5 md:p-6 ${m.good ? "bg-mint text-mint-ink" : "bg-pink text-pink-ink"}`}>
      <p className="text-lead font-bold">{m.title}</p>
      <p className="mt-1">{m.text}</p>
    </div>
  );
}
