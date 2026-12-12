-- Accounts database (DATABASE_URL), separate from the read-only jobs database.
-- The first five tables are better-auth's, generated with its getMigrations() for the options in
-- src/lib/auth.ts. Regenerate them if those options change (plugins, extra user fields).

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

-- The weekly email (worker/newsletter.ts signs people up, scripts/newsletter.mjs sends it). Double opt-in: a row is
-- made unconfirmed by POST /api/subscribe, and confirmed_at is set when its owner clicks the link in the confirmation
-- email. token is the secret in the confirm and unsubscribe links. Unsubscribing deletes the row; unconfirmed rows
-- are deleted after 30 days. ip_hash (the same salted hash as feedback) only rate-limits signups. confirm_sent_at
-- keeps one address from being sent confirmations more than once every 15 minutes, and last_sent_at keeps a rerun of
-- the weekly send from emailing anyone twice in the same week. Not linked to accounts.
create table subscriber (
  id bigint generated always as identity primary key,
  email text not null unique,
  token text not null unique,
  ip_hash text not null,
  created_at timestamptz not null default now(),
  confirm_sent_at timestamptz,
  confirmed_at timestamptz,
  last_sent_at timestamptz
);

create index subscriber_ip_hash_created_at_idx on subscriber (ip_hash, created_at);
