"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * The Wrapped cards as a story: one card at a time, swiped sideways (CSS scroll snapping, so it works without
 * JavaScript too), with a progress bar to jump between them and Back/Next buttons and arrow keys. The cards are
 * rendered on the server and passed in, so every card's text is in the page's HTML.
 */
export function WrappedStory({ slides, labels }: { slides: React.ReactNode[]; labels: string[] }) {
  const track = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(0);
  const last = slides.length - 1;

  const goTo = useCallback((i: number) => {
    const el = track.current;
    if (!el || i < 0 || i > last) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: i * el.clientWidth, behavior: reduce ? "auto" : "smooth" });
  }, [last]);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const onScroll = () => setCurrent(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "ArrowRight") goTo(Math.min(last, current + 1));
    else if (event.key === "ArrowLeft") goTo(Math.max(0, current - 1));
    else return;
    event.preventDefault();
  }

  return (
    <section aria-roledescription="carousel" aria-label="Wrapped cards" className="mx-auto w-full max-w-[26rem]" onKeyDown={onKeyDown}>
      <ol className="mb-3 flex gap-1" aria-label="Cards">
        {labels.map((label, i) => (
          <li key={label} className="flex-1">
            <button
              type="button"
              onClick={() => goTo(i)}
              aria-label={`Card ${i + 1} of ${slides.length}: ${label}`}
              aria-current={i === current ? "step" : undefined}
              className="block w-full py-2"
            >
              <span className={`block h-1.5 ${i <= current ? "bg-accent" : "bg-surface-2"}`} />
            </button>
          </li>
        ))}
      </ol>
      <div
        ref={track}
        tabIndex={0}
        aria-label="Swipe or use the arrow keys for the next card"
        className="flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] focus-visible:outline-2 [&::-webkit-scrollbar]:hidden"
      >
        {slides.map((slide, i) => (
          <div
            key={labels[i]}
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${slides.length}`}
            className="w-full shrink-0 snap-center snap-always"
          >
            {slide}
          </div>
        ))}
      </div>
      <div className="mt-4 flex items-center justify-between gap-3">
        <button type="button" className="btn btn-quiet" onClick={() => goTo(current - 1)} aria-disabled={current === 0}>
          Back
        </button>
        <span className="text-small text-muted tabular-nums" aria-live="polite">
          {current + 1} / {slides.length}
        </span>
        <button type="button" className="btn" onClick={() => goTo(current + 1)} aria-disabled={current === last}>
          Next
        </button>
      </div>
    </section>
  );
}
