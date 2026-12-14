// The line a job link shows when it's pasted into WhatsApp, Telegram and other chat apps (og:description): the
// facts someone decides on first, then the start of the summary. Search engines still get the plain summary.

import { clip, formatPay } from "./format";
import { scamWarningLabel, type Job } from "./jobs";

/** About what chat apps show before they cut the preview off. */
const MAX_LENGTH = 180;
/** A summary cut shorter than this says nothing, so it's left out. */
const MIN_SUMMARY = 40;
const MAX_REGIONS = 3;

function modeText(job: Job): string | null {
  if (job.workMode === "onsite") return "On-site";
  if (job.workMode === "hybrid") return "Hybrid";
  if (job.workMode !== "remote") return null;
  if (job.remoteScope === "worldwide") return "Remote, worldwide";
  if (job.remoteScope !== "restricted") return "Remote";
  const regions = job.remoteRegions;
  return regions.length > 0 && regions.length <= MAX_REGIONS
    ? `Remote, ${regions.join("/")} only`
    : "Remote, certain countries only";
}

/** "No scam flags" only for a job that was scored and has none. A score is a model's opinion, not a check. */
function scamText(job: Job): string | null {
  return scamWarningLabel(job) ?? (job.scamScore != null && job.redFlags.length === 0 ? "No scam flags" : null);
}

export function shareText(job: Job): string {
  const pay = formatPay(job);
  const warning = scamWarningLabel(job);
  // A warning goes first, so it survives however short the preview is cut.
  const facts = [warning, pay.stated ? pay.text : null, modeText(job), warning ? null : scamText(job)]
    .filter(Boolean)
    .join(" · ");
  const room = MAX_LENGTH - (facts ? facts.length + 2 : 0);
  const summary = room >= MIN_SUMMARY ? clip(job.summary, room - 1) : "";
  return [facts, summary].filter(Boolean).join(". ");
}
