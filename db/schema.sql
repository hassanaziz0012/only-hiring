-- Accounts database (DATABASE_URL), separate from the read-only jobs database.
-- The first five tables are better-auth's, generated with its getMigrations() for the options in
-- worker/auth.ts. Regenerate them if those options change (plugins, extra user fields).

create table "user" ("id" text not null primary key, "name" text not null, "email" text not null unique, "emailVerified" boolean not null, "image" text, "createdAt" timestamptz default CURRENT_TIMESTAMP not null, "updatedAt" timestamptz default CURRENT_TIMESTAMP not null);

create table "session" ("id" text not null primary key, "expiresAt" timestamptz not null, "token" text not null unique, "createdAt" timestamptz default CURRENT_TIMESTAMP not null, "updatedAt" timestamptz not null, "ipAddress" text, "userAgent" text, "userId" text not null references "user" ("id") on delete cascade);

create table "account" ("id" text not null primary key, "accountId" text not null, "providerId" text not null, "userId" text not null references "user" ("id") on delete cascade, "accessToken" text, "refreshToken" text, "idToken" text, "accessTokenExpiresAt" timestamptz, "refreshTokenExpiresAt" timestamptz, "scope" text, "password" text, "createdAt" timestamptz default CURRENT_TIMESTAMP not null, "updatedAt" timestamptz not null);

create table "verification" ("id" text not null primary key, "identifier" text not null, "value" text not null, "expiresAt" timestamptz not null, "createdAt" timestamptz default CURRENT_TIMESTAMP not null, "updatedAt" timestamptz default CURRENT_TIMESTAMP not null);

create table "rateLimit" ("id" text not null primary key, "key" text not null unique, "count" integer not null, "lastRequest" bigint not null);

create index "session_userId_idx" on "session" ("userId");

create index "account_userId_idx" on "account" ("userId");

create index "verification_identifier_idx" on "verification" ("identifier");

-- Jobs a user has marked as applied. job_id matches jobs.id in the jobs database, but that's
-- another database, so there's no foreign key: a mark outlives the post it points to.
create table applied_job (
  user_id text not null references "user" ("id") on delete cascade,
  job_id text not null,
  applied_at timestamptz not null default now(),
  primary key (user_id, job_id)
);

-- Anonymous feedback from the header's Feedback dialog. Each row is also emailed to
-- REMOVAL_EMAIL; emailed stays false if that failed, so nothing is lost. ip_hash is a salted
-- hash of the sender's IP, kept only to rate-limit submissions.
create table feedback (
  id bigint generated always as identity primary key,
  message text not null,
  reply_email text,
  page text,
  ip_hash text not null,
  emailed boolean not null default false,
  created_at timestamptz not null default now()
);

create index feedback_ip_hash_created_at_idx on feedback (ip_hash, created_at);

-- One-tap reports from a job page: "Already filled", "Not really hiring", "Looks like a scam". Anonymous, like
-- feedback: ip_hash (the same salted hash) only rate-limits and keeps each visitor to one report per job (the
-- Worker deletes their earlier row when they pick another reason, or take it back). job_id matches the job's ID on the board; there's no jobs table here to point at. scripts/reports.mjs
-- prints them.
create table job_report (
  id bigint generated always as identity primary key,
  job_id text not null,
  reason text not null check (reason in ('filled', 'not_hiring', 'scam')),
  ip_hash text not null,
  created_at timestamptz not null default now(),
  unique (job_id, reason, ip_hash)
);

create index job_report_ip_hash_created_at_idx on job_report (ip_hash, created_at);

-- Jobs posted to the Telegram channel and the Bluesky account by the Worker's cron (worker/social.ts), so none is
-- posted twice. One row per job and channel ('telegram' or 'bluesky'); the once-a-day summary is a row too, with
-- job_id 'summary-YYYY-MM-DD'. A row is written before the post goes out and deleted if it fails. remote_id is the
-- Telegram message ID or the Bluesky post's at:// URI; it's null for the jobs a channel's first run skipped (the
-- backlog it found), which are never posted.
create table social_post (
  job_id text not null,
  channel text not null check (channel in ('telegram', 'bluesky')),
  posted_at timestamptz not null default now(),
  remote_id text,
  primary key (job_id, channel)
);

-- How each signed-in user uses the site, one row per user per UTC day. sign_ins counts new sessions (email, Google,
-- or sign-up), written by a better-auth hook in worker/auth.ts. The rest comes from the browser while signed in
-- (src/lib/activity.ts, through /api/activity): visits (a page after 30 minutes away), page views, and active seconds
-- (the tab visible and touched in the last minute). scripts/activity.mjs prints them. Deleted with the account.
create table user_activity (
  user_id text not null references "user" ("id") on delete cascade,
  day date not null,
  sign_ins integer not null default 0,
  visits integer not null default 0,
  page_views integer not null default 0,
  active_seconds integer not null default 0,
  last_sign_in_at timestamptz,
  last_seen_at timestamptz,
  primary key (user_id, day)
);

create index user_activity_day_idx on user_activity (day);

-- The country leaderboard (/channels, worker/channels.ts): people who confirmed they want a daily jobs channel for
-- their country. A row is written only when the confirm link in the email is clicked, so every row is a real inbox.
-- One country per address: signing up for another moves the vote. country is a slug from src/lib/channels.ts. The
-- addresses are emailed once, when that country's channel opens (scripts/channels.mjs), and the leave link in every
-- email deletes the row. notified_at and notified_country: when that email went, and for which country, so a send
-- that stopped partway carries on where it left off, and a vote moved elsewhere is emailed for its new country.
-- inbox: the address without "+anything" or Gmail's dots (inboxKey() in src/lib/newsletter.ts), so one person can't vote
-- many times from one inbox.
create table channel_signup (
  email text not null primary key,
  inbox text not null unique,
  country text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  notified_at timestamptz,
  notified_country text
);

create index channel_signup_country_idx on channel_signup (country);

-- Countries that reached the signup threshold, one row each, written by the confirm that got there. The Worker emails
-- REMOVAL_EMAIL once, when the row is written, so the channel can be opened. notified_at: when the people who signed
-- up were told it's open (scripts/channels.mjs --notify). notify_started_at: when that send began, so a rerun after a
-- failure sends to the same people in the same batches.
create table channel_milestone (
  country text not null primary key,
  reached_at timestamptz not null default now(),
  notify_started_at timestamptz,
  notified_at timestamptz
);

-- Signups for the weekly email (worker/newsletter-signups.ts), one row per inbox: how many confirm, and who is due the one
-- reminder. The subscribers themselves are in Resend. key: a hash of the inbox made with NEWSLETTER_SECRET. email: only
-- until the person confirms, the reminder is sent, or 7 days pass. signed_up_at is the first time, requested_at the
-- latest. `npm run signups` (scripts/signups.mjs) prints the counts.
create table newsletter_signup (
  key text not null primary key,
  email text,
  signed_up_at timestamptz not null default now(),
  requested_at timestamptz not null default now(),
  reminded_at timestamptz,
  confirmed_at timestamptz
);

-- Visits that arrived through a tagged link (utm_source, utm_medium, utm_campaign; src/lib/utm.ts), and the signups
-- that followed in the same browser session, one row per UTC day and tag set. Counts only: no address, IP or user.
-- visits: the first page of a tagged visit (src/components/UtmCapture.tsx, through /api/visit, worker/visit.ts).
-- The signup columns come from the oh_utm session cookie the visit set: accounts created (worker/auth.ts), newsletter
-- signups and country channel votes (counted when the form is sent, before the email is confirmed). Untagged
-- traffic isn't here; Google Analytics has it. `npm run sources` (scripts/sources.mjs) prints them.
create table traffic_source (
  day date not null,
  source text not null,
  medium text not null default '',
  campaign text not null default '',
  visits integer not null default 0,
  accounts integer not null default 0,
  newsletter_signups integer not null default 0,
  channel_signups integer not null default 0,
  primary key (day, source, medium, campaign)
);
