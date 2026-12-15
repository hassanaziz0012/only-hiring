import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/SiteHeader";
import { WeeklyPackView } from "@/components/weekly/WeeklyPackView";
import { JsonLd, pageGraph } from "@/lib/jsonld";
import { packFullTitle, packPath } from "@/lib/weekly";
import { findPack, getWeeklyPacks, packCountries } from "@/lib/weekly-data";
import { packDescription, packMetadata } from "@/lib/weekly-meta";

// One week's worldwide pack (lib/weekly.ts). The newest is also at /weekly.

export const dynamicParams = false;

export function generateStaticParams() {
  return getWeeklyPacks().worldwide.map((p) => ({ week: p.week }));
}

type Props = PageProps<"/weekly/[week]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const pack = findPack((await params).week);
  return pack ? packMetadata(pack) : {};
}

export default async function WeekPage({ params }: Props) {
  const pack = findPack((await params).week);
  if (!pack) notFound();
  const weeks = getWeeklyPacks().worldwide;
  const i = weeks.findIndex((p) => p.week === pack.week);

  return (
    <>
      <SiteHeader />
      <main id="main" className="shell pt-10 pb-28 md:pt-16 md:pb-40">
        <WeeklyPackView
          pack={pack}
          variants={packCountries(pack.week)}
          older={weeks[i + 1]?.week}
          newer={weeks[i - 1]?.week}
          latest={i === 0}
        />
      </main>
      <JsonLd
        data={pageGraph({ type: "WebPage", path: packPath(pack.week), name: packFullTitle(pack), description: packDescription(pack), modified: pack.start })}
      />
    </>
  );
}
