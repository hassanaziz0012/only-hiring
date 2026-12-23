# UTM conventions

Every link to the site that we post somewhere gets three tags, so we can see which channel sends visitors:

- `utm_source`: where the link was posted (`reddit`, `hn`, `bluesky`)
- `utm_medium`: what kind of link it is (`comment`, `launch`, `social`)
- `utm_campaign`: which post, email or launch it was (`wrapped-2026`, `scam-checker-launch`)

Use lower case, with dashes instead of spaces. The site cleans values anyway: `Launch Day` is stored as `launch-day`.

## Where to read the numbers

- `npm run sources` lists visits and signups per source and medium for the last 30 days. Add `--campaigns` for one row per post, `--daily` for day by day, or `--days 7`. `npm run activity` shows the same table above its users.
  - **visits** counts tagged visits, once per browser session. A reload or a second page doesn't count again.
  - **accounts**, **newsletter** and **channel votes** count signups made later in the same browser session. The newsletter and channel-vote columns count forms sent, before the email is confirmed.
- In Google Analytics, go to Reports → Acquisition → Traffic acquisition and set the dimension to "Session source / medium", or "Session campaign". GA reads the same tags, and it also covers untagged traffic (search, ChatGPT, direct).
- Untagged visits never reach our database. Only GA and Cloudflare Web Analytics count them.

## Sources and mediums

| Channel | utm_source | utm_medium | utm_campaign |
| --- | --- | --- | --- |
| Reddit post you submit | `reddit` | `post` | `<what>-<subreddit>`, e.g. `wrapped-2026-workonline` |
| Reddit comment (F5bot replies, first-comment replies) | `reddit` | `comment` | `f5bot`, `first-comment` or `<what>-<subreddit>` |
| Reddit modmail or DM | `reddit` | `dm` | `<what>-<subreddit>` |
| r/InternetIsBeautiful | `reddit` | `post` | `<what>-internetisbeautiful` |
| Hacker News (Show HN, or a link in a comment) | `hn` | `launch` / `comment` | `scam-checker-launch` |
| Product Hunt | `producthunt` | `launch` | `scam-checker-launch` |
| Indie Hackers | `indiehackers` | `post` | `<what>` |
| Bluesky, X, LinkedIn (posts you write) | `bluesky` / `x` / `linkedin` | `social` | `<what>` |
| TikTok and Instagram profile links | `tiktok` / `instagram` | `social` | `bio` |
| Telegram and Bluesky job alerts (automatic, `worker/social.ts`) | `telegram` / `bluesky` | `social` | `job-alert`, `daily-summary`, `monthly-report-YYYY-MM` |
| Country channel posts on Telegram or WhatsApp | `telegram` / `whatsapp` | `channel` | `channel-<country>`, e.g. `channel-nigeria` |
| Weekly email (automatic, `scripts/newsletter.mjs`) | `newsletter` | `email` | `weekly-YYYY-MM-DD` |
| Monthly report email (automatic) | `newsletter` | `email` | `monthly-report-YYYY-MM` |
| "Your country's channel is open" email (automatic, `scripts/channels.mjs`) | `channel-email` | `email` | `channel-open-<country>` |
| Share buttons on the site (automatic) | `whatsapp`, `telegram`, `x`, `bluesky`, `linkedin`, `copy`, `native-share` | `share` | `channel-<country>`, `scam-checker`, `wrapped-2026` |
| RSS feed items (automatic) | `rss` | `feed` | `job-feed` |
| Ambassadors (people sharing for us) | their handle, e.g. `amb-ada` | `ambassador` | `channel-<country>` |

Leave these links clean:

- Canonical URLs, the sitemap, `llms.txt`, and links between the site's own pages. The site already does this.
- Links meant to be copied elsewhere: press pitches, dataset citations and directory listings. Someone else will reuse them, so a tag would credit the wrong channel. GA shows those visits by referrer anyway.
- One-time action links in emails (confirm, leave, unsubscribe). The signup they finish belongs to the channel that brought the person.

## Ready to paste

Swap the campaign or subreddit when you reuse one of these.

**TikTok profile link:**
https://onlyhiring.hassandev.me/?utm_source=tiktok&utm_medium=social&utm_campaign=bio

**Instagram profile link:**
https://onlyhiring.hassandev.me/?utm_source=instagram&utm_medium=social&utm_campaign=bio

**Reddit comment, someone asks whether a job is a scam (F5bot reply):**
https://onlyhiring.hassandev.me/scam-checker?utm_source=reddit&utm_medium=comment&utm_campaign=f5bot

**Reddit comment, linking the scam guide:**
https://onlyhiring.hassandev.me/guides/reddit-job-scams?utm_source=reddit&utm_medium=comment&utm_campaign=f5bot

**Reddit comment, "where do I find remote jobs open to my country" (F5bot reply):**
https://onlyhiring.hassandev.me/remote?utm_source=reddit&utm_medium=comment&utm_campaign=f5bot

**Reddit comment, first helpful comment on a thread (not from F5bot):**
https://onlyhiring.hassandev.me/?utm_source=reddit&utm_medium=comment&utm_campaign=first-comment

**r/InternetIsBeautiful, the scam checker:**
https://onlyhiring.hassandev.me/scam-checker?utm_source=reddit&utm_medium=post&utm_campaign=scam-checker-internetisbeautiful

**r/InternetIsBeautiful, the board itself:**
https://onlyhiring.hassandev.me/?utm_source=reddit&utm_medium=post&utm_campaign=board-internetisbeautiful

**Show HN, the scam checker (the URL field):**
https://onlyhiring.hassandev.me/scam-checker?utm_source=hn&utm_medium=launch&utm_campaign=scam-checker-launch

**HN comment linking the site:**
https://onlyhiring.hassandev.me/?utm_source=hn&utm_medium=comment&utm_campaign=scam-checker-launch

**Product Hunt, the scam checker (the website field):**
https://onlyhiring.hassandev.me/scam-checker?utm_source=producthunt&utm_medium=launch&utm_campaign=scam-checker-launch

**Product Hunt, Wrapped 2026:**
https://onlyhiring.hassandev.me/wrapped/2026?utm_source=producthunt&utm_medium=launch&utm_campaign=wrapped-2026

**Country channel post, linking the country's page (replace nigeria):**
https://onlyhiring.hassandev.me/channels/nigeria?utm_source=whatsapp&utm_medium=channel&utm_campaign=channel-nigeria

The drafts in `marketing/wrapped-2026-launch.md` are already tagged.

## Making a new one

In code, use `withUtm(url, { source, medium, campaign })` from `src/lib/utm.ts`. Node scripts import the same file. By hand, add `?utm_source=…&utm_medium=…&utm_campaign=…` to the end of the URL, or use `&` instead of `?` if the URL already has a `?`. Put the tags before any `#section`.
