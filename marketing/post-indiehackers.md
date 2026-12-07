# 4,911 Reddit job posts read, and Google indexed 0 of the 21 pages I checked

Back in October I launched Only Hiring, a free job board that reads Reddit's hiring subreddits and keeps only the posts where someone is actually hiring. I'm a solo developer, and this is the first thing I've built that has a real dataset behind it. Here are the numbers so far, and what I got wrong.

## What it does

A pipeline reads new posts from 20 job subreddits and skips anything tagged [For Hire] or [Offer]. An LLM reads what's left and decides whether each post is hiring. For the ones that are, it writes a short summary, pulls out pay, skills and location, and gives the post a scam score from 0 to 1. Only hiring posts get listed, and every job links back to the original Reddit post, which is where you apply.

## The numbers

- 4,911 posts read from 20 subreddits
- 2,086 of them (42%) were hiring
- 62% of the hiring posts state a pay amount
- 246 hiring posts (12%) got a scam warning, and 57 of those were hidden as likely scams

So even after the obvious [For Hire] tags are gone, fewer than half of the remaining posts are jobs. The rest is mostly people selling their own services or asking questions, with spam mixed in.

The scam scoring was less dramatic than I expected. Most of what the model flagged looked more like exploitation than fraud: unpaid sample work before any go-ahead, or payment only after every deliverable is approved, often with WhatsApp as the only way to get in touch. By far the most common red flag was a post that's vague about the work (126 posts), well ahead of low pay (31) and free sample work (26). There's a stats page on the site that breaks this down by subreddit and red flag, along with post type, and you can download the whole thing as a CSV.

## What went wrong: SEO

My Search Console numbers, comparing 11-08 to 12-05 against the four weeks before:

- Impressions: 1,552 down to 26
- Clicks: 9 down to 0

The October peak wasn't real demand either. Most of those queries were resume-scraper strings like `web3 "<role>" "@gmail.com"`, so the real baseline was always tiny.

I ran a full audit on 7 December. The site scored 75/100 on technical and on-page checks (up from 51 in October), and Google still hasn't indexed a single one of the 21 URLs I inspected. It does crawl them. Search Console says "Crawled - currently not indexed" for the homepage, the guides, the archive, the role pages and the stats page.

I think two things are going on.

1. No links. I could confirm only two independent dofollow referring domains. Everything else was my own site, nofollow, or missing the link.
2. Most of the site was thin pages. 494 of my 524 sitemap URLs (94%) were job pages, and each one was a short LLM paraphrase plus a truncated copy of a Reddit post, with a grid of fields that mostly said "Not stated". The pages with original data, like the two guides, were sitting in a sitemap full of filler.

I'd spent weeks on redirects, caching, structured data and Core Web Vitals. All of it was fine and none of it mattered, because Google had no reason to think the site was worth indexing.

## What I changed today

I made only job pages with real substance indexable. A job now has to state its pay or budget, have a real amount of detail, carry a clean scam score and not be marked filled. Everything else is `noindex` and out of the sitemap, though it's still on the site for people browsing. Pages that pass stay indexable for 30 days.

I also made the stats page citable, with a CSV, so someone other than me can link to it and quote it: [onlyhiring.hassandev.me/stats](https://onlyhiring.hassandev.me/stats)

Here's how I'll judge it. If the hub pages are still "Crawled - currently not indexed" six weeks from now, the job pages weren't the problem and it's an authority issue. In that case the remaining work is earning links, and I can stop touching the code.

## Lessons

1. A clean technical audit tells you nothing about whether Google wants the site. I mixed those two up for a month.
2. Programmatic pages hurt you if each one is mostly boilerplate. Having 500 pages felt like progress, but they were dragging down the 10 good ones.
3. Your first traffic spike may be bots, so look at the queries before you celebrate.
4. The data turned out to be worth more than the board. The stats page took me less time than any other page, and it's the only one I'd expect anyone to link to.
5. The model gets things wrong sometimes. The site says so, and every job links to its source.

I'll post an update once I have six weeks of data on the change.

If you've been through a "crawled, not indexed" slump on a programmatic site, what actually got you out of it? I'm curious whether it was pruning pages or getting links, or if it just fixed itself with time.
