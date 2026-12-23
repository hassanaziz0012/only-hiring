import type { Metadata } from "next";
import Link from "next/link";
import { LaunchBadges } from "@/components/LaunchBadges";
import { ProseSection } from "@/components/ProseSection";
import { SiteHeader } from "@/components/SiteHeader";
import { getSiteStats, getSubredditStats } from "@/lib/data";
import { JsonLd, pageGraph } from "@/lib/jsonld";
import { monthlyPath, MONTHLY_REPORTS } from "@/lib/monthly";
import { BRAND_COLORS, LOGOS, PRESS_PATH, SCREENSHOTS } from "@/lib/press";
import { MAKER, removalEmail, SITE_NAME, siteUrl } from "@/lib/site";
import { num, pct, STATS_PATH, statsDate, statsMonth, type SiteStats } from "@/lib/stats";
import { summarise, type StatsSummary } from "@/lib/stats-csv";
import { WRAPPED, wrappedFacts, wrappedPath, wrappedTitle } from "@/lib/wrapped";
import { SAFEST_PATH, safestFacts, safestTitle } from "@/lib/safest-subreddits";

const description = `Fast facts, logos, screenshots and contact details for writing about ${SITE_NAME}, the Reddit job board that lists only hiring posts.`;

export const metadata: Metadata = {
  title: "Press",
  description,
  alternates: { canonical: PRESS_PATH },
  // A page-level openGraph replaces the inherited one, so the shared fields are listed again.
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    title: `${SITE_NAME} press kit`,
    description,
    url: PRESS_PATH,
    locale: "en_GB",
    images: ["/opengraph-image"],
  },
  twitter: { card: "summary_large_image", title: `${SITE_NAME} press kit`, description, images: ["/opengraph-image"] },
};

/** The numbers as sentences a writer can quote as they are. */
function facts(s: StatsSummary, stats: SiteStats): { title: string; lines: string[]; link?: { href: string; label: string } }[] {
  const since = stats.collectingSince ? ` since ${statsMonth(stats.collectingSince)}` : "";
  const safe = safestFacts();
  const medians = stats.medianPay.map((m) => `${m.text} for ${m.label.toLowerCase()} work (${num(m.n)} jobs)`);

  return [
    {
      title: "Volume and filtering",
      lines: [
        `${SITE_NAME} has read ${num(s.read)} posts from ${s.subreddits} of Reddit's job subreddits${since}.`,
        `${pct(s.hiring, s.read)} of those posts (${num(s.hiring)}) were someone hiring.`,
      ],
    },
    {
      title: "Scams",
      lines: [
        `${pct(s.warned, s.hiring)} of hiring posts (${num(s.warned)}) got a scam warning or were hidden as likely scams.`,
        ...(stats.scam.likely > 0
          ? [`${num(stats.scam.likely)} hiring posts scored high enough to be hidden as likely scams.`]
          : []),
        ...(s.topFlag
          ? [`The most common red flag is "${s.topFlag.label.toLowerCase()}", found on ${num(s.topFlag.n)} hiring posts.`]
          : []),
      ],
    },
    {
      title: "Pay",
      lines: [
        `${pct(s.payStated, s.hiring)} of hiring posts state a pay amount.`,
        ...(medians.length > 0 ? [`Among jobs listed now, the median stated US dollar pay is ${medians.join(", ")}.`] : []),
      ],
    },
    ...(safe.length > 0
      ? [
          {
            title: "Safest job subreddits",
            lines: safe.slice(0, 3).map((f) => `${f.value} ${f.text}`),
            link: { href: SAFEST_PATH, label: `${safestTitle()}, with the method` },
          },
        ]
      : []),
  ];
}

/** A download link that saves the file instead of opening it. */
function Download({ file, label }: { file: string; label: string }) {
  return (
    <a href={`/press/${file}`} download className="link tap font-bold">
      {label}
      <span className="sr-only"> download of {file}</span>
    </a>
  );
}

export default async function PressPage() {
  const [stats, subs] = await Promise.all([getSiteStats(), getSubredditStats()]);
  const summary = subs.ok ? summarise(subs.subs) : null;
  const email = removalEmail();
  const x = MAKER.sameAs.find((url) => url.startsWith("https://x.com/"));

  return (
    <>
      <SiteHeader />
      <main id="main" className="shell pt-10 pb-28 md:pt-16 md:pb-40">
        <h1 className="display">press</h1>
        <p className="mt-8 max-w-[40ch] text-lead md:mt-10">
          Writing about {SITE_NAME}? Take the numbers, the logo and the screenshots from here. No sign-up needed.
        </p>

        <div className="mt-16 space-y-16 md:mt-24 md:space-y-24">
          {summary && stats && summary.read > 0 && (
            <ProseSection id="facts" title="Fast facts">
              {stats.updatedAt && <p className="text-muted">As of {statsDate(stats.updatedAt)}.</p>}
              {facts(summary, stats).map((group) => (
                <div key={group.title}>
                  <h3 className="font-bold">{group.title}</h3>
                  <ul className="mt-2 space-y-2">
                    {group.lines.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                  {group.link && (
                    <p className="mt-2">
                      <Link href={group.link.href} className="link font-bold">
                        {group.link.label}
                      </Link>
                    </p>
                  )}
                </div>
              ))}
              <p className="text-muted">
                Scam scores and pay figures come from a language model reading each post, so they can be wrong. More on
                the{" "}
                <Link href={STATS_PATH} className="link font-bold">
                  stats page
                </Link>
                , which also has the data as a CSV.
              </p>
            </ProseSection>
          )}

          {WRAPPED.map((w) => (
            <ProseSection key={w.year} id={`wrapped-${w.year}`} title={wrappedTitle(w)}>
              <p>
                The year on Reddit&apos;s job subreddits, as shareable cards, with the safest subreddits ranked and the most
                common scam scripts.{" "}
                <Link href={wrappedPath(w.year)} className="link font-bold">
                  See {wrappedTitle(w)}
                </Link>
                .
              </p>
              <ul className="space-y-2">
                {wrappedFacts(w).map((fact) => (
                  <li key={fact}>{fact}</li>
                ))}
              </ul>
            </ProseSection>
          ))}

          {MONTHLY_REPORTS.length > 0 && (
            <ProseSection id="reports" title="Monthly reports">
              <p>What Reddit&apos;s job subreddits were hiring for each month, with a chart you can reuse.</p>
              <ul className="space-y-2">
                {MONTHLY_REPORTS.map((r) => (
                  <li key={r.month}>
                    <Link href={monthlyPath(r.month)} className="link font-bold">
                      {r.title}
                    </Link>
                    : {r.headline.value} {r.headline.text}.
                  </li>
                ))}
              </ul>
            </ProseSection>
          )}

          <ProseSection id="about" title={`About ${SITE_NAME}`}>
            <p>
              {SITE_NAME} is a free job board built from Reddit&apos;s hiring subreddits. It reads new posts, keeps the
              ones where someone&apos;s actually hiring, and gives each job a short summary and a scam score.
              Self-promotion and spam get filtered out, and you apply on Reddit through the original post.
            </p>
            <p>{siteUrl().host}</p>
          </ProseSection>

          <ProseSection id="founder" title="The founder">
            <p>
              I&apos;m{" "}
              <a className="link font-bold" href={MAKER.url} target="_blank" rel="noopener noreferrer">
                {MAKER.name}
              </a>
              . I built {SITE_NAME} because looking for work on Reddit is a pain. I kept running into scam
              posts, and a lot of the feed was just people advertising their own services, which is pretty useless when
              you&apos;re the one who needs a job. So, I wanted a list with only the people who are hiring.
            </p>
            <p>
              It started as a command-line tool I used to find and apply to jobs automatically. People I shared it with
              liked it a lot, so I turned it into a website that anyone can use.
            </p>
          </ProseSection>

          <section aria-labelledby="logos">
            <h2 id="logos" className="head lowercase">
              logo
            </h2>
            <ul className="mt-8 grid gap-6 md:grid-cols-3">
              {LOGOS.map((logo) => (
                <li key={logo.file}>
                  <div
                    className="flex h-48 items-center justify-center p-8"
                    style={{ background: logo.dark ? "#1f6b3a" : "#c3edce" }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- static SVG */}
                    <img
                      src={`/press/${logo.file}.svg`}
                      alt={`${SITE_NAME} logo: ${logo.name.toLowerCase()}`}
                      className="max-h-full w-full object-contain"
                    />
                  </div>
                  <p className="mt-3 flex flex-wrap items-baseline gap-x-5">
                    <span className="mr-auto">{logo.name}</span>
                    <Download file={`${logo.file}.svg`} label="SVG" />
                    <Download file={`${logo.file}.png`} label="PNG" />
                  </p>
                </li>
              ))}
            </ul>
            <ul className="mt-8 flex flex-wrap gap-x-8 gap-y-3" aria-label="Brand colours">
              {BRAND_COLORS.map((color) => (
                <li key={color.hex} className="flex items-center gap-3">
                  <span aria-hidden="true" className="size-8" style={{ background: color.hex }} />
                  {color.name} <span className="text-muted tabular-nums">{color.hex}</span>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="screenshots">
            <h2 id="screenshots" className="head lowercase">
              screenshots
            </h2>
            <ul className="mt-8 grid gap-6 md:grid-cols-3">
              {SCREENSHOTS.map((shot) => (
                <li key={shot.file}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- static screenshot */}
                  <img
                    src={`/press/${shot.file}.png`}
                    alt={shot.alt}
                    width={2880}
                    height={1800}
                    loading="lazy"
                    className="h-auto w-full border-2 border-surface-2"
                  />
                  <p className="mt-3 flex flex-wrap items-baseline gap-x-5">
                    <span className="mr-auto">{shot.name}</span>
                    <Download file={`${shot.file}.png`} label="PNG" />
                  </p>
                </li>
              ))}
            </ul>
          </section>

          <ProseSection id="listed" title="Listed on">
            <LaunchBadges />
          </ProseSection>

          <ProseSection id="contact" title="Contact">
            <p>
              {email && (
                <>
                  Email{" "}
                  <a className="link font-bold" href={`mailto:${email}?subject=Press`}>
                    {email}
                  </a>
                  {x ? ", or find me on " : "."}
                </>
              )}
              {x && (
                <>
                  {!email && "Find me on "}
                  <a className="link font-bold" href={x} target="_blank" rel="noopener noreferrer">
                    X
                  </a>
                  .
                </>
              )}
            </p>
          </ProseSection>
        </div>
      </main>
      <JsonLd data={pageGraph({ type: "WebPage", path: PRESS_PATH, name: `${SITE_NAME} press kit`, description })} />
    </>
  );
}
