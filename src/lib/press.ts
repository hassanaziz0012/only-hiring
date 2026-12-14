// The /press page's path and its downloads. The files live in public/press/ and are a fixed set: re-capture the
// screenshots by hand when the site's look changes.

export const PRESS_PATH = "/press";

export const LOGOS = [
  { name: "Icon", file: "only-hiring-icon", width: 1024, height: 1024, dark: false },
  { name: "Wordmark, dark", file: "only-hiring-wordmark-dark", width: 2052, height: 560, dark: false },
  { name: "Wordmark, white", file: "only-hiring-wordmark-white", width: 2052, height: 560, dark: true },
] as const;

export const BRAND_COLORS = [
  { name: "Green", hex: "#1f6b3a" },
  { name: "Mint", hex: "#c3edce" },
  { name: "Pink", hex: "#f8c7c9" },
  { name: "Ink", hex: "#0a0a0a" },
] as const;

export const SCREENSHOTS = [
  { name: "Job board", file: "screenshot-home", alt: "The Only Hiring homepage with its search box and job list" },
  { name: "A job page", file: "screenshot-job", alt: "A job page showing pay, work mode and the link to apply on Reddit" },
  { name: "Stats", file: "screenshot-stats", alt: "The stats page summarising the posts Only Hiring has read" },
] as const;
