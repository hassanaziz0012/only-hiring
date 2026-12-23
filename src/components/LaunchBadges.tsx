const HEIGHT = 32;

/**
 * Badges of the launch directories that list the site, shown at the foot of the homepage and on /press. Keep them on
 * the homepage: Twelve Tools may remove a listing without one there, and Better Launch and ShipNLaunch follow their
 * link to us only while they find theirs. They look for a followed link, so keep `href` exactly as given and don't
 * add nofollow. `width` is each image's at 32px tall, so the page doesn't move as they load.
 */
const FEATURED_BADGES = [
  {
    href: "https://dropyoururl.app/p/onlyhiring?ref=cVrDl6guuk3brkNT",
    src: "https://dropyoururl.app/badge/cVrDl6guuk3brkNT.svg",
    alt: "Dropped on dropyoururl",
    width: 112,
  },
  {
    href: "https://smollaunch.com",
    src: "https://smollaunch.com/badges/featured.svg",
    alt: "Featured on Smol Launch",
    width: 133,
  },
  {
    href: "https://www.shipnlaunch.com/",
    src: "https://www.shipnlaunch.com/badges/featured-light.svg",
    alt: "Featured on ShipNLaunch",
    width: 137,
  },
  {
    href: "https://www.listbulb.com/tools/only-hiring",
    src: "https://www.listbulb.com/featured-on-listbulb-light.svg",
    alt: "Featured on ListBulb",
    width: 96,
  },
  {
    href: "https://www.betterlaunch.co/",
    src: "https://www.betterlaunch.co/badge-discover-dark.svg",
    alt: "Featured on Better Launch",
    width: 115,
  },
  {
    href: "https://twelve.tools",
    src: "https://twelve.tools/badge1-light.svg",
    alt: "Featured on Twelve Tools",
    width: 118,
  },
  {
    href: "https://peerpush.com/p/only-hiring",
    src: "https://peerpush.com/p/only-hiring/badge.png",
    alt: "Only Hiring on PeerPush",
    width: 113,
  },
  {
    href: "https://startupslab.site/product/only-hiring",
    src: "https://cdn.startupslab.site/site-images/logos/badges/badge-light.png",
    alt: "Launched on Startups Lab",
    width: 113,
  },
  {
    href: "https://capylaunch.com/tools/onlyhiring",
    src: "https://capylaunch.com/badge.svg?site=b4a8998f-5554-42be-823c-540a2c740eb9",
    alt: "Only Hiring - Featured on CapyLaunch",
    width: 130,
  },
] as const;

export function LaunchBadges({ className = "" }: { className?: string }) {
  return (
    <ul className={`flex flex-wrap items-center gap-3 ${className}`}>
      {FEATURED_BADGES.map((badge) => (
        <li key={badge.href}>
          <a href={badge.href} target="_blank" rel="noopener">
            {/* eslint-disable-next-line @next/next/no-img-element -- third-party badge, served as-is */}
            <img src={badge.src} alt={badge.alt} width={badge.width} height={HEIGHT} loading="lazy" className="h-8 w-auto" />
          </a>
        </li>
      ))}
    </ul>
  );
}
