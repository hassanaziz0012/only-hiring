# Show HN

**Title** (must stay under HN's 80-character limit. This one is 75):

Show HN: Only Hiring, Reddit job posts with the spam and scams filtered out

**Link:** https://onlyhiring.hassandev.me

**First comment** (posted right after the submission):

I built this because most posts on r/forhire and similar subreddits aren't jobs. I've read 5,329 posts from 20 job subreddits since October, and 43% of them were someone hiring. The rest were people advertising themselves, questions and spam.

A small logistic regression (retrained each run on earlier grades) skips the obvious non-jobs. Then an LLM grades the rest, three at a time, against a JSON schema: pay, skills, who can apply if it's remote, and a scam score. The most common red flag turned out to be vagueness about the work. I expected classic fraud.

It's free with no sign-up, and you apply on the original Reddit post. There's also an MCP server at /mcp, and the stats page has the full breakdown with a CSV. I wrote up the whole pipeline here: [dev.to link once it's posted]. Happy to answer questions about the grading.
