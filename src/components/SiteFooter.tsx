import Link from "next/link";
import { ARCHIVE_PATH } from "@/lib/archive";
import { CHANNELS_PATH } from "@/lib/channels";
import { REMOTE } from "@/lib/categories";
import { NEWSLETTER_PATH } from "@/lib/newsletter";
import { PRESS_PATH } from "@/lib/press";
import { SAFEST_PATH } from "@/lib/safest-subreddits";
import { SCAM_GUIDE_PATH } from "@/lib/scam-report";
import { SCAM_CHECKER_PATH } from "@/lib/scam-rules";
import { SITE_NAME, SOURCE_URL } from "@/lib/site";
import { STATS_PATH } from "@/lib/stats";
import { BEST_SUBS_PATH } from "@/lib/subreddits";
import { hasRemovalContact, RemovalContact } from "./RemovalContact";
import { Wordmark } from "./Wordmark";

/**
 * Launch-directory badges. Their free listings check this site's homepage for a followed link back to them, so
 * keep `href` exactly as given (no nofollow) or the listing loses its verification.
 */
const FEATURED_BADGES = [
  {
    href: "https://dropyoururl.app/p/onlyhiring?ref=cVrDl6guuk3brkNT",
    src: "https://dropyoururl.app/badge/cVrDl6guuk3brkNT.svg",
    alt: "Dropped on dropyoururl",
  },
  { href: "https://smollaunch.com", src: "https://smollaunch.com/badges/featured.svg", alt: "Featured on Smol Launch" },
  {
    href: "https://www.shipnlaunch.com/",
    src: "https://www.shipnlaunch.com/badges/featured-light.svg",
    alt: "Featured on ShipNLaunch",
  },
  {
    href: "https://www.listbulb.com/tools/only-hiring",
    src: "https://www.listbulb.com/featured-on-listbulb-light.svg",
    alt: "Featured on ListBulb",
  },
  {
    href: "https://www.betterlaunch.co/",
    src: "https://www.betterlaunch.co/badge-discover-dark.svg",
    alt: "Featured on Better Launch",
  },
  { href: "https://twelve.tools", src: "https://twelve.tools/badge1-light.svg", alt: "Featured on Twelve Tools" },
  {
    href: "https://peerpush.com/p/only-hiring",
    src: "https://peerpush.com/p/only-hiring/badge.png",
    alt: "Only Hiring on PeerPush",
  },
  {
    href: "https://startupslab.site/product/only-hiring",
    src: "https://cdn.startupslab.site/site-images/logos/badges/badge-light.png",
    alt: "Launched on Startups Lab",
  },
  {
    href: "https://capylaunch.com/tools/onlyhiring",
    src: "https://capylaunch.com/badge.svg?site=b4a8998f-5554-42be-823c-540a2c740eb9",
    alt: "Only Hiring - Featured on CapyLaunch",
  },
] as const;

export function SiteFooter() {
  return (
    <footer className="bg-pink text-pink-ink">
      <div className="shell pt-16 pb-8 md:pt-24">
        <div className="grid gap-x-10 gap-y-8 md:grid-cols-12">
          <section className="md:col-span-5" aria-labelledby="footer-verify">
            <h2 id="footer-verify" className="text-lead font-bold tracking-tight">
              Check the post before you apply
            </h2>
            <p className="mt-2 max-w-[46ch]">
              Read the original post on Reddit before you reply, and never pay anyone to get a job. Got an offer
              you&apos;re unsure about?{" "}
              <Link href={SCAM_CHECKER_PATH} className="link font-bold">
                Check it for scam signs
              </Link>
              .
            </p>
          </section>
          {hasRemovalContact() && (
            <section className="md:col-span-4" aria-labelledby="footer-removal">
              <h2 id="footer-removal" className="text-lead font-bold tracking-tight">
                Removal requests
              </h2>
              <RemovalContact
                lead="Wrote one of these posts and want it taken down?"
                className="mt-2 max-w-[40ch]"
              />
            </section>
          )}
          <nav className="md:col-span-3 md:col-start-10" aria-label="Footer">
            <ul className="space-y-4 text-lead font-bold tracking-tight">
              <li>
                <Link href="/" className="link tap">
                  All jobs
                </Link>
              </li>
              <li>
                <Link href={ARCHIVE_PATH} className="link tap">
                  Job archive
                </Link>
              </li>
              <li>
                <Link href="/about" className="link tap">
                  How it works
                </Link>
              </li>
              <li>
                <Link href={REMOTE.path} className="link tap">
                  Remote jobs
                </Link>
              </li>
              <li>
                <Link href={CHANNELS_PATH} className="link tap">
                  Country channels
                </Link>
              </li>
              <li>
                <Link href={BEST_SUBS_PATH} className="link tap">
                  Best subreddits for jobs
                </Link>
              </li>
              <li>
                <Link href={SAFEST_PATH} className="link tap">
                  Safest job subreddits
                </Link>
              </li>
              <li>
                <Link href={SCAM_CHECKER_PATH} className="link tap">
                  Job scam checker
                </Link>
              </li>
              <li>
                <Link href={SCAM_GUIDE_PATH} className="link tap">
                  Reddit job scams
                </Link>
              </li>
              <li>
                <Link href={STATS_PATH} className="link tap">
                  Stats
                </Link>
              </li>
              <li>
                <Link href="/about#ai-assistants" className="link tap">
                  Use in Claude or ChatGPT
                </Link>
              </li>
              <li>
                <Link href={PRESS_PATH} className="link tap">
                  Press
                </Link>
              </li>
              <li>
                <Link href="/privacy" className="link tap">
                  Privacy
                </Link>
              </li>
              <li>
                <Link href={NEWSLETTER_PATH} className="link tap">
                  Weekly email
                </Link>
              </li>
              <li>
                <a href="/feed.xml" className="link tap">
                  RSS feed
                </a>
              </li>
              {SOURCE_URL && (
                <li>
                  <a href={SOURCE_URL} className="link tap" target="_blank" rel="noopener noreferrer">
                    Source code
                  </a>
                </li>
              )}
            </ul>
          </nav>
        </div>

        <p className="mt-16 text-[clamp(3.5rem,20.6vw,19.6rem)] leading-[0.8]" aria-hidden="true">
          <Wordmark />
        </p>

        <p className="mt-8 max-w-[80ch] text-small">
          {SITE_NAME} is an independent project. It is not affiliated with, endorsed by or sponsored by Reddit, Inc.
          Reddit is a trademark of Reddit, Inc. Each listing links to its original post on Reddit.
        </p>

        <ul className="mt-8 flex flex-wrap items-center gap-3 opacity-70" aria-label="Featured on">
          {FEATURED_BADGES.map((badge) => (
            <li key={badge.href}>
              <a href={badge.href} target="_blank" rel="noopener">
                {/* eslint-disable-next-line @next/next/no-img-element -- third-party badge, served as-is */}
                <img src={badge.src} alt={badge.alt} height={32} loading="lazy" className="h-8 w-auto" />
              </a>
            </li>
          ))}
        </ul>
      </div>
    </footer>
  );
}
