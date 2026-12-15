import { siteUrl } from "@/lib/site";
import {
  WRAPPED_THEMES,
  wrappedCardPath,
  wrappedStoryPath,
  wrappedTitle,
  type WrappedCard,
  type WrappedData,
} from "@/lib/wrapped";
import { CardShare } from "./CardShare";

/** Long names (a subreddit, a role) step down in size so they fit a phone-wide card. */
function valueSize(value: string): string {
  const longest = Math.max(...value.split(" ").map((w) => w.length));
  if (value.length <= 4) return "text-[5.5rem] sm:text-[6.5rem]";
  if (value.length <= 8 && longest <= 8) return "text-[4rem] sm:text-[4.75rem]";
  if (longest <= 11) return "text-[2.75rem] sm:text-[3.25rem]";
  return "text-[2rem] sm:text-[2.4rem]";
}

/** One Wrapped card as HTML, in its fixed colours, with its share buttons. The same card is drawn as og.png and story.png. */
export function WrappedCardView({ w, card, heading = "h2" }: { w: WrappedData; card: WrappedCard; heading?: "h1" | "h2" }) {
  const theme = WRAPPED_THEMES[card.theme];
  const Heading = heading;
  const id = `card-${card.slug}`;
  return (
    <article
      aria-labelledby={id}
      className="flex h-full min-h-[34rem] flex-col justify-between gap-6 p-6 sm:p-8"
      style={{ background: theme.bg, color: theme.ink }}
    >
      <p className="flex items-baseline justify-between gap-4 text-small">
        <span className="font-bold" style={{ color: theme.accent }}>
          {card.kicker}
        </span>
        <span className="shrink-0">Wrapped {w.year}</span>
      </p>
      <div>
        <Heading id={id} className="m-0">
          <span className={`block leading-[0.95] font-bold tracking-[-0.04em] break-words ${valueSize(card.value)}`}>{card.value}</span>
          <span className="mt-4 block text-lead font-bold">{card.text}</span>
        </Heading>
        {card.detail && <p className="mt-4">{card.detail}</p>}
        {card.rows && card.rows.length > 0 && (
          <ul className="mt-5">
            {card.rows.map((row) => (
              <li
                key={row.label}
                className="flex items-baseline justify-between gap-4 border-t-2 py-1.5"
                style={{ borderColor: theme.soft }}
              >
                <span className="min-w-0">{row.label}</span>
                <span className="shrink-0 font-bold tabular-nums">{row.value}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <CardShare
        url={new URL(wrappedCardPath(w.year, card.slug), siteUrl()).toString()}
        campaign={`wrapped-${w.year}`}
        title={`${wrappedTitle(w)}: ${card.kicker}`}
        text={card.share}
        image={wrappedStoryPath(w.year, card.slug)}
        fileName={`reddit-hiring-wrapped-${w.year}-${card.slug}.png`}
        colors={theme}
      />
    </article>
  );
}
