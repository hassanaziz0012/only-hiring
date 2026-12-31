// Google Analytics 4's measurement ID ("G-…"), set at build time by scripts/deploy.mjs. It goes into an inline script,
// so anything that isn't shaped like an ID is ignored.
export const GA_ID = /^G-[A-Z0-9]+$/.test(process.env.NEXT_PUBLIC_GA_ID ?? "") ? process.env.NEXT_PUBLIC_GA_ID : undefined;
/** Google's script. next/script loads it once per page, however many components ask for it. */
export const GA_SCRIPT = GA_ID && `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`;
