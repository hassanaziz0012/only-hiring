import { SITE_NAME } from "@/lib/site";
import { statsDate } from "@/lib/stats";

/** One line in a Key facts box: a figure, then the rest of the sentence. */
export type Fact = { value?: React.ReactNode; text: React.ReactNode };

/**
 * A dated box of three to five facts near the top of a page. Each one is a whole sentence that makes sense on its
 * own, so a reader, or an AI assistant answering a question, can quote a single line without the rest of the page
 * (marketing/growth-plan-1000-a-day.md, section 4).
 */
export function KeyFacts({ facts, asOf, className = "mt-10" }: { facts: Fact[]; asOf?: string | null; className?: string }) {
  if (facts.length === 0) return null;
  return (
    <section aria-labelledby="key-facts" className={`${className} max-w-[66ch] bg-surface p-6 md:p-8`}>
      <h2 id="key-facts" className="text-lead font-bold tracking-tight">
        Key facts
      </h2>
      {asOf && (
        <p className="mt-1 text-muted">
          As of {statsDate(asOf)}, from {SITE_NAME}.
        </p>
      )}
      <ul className="mt-5 space-y-3">
        {facts.map((fact, i) => (
          <li key={i} className="border-t-2 border-surface-2 pt-3">
            {fact.value != null && <strong className="tabular-nums">{fact.value} </strong>}
            {fact.text}
          </li>
        ))}
      </ul>
    </section>
  );
}
