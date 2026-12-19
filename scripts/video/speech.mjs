// The spoken script of each video, written from the same data as the pictures. Plain templates: no AI, no network.
// Everything is spelled out the way it should sound, since the voice would otherwise guess at "$2,800–6,600" or "r/forhire".

const ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = "_ _ twenty thirty forty fifty sixty seventy eighty ninety".split(" ");

/** 2800 -> "twenty-eight hundred", 250000 -> "two hundred fifty thousand", 45 -> "forty-five". */
export function say(n) {
  n = Math.round(n);
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : "");
  if (n < 1000) return `${ONES[Math.floor(n / 100)]} hundred${n % 100 ? ` ${say(n % 100)}` : ""}`;
  if (n < 10000 && n % 1000 && n % 100 === 0) return `${say(n / 100)} hundred`; // "twenty-eight hundred" is how people say $2,800
  if (n < 1e6) return `${say(Math.floor(n / 1000))} thousand${n % 1000 ? ` ${say(n % 1000)}` : ""}`;
  return `${say(Math.floor(n / 1e6))} million${n % 1e6 ? ` ${say(n % 1e6)}` : ""}`;
}

const sayAmount = (x) => (Number.isInteger(x) ? say(x) : x < 1 ? say(Math.round(x * 100)) : `${say(Math.floor(x))} ${say(Math.round((x % 1) * 100))}`);
const UNIT = { USD: ["dollar", "dollars", "cent", "cents"], EUR: ["euro", "euros", "cent", "cents"], GBP: ["pound", "pounds", "penny", "pence"] };
const PER = { hourly: "an hour", daily: "a day", weekly: "a week", monthly: "a month", yearly: "a year", fixed_project: "for the project" };

/** "60 to 120 dollars an hour", "up to two hundred fifty thousand dollars a year". */
export function sayPay(j, { bare = false } = {}) {
  const [a, b] = [j.pay_min ?? j.pay_max, j.pay_max ?? j.pay_min];
  const [one, many, cent, cents] = UNIT[j.pay_currency];
  const unit = Math.max(a, b) < 1 ? (Math.max(a, b) === 0.01 ? cent : cents) : Math.max(a, b) === 1 ? one : many;
  const amount = a === b ? sayAmount(a) : `${sayAmount(a)} to ${sayAmount(b)}`;
  return `${j.pay_min == null ? "Up to " : j.pay_max == null ? "From " : ""}${amount}${bare && j.pay_currency === "USD" ? "" : ` ${unit}`} ${PER[j.pay_type]}`.replace(/^./, (c) => c.toUpperCase());
}

/** Acronyms are spelled out ("UGC" -> "U G C"), so the voice doesn't try to read them as words. "AI" and "US" would be read as "ay" and "us". */
const spell = (s) => s.replace(/\b[A-Z]{2,5}\b/g, (w) => (/^(OK|TV)$/.test(w) ? w : w.split("").join(" ")));

const SUB = { forhire: "for hire", donedirtcheap: "done dirt cheap", softwareengineerjobs: "software engineer jobs", designjobs: "design jobs", remotejobs: "remote jobs", hiring: "hiring", jobbit: "jobbit", devjobs: "dev jobs", developerjobs: "developer jobs", slavelabour: "slave labour", hiringpakistan: "hiring Pakistan", pythonjobs: "python jobs", remotepython: "remote python", remotejs: "remote J S", machinelearningjobs: "machine learning jobs", hireawriter: "hire a writer", artcommissions: "art commissions", hungryartists: "hungry artists", artistsforhire: "artists for hire", gamedevclassifieds: "game dev classifieds" };
export const saySub = (s) => SUB[s.toLowerCase()] ?? s.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();

/** "Open to: US, Canada, UK" -> a sentence the voice can say. */
function sayWho(who) {
  if (/^Open worldwide/.test(who)) return "Worldwide.";
  const m = who.match(/^Open to: (.*)$/);
  if (m) return `${spell(m[1]).replace(/, ([^,]*)$/, " and $1")} only.`;
  if (/^Open to anyone/.test(who)) return `${spell(who.replace(/^Open to /, "")).replace(/^./, (c) => c.toUpperCase())}.`;
  if (/ask first/.test(who)) return "No country stated, so ask first.";
  return `${spell(who)}.`;
}

/** Free text from a post: tags dropped, money and numbers spelled out. "$45/hr" -> "forty-five dollars an hour". */
export function sayText(s) {
  const per = { hr: "an hour", mo: "a month", week: "a week", wk: "a week", day: "a day", word: "a word", yr: "a year", hour: "an hour", month: "a month" };
  return s
    .replace(/\[[A-Z]+\]\s*/g, "")
    .replace(/\$(\d[\d,]*(?:\.\d+)?)(k?)(?:\/(\w+))?/g, (_, n, k, p) => {
      const x = parseFloat(n.replace(/,/g, "")) * (k ? 1000 : 1);
      const unit = x < 1 ? (Math.round(x * 100) === 1 ? "cent" : "cents") : x === 1 ? "dollar" : "dollars";
      return `${sayAmount(x)} ${unit}${p ? ` ${per[p] ?? `per ${p}`}` : ""}`;
    })
    .replace(/(\d+)%/g, (_, n) => `${say(+n)} percent`)
    .replace(/\d[\d,]*/g, (n) => say(+n.replace(/,/g, "")))
    .replace(/\s+/g, " ")
    .trim();
}

const cap = (s) => s.replace(/^./, (c) => c.toUpperCase());

/** One scene per entry, each a list of lines to speak. `rows` are the raw job records, in the order they're shown. */
export function jobsScript(jobs, rows, { sub = false } = {}) {
  return [
    [`${cap(say(jobs.length))} remote jobs, posted on Reddit this week.`],
    ...jobs.map((j, i) => [`${spell(j.title)}${sub ? `, on the ${saySub(j.sub)} subreddit` : ""}. ${sayPay(rows[i], { bare: true })}. ${sayWho(j.who)}`]),
    ["Every post is checked for scam signs. Link in bio."],
  ];
}

const ORD = ["One", "Two", "Three", "Four", "Five"];
export function quizScript(q) {
  return [
    [`Would you apply to this job? ${sayText(q.title)}. It pays ${sayText(q.pay)}. ${q.lines.map(sayText).join(" ")}`],
    [`${cap(say(q.flags.length))} red flags.`, ...q.flags.map((f, i) => `${ORD[i]}: ${sayText(f)}.`)],
    ["Paste any job offer into our free scam checker before you reply. Link in bio."],
  ];
}

/** Words, with the time each starts and ends, into on-screen chunks of up to three: a new chunk at a pause, a line break or when it gets too wide. */
export function chunks(lines) {
  const out = [];
  let cur = null;
  for (const raw of lines) {
    cur = null;
    // Spelled-out acronyms come back letter by letter ("U", "S."): show them as one word ("US"), and without the stray punctuation.
    const line = [];
    for (const w of raw) {
      const t = { ...w, w: w.w.replace(/^[^\w$]+|[^\w%]+$/g, "") };
      const last = line.at(-1);
      if (last && /^[A-Z]$/.test(t.w) && /^[A-Z]+$/.test(last.w) && last.w.length < 4 && t.s - last.e < 0.25 && (last.w.length > 1 || /^[A-Z]$/.test(last.w))) Object.assign(last, { w: last.w + t.w, e: t.e });
      else if (t.w) line.push(t);
    }
    for (const w of line) {
      const gap = cur ? w.s - cur.words.at(-1).e : 0;
      if (!cur || cur.words.length >= 3 || gap > 0.2 || cur.words.map((x) => x.w).join(" ").length + w.w.length > 16) out.push((cur = { words: [] }));
      cur.words.push(w);
    }
  }
  return out.map((c) => ({ s: c.words[0].s, e: c.words.at(-1).e, words: c.words }));
}
