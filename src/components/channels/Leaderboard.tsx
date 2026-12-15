"use client";

import Link from "next/link";
import { CHANNEL_THRESHOLD, channelPath, leaderboardRows, OPEN_CHANNELS, placeName, type LeaderboardRow } from "@/lib/channels";
import { useLeaderboard } from "./useLeaderboard";

function Bar({ count }: { count: number }) {
  const pct = Math.min(100, (count / CHANNEL_THRESHOLD) * 100);
  return (
    <div className="mt-1.5 h-2 w-full bg-surface-2" aria-hidden="true">
      <div className="h-full bg-accent" style={{ width: `${count > 0 ? Math.max(pct, 1.5) : 0}%` }} />
    </div>
  );
}

function Row({ row, highlight }: { row: LeaderboardRow; highlight: boolean }) {
  const channel = OPEN_CHANNELS[row.slug];
  return (
    <li className={`grid grid-cols-[2.5rem_1fr_auto] items-center gap-x-3 py-3 ${highlight ? "bg-mint px-3 text-mint-ink" : ""}`}>
      <span className="text-muted tabular-nums">{row.rank > 0 ? `#${row.rank}` : "–"}</span>
      <div className="min-w-0">
        <Link href={channelPath(row.slug)} className="link font-bold">
          <span aria-hidden="true">{row.flag}</span> {placeName(row)}
        </Link>
        {!row.open && <Bar count={row.count} />}
      </div>
      <span className="text-right tabular-nums">
        {row.open && channel ? (
          <a href={channel.telegram ?? channel.whatsapp} className="link font-bold" target="_blank" rel="noopener noreferrer">
            Open: join
          </a>
        ) : (
          <>
            <strong>{row.count}</strong>
            <span className="text-muted"> / {CHANNEL_THRESHOLD}</span>
          </>
        )}
      </span>
    </li>
  );
}

/**
 * The ranked countries, live from the Worker. `limit` shows the top few (plus the highlighted country, if it's further
 * down); without it, every country, the ones with no votes yet at the end.
 */
export function Leaderboard({ highlight, limit, className = "" }: { highlight?: string; limit?: number; className?: string }) {
  const data = useLeaderboard();
  if (data === null) return <p className={`text-muted ${className}`}>Loading the leaderboard…</p>;
  if (data === "error") return <p className={`text-muted ${className}`}>The leaderboard can&apos;t be loaded right now. Try again in a minute.</p>;

  const rows = leaderboardRows(data.counts);
  let shown = limit ? rows.filter((r, i) => i < limit && (r.count > 0 || r.open)) : rows;
  if (limit && highlight && !shown.some((r) => r.slug === highlight)) {
    const mine = rows.find((r) => r.slug === highlight);
    if (mine) shown = [...shown, mine];
  }
  return (
    <div className={className}>
      <p className="text-muted">
        {data.total === 0
          ? "No votes yet. Be the first."
          : `${data.total} confirmed ${data.total === 1 ? "vote" : "votes"} so far. A country's channel opens at ${CHANNEL_THRESHOLD}.`}
      </p>
      {shown.length > 0 && (
        <ol className="mt-4 divide-y-2 divide-surface-2 border-y-2 border-surface-2" aria-label="Countries by votes">
          {shown.map((row) => (
            <Row key={row.slug} row={row} highlight={row.slug === highlight} />
          ))}
        </ol>
      )}
    </div>
  );
}

/** "Kenya: 37 of 200" with a bar, for one country's page and the hub box. */
export function CountryProgress({ slug, className = "" }: { slug: string; className?: string }) {
  const data = useLeaderboard();
  const row = data && data !== "error" ? leaderboardRows(data.counts).find((r) => r.slug === slug) : null;
  if (!row) return <p className={`text-muted ${className}`}>{data === "error" ? "" : "Counting votes…"}</p>;
  const left = Math.max(0, CHANNEL_THRESHOLD - row.count);
  return (
    <div className={className}>
      <p className="text-lead font-bold tabular-nums">
        {row.count} of {CHANNEL_THRESHOLD} votes{row.rank > 0 && <span className="font-normal text-muted"> · #{row.rank} on the board</span>}
      </p>
      <Bar count={row.count} />
      <p className="mt-2">{left > 0 ? `${left} more and ${row.name} gets its channel.` : `${placeName(row)} made it. Its channel is on the way.`}</p>
    </div>
  );
}
