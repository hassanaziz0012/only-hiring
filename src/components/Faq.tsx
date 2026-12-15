import { ProseSection } from "@/components/ProseSection";

/** A question as people type it on Reddit, and a plain answer. Shown on the page and as FAQPage data. */
export type FaqItem = { q: string; a: string };

/** "Questions people ask": the page's FAQ. Pass the same items to the page's JSON-LD graph. */
export function Faq({ items, title = "Questions people ask" }: { items: FaqItem[]; title?: string }) {
  if (items.length === 0) return null;
  return (
    <ProseSection id="faq" title={title}>
      {items.map(({ q, a }) => (
        <div key={q}>
          <h3 className="font-bold">{q}</h3>
          <p className="mt-1">{a}</p>
        </div>
      ))}
    </ProseSection>
  );
}
