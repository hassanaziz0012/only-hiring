import type { Metadata } from "next";
import Link from "next/link";
import { ChannelSignup } from "@/components/channels/ChannelSignup";
import { CountryProgress } from "@/components/channels/Leaderboard";
import { DataError } from "@/components/DataError";
import { Faq } from "@/components/Faq";
import { JobRow } from "@/components/JobRow";
import { KeyFacts, type Fact } from "@/components/KeyFacts";
import { NewsletterBox } from "@/components/newsletter/NewsletterBox";
import { ProseSection } from "@/components/ProseSection";
import { ExactTime } from "@/components/RelativeTime";
import { SiteHeader } from "@/components/SiteHeader";
import { CATEGORIES, REMOTE, categoryLive, isCategoryIndexable, type CategoryLive, type CategoryProfile } from "@/lib/categories";
import { CHANNEL_THRESHOLD, CHANNELS_PATH, hubChannelCountries, OPEN_CHANNELS } from "@/lib/channels";
import { COUNTRIES } from "@/lib/countries";
import { getJobs } from "@/lib/data";
import { ARCHIVE_PATH } from "@/lib/archive";
import { countLabel, percent, workModeText } from "@/lib/format";
import { categoryGraph, JsonLd } from "@/lib/jsonld";
import { EMPLOYMENT_LABELS, labelFor, ROLE_LABELS } from "@/lib/labels";
import { SCAM_GUIDE_PATH } from "@/lib/scam-report";
import { SCAM_CHECKER_PATH } from "@/lib/scam-rules";
import { EXPIRY_DAYS, LIST_WINDOW_DAYS, SITE_NAME } from "@/lib/site";
import { BEST_SUBS_PATH, subredditPath, subredditProfile } from "@/lib/subreddits";

// Shared by /remote, /remote/[country] and /roles/[role]: the same page, with each category's copy and figures.
// Every page opens with a one-line answer and a Key facts box, so the first sentence is the one an AI assistant
// quotes. A country's hub (cat.place) and /remote add an FAQ in the words people use on Reddit.

/** How many jobs the page lists. The rest are on the board, which keeps the page light. */
const LIST_CAP = 50;

const pageTitle = (cat: CategoryProfile) =>
  cat.place ? `${cat.name}: remote work open to you, from Reddit` : `${cat.name} from Reddit: hiring posts only`;

/** "Right now 31 remote jobs on Reddit accept applicants from Pakistan." The answer a hub page opens with. */
function placeAnswer(cat: CategoryProfile, live: CategoryLive): string {
  const where = cat.place!.name;
  const n = live.open.length;
  if (n === 0) return `Right now no remote jobs on Reddit say they accept applicants from ${where}.`;
  return `Right now ${countLabel(n, "remote job")} on Reddit ${n === 1 ? "accepts" : "accept"} applicants from ${where}: ${live.worldwide} open worldwide and ${live.named} that ${live.named === 1 ? "names" : "name"} ${where}.`;
}

/** The sentence every category page opens with: how many jobs are open, and the one figure people ask about next. */
function answer(cat: CategoryProfile, live: CategoryLive): string {
  if (cat.place) return placeAnswer(cat, live);
  const n = live.open.length;
  const what = `${countLabel(n, cat.noun.replace(/\bjobs\b/, "job"), cat.noun)} from Reddit's job subreddits`;
  if (n === 0) return `Right now there are no open ${cat.noun} from Reddit's job subreddits.`;
  const be = n === 1 ? "is" : "are";
  if (cat.role === null)
    return `Right now ${what} ${be} open, and only ${live.worldwide} of them say anyone, anywhere can apply.`;
  const pay = live.pay ? `, and the median pay is ${live.pay.text}` : "";
  return `Right now ${what} ${be} open, ${live.remote} of them remote${pay}.`;
}

function description(cat: CategoryProfile, live: CategoryLive | null): string {
  if (cat.place && live) return `${placeAnswer(cat, live)} Scam-checked, and updated as new posts come in.`;
  const open = live?.open.length ?? 0;
  const lead = `${countLabel(open, `open ${cat.noun.replace(/\bjobs\b/, "job")}`, `open ${cat.noun}`)} from Reddit's job subreddits, scam-checked.`;
  const full = `${lead} ${cat.blurb}`;
  return full.length > 200 ? lead : full;
}

export async function categoryMetadata(cat: CategoryProfile): Promise<Metadata> {
  const result = await getJobs();
  const live = result.ok ? categoryLive(result.jobs, cat, Date.parse(result.fetchedAt)) : null;
  const desc = description(cat, live);
  const title = pageTitle(cat);
  return {
    title,
    description: desc,
    alternates: { canonical: cat.path },
    // A near-empty list is a filtered copy of the homepage, not worth a search result.
    ...(live && isCategoryIndexable(live) ? {} : { robots: { index: false, follow: true } }),
    // A page-level openGraph replaces the inherited one. The image comes from opengraph-image.tsx.
    openGraph: { type: "website", siteName: SITE_NAME, title, description: desc, url: cat.path, locale: "en_GB" },
    twitter: { card: "summary_large_image", title, description: desc },
  };
}

function SubLink({ name }: { name: string }) {
  return subredditProfile(name) ? (
    <Link href={subredditPath(name)} className="link">
      r/{name}
    </Link>
  ) : (
    <>r/{name}</>
  );
}

function Chips({ label, items }: { label: string; items: [string, number][] }) {
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label={label}>
      {items.map(([name, n]) => (
        <li key={name} className="chip">
          {name} <span className="ml-1.5 text-muted tabular-nums">{n}</span>
        </li>
      ))}
    </ul>
  );
}

function Numbers({ cat, live }: { cat: CategoryProfile; live: CategoryLive }) {
  const n = live.open.length;
  const remote = cat.role === null;
  return (
    <ProseSection id="numbers" title="By the numbers">
      {n > 0 && (
        <p>
          {remote ? (
            <>
              Of the {countLabel(n, "open remote job")}, {live.worldwide} {live.worldwide === 1 ? "is" : "are"} open
              worldwide and {live.restricted} only to people in certain countries. The rest don&apos;t say.{" "}
            </>
          ) : (
            <>
              {live.payStated} of the {countLabel(n, "open job")} name an amount and {live.remote}{" "}
              {live.remote === 1 ? "is" : "are"} remote.{" "}
            </>
          )}
          {live.warned === 0
            ? "None carry a scam warning."
            : `${live.warned} ${live.warned === 1 ? "carries" : "carry"} a scam warning.`}
          {live.hidden > 0 && ` ${countLabel(live.hidden, "likely scam")} ${live.hidden === 1 ? "is" : "are"} hidden.`}
        </p>
      )}
      {live.pay && (
        <p>
          The median is over the {live.pay.n} posts from the last {LIST_WINDOW_DAYS} days that gave {live.pay.per} in US
          dollars, likely scams left out. Small samples move a lot, so treat it as a rough guide.
        </p>
      )}
      {remote && !cat.place && live.regions.length > 0 && (
        <>
          <p>Where the restricted jobs are open to:</p>
          <Chips label="Countries and regions" items={live.regions} />
        </>
      )}
      {remote && live.roles.length > 0 && (
        <>
          <p>Open remote jobs by role:</p>
          <Chips label="Open jobs by role" items={live.roles} />
        </>
      )}
      {live.skills.length > 0 && (
        <>
          <p>Skills the open jobs ask for most:</p>
          <Chips label="Skills" items={live.skills} />
        </>
      )}
    </ProseSection>
  );
}

/** Up to five figures near the top of the page, each a sentence that stands on its own. */
function facts(cat: CategoryProfile, live: CategoryLive): Fact[] {
  const n = live.open.length;
  if (n === 0) return [];
  const list: Fact[] = [];
  if (cat.place) {
    const where = cat.place.name;
    list.push({ value: n, text: `remote ${n === 1 ? "job" : "jobs"} from Reddit posted in the last ${EXPIRY_DAYS} days ${n === 1 ? "is" : "are"} open to applicants from ${where}.` });
    list.push({ value: live.worldwide, text: `of them say anyone, anywhere can apply.` });
    list.push({ value: live.named, text: `of them name ${where}, or a region that includes it, as a place they hire from.` });
  } else if (cat.role === null) {
    list.push({ value: n, text: `remote jobs from Reddit's job subreddits were posted in the last ${EXPIRY_DAYS} days and are still open.` });
    list.push({ value: percent(live.worldwide, n), text: `of them (${live.worldwide}) say anyone, anywhere can apply. ${live.restricted} are open only to certain countries, and the rest don't say.` });
  } else {
    list.push({ value: n, text: `open ${cat.noun} from Reddit's job subreddits were posted in the last ${EXPIRY_DAYS} days.` });
    list.push({ value: percent(live.remote, n), text: `of them (${live.remote}) are remote.` });
  }
  if (live.pay) list.push({ value: live.pay.text, text: `is the median pay, from the ${live.pay.n} posts in the last ${LIST_WINDOW_DAYS} days that gave ${live.pay.per} in US dollars.` });
  list.push({ value: percent(live.payStated, n), text: `of the open jobs say how much they pay.` });
  list.push({
    value: live.warned,
    text: `of the open jobs ${live.warned === 1 ? "carries" : "carry"} a scam warning${live.hidden > 0 ? `, and ${countLabel(live.hidden, "more post")} ${live.hidden === 1 ? "is hidden as a likely scam" : "are hidden as likely scams"}` : ""}.`,
  });
  return list.slice(0, 5);
}

/** A hub's vote for its country's daily channel (/channels), or a region's countries. Hidden once they're all open. */
function ChannelBox({ hubSlug, place }: { hubSlug: string; place: string }) {
  const countries = hubChannelCountries(hubSlug).filter((c) => !OPEN_CHANNELS[c.slug]);
  if (countries.length === 0) return null;
  const one = countries.length === 1 ? countries[0] : null;
  return (
    <section className="mt-8 bg-surface p-5 md:p-6" aria-labelledby="channel-title">
      <h2 id="channel-title" className="text-lead font-bold tracking-tight">
        {one ? `Get a daily jobs channel for ${place}` : `Get a daily jobs channel for your country`}
      </h2>
      <p className="mt-2 max-w-[60ch]">
        When {one ? place : "a country"} reaches {CHANNEL_THRESHOLD} votes, we open a free Telegram and WhatsApp
        channel with these jobs, every day.{" "}
        <Link href={CHANNELS_PATH} className="link font-bold">
          See the leaderboard
        </Link>
        .
      </p>
      {one && <CountryProgress slug={one.slug} className="mt-4 max-w-[44rem]" />}
      <ChannelSignup countries={countries} source="remote" fieldClassName="bg-ground" />
    </section>
  );
}

export async function CategoryPage({ cat }: { cat: CategoryProfile }) {
  const result = await getJobs();
  const live = result.ok ? categoryLive(result.jobs, cat, Date.parse(result.fetchedAt)) : null;
  const others = CATEGORIES.filter((c) => c.slug !== cat.slug);
  const otherRoles = others.filter((c) => c.role !== null);
  const faq = cat.place?.faq ?? cat.faq;

  return (
    <>
      <SiteHeader />
      <main id="main" className="shell pt-6 pb-28 md:pt-10 md:pb-40">
        <Link href="/" className="link tap text-body">
          Back to all jobs
        </Link>

        <h1 className="mt-10 md:mt-14">
          <span className="display block lowercase">{cat.noun}</span>{" "}
          <span className="mt-4 block text-lead font-bold">from Reddit, hiring posts only</span>
        </h1>
        {live ? (
          <>
            <p className="mt-6 max-w-[48ch] text-lead font-bold md:mt-8">{answer(cat, live)}</p>
            <p className="mt-4 max-w-[60ch]">{cat.blurb}</p>
            <KeyFacts facts={facts(cat, live)} asOf={result.ok ? result.syncedAt : null} />
          </>
        ) : (
          <p className="mt-6 max-w-[48ch] text-lead md:mt-8">{cat.blurb}</p>
        )}
        {result.ok && result.syncedAt && (
          <p className="mt-4 text-body text-muted">
            Updated <ExactTime iso={result.syncedAt} />.
          </p>
        )}

        <section className="mt-14 md:mt-20" aria-labelledby="open-title">
          <h2 id="open-title" className="head lowercase">
            open jobs
          </h2>
          {!live ? (
            <DataError />
          ) : (
            <>
              <p className="mt-4 max-w-[60ch] text-muted">
                {live.open.length > 0
                  ? `${countLabel(live.open.length, "hiring post")} from the last ${EXPIRY_DAYS} days, newest first${live.open.length > LIST_CAP ? `. The newest ${LIST_CAP} are listed here` : ""}.`
                  : `No open ${cat.noun} from the last ${EXPIRY_DAYS} days.`}
                {live.nsfw > 0 && ` ${countLabel(live.nsfw, "adult post")} ${live.nsfw === 1 ? "isn't" : "aren't"} listed here.`}
              </p>
              {live.open.length > 0 && (
                <ul className="mt-6 border-b-2 border-surface-2">
                  {live.open.slice(0, LIST_CAP).map((job) => (
                    <JobRow
                      key={job.id}
                      job={job}
                      facets={[
                        `r/${job.subreddit}`,
                        cat.role ? null : labelFor(ROLE_LABELS, job.roleCategory),
                        labelFor(EMPLOYMENT_LABELS, job.employmentType),
                        workModeText(job, 3),
                      ]}
                    />
                  ))}
                </ul>
              )}
              <p className="mt-6">
                <Link href={live.boardHref} className="link font-bold">
                  {live.open.length > LIST_CAP ? `See all ${live.open.length} on the board` : "Filter these on the board"}
                </Link>
                {live.open.length > LIST_CAP && (
                  <>
                    {" "}
                    or{" "}
                    <Link href={ARCHIVE_PATH} className="link font-bold">
                      browse every open job
                    </Link>
                    .
                  </>
                )}
              </p>
            </>
          )}
        </section>

        {/* The weekly email leads with remote jobs open worldwide, so it's offered where people look for them. */}
        {cat.role === null ? (
          <NewsletterBox source="remote" title="Remote jobs open worldwide, once a week" className="mt-14 md:mt-20" />
        ) : (
          <NewsletterBox source="role" className="mt-14 md:mt-20" />
        )}

        {cat.place && <ChannelBox hubSlug={cat.slug} place={cat.place.name} />}

        <div className="mt-24 space-y-14 md:mt-32">
          <ProseSection id="about" title={`About ${cat.noun} on Reddit`}>
            {cat.about.map((para, i) => (
              <p key={i}>{para}</p>
            ))}
            {live && live.subs.length > 0 && (
              <p>
                Where the open ones were posted:{" "}
                {live.subs.map(([name, n], i) => (
                  <span key={name}>
                    {i > 0 && ", "}
                    <SubLink name={name} /> ({n})
                  </span>
                ))}
                .
              </p>
            )}
          </ProseSection>

          {live && <Numbers cat={cat} live={live} />}

          <ProseSection id="tips" title="Before you apply">
            <ul className="list-disc space-y-2 pl-5">
              {cat.tips.map((tip, i) => (
                <li key={i}>{tip}</li>
              ))}
            </ul>
            <p>
              And everywhere on Reddit: read the whole post and its comments, and never pay to get a job. Our{" "}
              <Link href={SCAM_GUIDE_PATH} className="link font-bold">
                guide to Reddit job scams
              </Link>{" "}
              has the warning signs we see most. Got an offer by DM?{" "}
              <Link href={SCAM_CHECKER_PATH} className="link font-bold">
                Check it for scam signs
              </Link>
              .
            </p>
          </ProseSection>

          {faq && <Faq items={faq} />}

          <ProseSection id="more" title="More from Reddit">
            {cat.role === null && (
              <p>
                Remote jobs by where you live:{" "}
                {[...(cat.place ? [REMOTE] : []), ...COUNTRIES.filter((c) => c.slug !== cat.slug)].map((c, i, all) => (
                  <span key={c.slug}>
                    {i > 0 && (i === all.length - 1 ? " and " : ", ")}
                    <Link href={c.path} className="link font-bold">
                      {c === REMOTE ? "everywhere" : c.place!.name}
                    </Link>
                  </span>
                ))}
                .
              </p>
            )}
            <ul className="space-y-5">
              {others
                .filter((c) => c.role === null)
                .map((c) => (
                  <li key={c.slug}>
                    <Link href={c.path} className="link font-bold">
                      {c.name}
                    </Link>
                    <p className="mt-1">{c.blurb}</p>
                  </li>
                ))}
            </ul>
            <p>
              Jobs by kind of work:{" "}
              {otherRoles.map((c, i) => (
                <span key={c.slug}>
                  {i > 0 && (i === otherRoles.length - 1 ? " and " : ", ")}
                  <Link href={c.path} className="link font-bold">
                    {c.name}
                  </Link>
                </span>
              ))}
              .
            </p>
            <p>
              <Link href={BEST_SUBS_PATH} className="link font-bold">
                The best subreddits for jobs
              </Link>{" "}
              compares every subreddit we read.
            </p>
          </ProseSection>
        </div>
      </main>
      {live && (
        <JsonLd
          data={categoryGraph({
            path: cat.path,
            name: cat.name,
            description: description(cat, live),
            jobs: live.open.slice(0, LIST_CAP),
            modified: result.ok ? result.syncedAt : null,
            parent: cat.place ? { name: REMOTE.name, path: REMOTE.path } : undefined,
            faq,
          })}
        />
      )}
    </>
  );
}
