import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import Script from "next/script";
import { AccountLayer } from "@/components/account/AccountLayer";
import { ErrorReporting } from "@/components/ErrorReporting";
import { FeedbackDialog } from "@/components/FeedbackNav";
import { NewsletterPrompt } from "@/components/newsletter/NewsletterPrompt";
import { SiteFooter } from "@/components/SiteFooter";
import { UtmCapture } from "@/components/UtmCapture";
import { googleSignInEnabled } from "@/lib/google-sign-in";
import { JsonLd, siteGraph } from "@/lib/jsonld";
import { SITE_DESCRIPTION, SITE_NAME, siteUrl } from "@/lib/site";
import "./globals.css";

const pilcrow = localFont({
  src: [
    { path: "./fonts/PilcrowRounded-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/PilcrowRounded-500.woff2", weight: "500", style: "normal" },
    { path: "./fonts/PilcrowRounded-700.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-pilcrow",
  display: "swap",
});

// Set at build time by scripts/deploy.mjs. Without it there are no page-view counts.
const CF_ANALYTICS_TOKEN = process.env.NEXT_PUBLIC_CF_ANALYTICS_TOKEN;
// Google Analytics 4 measurement ID ("G-…"), also set at build time. It goes into an inline script, so anything
// that isn't shaped like an ID is ignored.
const GA_ID = /^G-[A-Z0-9]+$/.test(process.env.NEXT_PUBLIC_GA_ID ?? "") ? process.env.NEXT_PUBLIC_GA_ID : undefined;

// Leads with the name, so searches for "only hiring" match the site itself, then aims at "reddit job board" and
// "reddit hiring posts". The slogan stays in the H1.
const HOME_TITLE = `${SITE_NAME}: Reddit job board with scam-checked hiring posts`;

export const metadata: Metadata = {
  metadataBase: siteUrl(),
  title: {
    default: HOME_TITLE,
    template: `%s | ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    title: HOME_TITLE,
    description: SITE_DESCRIPTION,
    url: "/",
    locale: "en_GB",
  },
  twitter: {
    card: "summary_large_image",
    title: HOME_TITLE,
    description: SITE_DESCRIPTION,
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#c3edce" },
    { media: "(prefers-color-scheme: dark)", color: "#1b3826" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-GB" className={pilcrow.variable}>
      <body className="flex min-h-svh flex-col">
        <ErrorReporting />
        <a
          href="#main"
          className="sr-only-focusable fixed top-2 left-2 z-50 bg-accent px-4 py-2 font-bold text-accent-ink"
        >
          Skip to content
        </a>
        <div className="flex-1">{children}</div>
        <SiteFooter />
        <AccountLayer googleEnabled={googleSignInEnabled()} />
        <FeedbackDialog />
        <NewsletterPrompt />
        <UtmCapture />
        {CF_ANALYTICS_TOKEN && (
          // Cloudflare Web Analytics: cookieless page-view counts. The token is public (it's in every page).
          <script
            defer
            src="https://static.cloudflareinsights.com/beacon.min.js"
            data-cf-beacon={JSON.stringify({ token: CF_ANALYTICS_TOKEN })}
          />
        )}
        {GA_ID && (
          // Google Analytics 4. Its default "enhanced measurement" also counts client-side navigations as page views
          // and records clicks on outbound links (the Reddit posts).
          //
          // The queue is there from the start, so an event sent before Google's script has loaded (a confirm link's
          // landing page sends one at once) waits for it instead of getting lost.
          <>
            <script
              dangerouslySetInnerHTML={{
                __html: `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag("js",new Date());gtag("config","${GA_ID}");`,
              }}
            />
            <Script src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`} strategy="lazyOnload" />
          </>
        )}
        <JsonLd data={siteGraph()} />
      </body>
    </html>
  );
}
