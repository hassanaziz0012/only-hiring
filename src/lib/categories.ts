// Landing pages for the kinds of work with steady volume: /remote, its country pages and a /roles/<slug> page for each kind of work.
// Like the subreddit pages, each has hand-written copy plus live figures from the job list.
// The copy avoids exact figures, which would go stale. Only add a category that gets new posts every
// week; a page that's usually near-empty is a doorway page, not a landing page.

import { formatMoney } from "./format";
import { isExpired, isLikelyScam, isNsfw, scamWarningLabel, type Job } from "./jobs";
import { labelFor, ROLE_LABELS } from "./labels";
import { MIN_PAY_SAMPLE } from "./subreddits";

/** Below this many open jobs a category page is kept out of search. Higher than the subreddit pages' bar,
 * since a thin category page reads as a filtered copy of the homepage. */
export const CATEGORY_INDEX_MIN_JOBS = 10;

export type CategoryProfile = {
  /** "remote", or the role's slug in /roles/<slug>. */
  slug: string;
  path: string;
  /** The page's subject in a sentence, e.g. "remote jobs", "design jobs". */
  noun: string;
  /** Title-cased for headings and the <title>, e.g. "Remote jobs". */
  name: string;
  /** The role_category it covers, or null for /remote. */
  role: string | null;
  /** The board, filtered to this category. */
  boardHref: string;
  /** One or two sentences: the lede on its page and the line in lists. */
  blurb: string;
  /** What these posts look like on Reddit. */
  about: string[];
  /** Advice specific to applying for this kind of work. */
  tips: string[];
  /** Set on the country and region hubs under /remote: remote jobs open worldwide plus the ones that name the place. */
  place?: PlaceProfile;
  /** Questions for a page that isn't a place hub, as people ask them on Reddit. Shown on the page and as FAQPage data. */
  faq?: { q: string; a: string }[];
};

export type PlaceProfile = {
  /** "Pakistan", "Africa": as it reads in a sentence. */
  name: string;
  /** The job's remote_regions values that include this place, matched whole and case-insensitively
   * ("Asia" counts for Pakistan, "East Asia" doesn't). The place's own name also matches inside a longer value,
   * like "Lahore, Pakistan". */
  regions: string[];
  /** Questions people in this place ask, answered plainly. Shown on the page and as FAQPage data. */
  faq: { q: string; a: string }[];
};

const role = (slug: string, key: string, p: Pick<CategoryProfile, "noun" | "name" | "blurb" | "about" | "tips" | "faq">): CategoryProfile => ({
  slug,
  path: `/roles/${slug}`,
  role: key,
  boardHref: `/?role=${key}`,
  ...p,
});

export const REMOTE: CategoryProfile = {
  slug: "remote",
  path: "/remote",
  role: null,
  boardHref: "/?mode=remote",
  noun: "remote jobs",
  name: "Remote jobs",
  blurb:
    "Remote hiring posts from every job subreddit we read, with who can apply: worldwide, or only from certain countries.",
  about: [
    "Remote work is the biggest single kind of job on Reddit's job subreddits, and it comes from everywhere: tech boards like r/RemoteJobs and r/MachineLearningJobs, general boards like r/forhire and r/hiring, small-gig boards like r/DoneDirtCheap, and country boards like r/hiringpakistan, which posts remote roles open to Pakistani applicants.",
    "\"Remote\" rarely means \"from anywhere\". Many posts are open only to people in the US, Canada, the UK or the EU, and only a minority say outright that anyone can apply. Many don't say at all. Our grader reads the post for this and labels each job worldwide, restricted to named countries, or not stated.",
    "The work itself is mixed: software and data jobs, AI training and annotation work, sales and outreach, video editing, design and virtual assistants. When a post names pay, it's most often an hourly rate, then monthly; plenty name no amount at all.",
  ],
  tips: [
    "Check who can apply before anything else. A post open to US residents only is often clear about it in the body, not the title.",
    "If a remote post gives no location rules, ask before you do any work. Some only reveal a country limit once you've done a test.",
    "Pay in a currency you can actually receive. Ask how they pay (bank transfer, PayPal, Wise) before you start, not after the first invoice.",
    "Be wary of remote jobs paying well for very little: chatting, liking posts, or \"reviewing\" products. It's a common scam pattern.",
  ],
  // Phrased the way people ask on r/RemoteJobs and the other job subreddits we read.
  faq: [
    {
      q: "Fully remote jobs: do they actually exist?",
      a: "Yes, and remote is the most common kind of job on Reddit's job subreddits. The catch is location: most remote posts are open only to people in certain countries, usually the US, Canada, the UK or the EU, or don't say who can apply. This page labels every remote job as open worldwide, limited to named countries, or not stated, so you can skip the ones you can't take.",
    },
    {
      q: "Where can I find remote jobs that are open worldwide?",
      a: "On Reddit, mostly on the general boards like r/forhire and r/hiring, the small-gig boards like r/slavelabour and r/DoneDirtCheap, and the developer boards. Few posts say \"anyone, anywhere\" in the title, so you have to read the body. Only Hiring reads every post for this and lists the worldwide ones first, and the country pages add the jobs that name your country.",
    },
    {
      q: "How do you know if a remote job is legit?",
      a: "A real employer tells you what the work is, what it pays and who they are before asking anything of you. Walk away if they ask you to pay for training or equipment, want your ID or bank details before an offer, pay a lot for liking posts or \"reviewing\" products, or will only talk on Telegram or WhatsApp. Every job here is graded for these signs, and likely scams are hidden.",
    },
    {
      q: "What kind of remote jobs can I get with no experience?",
      a: "The entry-level remote work on Reddit is mostly small tasks on r/slavelabour and r/DoneDirtCheap, virtual assistant and data entry roles, chat and email support, and AI training work that pays to write or rate answers. The pay is lower, and these are also the jobs scammers copy most, so be extra careful with anything that pays well for very little.",
    },
  ],
};

export const ROLES: CategoryProfile[] = [
  role("software-engineering", "software_engineering", {
    noun: "software engineering jobs",
    name: "Software engineering jobs",
    blurb:
      "Developer jobs from r/developerjobs, r/softwareengineerjobs, r/PythonJobs and other tech subreddits, with the [For Hire] posts taken out.",
    about: [
      "Most software jobs on Reddit come from a handful of tech subreddits: r/developerjobs and r/softwareengineerjobs above all, then r/PythonJobs, r/devjobs, r/remotejs and r/MachineLearningJobs. Developers offering their services outnumber the hiring posts on most of them, which is why a hiring-only list helps here more than anywhere.",
      "The mix is closer to a real job board than other kinds of work on Reddit. There are full-time salaried roles, many of them senior, alongside contracts, internships and short freelance builds. Python is the most asked-for language by a distance, followed by TypeScript, Node.js, React, Go and Java.",
      "Software posts also carry scam warnings more often than art or design posts do. The usual reasons: a vague brief with no company named, pay that's far above the going rate for the work, or a \"take-home\" that's really the product.",
    ],
    tips: [
      "Look for a company name and a careers page. A real employer usually has one, and a role you can't find anywhere but Reddit deserves a closer look.",
      "A short take-home test is normal. A multi-day build, or one that looks like a feature of their product, should be paid.",
      "Equity-only and revenue-share offers turn up here. Treat them as a side project, not a job, unless you know the founders.",
      "Never run code or install software a recruiter sends you before you've confirmed who they are. Fake interview \"assessments\" are a known way to steal crypto wallets and passwords.",
    ],
    faq: [
      {
        q: "Where can I find software engineering jobs on Reddit?",
        a: "Mostly on r/developerjobs, r/softwareengineerjobs, r/PythonJobs, r/devjobs and r/remotejs. Only Hiring lists the open jobs from those boards in one place, with the developers offering their services taken out.",
      },
      {
        q: "Are software developer jobs on Reddit legit?",
        a: "Many are, and a good share come from real companies and recruiters. Software posts do get more scam warnings than art or design posts: a vague brief, no company named, or pay far above the going rate. Every job here is graded, and likely scams are hidden.",
      },
      {
        q: "Can I find remote software jobs on Reddit?",
        a: "Yes, and many of the software posts here are remote, though a lot of them are limited to people in certain countries. Read who can apply before you reply. The remote page marks each job as open worldwide or limited.",
      },
      {
        q: "What programming languages do Reddit software jobs ask for?",
        a: "Python by a distance, then TypeScript, Node.js, React, Go and Java. The live chips on this page show what the jobs open now ask for.",
      },
    ],
  }),
  role("art-illustration", "art_illustration", {
    noun: "art and illustration jobs",
    name: "Art & illustration jobs",
    blurb:
      "Paid art commissions and game art jobs from r/HungryArtists and r/gameDevClassifieds: character art, pixel art, concept art and 3D.",
    about: [
      "Most of Reddit's paid art work comes from a few subreddits. r/HungryArtists and r/artcommissions are for commissions: someone wants a character drawn, a portrait, a book cover or a set of emotes. r/gameDevClassifieds is for indie game work: pixel art, sprites, Steam capsule art, environments and 3D models.",
      "Nearly every post is a fixed-price freelance project. On r/HungryArtists almost every post names a budget; on r/gameDevClassifieds few do, so expect to quote. Stated budgets are mostly small, from tens of dollars to a few hundred, so read the scope against the price before you reply. Character illustration, character design, pixel art and concept art are the most requested.",
      "Scam warnings are rare on these posts. The risks here are underpricing and spec work more than outright scams: \"art tests\" that are really the commission, and contests where only the winner gets paid.",
    ],
    tips: [
      "Follow the post's instructions on how to reply (many on r/HungryArtists want a comment, not a DM), and include two or three pieces in the style they asked for. A matching sample stands out.",
      "Take a deposit before you start, especially from a new account. Half up front is common for commissions.",
      "Agree on revisions and usage rights in writing: how many rounds, and whether it's for personal use or a commercial game.",
      "A paid test piece is fine. An unpaid \"test\" that's the exact asset they need is free work.",
    ],
    faq: [
      {
        q: "Where can I find paid art commissions on Reddit?",
        a: "Mostly r/HungryArtists, where people post commissions for characters, portraits and book covers, and r/gameDevClassifieds, for indie game art. Only Hiring lists the open jobs from those boards, with artists advertising their own commissions taken out.",
      },
      {
        q: "How much do art commissions on Reddit pay?",
        a: "Most are small fixed-price freelance projects, with stated budgets from tens of dollars to a few hundred. Read the scope against the price before you reply. The live figures on this page show what posts state now.",
      },
      {
        q: "Are art commission jobs on Reddit legit?",
        a: "Most are, and scam warnings are rare here. The real risks are underpricing and spec work: an \"art test\" that is the actual commission, or a contest where only the winner is paid. Take a deposit when you can.",
      },
      {
        q: "Are there game art jobs on Reddit?",
        a: "Yes. r/gameDevClassifieds posts pixel art, sprites, concept art, environments and 3D models for indie games. Many give no budget, so expect to quote, and some offer a revenue share, which is a gamble.",
      },
    ],
  }),
  role("design", "design", {
    noun: "design jobs",
    name: "Design jobs",
    blurb:
      "Freelance graphic, logo, brand and UI design jobs from r/DesignJobs and other subreddits, with the portfolio posts and [For Hire] ads taken out.",
    about: [
      "Most design jobs on Reddit come from r/DesignJobs, with more from r/hiringpakistan and small-gig boards like r/DoneDirtCheap and r/slavelabour. Designers advertising themselves post on the same boards, tagged [For Hire]; we skip those.",
      "The work is mostly short freelance projects at a fixed price, and most posts name a budget: logos and brand identities, social media graphics, packaging, brochures and print layouts, plus some UI work in Figma. A few posts are part-time or full-time roles, often for a small agency or an online shop.",
      "Pay is the thing to watch. Scam warnings are rare in design, but low budgets aren't: a full brand identity or a brochure for the price of a single graphic. Contests where only the winning design gets paid also turn up.",
    ],
    tips: [
      "Ask what's included before quoting: how many concepts, how many revisions, and which files they need (vector logo, print-ready PDF, Figma file).",
      "Skip contests and \"send us a free sample\" posts. Show existing work instead.",
      "For ongoing social media or brand work, agree a monthly rate and a number of pieces, so the scope can't quietly grow.",
    ],
    faq: [
      {
        q: "Where can I find freelance graphic design jobs on Reddit?",
        a: "Mostly r/DesignJobs, with more from r/hiringpakistan, r/DoneDirtCheap and r/slavelabour. Only Hiring lists the open design jobs from those boards in one place, with designers advertising themselves taken out.",
      },
      {
        q: "Are there logo design jobs on Reddit?",
        a: "Yes. Logos and brand identities are among the most common design posts, along with social media graphics, packaging and print layouts. Most are fixed-price freelance projects and most name a budget.",
      },
      {
        q: "How do I avoid free work in design jobs on Reddit?",
        a: "Skip contests where only the winning design is paid, and \"send us a free sample\" posts. Show existing work instead, and agree on concepts, revisions and files before you quote.",
      },
      {
        q: "Are design jobs on Reddit legit?",
        a: "Most are, and scam warnings are rare in design. The problem is more often low budgets: a whole brand identity or brochure for the price of one graphic.",
      },
    ],
  }),
  role("sales", "sales_business_development", {
    noun: "sales jobs",
    name: "Sales jobs",
    blurb:
      "Cold calling, appointment setting, lead generation and business development jobs from r/hiringpakistan, r/hiring, r/RemoteJobs and r/forhire.",
    about: [
      "Sales is one of the biggest kinds of work on Reddit's job subreddits, and about half of it comes from one board, r/hiringpakistan, with the rest spread across r/hiring, r/RemoteJobs, r/forhire and r/DoneDirtCheap. The work is mostly the front of the funnel: cold calling, appointment setting, lead generation and B2B outreach, with fewer closer and account manager roles.",
      "Commission-only is the most common pay type when a post states one at all, ahead of a monthly salary and an hourly rate. A fair number of posts say nothing about pay at all. Many roles are remote, but plenty ask for an office in Pakistan or another country, and more of them are full-time or part-time than in most freelance kinds of work. Entry-level roles are common.",
      "This is one of the categories where we hide the most likely scams. The usual signs are no employer named, an Outlook or Gmail address for recruiting, a pay claim that doesn't fit the workload, and a commission with no rate or target.",
    ],
    tips: [
      "Ask what the commission is a percentage of, when it's paid, and who owns the leads. \"Unlimited earning potential\" with no rate isn't an offer.",
      "A base salary, even a small one, tells you the employer expects to pay you whether or not you close. Commission-only is a bet on their product and their lead quality.",
      "Ask for the company name, its website and the product before any call or trial. Then check that the person you're talking to works there.",
      "Be careful with \"equity partner\" and \"co-founder\" titles on a sales post. Equity in a company with no revenue isn't pay.",
    ],
    faq: [
      {
        q: "Where can I find sales jobs on Reddit?",
        a: "The biggest source is r/hiringpakistan, followed by r/hiring, r/RemoteJobs, r/forhire and r/DoneDirtCheap. Most sales posts there are cold calling, appointment setting or lead generation. Only Hiring reads those posts, drops the people advertising themselves, and lists the open sales jobs here with pay and a scam check.",
      },
      {
        q: "Are commission-only sales jobs on Reddit legit?",
        a: "Some are, but commission-only is also where the scams are. It's the most common way sales posts here state pay, and it means you could work for free. A real one names the company, the product, the commission rate and when you get paid. Skip it if the post gives none of these.",
      },
      {
        q: "Can I get a remote cold calling job with no experience?",
        a: "Yes. Cold calling and appointment setting are the most requested sales skills here, and many of those posts are labelled entry level. The catch is location and pay: many ask for English and name a country, and many pay by commission only or a low monthly rate.",
      },
      {
        q: "How do I spot a fake sales job on Reddit?",
        a: "No employer named is the most common warning in these posts. Other signs are a free email address for recruiting, high pay for a very high number of daily calls, no commission rate or targets, and asking you to move to WhatsApp or Telegram. Every job here is graded for these, and likely scams are hidden.",
      },
    ],
  }),
  role("video-editing-animation", "video_animation", {
    noun: "video editing and animation jobs",
    name: "Video editing & animation jobs",
    blurb:
      "Video editing, motion graphics and animation jobs from r/DoneDirtCheap, r/forhire, r/slavelabour and r/gameDevClassifieds: short-form edits, YouTube and 2D animation.",
    about: [
      "Video work comes from a wider spread of subreddits than most kinds of work. r/hiringpakistan and r/HireAnEditor are the largest sources, then r/gameDevClassifieds, r/DoneDirtCheap, r/forhire and r/slavelabour. The game board brings animators, trailer editors and Roblox work; the small-gig boards bring editors wanted for TikTok, Reels and YouTube.",
      "Most posts are freelance projects, and these are the posts most likely to price work per video or per clip, rather than per hour or per month. Video editing is the most requested skill by a wide margin, then TikTok and Reels formats, motion graphics, 2D animation, CapCut and After Effects. A few posts are for on-camera hosts and presenters rather than editors.",
      "The common problems are budgets, not scams: a per-video price that doesn't match the length or the number of videos, a request for dozens of videos for a small total, and a request to join a Discord to apply.",
    ],
    tips: [
      "Work out the per-minute or per-video rate before replying. A post for many videos at a low price per clip is a volume job, and the hours add up.",
      "Ask for the raw footage size, the length of the finished video and how many revision rounds are included.",
      "Send one edit in their format: a vertical clip for Reels or TikTok, a longer cut for YouTube. It beats a general showreel.",
      "A paid test is common and fine. An unpaid test on their real footage is free work, so ask whether it's paid first.",
    ],
    faq: [
      {
        q: "Where can I find video editing jobs on Reddit?",
        a: "Mostly on r/hiringpakistan, r/DoneDirtCheap, r/forhire, r/slavelabour and r/gameDevClassifieds. Only Hiring lists the open video editing and animation jobs from these boards in one place, with the people offering their own editing services taken out.",
      },
      {
        q: "How much do video editing jobs on Reddit pay?",
        a: "Most of them pay per video or per clip, not per hour, and most are freelance projects. The amounts vary widely with the length and the number of videos, and many posts are small. The live figures on this page show the middle of the pay people actually state.",
      },
      {
        q: "Can I get video editing jobs on Reddit as a beginner?",
        a: "Yes. Many posts are short-form editing for TikTok, Reels and YouTube, which are easier to start with, and some on r/DoneDirtCheap and r/slavelabour are made for small first jobs. Expect low budgets, and get a deposit or a milestone payment.",
      },
      {
        q: "Are video editing jobs on Reddit legit?",
        a: "Most are real freelance requests, and few are flagged as scams. The warnings that do show up are sending applicants to Discord, not naming the employer, and very low pay for a lot of work. Check the price against the amount of editing before you say yes.",
      },
    ],
  }),
  role("marketing-seo", "marketing_seo", {
    noun: "marketing and SEO jobs",
    name: "Marketing & SEO jobs",
    blurb:
      "Social media, content, paid ads and SEO jobs from r/hiringpakistan, r/forhire, r/DoneDirtCheap and r/hiring.",
    about: [
      "Marketing posts come mostly from r/hiringpakistan, then r/forhire, r/DoneDirtCheap, r/hiring and r/gameDevClassifieds, where indie game studios look for people to promote a release. Despite the SEO in the name, most of the work is social media: managing Instagram, TikTok and Facebook accounts, creating content, running Meta ads and making UGC-style videos.",
      "It's more of a job-board mix than most freelance categories. Monthly pay is the most common way posts state it, and a good share are part-time or full-time as well as one-off projects. Most roles are remote, and many are open only to certain countries. SEO itself appears, but less often than social media.",
      "Be wary of vague briefs. One common warning here is a post with no product, brand or campaign named. Others are pay that's very low for ongoing content, and pay by lead with no rate stated.",
    ],
    tips: [
      "Ask which accounts, products and metrics you'd be responsible for. \"Grow our page\" with no numbers or access isn't a job description.",
      "For ads work, find out whose ad account and budget you'd use. Never pay for ads out of your own pocket, and be careful about sharing a payment method.",
      "Agree on a number of posts and videos a month, so that a flat monthly rate can't grow into full-time work.",
      "Check that the brand exists: a real website, a real social account with a real history, and someone who can say who runs it.",
    ],
    faq: [
      {
        q: "Where can I find social media manager jobs on Reddit?",
        a: "Mostly r/hiringpakistan, r/forhire, r/DoneDirtCheap and r/hiring. Social media management is the most common kind of marketing job in these posts. Only Hiring lists the open ones here, with the freelancers advertising themselves left out.",
      },
      {
        q: "Are there SEO jobs on Reddit?",
        a: "Yes, but fewer than you might think. Most marketing posts on Reddit are for social media, content creation and paid ads on Meta, and SEO shows up less often. When it does, it's usually part of a wider role such as content or growth. Filter the board by the SEO skill to find them.",
      },
      {
        q: "How much do marketing jobs on Reddit pay?",
        a: "When the post states pay, it's most often a monthly rate, with some per-unit and hourly rates. Many posts name no amount at all, and the stated ones for ongoing content can be low. The live figures on this page show what people state now.",
      },
      {
        q: "Are marketing jobs on Reddit legit?",
        a: "Many are, but this category gets more warnings than design or writing. The usual problems are no named brand or campaign, no stated deliverables, and pay that's very low for ongoing work. Every post is graded, and likely scams are hidden from the list.",
      },
    ],
  }),
  role("data-ai", "data_ml_ai", {
    noun: "data and AI jobs",
    name: "Data & AI jobs",
    blurb:
      "Machine learning, AI engineering, data science and AI training jobs from r/MachineLearningJobs and other tech subreddits.",
    about: [
      "This is the most concentrated category on the site: r/MachineLearningJobs supplies more than half of it, and the rest comes from r/softwareengineerjobs, r/developerjobs, r/devjobs, r/hiringpakistan and r/RemoteJobs. The jobs are mostly ML and AI engineers, data scientists and data engineers, plus a steady stream of AI training and annotation contracts.",
      "It has a lot of senior roles. Hourly rates are the most common way pay is stated, then yearly salaries. Contract and full-time are about equally common, and a good share of posts are remote, with a mix of worldwide and country-limited ones. Python leads the skills by a long way, then machine learning, PyTorch, SQL, RAG and TensorFlow.",
      "Applications here more often go through an external link (a careers page or an application form) than through a Reddit message. The warnings that appear are about employers who don't identify themselves, resume forms on sites you can't verify, and pay that's very low for a full day of work.",
    ],
    tips: [
      "For AI training and annotation contracts, ask who the end client is, how many hours a week you'll get, and how and when you're paid. Hours often change from week to week.",
      "A take-home on real company data is a red flag. Ask for a synthetic or public dataset, or a paid trial.",
      "Open the application link and check whose site it is. A resume form on a free host or a shortened link isn't a company's career page.",
      "Look at the listed tools before replying. Roles that need PyTorch or production ML are different from analyst roles that need SQL and a dashboard tool.",
    ],
    faq: [
      {
        q: "Where can I find machine learning jobs on Reddit?",
        a: "The main source is r/MachineLearningJobs, with more from r/softwareengineerjobs, r/developerjobs and r/devjobs. Only Hiring lists the open data science, ML and AI engineering jobs from those boards in one place, with the posts from people looking for work taken out.",
      },
      {
        q: "Can I find remote AI training jobs on Reddit?",
        a: "Yes. A regular stream of AI training, annotation and model evaluation contracts appears here, many of them remote and paid by the hour. Ask who the client is, how many hours there are and when you're paid. Many of these jobs are also copied by scammers, so check each one.",
      },
      {
        q: "What skills do data and AI jobs on Reddit ask for?",
        a: "Python, by a long way. After that come machine learning, PyTorch, SQL, RAG, TensorFlow and LLMs. The live chips on this page show the skills asked for in the jobs that are open now.",
      },
      {
        q: "Are data and AI jobs on Reddit legit?",
        a: "Most are posted by real companies and recruiters. Warnings that do appear are an employer who isn't named, an application form on a site you can't verify, and very low pay for full days of work.",
      },
    ],
  }),
  role("writing", "writing_content", {
    noun: "writing jobs",
    name: "Writing jobs",
    blurb:
      "Scriptwriting, content writing, copywriting and research writing jobs from r/HireaWriter, r/forhire and other subreddits, with the freelance writers' ads taken out.",
    about: [
      "Writing jobs are spread over more subreddits than the volume suggests. r/HireaWriter is the biggest source, then r/forhire and r/hiringpakistan, with a few on r/hiring, r/DoneDirtCheap and r/slavelabour. Writers advertising themselves post on the same boards, and we skip those.",
      "It's mostly freelance work, paid per piece: a price per script, per article or per word, with fixed project prices after that. Few posts offer a salary. Scriptwriting for YouTube and short-form video is the most requested skill, ahead of creative writing, storytelling, research and fact-checking. Academic writing posts turn up too, and you should read those carefully.",
      "Writing posts get fewer scam warnings than sales or marketing posts. The usual problems are tests: a sample assignment that's the real work, or one with no word on whether it's paid. A few ask for payment only through PayPal, Venmo or Cash App.",
    ],
    tips: [
      "Ask whether the test is paid before you write it. A short paid sample is normal; an unpaid sample that's the actual job isn't.",
      "Agree on a length, a number of revisions and who owns the finished piece. Ghostwriting often means you can't use it in a portfolio.",
      "Convert a per-word or per-script price into an hourly figure, including research time. Scripts with sources can take far longer than they look.",
      "Think twice about academic writing for students. It's against most schools' rules, and the person who pays can report you.",
    ],
    faq: [
      {
        q: "Where can I find freelance writing jobs on Reddit?",
        a: "The best place is r/HireaWriter, followed by r/forhire and r/hiringpakistan. Only Hiring lists the open writing jobs from these boards in one place, with the writers advertising themselves taken out.",
      },
      {
        q: "Are there scriptwriting jobs on Reddit?",
        a: "Yes, and scriptwriting is the most requested skill in writing posts here, mostly for YouTube channels and short-form video. They are usually paid per script, and many ask for a sample first. Ask if that sample is paid.",
      },
      {
        q: "How much do writing jobs on Reddit pay?",
        a: "Most are priced per piece, such as per script, per article or per word, with fixed project prices next. Salaries are rare. The figures vary a lot, so the live numbers on this page show what posts state now.",
      },
      {
        q: "Are writing jobs on Reddit legit?",
        a: "Most are, and scam warnings are less common in writing than in sales or marketing. Watch for unpaid tests that are the actual job, payment only through PayPal, Venmo or Cash App with no contract, and pay ranges so wide they don't mean anything.",
      },
    ],
  }),
  role("virtual-assistant", "virtual_assistant_admin", {
    noun: "virtual assistant jobs",
    name: "Virtual assistant jobs",
    blurb:
      "Virtual assistant, data entry, admin and research assistant jobs from r/hiringpakistan, r/DoneDirtCheap, r/slavelabour and r/forhire.",
    about: [
      "Virtual assistant work is a catch-all: the posts include personal assistants and secretaries, data entry, research assistants, social media helpers and CRM or spreadsheet admin. r/hiringpakistan is the biggest source, with r/DoneDirtCheap, r/slavelabour, r/forhire and r/hiring after it.",
      "This is one of the categories with the most part-time roles, and its pay types are the most mixed. Monthly pay is the most common, then hourly, then weekly, with some priced per task. Most roles are remote, but a few ask for an office, and when a post limits who can apply it's usually to a country. Many are entry level, and the skills asked for are simple: data entry, Google Sheets, Excel, Canva, email and calendar management.",
      "It's also one of the categories most copied by scammers, and more posts here get a warning than in design or writing. The signs are a vague list of tasks, pay that's high for simple admin, and employers who don't say who they are.",
    ],
    tips: [
      "Ask exactly what the first week of work would be and which tools you'd use. A real job can describe the tasks; a scam tends to stay vague.",
      "Don't buy software, equipment or a \"training course\" to start, and don't deposit or forward money for anyone. Employers don't ask assistants to do that.",
      "Be careful with any post that asks for your ID, a photo or bank details before an offer, or one that includes a looks-based requirement.",
      "Agree on weekly hours and how you report them. Part-time posts often grow into full-time work for a part-time rate.",
    ],
    faq: [
      {
        q: "Are virtual assistant jobs on Reddit legit?",
        a: "Many are, but this is one of the categories where scams are most common, so check each one. Real posts say what the tasks are and what they pay. Warning signs are very high pay for simple data entry, vague duties, an employer who isn't named, and a request for money or ID first. Every job here is graded and likely scams are hidden.",
      },
      {
        q: "Where can I find virtual assistant jobs on Reddit?",
        a: "Mostly on r/hiringpakistan, r/DoneDirtCheap, r/slavelabour, r/forhire and r/hiring. Only Hiring lists the open ones from all of them in one place, with the people offering their own VA services left out.",
      },
      {
        q: "Can I get a virtual assistant job with no experience?",
        a: "Yes. Many virtual assistant posts here are marked entry level and ask only for skills like data entry, Google Sheets, email and good English. The pay is lower, and these are the posts scammers copy most.",
      },
      {
        q: "How much do virtual assistants get paid on Reddit?",
        a: "When a post names pay, it's most often a monthly rate, then an hourly one, and a few pay weekly or by the task. Plenty name no amount. The live figures on this page show what people state right now.",
      },
    ],
  }),
  role("game-development", "game_development", {
    noun: "game development jobs",
    name: "Game development jobs",
    blurb:
      "Indie game jobs from r/gameDevClassifieds: Unity and Unreal developers, 3D artists, riggers and animators, many paid by revenue share.",
    about: [
      "Nearly all game development work on Reddit comes from one subreddit, r/gameDevClassifieds, with a handful from r/DoneDirtCheap and the developer boards. The posters are indie teams and solo developers. The most wanted skills are Unity, 3D modeling and Blender, then rigging, C#, texturing and Unreal Engine.",
      "Most posts are freelance projects or contracts, not salaried jobs. More than other categories, they don't say how you'd be paid, and a good number of the ones that do offer a revenue share instead of a fixed price. Few say where the work is done, and few limit who can apply to a country. Seniority is rarely stated; when it is, it's for senior and lead roles.",
      "This category has a fair number of scam warnings, and they're usually not scams as such. They're about unproven projects: a first game with no store page, a revenue share that depends on sales that may never come, a team with no track record, and a limited budget.",
    ],
    tips: [
      "Treat revenue share as a gamble. Ask for the split in writing, the sales forecast, who owns the code and assets, and whether you get a payout if the game never ships.",
      "Look for a Steam page, a prototype or a past release. A team that has shipped something is a different bet from an idea.",
      "Charge for custom test work. A short paid task is fine; building a feature of their game for free is not.",
      "Put the scope, the milestones and the payment dates in a contract, even a one-page one. Open-ended projects drift.",
    ],
    faq: [
      {
        q: "Where can I find game development jobs on Reddit?",
        a: "Almost all of them are on r/gameDevClassifieds, which is the main board for indie game work. Only Hiring lists the open jobs from there in one place, with the people looking for work or a team left out.",
      },
      {
        q: "Are revenue share game dev jobs on Reddit worth it?",
        a: "Usually not as your only income. Revenue share is a common offer in these posts, and it pays nothing if the game doesn't sell. Take it only if you believe in the project, you have a written split, and you could afford to lose the time.",
      },
      {
        q: "What skills do game dev jobs on Reddit ask for?",
        a: "Unity and 3D modeling lead, then Blender, rigging, C#, texturing and Unreal Engine. Most of the jobs here are for artists and animators as well as programmers. The live chips on this page show what the open jobs ask for.",
      },
      {
        q: "Are game dev jobs on Reddit legit?",
        a: "Most are real indie projects. The warnings tend to be about unproven teams: no store page, no track record, limited budget, or pay that depends on sales. Check what the team has shipped, and don't work for free.",
      },
    ],
  }),
  role("web-development", "web_development", {
    noun: "web development jobs",
    name: "Web development jobs",
    blurb:
      "Frontend, backend, full-stack, WordPress and Shopify jobs from r/developerjobs, r/devjobs and r/softwareengineerjobs.",
    about: [
      "Web development jobs come mostly from the tech subreddits: r/developerjobs is the biggest source, then r/devjobs and r/softwareengineerjobs, with a few on r/hiringpakistan, r/remotejs and r/forhire. It overlaps with software engineering: a full-stack job may be filed under either, so check both pages.",
      "The posts look closer to a job board than other freelance work. A fair number are full-time with a yearly salary, alongside contracts, freelance projects and a few internships, and seniority is spread from entry to senior. The skills are JavaScript, React, TypeScript, Node.js, Git and PostgreSQL, with Python, Next.js, HTML and WordPress also asked for.",
      "Scam warnings are less common than in software engineering as a whole. When they appear, they're usually about an employer with no company details, an application on a free hosting subdomain, an unpaid trial month, or unclear IP ownership.",
    ],
    tips: [
      "Check who owns the code and designs when you're a freelancer. Shared copyright terms, or terms that give them your tools, should be sorted out in writing first.",
      "An unpaid first month or a trial on the live product isn't an evaluation, it's a job without pay.",
      "Check that the application site belongs to the company. A free hosting subdomain isn't one.",
      "For WordPress and Shopify jobs, ask who owns the hosting and admin access, and make sure you aren't left with the blame for a site you can't control.",
    ],
    faq: [
      {
        q: "Where can I find web developer jobs on Reddit?",
        a: "Mostly on r/developerjobs, r/devjobs and r/softwareengineerjobs, with some on r/hiringpakistan and r/forhire. Only Hiring lists the open web development jobs from all of them in one place, with developers advertising themselves taken out.",
      },
      {
        q: "Are there remote web developer jobs on Reddit?",
        a: "Yes, a good share of the web jobs here are remote. Many are open only to certain countries, so read who can apply. The remote page marks each job as open worldwide or limited to named countries.",
      },
      {
        q: "What skills do web development jobs on Reddit ask for?",
        a: "JavaScript and React lead, then TypeScript, Node.js, Git and PostgreSQL. Python, Next.js, HTML and WordPress also come up. The live chips on this page show the skills in the jobs that are open now.",
      },
      {
        q: "Are web development jobs on Reddit legit?",
        a: "Most are from real companies and small businesses, and fewer get a scam warning than in some other categories. The red flags are no company details, an application on a free hosting subdomain, an unpaid trial period and unclear IP ownership.",
      },
    ],
  }),
  role("devops-it", "devops_it", {
    noun: "DevOps and IT jobs",
    name: "DevOps & IT jobs",
    blurb:
      "DevOps, cloud, security and IT support jobs from r/forhire, r/softwareengineerjobs, r/RemoteJobs and other subreddits.",
    about: [
      "DevOps and IT is a small category with an unusual mix. r/forhire and r/softwareengineerjobs are the biggest sources, then r/hiringpakistan and r/RemoteJobs. The posts range from DevOps and platform engineers and cloud infrastructure to security engineers and help desk and IT support roles.",
      "It's the most senior category here and the one with the least remote work: the posts are split about evenly between remote, hybrid and on-site, so more of them name a city than in most categories. Yearly salaries and hourly rates are the most common pay types, and contracts and full-time roles outnumber freelance projects. Python, Docker, AWS, Linux and Terraform lead the skills, with Azure, GCP and Kubernetes after them.",
      "In this data, this is the category with the fewest scam warnings. The few flags are about low budgets for a big migration job and a referral link to a job aggregator. Even so, check who the employer is.",
    ],
    tips: [
      "Read the location carefully. Many of these jobs are hybrid or on-site, and a remote post may still limit you to a country or a time zone.",
      "For a one-off job like a migration, agree on a clear scope, a rollback plan and who holds the admin credentials. Never share your own root credentials.",
      "Ask whether on-call is part of the job, and whether it's paid.",
      "A very low budget for a big infrastructure or security job usually means the scope isn't understood. Ask them to explain before you quote.",
    ],
    faq: [
      {
        q: "Where can I find DevOps jobs on Reddit?",
        a: "The main sources are r/forhire, r/softwareengineerjobs, r/hiringpakistan and r/RemoteJobs. Only Hiring lists the open DevOps, cloud, security and IT support jobs from them in one place, with the people offering services left out.",
      },
      {
        q: "Are there remote DevOps and IT jobs on Reddit?",
        a: "Yes, but fewer than in most categories. The posts here split about evenly between remote, hybrid and on-site, and a remote post can still limit who can apply. Check the location line before you reply.",
      },
      {
        q: "What skills do DevOps jobs on Reddit ask for?",
        a: "Python, Docker, AWS and Linux lead, then Terraform, Azure, GCP and Kubernetes, with CI/CD often listed. The live chips on this page show what the open jobs ask for.",
      },
      {
        q: "Are IT and DevOps jobs on Reddit legit?",
        a: "In this data, this category has the fewest scam warnings. Even so, a post with no named employer, or one that sends you to a job aggregator through a referral link, deserves a closer look before you share any details.",
      },
    ],
  }),
  role("customer-support", "customer_support", {
    noun: "customer support jobs",
    name: "Customer support jobs",
    blurb:
      "Customer service, chat and voice support, and help desk jobs from r/hiring, r/hiringpakistan and r/RemoteJobs.",
    about: [
      "Customer support is a small category, and the least freelance of them all. r/hiring is the biggest source, then r/hiringpakistan and r/RemoteJobs, with a few from r/forhire and r/devjobs. The posts are for support specialists and representatives, chat and voice agents, call centre staff and technical support.",
      "Most are salaried jobs, usually full-time, with monthly pay the most common and yearly or hourly next. Almost none are one-off projects. A good share are on-site, usually in a named city, so it's closer to a local job board than the rest of the site. Many are also open only to people in a particular country, and language is often part of the job: English is asked for most, and others such as Urdu, Korean or Indonesian turn up.",
      "This category has a fair number of scam warnings, mostly about contact details: posts with no employer named, no company website, no work email, or an application through WhatsApp only.",
    ],
    tips: [
      "Check the shift and the time zone. Support often means nights or weekends, and some remote posts need you to match another country's hours.",
      "Look for a company name, a website and a work email. A job that only gives a WhatsApp number or a personal address isn't a safe one to apply for.",
      "Ask whether you'd be an employee or a contractor, and who provides the equipment. Don't pay for a headset or a training course.",
      "If you speak a second language, say so first. Language-specific roles are often easier to get than general English support ones.",
    ],
    faq: [
      {
        q: "Where can I find customer service jobs on Reddit?",
        a: "Mostly on r/hiring, r/hiringpakistan and r/RemoteJobs. Only Hiring lists the open ones in one place, with the posts from people advertising themselves taken out.",
      },
      {
        q: "Are there remote customer support jobs on Reddit?",
        a: "Yes, but plenty of the support jobs here are on-site, so read the work mode. The remote ones are often limited to certain countries, and many ask for set shifts. This page marks which jobs are remote.",
      },
      {
        q: "Are customer support jobs on Reddit legit?",
        a: "Many are, but this category gets a fair number of warnings. The usual signs are no employer named, no company website or work email, and applying through WhatsApp only. Every job here is graded, and likely scams are hidden.",
      },
      {
        q: "Do customer support jobs on Reddit need other languages?",
        a: "English is asked for most, but other languages show up too, including Urdu, Korean and Indonesian. A second language can make you a stronger candidate. The live figures on this page show what the open jobs ask for.",
      },
    ],
  }),
  role("audio-voice", "audio_music_voice", {
    noun: "audio, music and voice acting jobs",
    name: "Audio, music & voice jobs",
    blurb:
      "Voice acting, music composition, sound design and audio editing jobs from r/gameDevClassifieds, r/forhire, r/slavelabour and r/DoneDirtCheap.",
    about: [
      "Audio work comes mostly from r/gameDevClassifieds, where indie developers look for composers, sound designers and voice actors. The rest is on r/forhire, r/slavelabour and r/DoneDirtCheap, with narration and voiceover work for videos and a few music projects.",
      "Nearly every post is a freelance project, and nearly none are salaried. A good share state a fixed price for the project, some a price per track, line or minute, and many state no pay at all. Where you live rarely matters: almost no post names a country. Music composition and production lead the skills, then voice acting, sound design, voiceover and audio editing.",
      "A small share of posts get a scam warning. The usual ones are contact only through WhatsApp or a phone number, no website or company email, payment through donation sites, and a recruiter who goes silent after you send work.",
    ],
    tips: [
      "For voice work, ask for the script length, the number of characters and whether the lines are for a game or an ad. Usage and licensing change the price.",
      "Get a deposit or a per-track payment, not a promise of payment at the end. Send low-quality previews until you're paid.",
      "Write down who owns the music and for what use: one game, any game, or a buyout. A revenue share on a composition should come with a contract.",
      "Be wary of posts that want contact through WhatsApp, a phone number or a donation platform. Keep communication and payment where you can show them later.",
    ],
    faq: [
      {
        q: "Where can I find voice acting jobs on Reddit?",
        a: "Mostly on r/gameDevClassifieds, with more on r/forhire, r/slavelabour and r/DoneDirtCheap. Only Hiring lists the open voice acting, music and sound jobs from these boards in one place, with the people offering their own voice work taken out.",
      },
      {
        q: "Are there music composer jobs on Reddit?",
        a: "Yes. Music composition and production are the most requested skills in audio posts, mostly for indie games, and almost all are freelance projects. Some offer a fixed price, and some offer a revenue share, so ask for a contract either way.",
      },
      {
        q: "How much do voice acting jobs on Reddit pay?",
        a: "Most are freelance projects, priced by the project, line, track or minute, and many say nothing about pay. The amounts vary a lot with the usage. The live figures on this page show what posts state now.",
      },
      {
        q: "Are audio and voice acting jobs on Reddit legit?",
        a: "Most are real indie projects, and few get a scam warning. The ones that do usually ask you to use WhatsApp or a phone number only, show no website or company email, or pay through donation sites. Take a deposit and keep your files until you're paid.",
      },
    ],
  }),
];

export const CATEGORIES: CategoryProfile[] = [REMOTE, ...ROLES];

export function roleCategory(slug: string): CategoryProfile | undefined {
  return ROLES.find((r) => r.slug === slug);
}

/** The page for a job's role, if it has one. */
export function categoryForRole(roleKey: string | null): CategoryProfile | undefined {
  return roleKey ? ROLES.find((r) => r.role === roleKey) : undefined;
}

const wordIn = (text: string, word: string) =>
  new RegExp(`(^|[^\\p{L}])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}])`, "iu").test(text);

/** A remote_regions value that includes the place. */
export function regionIncludes(place: PlaceProfile, region: string): boolean {
  const r = region.trim().toLowerCase();
  return place.regions.some((p) => p.toLowerCase() === r) || wordIn(region, place.name.replace(/^the /i, ""));
}

/** A remote job the place's people can apply for: open worldwide, or naming the place. */
export function openToPlace(place: PlaceProfile, job: Job): boolean {
  if (job.workMode !== "remote") return false;
  return job.remoteScope === "worldwide" || job.remoteRegions.some((r) => regionIncludes(place, r));
}

function matches(cat: CategoryProfile, job: Job): boolean {
  if (cat.place) return openToPlace(cat.place, job);
  return cat.role ? job.roleCategory === cat.role : job.workMode === "remote";
}

const tally = (values: string[]) => {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
};

/** What a category's page shows right now, from the job list. */
export type CategoryLive = {
  /** Listed by default on the board: posted within the expiry window, not a likely scam, not adult content. Newest first. */
  open: Job[];
  nsfw: number;
  /** Likely scams posted within the expiry window, hidden from the list. */
  hidden: number;
  warned: number;
  payStated: number;
  remote: number;
  /** Open remote jobs by who can apply. */
  worldwide: number;
  restricted: number;
  /** Subreddits with counts, most common first. */
  subs: [string, number][];
  /** Role labels with counts, most common first. */
  roles: [string, number][];
  /** Countries and regions restricted remote jobs are open to, most common first. */
  regions: [string, number][];
  /** Skills asked for, grouped case-insensitively, most common first. */
  skills: [string, number][];
  /** Median US-dollar pay over every job in the list window, for the pay type most of them state. */
  pay: { text: string; n: number; per: string } | null;
  /** On a place's hub: open jobs that name the place (the rest are open worldwide). */
  named: number;
  /** On a place's hub: the board filtered to worldwide plus the region values the open jobs use for the place. */
  boardHref: string;
};

const PAY_PER: Record<string, [suffix: string, per: string]> = {
  hourly: ["/hr", "an hourly rate"],
  fixed_project: [" per project", "a price for the whole job"],
  monthly: ["/month", "a monthly rate"],
  yearly: ["/year", "a yearly salary"],
};

/** Median pay as site_stats.py takes it: the midpoint of each stated range, US dollars only. */
function medianPay(jobs: Job[]): CategoryLive["pay"] {
  const byType = new Map<string, number[]>();
  for (const job of jobs) {
    if (job.payCurrency !== "USD" || !job.payType || !(job.payType in PAY_PER)) continue;
    const lo = job.payMin ?? job.payMax;
    const hi = job.payMax ?? job.payMin;
    if (lo == null || hi == null) continue;
    byType.set(job.payType, [...(byType.get(job.payType) ?? []), (lo + hi) / 2]);
  }
  const [type, values] = [...byType].sort((a, b) => b[1].length - a[1].length)[0] ?? [];
  if (!type || !values || values.length < MIN_PAY_SAMPLE) return null;
  const sorted = values.sort((a, b) => a - b);
  const mid = sorted.length / 2;
  const median = sorted.length % 2 ? sorted[Math.floor(mid)] : (sorted[mid - 1] + sorted[mid]) / 2;
  const [suffix, per] = PAY_PER[type];
  return { text: `${formatMoney(median, "USD")}${suffix}`, n: sorted.length, per };
}

const TOP = 8;

export function categoryLive(jobs: Job[], cat: CategoryProfile, now: number): CategoryLive {
  const all = jobs.filter((job) => matches(cat, job) && !isLikelyScam(job));
  const recent = jobs.filter((job) => matches(cat, job) && !isExpired(job, now));
  const visible = recent.filter((job) => !isLikelyScam(job));
  const open = visible.filter((job) => !isNsfw(job));
  const remote = open.filter((job) => job.workMode === "remote");

  // Skills keep their most common spelling; the grader writes "Python" and "python" both.
  const spellings = new Map<string, string[]>();
  for (const job of open) {
    for (const skill of new Set(job.skills.map((s) => s.trim()).filter(Boolean))) {
      const key = skill.toLowerCase();
      spellings.set(key, [...(spellings.get(key) ?? []), skill]);
    }
  }
  const skills = [...spellings.values()]
    .map((names): [string, number] => [tally(names)[0][0], names.length])
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

  return {
    open,
    nsfw: visible.length - open.length,
    hidden: recent.length - visible.length,
    warned: open.filter((job) => scamWarningLabel(job) !== null).length,
    payStated: open.filter((job) => job.payMin != null || job.payMax != null).length,
    remote: remote.length,
    worldwide: remote.filter((job) => job.remoteScope === "worldwide").length,
    restricted: remote.filter((job) => job.remoteScope === "restricted" || job.remoteRegions.length > 0).length,
    subs: tally(open.map((job) => job.subreddit)),
    roles: tally(open.map((job) => labelFor(ROLE_LABELS, job.roleCategory) ?? "Other")),
    regions: tally(remote.flatMap((job) => job.remoteRegions)).slice(0, TOP),
    skills: skills.filter(([, n]) => n > 1).slice(0, TOP),
    pay: medianPay(all),
    named: cat.place ? remote.filter((job) => job.remoteScope !== "worldwide").length : 0,
    boardHref: cat.place ? placeBoardHref(cat.place, remote) : cat.boardHref,
  };
}

/** The board's region filter takes a comma-separated list, so values with a comma ("Lahore, Pakistan") are left out. */
function placeBoardHref(place: PlaceProfile, jobs: Job[]): string {
  const values = new Set(["worldwide"]);
  for (const job of jobs) for (const r of job.remoteRegions) if (!r.includes(",") && regionIncludes(place, r)) values.add(r);
  return `/?mode=remote&region=${[...values].map(encodeURIComponent).join(",")}`;
}

export function isCategoryIndexable(live: CategoryLive): boolean {
  return live.open.length >= CATEGORY_INDEX_MIN_JOBS;
}
