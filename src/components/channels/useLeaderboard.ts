"use client";

import { useEffect, useState } from "react";
import type { LeaderboardResponse } from "@/lib/channels";

/** The live counts from the Worker. Null while loading, "error" when it can't be reached. */
export function useLeaderboard(): LeaderboardResponse | null | "error" {
  const [data, setData] = useState<LeaderboardResponse | null | "error">(null);
  useEffect(() => {
    let live = true;
    fetch("/api/channels/leaderboard")
      .then((res) => (res.ok ? (res.json() as Promise<LeaderboardResponse>) : Promise.reject(new Error(String(res.status)))))
      .then((body) => live && setData(body))
      .catch(() => live && setData("error"));
    return () => {
      live = false;
    };
  }, []);
  return data;
}
