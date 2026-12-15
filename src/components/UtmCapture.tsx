"use client";

import { useEffect } from "react";
import { readUtm, UTM_COOKIE, utmCookieValue, utmFromCookieHeader } from "@/lib/utm";

/**
 * Counts a visit that arrived through a tagged link (?utm_source=…, src/lib/utm.ts), once per browser session, and
 * keeps its tags in the oh_utm session cookie so a signup later in the session is credited to them (worker/visit.ts).
 * Untagged visits do nothing here. Google Analytics reads the same tags from the address on its own, which is why
 * they're left in the address bar: GA loads late and reads them then. Canonical links never carry them.
 */
export function UtmCapture() {
  useEffect(() => {
    const utm = readUtm(window.location.search);
    if (!utm) return;
    const value = utmCookieValue(utm);
    // The same tags again in this session (a reload, or the link opened twice): already counted.
    const current = utmFromCookieHeader(document.cookie);
    if (current && utmCookieValue(current) === value) return;
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${UTM_COOKIE}=${encodeURIComponent(value)}; Path=/; SameSite=Lax${secure}`;
    void fetch("/api/visit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(utm),
      credentials: "same-origin",
      keepalive: true,
    }).catch(() => {});
  }, []);
  return null;
}
