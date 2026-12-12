// At most one prompt the visitor didn't ask for per visit: the account nudge (lib/account-dialog.ts), the
// newsletter popup (components/newsletter/NewsletterPrompt.tsx) or the feedback question (components/FeedbackNav.tsx).
// Whichever comes first claims the visit; the others wait for another one. A visit is this tab's session
// (sessionStorage), so a reload or a click to another page is the same visit.

export type VisitPrompt = "account" | "newsletter" | "feedback";

const KEY = "oh-visit-prompt";

/** The prompt already shown this visit, if any. */
export function visitPromptShown(): VisitPrompt | null {
  try {
    return (sessionStorage.getItem(KEY) as VisitPrompt | null) ?? null;
  } catch {
    return null;
  }
}

/** Claims this visit for `kind`. False if another prompt has it already. */
export function claimVisitPrompt(kind: VisitPrompt): boolean {
  const shown = visitPromptShown();
  if (shown && shown !== kind) return false;
  try {
    sessionStorage.setItem(KEY, kind);
  } catch {}
  return true;
}
