// "New since your last visit": which jobs on the board weren't there the last time this browser looked.
//
// Kept only in localStorage. Each look at the full board saves the IDs of the jobs it showed (KEY). A look more than
// VISIT_GAP_MS after the one before starts a new visit, and the previous look becomes this visit's baseline
// (BASELINE_KEY), so reloading or opening another tab during a visit keeps the same "new" jobs. Jobs are compared by
// ID rather than post time, so a post the pipeline picked up late still counts as new.

const KEY = "oh-board-seen";
const BASELINE_KEY = "oh-board-baseline";
const VISIT_GAP_MS = 30 * 60 * 1000;

type Look = { at: number; ids: string[] };
export type NewSince = { since: number; ids: ReadonlySet<string> };

function readLook(key: string): Look | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    const look = value as Look | null;
    return look && typeof look.at === "number" && Array.isArray(look.ids) ? look : null;
  } catch {
    return null;
  }
}

function write(key: string, look: Look) {
  try {
    localStorage.setItem(key, JSON.stringify(look));
  } catch {}
}

/**
 * Records this look at the board and returns the jobs that are new since the last visit, or null on a first visit
 * (or when storage is unavailable). Call once per page load, with the IDs of every current (not expired) job.
 */
export function recordBoardLook(ids: string[], now = Date.now()): NewSince | null {
  const seen = readLook(KEY);
  let baseline = readLook(BASELINE_KEY);
  if (seen && now - seen.at > VISIT_GAP_MS) {
    baseline = seen;
    write(BASELINE_KEY, seen);
  }
  write(KEY, { at: now, ids });
  if (!baseline) return null;
  const before = new Set(baseline.ids);
  return { since: baseline.at, ids: new Set(ids.filter((id) => !before.has(id))) };
}
