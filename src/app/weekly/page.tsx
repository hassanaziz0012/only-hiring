import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { WeeklyPackView } from "@/components/weekly/WeeklyPackView";
import { JsonLd, pageGraph } from "@/lib/jsonld";
import { SITE_NAME } from "@/lib/site";
import { CREATORS_PATH, packDate, packPath, WEEKLY_FEED_PATH, WEEKLY_PATH, weekLabel } from "@/lib/weekly";
import { getWeeklyPacks, latestPack, packCountries } from "@/lib/weekly-data";
import { packDescription, packMetadata } from "@/lib/weekly-meta";

// The newest weekly pack, at an address that stays the same (the one creators bookmark and the credit line links to),
// and every past week below it. Its canonical URL is the week's own page, so search engines keep one copy of each.

const TITLE = "10 remote jobs open worldwide this week";
const DESCRIPTION = `A free weekly list of remote jobs from Reddit that anyone, anywhere can apply for, scam-checked by ${SITE_NAME}. Copy it for WhatsApp or Telegram, or save it as a square image. Free to repost with credit.`;

export function generateMetadata(): Metadata {
  const pack = latestPack();
  if (!pack) return { title: TITLE, description: DESCRIPTION, alternates: { canonical: WEEKLY_PATH } };
  return { ...packMetadata(pack, packPath(pack.week)), title: { absolute: `${TITLE} · ${SITE_NAME}` } };
}

export default function WeeklyPage() {
  const { worldwide, countries } = getWeeklyPacks();
  const pack = worldwide[0];

  return (
    <>
      <SiteHeader />
      <main id="main" className="shell pt-10 pb-28 md:pt-16 md:pb-40">
        {pack ? (
          <WeeklyPackView pack={pack} variants={packCountries(pack.week)} older={worldwide[1]?.week} latest />
        ) : (
          <>
            <h1 className="head lowercase">{TITLE}</h1>
            <p className="mt-6 max-w-[60ch] text-lead">The first list goes up on Monday.</p>
          </>
        )}

        <section aria-labelledby="archive" className="mt-24 md:mt-32">
          <h2 id="archive" className="head lowercase">
            every week
          </h2>
          <p className="mt-4 max-w-[60ch]">
            A new list every Monday. Follow them in a feed reader with the{" "}
            <a href={WEEKLY_FEED_PATH} className="link font-bold">
              RSS feed
            </a>
            , or read{" "}
            <Link href={CREATORS_PATH} className="link font-bold">
              how to repost them
            </Link>
            .
          </p>
          <ul className="mt-8 max-w-[56rem]">
            {worldwide.map((p) => {
              const variants = countries.filter((c) => c.week === p.week);
              return (
                <li key={p.week} className="border-t-2 border-surface-2 py-4">
                  <Link href={packPath(p.week)} className="link tap text-lead font-bold">
                    {weekLabel(p.week)}
                  </Link>{" "}
                  <span className="text-muted">
                    · week of {packDate(p)} · {p.jobs.length} jobs
                  </span>
                  {variants.length > 0 && (
                    <p className="mt-1 text-small">
                      For{" "}
                      {variants.map((v, i) => (
                        <span key={v.country!.slug}>
                          {i > 0 && ", "}
                          <Link href={packPath(v.week, v.country!.slug)} className="link">
                            {v.country!.name}
                          </Link>
                        </span>
                      ))}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      </main>
      <JsonLd
        data={pageGraph({
          type: "WebPage",
          path: WEEKLY_PATH,
          name: TITLE,
          description: pack ? packDescription(pack) : DESCRIPTION,
          modified: pack?.start,
        })}
      />
    </>
  );
}
