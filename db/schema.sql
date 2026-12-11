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
-- feedback: ip_hash (the same salted hash) only rate-limits and stops one visitor counting twice for the same
-- reason. job_id matches the job's ID on the board; there's no jobs table here to point at. scripts/reports.mjs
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
