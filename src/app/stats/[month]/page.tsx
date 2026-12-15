import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { KeyFacts } from "@/components/KeyFacts";
import { ProseSection } from "@/components/ProseSection";
import { SiteHeader } from "@/components/SiteHeader";
import { JsonLd, pageGraph } from "@/lib/jsonld";
import { monthlyChartPath, monthlyPath, MONTHLY_REPORTS, type MonthlyReport } from "@/lib/monthly";
import { NEWSLETTER_PATH } from "@/lib/newsletter";
import { SITE_NAME } from "@/lib/site";
import { num, pct, STATS_PATH, statsDate } from "@/lib/stats";

export const dynamicParams = false;

export function generateStaticParams() {
  return MONTHLY_REPORTS.map((r) => ({ month: r.month }));
}

type Props = { params: Promise<{ month: string }> };

const find = async (params: Props["params"]) => {
  const { month } = await params;
  return MONTHLY_REPORTS.find((r) => r.month === month);
};

const headlineOf = (r: MonthlyReport) => `Reddit hiring report, ${r.title}`;
const describe = (r: MonthlyReport) => `${r.headline.value} ${r.headline.text}. What ${num(r.jobs)} hiring posts asked for and paid.`;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const report = await find(params);
  if (!report) return {};
  const title = headlineOf(report);
  const description = describe(report);
  const image = monthlyChartPath(report.month);
  return {
    title,
    description,
    alternates: { canonical: monthlyPath(report.month) },
    // A page-level openGraph replaces the inherited one, so the shared fields are listed again.
    openGraph: { type: "article", siteName: SITE_NAME, title, description, url: monthlyPath(report.month), locale: "en_GB", images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

export default async function MonthlyReportPage({ params }: Props) {
  const report = await find(params);
  if (!report) notFound();
  const chart = monthlyChartPath(report.month);
  const others = MONTHLY_REPORTS.filter((r) => r.month !== report.month);

  return (
    <>
      <SiteHeader />
      <main id="main" className="shell pt-10 pb-28 md:pt-16 md:pb-40">
        <h1 className="display">{report.title.toLowerCase()}</h1>
        <p className="mt-12 flex flex-wrap items-baseline gap-x-6 gap-y-2 bg-mint p-6 text-mint-ink md:p-10">
          <span className="text-[clamp(3.5rem,12vw,7rem)] leading-none font-bold">{report.headline.value}</span>
          <span className="max-w-[24ch] text-lead font-bold">{report.headline.text}</span>
        </p>
        <p className="mt-6 max-w-[60ch]">
          That&apos;s from the {num(report.jobs)} hiring posts {SITE_NAME} counted on Reddit&apos;s job subreddits in{" "}
          {report.title}. Below is what they were hiring for, and what they paid.
        </p>

        <KeyFacts facts={report.facts.map((fact) => ({ text: fact }))} asOf={report.generatedAt} className="mt-12" />

        <figure className="mt-16 max-w-[900px]">
          {/* eslint-disable-next-line @next/next/no-img-element -- generated at build */}
          <img
            src={chart}
            alt={`${report.headline.value} ${report.headline.text}. Most asked-for roles: ${report.roles.map((r) => `${r.label} ${r.n}`).join(", ")}.`}
            width={1200}
            height={630}
            className="h-auto w-full border-2 border-surface-2"
          />
          <figcaption className="mt-3">
            <a href={chart} download={`onlyhiring-${report.month}.png`} className="link tap font-bold">
              Download the chart
            </a>
          </figcaption>
        </figure>

        <div className="mt-24">
          <ProseSection id="method" title="How these are counted">
            <p>
              These are the hiring posts dated {report.title} that {SITE_NAME} had listed when it counted them, on{" "}
              {statsDate(report.generatedAt)}. Posts deleted from Reddit before then aren&apos;t included. A language model
              reads each post and pulls out the role, pay and scam score, so it can be wrong.
            </p>
            {report.allTime.read > 0 && (
              <p>
                Across every post read up to that day, not only this month&apos;s, {pct(report.allTime.hiring, report.allTime.read)} were
                someone hiring ({num(report.allTime.hiring)} of {num(report.allTime.read)}).
              </p>
            )}
            <p>
              Quote these freely, with a link here. The running totals are on the{" "}
              <Link href={STATS_PATH} className="link font-bold">
                stats page
              </Link>
              , and the{" "}
              <Link href={NEWSLETTER_PATH} className="link font-bold">
                weekly email
              </Link>{" "}
              has the newest jobs.
            </p>
          </ProseSection>
        </div>

        {others.length > 0 && (
          <div className="mt-16">
            <ProseSection id="other" title="Other months">
              <ul className="space-y-2">
                {others.map((r) => (
                  <li key={r.month}>
                    <Link href={monthlyPath(r.month)} className="link font-bold">
                      {r.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </ProseSection>
          </div>
        )}

        <Link href="/" className="btn mt-16">
          See all jobs
        </Link>
      </main>
      <JsonLd data={pageGraph({ type: "WebPage", path: monthlyPath(report.month), name: headlineOf(report), description: describe(report), modified: report.generatedAt })} />
    </>
  );
}
