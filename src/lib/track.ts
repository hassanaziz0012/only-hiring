/** Sends a Google Analytics 4 event. A no-op when GA isn't loaded (no ID configured, or blocked by the visitor). */
export function track(event: string, params?: Record<string, string | number>): void {
  if (typeof window === "undefined") return;
  const gtag = (window as unknown as { gtag?: (...args: unknown[]) => void }).gtag;
  gtag?.("event", event, params);
}
