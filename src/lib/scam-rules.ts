// The scam rules shared by the board and the scam checker (/scam-checker).
//
// The board's scores come from the pipeline's language model, which reads each Reddit post and scores it from 0 to 1.
// The checker can't call a model: the site is static and has no runtime LLM access. So it scores pasted text with
// the fixed rules below, in the visitor's browser, and sends the text nowhere. Both use the same 0–1 scale, the same
// bands (scamBand) and the same thresholds from site.ts, so a 0.7 means the same thing on a job page and in the
// checker. The rules are the warning signs the grader lists most often (lib/scam-report.ts groups them by kind) and
// the scams the Reddit job scams guide describes.
//
// Pure and dependency-free apart from the thresholds, so it runs on the server and in the browser alike.

import { SCAM_CLEAN_THRESHOLD, SCAM_HIDE_THRESHOLD, SCAM_WARN_THRESHOLD } from "./site";

export const SCAM_CHECKER_PATH = "/scam-checker";

/** When the checker was first published. */
export const SCAM_CHECKER_PUBLISHED = "2026-12-15";

/** The longest text the checker reads. Longer pastes are cut, so one huge paste can't freeze the tab. */
export const MAX_CHECK_LENGTH = 20_000;

// ── Bands ─────────────────────────────────────────────────────────────────────────────────────────────────────────

export type ScamBand = "clean" | "doubts" | "warned" | "likely";

/** Where a score falls. The board warns on "warned" and hides "likely"; the checker reads out the same bands. */
export function scamBand(score: number): ScamBand {
  if (score >= SCAM_HIDE_THRESHOLD) return "likely";
  if (score >= SCAM_WARN_THRESHOLD) return "warned";
  if (score > SCAM_CLEAN_THRESHOLD) return "doubts";
  return "clean";
}

/** What each band means, and what to do about it, in the checker's words. */
export const SCAM_BAND_TEXT: Record<ScamBand, { verdict: string; next: string }> = {
  likely: {
    verdict: "Likely a scam",
    next: "Stop replying. Don't pay anything, and don't send ID, bank details or account logins.",
  },
  warned: {
    verdict: "Possible scam",
    next: "Don't pay or share personal details. Ask for the task, the pay and the company in writing, and look them up.",
  },
  doubts: {
    verdict: "A few doubts",
    next: "Probably fine, but check who's behind it and get the task and pay in writing before you start.",
  },
  clean: {
    verdict: "No warning signs found",
    next: "Nothing here matched a known scam pattern. Still read the full post and check the poster before you start.",
  },
};

// ── Rules ─────────────────────────────────────────────────────────────────────────────────────────────────────────

export type ScamSignId =
  | "fee"
  | "giftCard"
  | "chatOnly"
  | "rentAccount"
  | "crypto"
  | "vague"
  | "moneyMule"
  | "fakeCheque"
  | "taskScam"
  | "idUpfront"
  | "tooGood"
  | "recruitInvest"
  | "chatInterview"
  | "offPlatform"
  | "unpaidTest"
  | "pressure";

export type ScamSign = {
  id: ScamSignId;
  /** One of the five classic signs the share card counts ("4 of the 5 classic scam signs"). */
  classic: boolean;
  label: string;
  /** Why it matters, in plain words. Shown under the sign when it's found, and on the page's list of signs. */
  explain: string;
  /** How much this sign alone counts towards the score, 0–1. Signs combine as independent odds (see checkOffer). */
  weight: number;
  patterns: RegExp[];
  /**
   * Whether a "never", "no" or "don't" just before a match cancels it ("we never ask for a fee"). Off for signs
   * whose patterns are themselves negative ("no experience needed").
   */
  negatable: boolean;
};

const CHAT_APPS = "(?:telegram|whats ?app|signal|wechat|wickr|kik|viber|line app)";

export const SCAM_SIGNS: ScamSign[] = [
  {
    id: "fee",
    classic: true,
    label: "Asks you to pay to start",
    explain:
      "A registration fee, paid training, a starter kit, a deposit to unlock tasks, or equipment you buy now and get \"reimbursed\" for later. Real employers pay you. They never charge you to work for them.",
    weight: 0.6,
    negatable: true,
    patterns: [
      /\b(?:registration|sign[- ]?up|joining|activation|training|onboarding|processing|application|membership|security|starter|admin(?:istrative)?|placement|verification|enrol(?:l?ment)?) (?:fee|deposit|kit|charge|payment)s?\b/,
      /\bpay (?:a |an |the |us )?(?:small |one[- ]time |refundable |little )?(?:fee|deposit)\b/,
      /\b(?:refundable|one[- ]time|small) (?:fee|deposit)\b/,
      // "Pay $30 to get started", but not "we pay $30 to get started".
      /(?<!\b(?:we|will|i|they|client|can|we'll|i'll) )\bpay (?:us |me )?(?:just |only )?\$\s?\d+(?:\.\d+)? (?:now |upfront |first )?(?:to|and) (?:get started|be activated|join|register|activate|unlock|enrol?l?)\b/,
      /\b(?:buy|purchase|pay for) (?:your own |the |a |our )?(?:equipment|laptop|software|starter kit|materials|training|course|package|certificate)\b.{0,80}\b(?:reimburs|refund|pay you back)/,
      /\bdeposit (?:\$\s?\d+|\d+\s?(?:usdt|usd|\$)|money|funds|usdt|crypto)\b/,
      /\b(?:top[- ]?up|recharge) (?:your |the )?(?:account|balance)\b/,
      /\bunlock (?:higher|more|bigger|premium|vip|new) (?:tasks?|levels?|orders?|earnings?|commissions?)\b/,
      /\bvip (?:level|tier|account|membership)\b/,
    ],
  },
  {
    id: "chatOnly",
    classic: true,
    label: "Contact only through Telegram or WhatsApp",
    explain:
      "Lots of real clients use chat apps, so this isn't a scam on its own. But an offer with few details and only a Telegram or WhatsApp contact is how task scams start: small payments for likes or reviews, then a deposit to \"unlock\" bigger tasks.",
    weight: 0.3,
    negatable: true,
    patterns: [
      /\bt\.me\/\w+/,
      /\bwa\.me\/\d+/,
      /\bchat\.whatsapp\.com\//,
      new RegExp(`\\b(?:text|message|msg|contact|reach|dm|add|ping|write|hit) (?:me|us|him|her|them)?\\s?(?:up )?(?:on|via|through|at|in) ${CHAT_APPS}\\b`),
      new RegExp(`\\b${CHAT_APPS}(?: only\\b| ?(?:id|username|handle|number|no\\.?|contact)\\b| ?[:@]| ?\\+\\d)`),
      new RegExp(`\\b(?:only|just) (?:on|via|through) ${CHAT_APPS}\\b`),
    ],
  },
  {
    id: "rentAccount",
    classic: true,
    label: "Wants to use or rent your account",
    explain:
      "A weekly fee to \"borrow\" your LinkedIn, Upwork, Reddit, PayPal or bank account, or remote access to your computer. Whoever uses it works or moves money under your name, and the bans, debts and police questions land on you.",
    weight: 0.6,
    negatable: true,
    patterns: [
      /\b(?:rent|renting|rental|borrow|borrowing|lend|lending|lease|leasing|sell|selling|share|sharing)\b (?:out )?(?:me |us )?(?:out )?(?:your|an?|old|aged|verified|existing)\b.{0,30}?\b(?:accounts?|profiles?)\b/,
      /\baccounts? (?:rental|provision|holders? (?:needed|wanted))\b/,
      /\b(?:log ?in|sign ?in|login) (?:details|credentials|info|information)\b/,
      /\b(?:anydesk|teamviewer|chrome remote desktop|remote access to your)\b/,
      /\b(?:use|access|work (?:from|through|on)) your (?:own )?(?:linkedin|upwork|fiverr|freelancer|reddit|facebook|tiktok|instagram|paypal|stripe|bank|wise|payoneer|amazon|google|gmail|discord) (?:accounts?|profiles?)\b/,
      /\b(?:pass|do|complete) (?:the )?(?:kyc|id verification|identity verification) (?:for|on behalf of) (?:us|me|our|the client)\b/,
    ],
  },
  {
    id: "crypto",
    classic: true,
    label: "Crypto pay or crypto deposits",
    explain:
      "Being paid in crypto isn't a scam by itself, and some real clients do it. But it can't be reversed or traced, so scammers prefer it, and an offer that asks you to buy, deposit or \"activate\" crypto is almost always a scam.",
    weight: 0.3,
    negatable: true,
    patterns: [
      /\b(?:usdt|usdc|bitcoin|btc|ethereum|crypto|cryptocurrency|cryptocurrencies|binance|trust ?wallet|coinbase|tether|trc-?20|erc-?20|bnb|solana)\b/,
    ],
  },
  {
    id: "vague",
    classic: true,
    label: "Vague work, no real details",
    explain:
      "No task, no deliverables, no company, sometimes no job at all: \"simple online tasks\", \"no experience needed\", \"details in DM\". Sometimes it's just a lazy post, but it's also how scams open, because the real pitch only comes once you're in a private chat.",
    weight: 0.3,
    negatable: false,
    patterns: [
      /\b(?:simple|easy|basic|small|online|flexible|home[- ]based) (?:tasks?|jobs?|work|assignments?)\b/,
      /\bno (?:prior |previous )?(?:experience|skills?|qualifications?) (?:is )?(?:needed|required|necessary)\b/,
      /\b(?:work|earn|make money) (?:from|using|with|on) (?:your|ur|a) (?:phone|mobile|smartphone)\b/,
      /\b(?:only|just) (?:need|needs|require|requires) (?:a |your |an )?(?:phone|smartphone|laptop|internet|whatsapp|telegram)\b/,
      /\b(?:part[- ]time|remote|online|home) (?:job|work|position|role)s? (?:opportunit(?:y|ies)|available|vacanc(?:y|ies)|openings?)\b/,
      /\bearn (?:extra |additional |some )?(?:money|income|cash)\b/,
      /\b(?:more )?(?:details|info|information) (?:will be )?(?:shared|given|provided|sent|explained|discussed) (?:in|via|on|by|after|through) (?:dm|pm|private|chat|telegram|whatsapp|the interview|inbox)\b/,
      /\b(?:dm|pm|message|inbox|contact) (?:me|us) (?:for|to get) (?:more )?(?:details|info|information)\b/,
    ],
  },
  {
    id: "moneyMule",
    classic: false,
    label: "Moving money for someone",
    explain:
      "You receive payments, parcels or transfers and pass them on, keeping a cut. Moving money for strangers can make you part of money laundering, and you're the one the bank can trace.",
    weight: 0.6,
    negatable: true,
    patterns: [
      /\b(?:receive|receiving|accept|accepting|process|processing|handle|handling|transfer|transferring|forward|forwarding)\b (?:customer |client |company |the |our )?(?:payments?|funds|money|transfers?|deposits?|wires?)\b.{0,80}\b(?:send|forward|transfer|pass|keep|commission|%|percent)/,
      /\b(?:payment|financial|transaction|funds) (?:processing )?(?:agent|representative|processor|coordinator|manager|handler)s?\b/,
      /\bkeep \d{1,2}\s?(?:%|percent)\b/,
      /\b(?:reship(?:ping|per)?|package forwarding|parcel forwarding|receive (?:and|&) (?:re)?ship)\b/,
      /\b(?:use|open|through) your (?:personal )?bank account\b/,
    ],
  },
  {
    id: "giftCard",
    classic: false,
    label: "Asks you to buy gift cards",
    explain:
      "They ask you to buy gift cards and send the codes, as a \"test task\", for a client, or to be paid back later. A code works like cash: once you've sent it, the money is gone. No real job needs you to buy one.",
    weight: 0.6,
    negatable: true,
    patterns: [
      /\b(?:buy|buying|purchase|purchasing|pick up)\b.{0,40}\bgift ?cards?\b/,
      /\bgift ?cards?\b.{0,40}\b(?:codes?|scratch|pins?)\b/,
    ],
  },
  {
    id: "fakeCheque",
    classic: false,
    label: "A cheque you're asked to pass on",
    explain:
      "They send you a cheque, often for equipment or \"too much\" by mistake, and ask you to send part of it back or on to a supplier. The cheque bounces days later, and the money you sent is gone.",
    weight: 0.6,
    negatable: true,
    patterns: [
      /\b(?:check|cheque)\b.{0,140}\b(?:send|return|refund|wire|transfer|forward)\w* (?:back )?(?:the )?(?:rest|remaining|difference|balance|excess|extra|remainder)\b/,
      /\b(?:mobile|online) (?:check|cheque) deposit\b/,
      /\b(?:we|i|they)(?:'ll| will| would) (?:send|mail|post) (?:you )?(?:a )?(?:check|cheque)\b/,
    ],
  },
  {
    id: "taskScam",
    classic: false,
    label: "Paid to like, rate or review",
    explain:
      "Money for liking videos, rating hotels or apps, or \"optimising\" products. The first few tasks pay out, then you're asked to deposit money to keep going. It's one of the most reported job scams.",
    weight: 0.55,
    negatable: true,
    patterns: [
      /(?<!\bwould |'d )\b(?:like|liking|rate|rating|review|reviewing|subscribe|subscribing|follow|following|boost|boosting|optimi[sz]e|optimi[sz]ing)\b (?:youtube |tiktok |amazon |hotel |app |apps |product |movie |the )?(?:videos?|posts?|products?|apps?|hotels?|channels?|movies?|pages?)\b.{0,80}(?:\b(?:earn|paid|pay|commission|per)\b|\b(?:get|receive) \$|\$\s?\d+(?:\.\d+)? ?(?:each\b|apiece\b|(?:\/ ?|a |for (?:each|every) )(?:task|like|video|review|rating|post|follow|click|day\b)|daily\b))/,
      // Two of them together: "like and subscribe to channels", "like, comment on and share posts".
      /\b(?:like|follow|subscribe|comment|share)(?:(?: to| on)?(?:, | and |, and | & )(?:like|follow|subscribe|comment|share))+\b(?: to| on)? (?:our |the |some )?(?:youtube |tiktok |instagram |facebook |social media )?(?:videos?|posts?|channels?|pages?|accounts?)\b.{0,60}(?:\b(?:earn|get paid)\b|\$\s?\d+(?:\.\d+)? ?(?:each\b|apiece\b|(?:\/ ?|a |per )(?:task|like|video|follow|click|comment)))/,
      /\bget paid to (?:like|follow|subscribe|watch|rate|review|comment)\b/,
      /\b(?:commission|paid|pay|earn) (?:per|for each|for every) (?:task|order|like|review|rating|video)\b/,
      /\b(?:prepaid|combo|merge|lucky|premium) (?:tasks?|orders?)\b/,
      /\bcomplete \d+ (?:tasks|orders|sets)\b/,
    ],
  },
  {
    id: "idUpfront",
    classic: false,
    label: "Wants your ID or bank details up front",
    explain:
      "Nobody needs a passport scan, card number or bank login before they've hired you. Share tax and bank details only after a signed contract, through real payroll or a payment platform.",
    weight: 0.45,
    negatable: true,
    patterns: [
      /\b(?:send|share|provide|upload|submit|need|require|give)\w* (?:us |me )?(?:a |the )?(?:copy of |photo of |picture of |scan of )?(?:your )?(?:passport|national id|id card|driver'?s licen[cs]e|ssn|social security(?: number)?|bank (?:account )?(?:details|info|information|statement|login)|card (?:details|number)|credit card|debit card|cvv|online banking)\b/,
      /\b(?:send|share|provide|upload|submit|need|require|give)\w* (?:us |me )?(?:(?:a |the )?(?:clear )?(?:copy|photo|picture|scan|selfie) (?:of|with) )?your (?:government |photo )?id\b/,
    ],
  },
  {
    id: "tooGood",
    classic: false,
    label: "Pay far above the work",
    explain:
      "Hundreds a day for simple tasks, guaranteed income, \"financial freedom\". When the pay looks too good for the effort, it usually is: the money is bait for a fee, a deposit or your details.",
    weight: 0.35,
    negatable: false,
    patterns: [
      /\$\s?(?:[1-9]\d{2,}|\d{1,3},\d{3})\+?\s?(?:usd\s?)?(?:(?:per|a|\/|each|every)\s?(?:day|daily)\b|daily\b(?! (?:ad |advertising )?(?:budget|spend|volume|sales|revenue|transactions)))/,
      /\bearn (?:up to |over |at least )?(?:\$|usd ?)?\s?\d[\d,]*\+? ?(?:usd )?(?:daily|a day|per day|\/day|weekly|a week|per week|\/week)\b/,
      /\bguaranteed (?:income|earnings|pay|profits?|returns?)\b/,
      /\b(?:passive income|financial freedom|be your own boss|unlimited earning)\b/,
    ],
  },
  {
    id: "recruitInvest",
    classic: false,
    label: "Recruiting or investing, not work",
    explain:
      "Pay for signing up other people, or for promoting or joining forex, crypto trading or an \"investment plan\". The money comes from your recruits or your own deposits, not from work.",
    weight: 0.45,
    negatable: true,
    patterns: [
      /\b(?:forex|binary options|trading signals|investment (?:plan|opportunity|platform|package)|mlm|network marketing|downline|double your (?:money|investment))\b/,
      /\b(?:recruit|invite|refer) (?:\d+ |other |more |new )?(?:people|friends|members|others)\b.{0,40}\b(?:earn|commission|bonus|paid)\b/,
      /\bbuild (?:your|a) team\b/,
      /\binvest (?:just |only |as little as )?\$\s?\d+/,
    ],
  },
  {
    id: "chatInterview",
    classic: false,
    label: "Interview by text chat",
    explain:
      "Real employers interview you on a video or phone call. An \"interview\" held entirely by text on Telegram, WhatsApp or Google Chat, often with an instant offer, is a favourite of fake recruiters.",
    weight: 0.35,
    negatable: true,
    patterns: [
      new RegExp(`\\binterview\\w*\\b.{0,50}\\b(?:on|via|through|over|in) (?:${CHAT_APPS}|google chat|hangouts|text|chat)\\b`),
      /\b(?:text|chat)[- ]based interview\b/,
      /\bhired (?:immediately|instantly|on the spot|today)\b/,
    ],
  },
  {
    id: "offPlatform",
    classic: false,
    label: "Moving you off the freelance platform",
    explain:
      "A client who found you on Upwork or Fiverr and wants to pay outside it removes the platform's payment protection. If they never pay, or pay with a stolen card, there's nobody to step in.",
    weight: 0.3,
    negatable: true,
    patterns: [
      /\b(?:outside|off|away from) (?:of )?(?:upwork|fiverr|freelancer|the platform)\b/,
      /\b(?:avoid|skip|save on) (?:the )?(?:upwork|fiverr|platform) fees?\b/,
    ],
  },
  {
    id: "unpaidTest",
    classic: false,
    label: "Free work as a test",
    explain:
      "A short test is normal. One that takes hours, or produces something they can use, like a full article, a finished design or working code, is free work. Ask for a smaller test, or for it to be paid.",
    weight: 0.2,
    negatable: true,
    patterns: [
      /\b(?:unpaid|free) (?:test|trial|sample|task|assignment|work|project)s?\b/,
      /\btest (?:task|project|assignment|article) (?:is |will be )?unpaid\b/,
      /\b(?:contest|competition)\b.{0,60}\b(?:winner|win|best)\b/,
    ],
  },
  {
    id: "pressure",
    classic: false,
    label: "Pressure to act fast",
    explain:
      "\"Limited slots\", \"reply today or lose your place\". Real hiring takes days. Rushing you is how scammers stop you from checking them out or asking someone first.",
    weight: 0.15,
    negatable: true,
    patterns: [
      /\b(?:limited (?:slots|spots|positions|seats|places)|only \d+ (?:slots|spots|positions|seats|places)|first come,? first serve[d]?|act now|act fast|hurry|today only|don'?t miss (?:this|out))\b/,
    ],
  },
];

export const CLASSIC_SIGNS = SCAM_SIGNS.filter((s) => s.classic);
export const OTHER_SIGNS = SCAM_SIGNS.filter((s) => !s.classic);
export const CLASSIC_COUNT = CLASSIC_SIGNS.length;

// ── Checking ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** Words that name an actual task. A short offer with none of them gets the "vague" sign. */
const TASK_WORDS =
  /\b(?:design(?:s|ers?|ing)?|develop(?:ers?|ing|ment)?|cod(?:e|er|ers|ing)|program(?:s|mers?|ming)?|web ?sites?|apps?|logos?|illustrat(?:e|es|ing|ions?|ors?)|animat(?:e|es|ed|ing|ions?|ors?)|draw(?:n|ing|ings)?|edit(?:s|ors?|ing)?|videos?|photos?|photograph\w*|writ(?:e|ers?|ing)|articles?|blogs?|copy(?:writ\w+)?|translat\w+|transcri\w+|tutor(?:s|ing)?|teach(?:ers?|ing)?|research(?:ers?|ing)?|seo|marketing|sales|bookkeep\w+|accounting|excel|spreadsheets?|data entry|virtual assistants?|customer (?:service|support)|moderat\w+|voice\w*|record(?:s|ing|ings)?|3d|model(?:s|l?ing|l?ers?)?|cad|wordpress|shopify|react|python|javascript|figma|deliverables?)\b/;

/** A short offer with no task named is vague whatever its wording. */
const SHORT_OFFER_WORDS = 60;

/** "We never …", "you don't …": says what isn't asked for, so it reaches across a list that follows. */
const VERB_NEGATION = /\b(?:never|(?:don'?t|do not|won'?t|will not)(?! (?:worry|wait|miss|hesitate)\b))\b/;
/** "No fees", "not a scam", "without …": reaches to the end of its clause. */
const NEGATION = /\b(?:not(?! (?:worry|wait|miss|hesitate)\b)|no|without|nobody|zero|isn'?t|aren'?t)\b/;
/** Where any negation's reach ends: the sentence, or a word that turns to something else. */
const SCOPE_END = /[.!?;:\n]|\b(?:but|just|only|simply)\b/;
/** A new instruction after a comma ("not a scam, send us…"). */
const INSTRUCTION =
  /^\s*(?:(?:so|and|then|now) )?(?:please|kindly|send|pay|share|provide|upload|submit|give|deposit|message|text|contact|dm|you (?:only|will|must|need|have))\b/;

/**
 * An instruction after a "no" or "without" with no comma between ("without delay pay the fee"). Not when it's part of
 * what's being denied: "no need to pay", "nobody will send", "without having to share".
 */
const RUN_ON = /(?<!\b(?:to|will|ever|you|we|they|i|or|and|no|not|never|nobody|must|should|can) )\b(?:pay|send|provide|upload|submit|buy) (?:a|an|the|us|me|your|our|small|\$)/;

export type FoundSign = {
  sign: ScamSign;
  /** The words that matched, as they appear in the pasted text. Shown to the visitor only, never sent anywhere. */
  matches: string[];
};

export type CheckResult = {
  /** 0–1, on the board's scale. */
  score: number;
  band: ScamBand;
  found: FoundSign[];
  /** How many of the five classic signs were found. */
  classic: number;
  words: number;
};

function normalise(text: string): string {
  return text
    .slice(0, MAX_CHECK_LENGTH)
    .normalize("NFKC")
    .replace(/[‘’ʼ]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .toLowerCase();
}

/** A "never", "no" or "don't" earlier in the same clause or list, close enough to belong to the match. */
function negated(text: string, index: number): boolean {
  const before = text.slice(Math.max(0, index - 40), index);
  const parts = (before.split(SCOPE_END).at(-1) ?? "").split(",");
  // The start of the match too: the instruction after the comma may be the match itself.
  const match = text.slice(index, index + 20);
  let reach: "clause" | "list" | null = null;
  for (const [i, part] of parts.entries()) {
    if (reach === "clause" && INSTRUCTION.test(parts.slice(i).join(",") + match)) reach = null;
    if (VERB_NEGATION.test(part)) reach = "list";
    else if (NEGATION.test(part)) reach ??= "clause";
    // Only what comes after the negation: the match itself is part of the last clause.
    const after = (i === parts.length - 1 ? part + match : part).split(NEGATION).at(-1) ?? "";
    if (reach === "clause" && RUN_ON.test(after)) reach = null;
  }
  return reach !== null;
}

function matchesFor(sign: ScamSign, text: string, original: string): string[] {
  const out: string[] = [];
  // Two patterns can match overlapping words ("Telegram" and "Telegram @"); only the first is shown.
  const taken: [number, number][] = [];
  for (const pattern of sign.patterns) {
    const re = new RegExp(pattern.source, "g");
    for (const m of text.matchAll(re)) {
      if (m.index == null || m[0].trim() === "") continue;
      const start = m.index;
      const end = start + m[0].length;
      if (taken.some(([a, b]) => start < b && end > a)) continue;
      if (sign.negatable && negated(text, start)) continue;
      taken.push([start, end]);
      // NFKC and the quote swaps keep lengths for ordinary text, so the original's slice is the visitor's own words.
      const shown = (original.length === text.length ? original.slice(m.index, m.index + m[0].length) : m[0]).trim();
      const clipped = shown.length > 80 ? `${shown.slice(0, 77)}…` : shown;
      if (!out.some((o) => o.toLowerCase() === clipped.toLowerCase())) out.push(clipped);
      if (out.length >= 3) return out;
    }
  }
  return out;
}

/**
 * Score a job offer with the rules above. Deterministic: the same text always gets the same result. Each sign found
 * counts once however often it matches, and signs combine as independent odds, score = 1 − Π(1 − weight), so one
 * strong sign is enough for a warning and several weak ones add up without ever reaching 1.
 */
export function checkOffer(input: string): CheckResult {
  const original = input.slice(0, MAX_CHECK_LENGTH);
  const text = normalise(original);
  const words = text.split(/\s+/).filter(Boolean).length;
  const found: FoundSign[] = [];
  for (const sign of SCAM_SIGNS) {
    const matches = matchesFor(sign, text, original);
    if (sign.id === "vague" && matches.length === 0 && words > 0 && words < SHORT_OFFER_WORDS && !TASK_WORDS.test(text)) {
      matches.push("No actual task named");
    }
    if (matches.length > 0) found.push({ sign, matches });
  }
  const score = Math.round((1 - found.reduce((p, f) => p * (1 - f.sign.weight), 1)) * 100) / 100;
  return { score, band: scamBand(score), found, classic: found.filter((f) => f.sign.classic).length, words };
}

// ── Sharing ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** A shared result's page. It carries only the count of classic signs, never the pasted text. */
export function scamResultPath(classic: number): string {
  return `${SCAM_CHECKER_PATH}/${classic}`;
}

/** "This offer has 4 of the 5 classic scam signs." */
export function classicSentence(classic: number): string {
  if (classic === 0) return `This offer has none of the ${CLASSIC_COUNT} classic scam signs.`;
  return `This offer has ${classic} of the ${CLASSIC_COUNT} classic scam signs.`;
}

/** Valid counts for a shared result: 0 to CLASSIC_COUNT. */
export const RESULT_COUNTS = Array.from({ length: CLASSIC_COUNT + 1 }, (_, i) => i);
