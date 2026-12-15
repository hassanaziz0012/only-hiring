import { SITE_NAME, siteUrl } from "@/lib/site";
import { withUtm } from "@/lib/utm";
import { packFullTitle, packPath, packText, WEEKLY_FEED_PATH, WEEKLY_PATH } from "@/lib/weekly";
import { getWeeklyPacks } from "@/lib/weekly-data";
import { packDescription } from "@/lib/weekly-meta";

// RSS 2.0 feed of the weekly packs, one item a week (worldwide). Each item carries the ready-to-paste text, so a
// creator's feed reader or automation (IFTTT, Zapier, a Telegram bot) can repost it as it is.

export const dynamic = "force-static";

const FEED_SIZE = 12;

const escape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

// Feed readers' visits, as for the job feed (marketing/utm-conventions.md). The text inside each item keeps its own
// source=creator tags, since that's what gets reposted.
const FEED_UTM = { source: "rss", medium: "feed", campaign: "weekly-pack" };

export function GET() {
  const base = siteUrl();
  const url = (path: string) => new URL(path, base).toString();
  const packs = getWeeklyPacks().worldwide.slice(0, FEED_SIZE);

  const items = packs.map((pack) => {
    const text = packText(pack, base);
    const html = `<p>${escape(packDescription(pack))}</p><pre>${escape(text)}</pre>`;
    return `    <item>
      <title>${escape(packFullTitle(pack))}</title>
      <link>${escape(withUtm(url(packPath(pack.week)), FEED_UTM))}</link>
      <guid isPermaLink="true">${url(packPath(pack.week))}</guid>
      <pubDate>${new Date(pack.start).toUTCString()}</pubDate>
      <description>${escape(html)}</description>
      <enclosure url="${url(`${packPath(pack.week)}/card.png`)}" type="image/png" length="0" />
    </item>`;
  });

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escape(`${SITE_NAME}: remote jobs open worldwide, every week`)}</title>
    <link>${url(WEEKLY_PATH)}</link>
    <atom:link href="${url(WEEKLY_FEED_PATH)}" rel="self" type="application/rss+xml" />
    <description>${escape("Ten scam-checked remote jobs from Reddit that anyone, anywhere can apply for, every Monday. Free to repost with credit.")}</description>
    <language>en-GB</language>
    ${packs[0] ? `<lastBuildDate>${new Date(packs[0].start).toUTCString()}</lastBuildDate>` : ""}
${items.join("\n")}
  </channel>
</rss>
`;
  return new Response(xml, { headers: { "Content-Type": "application/rss+xml; charset=utf-8" } });
}
