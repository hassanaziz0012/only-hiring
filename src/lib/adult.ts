// Which posts are adult content. The pipeline has no flag for it, so it's judged from a job's own words. Pure and
// without imports, so the newsletter's Node script uses the same rule (scripts/newsletter.mjs).

/** Words that mean adult content wherever they appear, or as the start of a word ("pornographic", "erotica"). */
const WORDS = /\b(nsfw|hentai|porn|erotic|onlyfans|fetlife)/i;

/**
 * "Adult" for the kind of work, not for grown-ups: "adult content", "adult-oriented", "adult subscription platform",
 * but not "adult education", "two adults" or "young adult comics".
 */
const ADULT =
  /\badult[- ](oriented|themed|content|material|entertainment|industry|social media|((audio|video|subscription|streaming|dating) )?(platform|site|website|app)s?|(\w+ )?(web)?comics?|(visual )?novels?|games?|films?|videos?)\b/i;

/**
 * "18+" on its own is nearly always the age to apply ("US residents, 18+"), so it counts only right before the kind
 * of work: "18+ content", "18+ webcomic". "18+ content creators" is an age again.
 */
const OVER_18 = /\b18\+ ((\w+ ){0,2}(web)?comics?|content|material|games?|art|(visual )?novels?|social media)\b(?! (creator|tester|player)s?\b)/i;

/** "No NSFW", "non-NSFW", "not NSFW": says the job isn't. */
const NOT_NSFW = /\b(?:no|non|not|without|never)(?: any)?[- ]nsfw\b/gi;

const YOUNG_ADULT = /\byoung[- ]adult/gi;

export function isAdultText(text: string): boolean {
  // Taken out rather than excluded with a lookbehind, which would break the board's script on Safari before 16.4.
  return WORDS.test(text.replace(NOT_NSFW, "")) || ADULT.test(text.replace(YOUNG_ADULT, "")) || OVER_18.test(text);
}
