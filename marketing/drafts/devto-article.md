---
title: "Only 43% of posts on Reddit's job subreddits are hiring. I filter out the rest with an LLM"
tags: showdev, ai, python, webdev
---

If you've ever looked for freelance work on r/forhire or r/hiring, you know the problem. Most posts aren't jobs. It's people advertising themselves, questions, spam, and "paid in exposure" collaborations.

I wanted to know how bad it really was, so I built [Only Hiring](https://onlyhiring.hassandev.me). It reads 20 of Reddit's job subreddits twice a day, keeps only the real hiring posts, and checks each one for scam signs. Since October it's read 5,329 posts. Only 2,276 of them (43%) were someone hiring.

So how does it work? And what surprised me? Let's go through it.

### Step 1: skip the obvious non-jobs for free

Every post I send to a language model costs a call, and most posts aren't jobs. So two cheap filters run first.

- **Flairs and titles.** Posts tagged [For Hire] or [Offer] get skipped before they're even opened. On a few subreddits, some flairs (like PORTFOLIO on r/gameDevClassifieds) have never held a real job, so I skip those too, unless the title sounds like hiring.
- **A tiny classifier.** At the start of each run, I train a logistic regression on every post the model has already graded. Any new post it rates under 5% likely to be a job gets set aside. On the first 1,127 graded posts, it skipped about 40% of the non-jobs. And zero real jobs.

Losing a real job is worse than spending a call, so I keep the threshold cautious on purpose. 5% of the posts the classifier would skip get graded anyway as a spot check, and the run warns me loudly if one of them turns out to be a job.

About a quarter of all posts never reach the model at all.

### Step 2: grade the rest, three at a time

The remaining posts go to an LLM with a strict JSON schema. For each post, it returns:

- Whether it's hiring
- A one-line summary
- The role
- Pay (amount, currency and period)
- Location
- Who can apply, if it's remote
- The skills asked for
- A scam score from 0 to 1

I send three posts per call, and the reply is a JSON array keyed by post ID. Any post the reply leaves out or grades badly gets retried on its own. Why three? Before settling on it, I re-graded 50 posts in batches of five and compared them with single-post grades. They matched, but three felt like the safer middle.

The prompt's format section is generated from the schema itself, so the two can't drift apart.

### Step 3: the scam score

A score of 0.4 or more shows a warning on the job. 0.6 or more hides it. So far, 11% of hiring posts got a warning or were hidden, and Reddit itself later removed 64 of them.

Which red flags came up? This is what surprised me. I expected classic fraud: "send us money for equipment". That showed up only 4 times. The most common flag by far was a post that stays vague about the actual work (132 posts). Then pay that's too low for the work (32) and requests for free samples (27). So most of what's wrong on these subreddits is exploitation. Outright theft is the smaller part.

### Step 4: "remote" doesn't always mean "anywhere"

This is the filter people asked for most, especially outside the US. Of 1,852 jobs on the site, only 77 (4%) are remote and open worldwide. 11% are remote for certain countries only (often stated near the bottom of the post), and over half of those want US residents. Another 24% say remote without saying where.

So the model records the remote scope separately, and the site lets you filter for jobs you can actually apply to from where you live.

### Keeping it honest

- **Deleted posts come off the site.** Every run asks Reddit about the last 14 days of jobs and hides the ones that were deleted or removed.
- **The model can be wrong**, and the site says so. Each job links to the original Reddit post, which is where you apply.
- **The numbers are public.** The [stats page](https://onlyhiring.hassandev.me/stats) has the full breakdown by subreddit and red flag, with a CSV under CC BY 4.0.

### Search it from your AI tools

There's also an MCP server at onlyhiring.hassandev.me/mcp, with no sign-in. It has three tools (search_jobs, get_job and list_subreddits), so you can just ask Claude or another MCP client for "remote Python jobs open worldwide with stated pay" and get real posts back.

### Try it

Only Hiring is free and you don't need an account: [onlyhiring.hassandev.me](https://onlyhiring.hassandev.me). If you look for work on Reddit, tell me which filter I should add next.
