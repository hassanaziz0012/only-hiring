---
license: cc-by-4.0
language:
- en
pretty_name: Reddit job post statistics
size_categories:
- n<1K
tags:
- reddit
- jobs
- hiring
- freelance
- scams
- labor-market
---

# Reddit job post statistics

Aggregate counts of posts from 20 Reddit job subreddits (r/forhire, r/hiringpakistan, r/gameDevClassifieds, r/HungryArtists and others), read by Only Hiring since October 2026. Data as of 6 December 2026.

There's one row per subreddit plus an `ALL` row of totals. It's counts only, with no usernames, post titles, post text or post IDs.

Live version (updated as new posts come in): https://onlyhiring.hassandev.me/stats

## Columns

| column | meaning |
| --- | --- |
| subreddit | The subreddit, or `ALL` for the totals |
| posts_read | Posts read (reposts counted once) |
| hiring_posts | Posts that were someone hiring |
| hiring_posts_stating_pay | Hiring posts that state a pay amount or budget |
| share_stating_pay | hiring_posts_stating_pay / hiring_posts |
| hiring_posts_scam_flagged | Hiring posts with a scam score of 0.4 or more (a warning on the site), including likely scams (0.6 or more) hidden from the board |
| share_scam_flagged | hiring_posts_scam_flagged / hiring_posts |
| top_warning_types | Up to three most common red flags, with counts |

## How it was made

Posts tagged [For Hire] or [Offer] are skipped. A language model reads each remaining post, decides whether someone is hiring, pulls out the pay, and gives a scam score from 0 to 1 along with the red flags it saw. The model gets things wrong sometimes, so treat the scam figures as estimates. This guide explains how the scores work and what the red flags look like: https://onlyhiring.hassandev.me/guides/reddit-job-scams

## Headline figures

- 4,911 posts read, 2,086 (42%) hiring
- 62% of hiring posts state a pay amount
- 246 hiring posts (12%) flagged, 57 of them as likely scams
- Most common red flag: vague about the work (126 posts)

## Licence and citation

CC BY 4.0. Use it freely, with credit:

Hassan Aziz (2026). Reddit job post statistics [Data set]. Only Hiring. Data as of 6 December 2026. CC BY 4.0. https://onlyhiring.hassandev.me/stats
