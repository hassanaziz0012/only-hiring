// Made-up sample jobs for the end-to-end tests. setup.ts adds them to fixtures/jobs.json when it stages the
// build, with dates relative to the setup time, so the board, feed, sitemap, MCP and API always have current
// jobs without hand-editing dates. The fixed jobs in fixtures/jobs.json stay as they were (for older tests).

import type { JobRow } from "../src/lib/jobs";

/** The new jobs' IDs and titles, for specs that need to find them without hardcoding. */
export const SAMPLE_JOBS = {
  /** Detailed, safe remote web role: in the feed and sitemap. */
  safeRemote: { id: "samplewebdev", title: "Senior React Developer for a Climate Dashboard" },
  /** Detailed, safe hybrid design role: in the feed and sitemap. */
  safeHybrid: { id: "samplehybrid", title: "Brand Designer for a Coffee Roastery" },
  /** Detailed, safe hybrid web role: matches Role: Web development but not Work mode: Remote. */
  safeWebHybrid: { id: "samplewebhyb", title: "Frontend Developer for a Local Bike Shop" },
  /** Detailed, but a likely scam (score 0.9): kept out of the feed and sitemap only by its score. */
  likelyScam: { id: "samplescam", title: "Remote Data Entry Assistant, Weekly Pay" },
  /** Possible scam (score 0.45), visible with a warning. */
  possibleScam: { id: "samplewarn", title: "Remote Social Media Assistant" },
  /** Marked filled by the poster; in the older posts section and out of the feed/sitemap. */
  filled: { id: "samplefilled", title: "Freelance Illustrator for a Children's Book" },
  /** Posted 20 days ago; in older posts on the board. */
  old: { id: "sampleold", title: "Part-time Data Entry Clerk for a Local Clinic" },
} as const;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * The sample jobs as pipeline rows, posted at offsets before `now` and first synced at `now`.
 * IDs are lowercase letters and digits, at most 12 characters (the MCP server rejects longer ones).
 */
export function sampleJobs(now: Date = new Date()): (JobRow & { first_synced_at: string })[] {
  const synced = now.toISOString();
  const ago = (age: number) => new Date(now.getTime() - age).toISOString();

  const safeRemote = SAMPLE_JOBS.safeRemote;
  const safeHybrid = SAMPLE_JOBS.safeHybrid;
  const safeWebHybrid = SAMPLE_JOBS.safeWebHybrid;
  const likelyScam = SAMPLE_JOBS.likelyScam;
  const possibleScam = SAMPLE_JOBS.possibleScam;
  const filled = SAMPLE_JOBS.filled;
  const old = SAMPLE_JOBS.old;

  return [
    {
      id: safeRemote.id,
      subreddit: "forhire",
      // A distinctive post address, unlike any other sample job's and unlike the subreddit's, so a link to the wrong
      // post can't pass the job page test (job-page.spec.ts).
      reddit_url: "https://www.reddit.com/r/forhire/comments/e2euniquepost/senior_react_developer_climate_dashboard/",
      reddit_title: "[Hiring] Senior React Developer for a climate analytics dashboard",
      author: "greenmetrics",
      flair: "Hiring",
      body_excerpt:
        "We're a small climate analytics startup looking for a senior React developer to build a customer dashboard with charts, filters and account settings. You'll work with our designer and backend engineer, review each other's code and ship weekly. The contract is fully remote and open worldwide, about twenty hours a week with a flexible schedule. Please share two dashboards you've built and your rate.",
      posted_at: ago(2 * HOUR),
      job_title: safeRemote.title,
      summary: "Build a customer-facing React dashboard for a climate analytics startup; fully remote worldwide, about 20 hours a week.",
      role_category: "web_development",
      seniority: "senior",
      employment_type: "contract",
      pay_type: "hourly",
      pay_min: 60,
      pay_max: 80,
      pay_currency: "USD",
      pay_raw: "$60–80/hr",
      work_mode: "remote",
      location: null,
      remote_scope: "worldwide",
      remote_regions: [],
      language_requirements: [{ language: "English", level: "fluent" }],
      test_task: null,
      test_task_details: null,
      skills: ["React", "TypeScript", "Data visualization"],
      apply_method: "reddit_dm",
      scam_score: 0.05,
      red_flags: [],
      first_synced_at: synced,
    },
    {
      id: safeHybrid.id,
      subreddit: "DesignJobs",
      reddit_url: `https://www.reddit.com/r/DesignJobs/comments/${safeHybrid.id}/brand_designer_coffee_roastery/`,
      reddit_title: "[Hiring] Brand designer for a small coffee roastery in London",
      author: "harbourroast",
      flair: "Hiring",
      body_excerpt:
        "We're a small coffee roastery opening a second shop by the harbour and we need a brand designer to refresh our packaging, menu boards, signage and a simple style guide. You'll meet the owners once a week at our studio near the market, with the rest of the work done remotely. This is a fixed project paid in three milestones. Share a portfolio of food or hospitality brands you've designed.",
      posted_at: ago(5 * HOUR),
      job_title: safeHybrid.title,
      summary: "Refresh packaging, menus and signage for a small coffee roastery; hybrid in London, fixed-price project.",
      role_category: "design",
      seniority: "mid",
      employment_type: "freelance_project",
      pay_type: "fixed_project",
      pay_min: 2400,
      pay_max: 3200,
      pay_currency: "USD",
      pay_raw: "$2,400–3,200 per project",
      work_mode: "hybrid",
      location: "London, UK",
      remote_scope: null,
      remote_regions: [],
      language_requirements: [{ language: "English", level: "good" }],
      test_task: null,
      test_task_details: null,
      skills: ["Branding", "Packaging", "Illustrator"],
      apply_method: "reddit_dm",
      scam_score: 0.08,
      red_flags: [],
      first_synced_at: synced,
    },
    {
      id: safeWebHybrid.id,
      subreddit: "forhire",
      reddit_url: `https://www.reddit.com/r/forhire/comments/${safeWebHybrid.id}/frontend_developer_bike_shop/`,
      reddit_title: "[Hiring] Frontend developer for a local bike shop website",
      author: "bikeshopowner",
      flair: "Hiring",
      body_excerpt:
        "Our independent bike shop in Bristol is building a simple new website and needs a frontend developer to turn our designer's pages into a fast, accessible site. The work is mostly remote, but we'd like someone who can come to the shop near the harbour for a planning afternoon once a week to meet the team and see what we do. You'll build the product pages, opening hours and workshop booking form, and hand the code over to our part-time admin. Please share a couple of sites you've built and your hourly rate.",
      posted_at: ago(4 * HOUR),
      job_title: safeWebHybrid.title,
      summary: "Build the product pages, opening hours and booking form for a Bristol bike shop; hybrid, one afternoon a week at the shop.",
      role_category: "web_development",
      seniority: "mid",
      employment_type: "full_time",
      pay_type: "hourly",
      pay_min: 40,
      pay_max: 50,
      pay_currency: "USD",
      pay_raw: "$40–50/hr",
      work_mode: "hybrid",
      location: "Bristol, UK",
      remote_scope: null,
      remote_regions: [],
      language_requirements: [{ language: "English", level: "good" }],
      test_task: null,
      test_task_details: null,
      skills: ["React", "TypeScript", "Accessibility"],
      apply_method: "reddit_dm",
      scam_score: 0.06,
      red_flags: [],
      first_synced_at: synced,
    },
    {
      id: likelyScam.id,
      subreddit: "forhire",
      reddit_url: `https://www.reddit.com/r/forhire/comments/${likelyScam.id}/remote_data_entry_assistant/`,
      reddit_title: "[Hiring] Urgent remote data entry assistant, weekly pay",
      author: "fastcashjobs",
      flair: "Hiring",
      body_excerpt:
        "Urgent hiring for a remote data entry assistant. No experience is needed and you can work from your phone. We pay $35 per hour for entering simple customer details into our online portal, and weekly pay is sent by bank transfer. Before you start, you need to pay a $50 refundable training fee through USDT and message our hiring manager on Telegram to activate your account. Limited slots are available today.",
      posted_at: ago(7 * HOUR),
      job_title: likelyScam.title,
      summary: "Enter customer details from your phone for $35/hr; asks for a refundable training fee via USDT and contact on Telegram.",
      role_category: "virtual_assistant_admin",
      seniority: "entry",
      employment_type: "part_time",
      pay_type: "hourly",
      pay_min: 35,
      pay_max: 35,
      pay_currency: "USD",
      pay_raw: "$35/hr",
      work_mode: "remote",
      location: null,
      remote_scope: "worldwide",
      remote_regions: [],
      language_requirements: [],
      test_task: null,
      test_task_details: null,
      skills: ["Data entry"],
      apply_method: "reddit_dm",
      scam_score: 0.9,
      red_flags: [
        "Asks for an upfront training fee",
        "Payment demanded in USDT",
        "Contact only through Telegram",
        "High pay for no experience",
        "Limited-time pressure",
      ],
      first_synced_at: synced,
    },
    {
      id: possibleScam.id,
      subreddit: "forhire",
      reddit_url: `https://www.reddit.com/r/forhire/comments/${possibleScam.id}/remote_social_media_assistant/`,
      reddit_title: "[Hiring] Remote social media assistant for a new online store",
      author: "shophelper",
      flair: "Hiring",
      body_excerpt:
        "We need someone to post and reply on our social media accounts for a new online store. The job is fully remote, around fifteen hours a week, and pays $20 to $25 per hour. You'll use your own phone and schedule posts each morning. We don't have a company website yet, so please message the manager on Telegram to apply and share your bank details for weekly payments.",
      posted_at: ago(9 * HOUR),
      job_title: possibleScam.title,
      summary: "Post and reply on social media for a new online store, fully remote around 15 hours a week.",
      role_category: "marketing_seo",
      seniority: null,
      employment_type: "freelance_project",
      pay_type: "hourly",
      pay_min: 20,
      pay_max: 25,
      pay_currency: "USD",
      pay_raw: "$20–25/hr",
      work_mode: "remote",
      location: null,
      remote_scope: "worldwide",
      remote_regions: [],
      language_requirements: [{ language: "English", level: null }],
      test_task: null,
      test_task_details: null,
      skills: ["Social media", "Copywriting"],
      apply_method: "reddit_dm",
      scam_score: 0.45,
      red_flags: ["Vague company details", "Asks for bank details before hiring"],
      first_synced_at: synced,
    },
    {
      id: filled.id,
      subreddit: "forhire",
      reddit_url: `https://www.reddit.com/r/forhire/comments/${filled.id}/freelance_illustrator_book_cover/`,
      reddit_title: "[Hiring] Freelance illustrator for a children's book cover (filled)",
      author: "smallpress",
      flair: "Filled",
      body_excerpt:
        "We were looking for an illustrator to draw a cover and six small chapter images for a children's book. The style is warm and hand-drawn, with woodland animals and soft colours. This was a fixed-price project of $850 paid in two milestones, working remotely with weekly check-ins. The role has now been filled, but thank you to everyone who sent a portfolio.",
      posted_at: ago(26 * HOUR),
      job_title: filled.title,
      summary: "Draw a cover and six chapter images for a children's book; fixed-price remote project, now filled.",
      role_category: "art_illustration",
      seniority: null,
      employment_type: "freelance_project",
      pay_type: "fixed_project",
      pay_min: 850,
      pay_max: 850,
      pay_currency: "USD",
      pay_raw: "$850 per project",
      work_mode: "remote",
      location: null,
      remote_scope: "worldwide",
      remote_regions: [],
      language_requirements: [{ language: "English", level: "good" }],
      test_task: null,
      test_task_details: null,
      skills: ["Illustration", "Character design"],
      apply_method: "reddit_dm",
      scam_score: 0.05,
      red_flags: [],
      first_synced_at: synced,
    },
    {
      id: old.id,
      subreddit: "forhire",
      reddit_url: `https://www.reddit.com/r/forhire/comments/${old.id}/part_time_data_entry_clerk/`,
      reddit_title: "[Hiring] Part-time data entry clerk for a local clinic",
      author: "clinicadmin",
      flair: "Hiring",
      body_excerpt:
        "Our small clinic needs a part-time data entry clerk to help scan and file patient records. This is an on-site role in Leeds, around three days a week.",
      posted_at: ago(20 * DAY),
      job_title: old.title,
      summary: "A part-time on-site data entry role at a local clinic in Leeds, posted 20 days ago.",
      role_category: "virtual_assistant_admin",
      seniority: "entry",
      employment_type: "part_time",
      pay_type: null,
      pay_min: null,
      pay_max: null,
      pay_currency: null,
      pay_raw: null,
      work_mode: "onsite",
      location: "Leeds, UK",
      remote_scope: null,
      remote_regions: [],
      language_requirements: [{ language: "English", level: null }],
      test_task: null,
      test_task_details: null,
      skills: ["Data entry", "Administration"],
      apply_method: "reddit_dm",
      scam_score: 0.1,
      red_flags: [],
      first_synced_at: synced,
    },
  ];
}
