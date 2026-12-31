// The Worker's bindings (wrangler.jsonc). Secrets are set with `wrangler secret put`; see README.md.

export interface Env {
  /** The static export in out/: every page, image, feed and JSON file. */
  ASSETS: Fetcher;
  /** The canonical site, e.g. https://onlyhiring.hassandev.me. Sign-in falls back to it. */
  SITE_URL: string;
  /** Other hosts sign-in may answer on, comma-separated (the workers.dev address, localhost:* in development). */
  EXTRA_HOSTS?: string;
  /** "1" on a test deploy: the Worker's responses get X-Robots-Tag: noindex (out/_headers does the same for files). */
  NOINDEX?: string;
  /** "1": the cron's job posts (worker/social.ts) are only logged, not posted or recorded. Off unless set. */
  SOCIAL_DRY_RUN?: string;
  /** Where the job posts go, for the tests' fake services. Default https://api.telegram.org and https://bsky.social. */
  TELEGRAM_API_BASE?: string;
  BLUESKY_SERVICE?: string;
  /** Newsletter signups per IP, per minute (wrangler.jsonc "ratelimits"). Missing in tests that don't configure it. */
  NEWSLETTER_SIGNUP_LIMIT?: RateLimit;
  /** Country channel signups (worker/channels.ts) per IP, per minute. Missing in tests that don't configure it. */
  CHANNEL_SIGNUP_LIMIT?: RateLimit;
  /** Tagged visits (/api/visit, worker/visit.ts) counted per IP, per minute. Missing in tests that don't configure it. */
  VISIT_LIMIT?: RateLimit;
  /** Feedback messages (worker/feedback.ts) per IP, per minute, on top of its hourly limit. */
  FEEDBACK_LIMIT?: RateLimit;

  // Secrets
  /** Accounts database (users, sessions, applied marks, activity, feedback, job reports, country channel signups). Newsletter subscribers are Resend contacts; it only has when they signed up and confirmed. Tables in db/schema.sql. */
  DATABASE_URL: string;
  BETTER_AUTH_SECRET: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** Feedback is emailed here through Resend. */
  REMOVAL_EMAIL?: string;
  /** Sends feedback and the newsletter's confirmation and reminder emails. */
  RESEND_API_KEY?: string;
  /** The newsletter's sender, e.g. "Only Hiring <newsletter@hassandev.me>" (the default). Its domain must be verified in Resend. */
  NEWSLETTER_FROM?: string;
  /** The Resend segment that holds the newsletter's subscribers. Printed by `npm run newsletter -- --setup`. */
  RESEND_NEWSLETTER_SEGMENT_ID?: string;
  /** Signs the newsletter's and the country channels' confirm and leave links (HMAC-SHA256), e.g. `openssl rand -base64 32`. Changing it voids unclicked links. */
  NEWSLETTER_SECRET?: string;
  /** Errors and 5xx responses are reported here (worker/sentry.ts). Not secret, but kept out of the repo. */
  SENTRY_DSN?: string;
  /** New jobs go to this Telegram channel (worker/social.ts): a bot's token from @BotFather, the bot an admin of the
   * channel, and the channel as "@name" or its numeric ID. Telegram posting is off unless both are set. */
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHANNEL?: string;
  /** ...and to this Bluesky account: its handle (e.g. onlyhiring.bsky.social) and an app password (Settings, Privacy
   * and security, App passwords), never the account's own password. Bluesky posting is off unless both are set. */
  BLUESKY_HANDLE?: string;
  BLUESKY_APP_PASSWORD?: string;
}
