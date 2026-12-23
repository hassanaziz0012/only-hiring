// Adult posts stay off the homepage and every other list, while ordinary jobs that mention adults or an 18+ age limit
// stay on. The rule is isAdultText() in src/lib/adult.ts; the phrases below come from real posts.

import { expect, test } from "@playwright/test";
import { quietNewsletterPrompt, visitorIp } from "./env";
import { SAMPLE_JOBS } from "./sample-jobs";
import { isAdultText } from "../src/lib/adult";

const { adult, safeRemote } = SAMPLE_JOBS;

let counter = 0;
let address = "";

test.beforeEach(async ({ context }, testInfo) => {
  address = visitorIp(17, testInfo.workerIndex, counter++);
  await context.setExtraHTTPHeaders({ "cf-connecting-ip": address });
  await quietNewsletterPrompt(context);
});

for (const text of [
  "Warhammer 40K Erotica Writer",
  "Manage and schedule content across adult social media platforms",
  "OnlyFans",
  "FetLife",
  "Research potential clients for an adult content management and moderation service",
  "Posting for existing adult giantess comics on X and DeviantArt",
  "Romance scripts for an adult audio platform",
  "Animations for an adult-oriented game or content project",
  "Casual voice messages for an adult subscription platform",
  "Writing dialogue and scenes for an 18+ boys love webcomic",
  "NSFW writing",
]) {
  test(`adult: ${text}`, () => expect(isAdultText(text)).toBe(true));
}

for (const text of [
  "Remove background people while retaining two adults and children",
  "3D characters representing toddlers, children, teenagers and older adults",
  "Detailed fantasy clothing design, adult male character work, and commercial streaming usage rights",
  "Redesign a conference booklet for an adult education event",
  "A theatre production with adults with disabilities",
  "Authorized likenesses of consenting adults",
  "Illustrator for young adult comics",
  "[Hiring] US residents 18+, video hosts wanted",
  "Applicants must be 18+ and based in Melbourne",
  "UGC: 18+ content creators for a skincare brand",
]) {
  test(`not adult: ${text}`, () => expect(isAdultText(text)).toBe(false));
}

test("an adult post is on none of the lists, and an ordinary one is on all of them", async ({ page, request }) => {
  const headers = { "cf-connecting-ip": address };
  for (const path of ["/", "/api/board", "/all-jobs", "/remote", "/r/forhire", "/index.md", "/feed.xml", "/sitemap.xml"]) {
    const body = await (await request.get(path, { headers })).text();
    expect(body, path).toContain(safeRemote.id);
    expect(body, path).not.toContain(adult.id);
  }

  // Nor does a search on the board bring it up.
  await page.goto(`/?q=${encodeURIComponent(adult.title)}`);
  await expect(page.getByRole("heading", { name: "nothing matches" })).toBeVisible();

  // Its own page still opens, and asks search engines not to list it.
  await page.goto(`/jobs/${adult.id}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(adult.title);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, follow");
});
