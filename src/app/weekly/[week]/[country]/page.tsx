import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/SiteHeader";
import { WeeklyPackView } from "@/components/weekly/WeeklyPackView";
import { JsonLd, pageGraph } from "@/lib/jsonld";
import { packFullTitle, packPath } from "@/lib/weekly";
import { findPack, getWeeklyPacks, packCountries } from "@/lib/weekly-data";
import { packDescription, packMetadata } from "@/lib/weekly-meta";

// One week's pack for a country: the jobs open worldwide plus the ones that name it (lib/weekly.ts).

export const dynamicParams = false;

export function generateStaticParams() {
  return getWeeklyPacks().countries.map((p) => ({ week: p.week, country: p.country!.slug }));
}

type Props = PageProps<"/weekly/[week]/[country]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { week, country } = await params;
  const pack = findPack(week, country);
  return pack ? packMetadata(pack) : {};
}

export default async function CountryWeekPage({ params }: Props) {
  const { week, country } = await params;
  const pack = findPack(week, country);
  if (!pack) notFound();
  // The weeks either side that have a pack for this country.
  const weeks = getWeeklyPacks().countries.filter((p) => p.country?.slug === country);
  const i = weeks.findIndex((p) => p.week === week);
  const latest = getWeeklyPacks().worldwide[0]?.week === week;

  return (
    <>
      <SiteHeader />
      <main id="main" className="shell pt-10 pb-28 md:pt-16 md:pb-40">
        <WeeklyPackView pack={pack} variants={packCountries(week)} older={weeks[i + 1]?.week} newer={weeks[i - 1]?.week} latest={latest} />
      </main>
      <JsonLd
        data={pageGraph({
          type: "WebPage",
          path: packPath(week, country),
          name: packFullTitle(pack),
          description: packDescription(pack),
          modified: pack.start,
        })}
      />
    </>
  );
}
