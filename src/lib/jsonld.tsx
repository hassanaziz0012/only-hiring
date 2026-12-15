// Schema.org JSON-LD. Job pages are described as WebPages about a Reddit post, not as JobPostings:
// JobPosting needs a real hiringOrganization, and the posters are anonymous Redditors.

import type { Job } from "./jobs";
import { MAKER, SITE_DESCRIPTION, SITE_NAME, siteUrl, SOURCE_URL } from "./site";

type Node = Record<string, unknown>;
type Faq = { q: string; a: string }[];

/** The page's FAQ as an FAQPage node, or nothing when it has none. */
function faqNodes(url: string, faq?: Faq): Node[] {
  if (!faq?.length) return [];
  return [
    {
      "@type": "FAQPage",
      "@id": `${url}#faq`,
      url,
      mainEntity: faq.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
    },
  ];
}

/** Renders one or more nodes. `<` is escaped so post text can't close the script tag. */
export function JsonLd({ data }: { data: Node | Node[] }) {
  const doc = Array.isArray(data)
    ? { "@context": "https://schema.org", "@graph": data }
    : { "@context": "https://schema.org", ...data };
  return (
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(doc).replace(/</g, "\\u003c") }} />
  );
}

const abs = (path: string) => new URL(path, siteUrl()).toString();
const WEBSITE_ID = () => abs("/#website");

/** Site-wide: the WebSite, published by the maker's Person node on hassandev.me. */
export function siteGraph(): Node[] {
  return [
    {
      "@type": "WebSite",
      "@id": WEBSITE_ID(),
      url: abs("/"),
      name: SITE_NAME,
      // Google reads name and alternateName for the site name it shows in results.
      alternateName: ["OnlyHiring", "onlyhiring.hassandev.me"],
      description: SITE_DESCRIPTION,
      inLanguage: "en-GB",
      // The GitHub repo ranks for the name too; this ties it back to the site.
      ...(SOURCE_URL ? { sameAs: [SOURCE_URL] } : {}),
      publisher: { "@id": MAKER.id },
    },
    // Kept short: hassandev.me publishes the full Person node under the same @id.
    { "@type": "Person", "@id": MAKER.id, name: MAKER.name, url: MAKER.url, sameAs: [...MAKER.sameAs] },
  ];
}

/** Home: the list of open jobs, newest first. */
export function homeCollection(jobs: Job[]): Node {
  return {
    "@type": "CollectionPage",
    "@id": abs("/#jobs"),
    url: abs("/"),
    name: `${SITE_NAME}: Reddit job board`,
    isPartOf: { "@id": WEBSITE_ID() },
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: jobs.length,
      itemListElement: jobs.map((job, i) => ({
        "@type": "ListItem",
        position: i + 1,
        url: abs(`/jobs/${job.id}`),
        name: job.jobTitle,
      })),
    },
  };
}

/** A guide: an Article by the maker, plus its breadcrumb. Dates are ISO dates or timestamps. */
export function guideGraph(guide: {
  path: string;
  headline: string;
  description: string;
  published: string;
  updated: string;
  /** Path of the guide's social image, e.g. "/opengraph-image". */
  image: string;
  faq?: Faq;
}): Node[] {
  const url = abs(guide.path);
  return [
    {
      "@type": "Article",
      "@id": `${url}#article`,
      url,
      headline: guide.headline,
      description: guide.description,
      image: abs(guide.image),
      inLanguage: "en-GB",
      datePublished: guide.published,
      dateModified: guide.updated,
      author: { "@id": MAKER.id },
      publisher: { "@id": MAKER.id },
      isPartOf: { "@id": WEBSITE_ID() },
      mainEntityOfPage: url,
      breadcrumb: { "@id": `${url}#breadcrumb` },
    },
    {
      "@type": "BreadcrumbList",
      "@id": `${url}#breadcrumb`,
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "All jobs", item: abs("/") },
        { "@type": "ListItem", position: 2, name: guide.headline, item: url },
      ],
    },
    ...faqNodes(url, guide.faq),
  ];
}

/** A subreddit's page: its open jobs as a list, about the subreddit itself, under the guide that ranks them. */
export function subredditGraph(sub: {
  path: string;
  name: string;
  description: string;
  guide: { path: string; name: string };
  jobs: Job[];
  /** When the job list was last synced, so the page's figures date from then. */
  modified?: string | null;
}): Node[] {
  const url = abs(sub.path);
  return [
    {
      "@type": "CollectionPage",
      "@id": url,
      url,
      name: `r/${sub.name} hiring posts`,
      description: sub.description,
      inLanguage: "en-GB",
      isPartOf: { "@id": WEBSITE_ID() },
      ...(sub.modified ? { dateModified: sub.modified } : {}),
      about: { "@type": "Thing", name: `r/${sub.name}`, sameAs: `https://www.reddit.com/r/${sub.name}/` },
      breadcrumb: { "@id": `${url}#breadcrumb` },
      mainEntity: {
        "@type": "ItemList",
        numberOfItems: sub.jobs.length,
        itemListElement: sub.jobs.map((job, i) => ({
          "@type": "ListItem",
          position: i + 1,
          url: abs(`/jobs/${job.id}`),
          name: job.jobTitle,
        })),
      },
    },
    {
      "@type": "BreadcrumbList",
      "@id": `${url}#breadcrumb`,
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "All jobs", item: abs("/") },
        { "@type": "ListItem", position: 2, name: sub.guide.name, item: abs(sub.guide.path) },
        { "@type": "ListItem", position: 3, name: `r/${sub.name}`, item: url },
      ],
    },
  ];
}

/** A category's page (/remote, /roles/<slug>): its open jobs as a list, under the homepage. */
export function categoryGraph(cat: {
  path: string;
  name: string;
  description: string;
  jobs: Job[];
  modified?: string | null;
  /** The page above it in the breadcrumb, e.g. /remote above a country's hub. */
  parent?: { name: string; path: string };
  faq?: Faq;
}): Node[] {
  const url = abs(cat.path);
  const crumbs = [{ name: "All jobs", item: abs("/") }, ...(cat.parent ? [{ name: cat.parent.name, item: abs(cat.parent.path) }] : []), { name: cat.name, item: url }];
  return [
    {
      "@type": "CollectionPage",
      "@id": url,
      url,
      name: `${cat.name} from Reddit`,
      description: cat.description,
      inLanguage: "en-GB",
      ...(cat.modified ? { dateModified: cat.modified } : {}),
      isPartOf: { "@id": WEBSITE_ID() },
      breadcrumb: { "@id": `${url}#breadcrumb` },
      mainEntity: {
        "@type": "ItemList",
        numberOfItems: cat.jobs.length,
        itemListElement: cat.jobs.map((job, i) => ({
          "@type": "ListItem",
          position: i + 1,
          url: abs(`/jobs/${job.id}`),
          name: job.jobTitle,
        })),
      },
    },
    {
      "@type": "BreadcrumbList",
      "@id": `${url}#breadcrumb`,
      itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, ...c })),
    },
    ...faqNodes(url, cat.faq),
  ];
}

/** One page of the all-jobs archive: a collection of its jobs, under the homepage. */
export function archiveGraph(page: { path: string; page: number; jobs: Job[] }): Node[] {
  const url = abs(page.path);
  return [
    {
      "@type": "CollectionPage",
      "@id": url,
      url,
      name: page.page > 1 ? `All open jobs from Reddit, page ${page.page}` : "All open jobs from Reddit",
      inLanguage: "en-GB",
      isPartOf: { "@id": WEBSITE_ID() },
      breadcrumb: { "@id": `${url}#breadcrumb` },
      mainEntity: {
        "@type": "ItemList",
        numberOfItems: page.jobs.length,
        itemListElement: page.jobs.map((job, i) => ({
          "@type": "ListItem",
          position: i + 1,
          url: abs(`/jobs/${job.id}`),
          name: job.jobTitle,
        })),
      },
    },
    {
      "@type": "BreadcrumbList",
      "@id": `${url}#breadcrumb`,
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: abs("/") },
        { "@type": "ListItem", position: 2, name: "All jobs", item: abs("/all-jobs") },
        ...(page.page > 1 ? [{ "@type": "ListItem", position: 3, name: `Page ${page.page}`, item: url }] : []),
      ],
    },
  ];
}

/** The stats page: a WebPage about a Dataset (aggregate counts, as a CSV) by the maker, plus its breadcrumb. */
export function statsGraph(page: {
  path: string;
  name: string;
  description: string;
  modified: string;
  license: string;
  csvPath: string;
  keywords: string[];
  faq?: Faq;
}): Node[] {
  const url = abs(page.path);
  return [
    {
      "@type": "WebPage",
      "@id": url,
      url,
      name: page.name,
      description: page.description,
      inLanguage: "en-GB",
      dateModified: page.modified,
      isPartOf: { "@id": WEBSITE_ID() },
      mainEntity: { "@id": `${url}#dataset` },
      breadcrumb: { "@id": `${url}#breadcrumb` },
    },
    {
      "@type": "Dataset",
      "@id": `${url}#dataset`,
      url,
      name: page.name,
      description: page.description,
      inLanguage: "en-GB",
      keywords: page.keywords,
      creator: { "@id": MAKER.id },
      license: page.license,
      isAccessibleForFree: true,
      dateModified: page.modified,
      isPartOf: { "@id": WEBSITE_ID() },
      distribution: { "@type": "DataDownload", encodingFormat: "text/csv", contentUrl: abs(page.csvPath) },
    },
    {
      "@type": "BreadcrumbList",
      "@id": `${url}#breadcrumb`,
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "All jobs", item: abs("/") },
        { "@type": "ListItem", position: 2, name: page.name, item: url },
      ],
    },
    ...faqNodes(url, page.faq),
  ];
}

/** Job page: a WebPage about the Reddit post, plus its breadcrumb. */
export function jobGraph(job: Job): Node[] {
  const url = abs(`/jobs/${job.id}`);
  return [
    {
      "@type": "WebPage",
      "@id": url,
      url,
      name: job.jobTitle,
      description: job.summary,
      isPartOf: { "@id": WEBSITE_ID() },
      ...(job.postedAt ? { datePublished: job.postedAt } : {}),
      about: { "@type": "SocialMediaPosting", headline: job.redditTitle, url: job.redditUrl },
      breadcrumb: { "@id": `${url}#breadcrumb` },
    },
    {
      "@type": "BreadcrumbList",
      "@id": `${url}#breadcrumb`,
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "All jobs", item: abs("/") },
        { "@type": "ListItem", position: 2, name: job.jobTitle, item: url },
      ],
    },
  ];
}

/** A plain page such as /about or /privacy: a WebPage (or a subtype like AboutPage) on the site, plus its breadcrumb. */
export function pageGraph(page: {
  type: "AboutPage" | "WebPage";
  path: string;
  name: string;
  description: string;
  modified?: string;
  faq?: Faq;
}): Node[] {
  const url = abs(page.path);
  return [
    {
      "@type": page.type,
      "@id": url,
      url,
      name: page.name,
      description: page.description,
      inLanguage: "en-GB",
      ...(page.modified ? { dateModified: page.modified } : {}),
      isPartOf: { "@id": WEBSITE_ID() },
      ...(page.type === "AboutPage" ? { about: { "@id": WEBSITE_ID() }, author: { "@id": MAKER.id } } : {}),
      breadcrumb: { "@id": `${url}#breadcrumb` },
    },
    {
      "@type": "BreadcrumbList",
      "@id": `${url}#breadcrumb`,
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "All jobs", item: abs("/") },
        { "@type": "ListItem", position: 2, name: page.name, item: url },
      ],
    },
    ...faqNodes(url, page.faq),
  ];
}

/** A free tool on the site, such as the scam checker: a WebPage whose main entity is a WebApplication, plus its breadcrumb. */
export function toolGraph(tool: {
  path: string;
  name: string;
  description: string;
  published: string;
  modified?: string;
  image: string;
  /** What it does, as short phrases (schema.org featureList). */
  features: string[];
  faq?: Faq;
}): Node[] {
  const url = abs(tool.path);
  return [
    {
      "@type": "WebPage",
      "@id": url,
      url,
      name: tool.name,
      description: tool.description,
      inLanguage: "en-GB",
      datePublished: tool.published,
      ...(tool.modified ? { dateModified: tool.modified } : {}),
      isPartOf: { "@id": WEBSITE_ID() },
      mainEntity: { "@id": `${url}#app` },
      breadcrumb: { "@id": `${url}#breadcrumb` },
    },
    {
      "@type": "WebApplication",
      "@id": `${url}#app`,
      url,
      name: tool.name,
      description: tool.description,
      image: abs(tool.image),
      applicationCategory: "SecurityApplication",
      operatingSystem: "Any (runs in the browser)",
      browserRequirements: "Requires JavaScript.",
      isAccessibleForFree: true,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      featureList: tool.features,
      author: { "@id": MAKER.id },
      publisher: { "@id": MAKER.id },
      isPartOf: { "@id": WEBSITE_ID() },
    },
    {
      "@type": "BreadcrumbList",
      "@id": `${url}#breadcrumb`,
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "All jobs", item: abs("/") },
        { "@type": "ListItem", position: 2, name: tool.name, item: url },
      ],
    },
    ...faqNodes(url, tool.faq),
  ];
}
