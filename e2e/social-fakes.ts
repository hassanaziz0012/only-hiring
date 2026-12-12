// The fake Telegram and Bluesky that e2e/social.spec.ts runs, and the settings setup.ts gives the Worker to reach
// them. The spec starts the fakes itself (a plain HTTP server on FAKE_SOCIAL_PORT) and reads what the Worker sent.

export const FAKE_SOCIAL_PORT = 4460;
const FAKE = `http://127.0.0.1:${FAKE_SOCIAL_PORT}`;

/** What the Worker posts with. Made up: nothing reaches the real Telegram or Bluesky. */
export const SOCIAL = {
  TELEGRAM_BOT_TOKEN: "123456:e2e-bot-token",
  TELEGRAM_CHANNEL: "@e2e_onlyhiring",
  TELEGRAM_API_BASE: `${FAKE}/telegram`,
  BLUESKY_HANDLE: "e2e-onlyhiring.bsky.social",
  BLUESKY_APP_PASSWORD: "e2e-app-password",
  BLUESKY_SERVICE: `${FAKE}/bluesky`,
} as const;
