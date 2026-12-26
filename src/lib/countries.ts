// Hub pages under /remote for the countries and regions our readers apply from: /remote/pakistan, /remote/nigeria
// and so on. Each lists the remote jobs open worldwide plus the ones that name the place, with an answer up top and a
// short FAQ in the words people search with. The questions are phrased the way people ask them in posts on the job
// subreddits we read (r/RemoteJobs, r/hiringpakistan, r/remotejs and others), not the way we'd word them. Start from the places the job data names most, and add one only once the
// ones here get traffic.
//
// Payment advice changes often (PayPal, Wise and the rest add and drop countries), so the answers name the options
// and tell people to check, rather than promising any one of them works.

import type { CategoryProfile, PlaceProfile } from "./categories";

export const SOUTH_ASIA = ["South Asia", "Asia", "APAC", "Asia Pacific", "Asia-Pacific"];

export const AFRICAN_COUNTRIES = [
  "Nigeria", "Kenya", "Ghana", "Uganda", "Cameroon", "South Africa", "Egypt", "Morocco", "Ethiopia", "Rwanda",
  "Tanzania", "Zambia", "Zimbabwe", "Senegal", "Tunisia", "Algeria", "Ivory Coast", "Côte d'Ivoire", "Botswana",
  "Namibia", "Malawi", "Mozambique", "Benin", "Togo", "Sierra Leone", "Liberia", "Gambia", "Mauritius",
];
export const AFRICA = ["Africa", "Sub-Saharan Africa", "West Africa", "East Africa", "North Africa", "Southern Africa", "Central Africa"];

export const LATAM_COUNTRIES = [
  "Mexico", "Brazil", "Argentina", "Colombia", "Peru", "Chile", "Uruguay", "Paraguay", "Bolivia", "Ecuador",
  "Venezuela", "Costa Rica", "Guatemala", "Honduras", "El Salvador", "Nicaragua", "Panama", "Dominican Republic",
];

export const LATAM = ["Latin America", "LATAM", "LatAm", "South America", "Central America", "Americas"];

/** The FAQ entry every hub has: what we count, so the number at the top can be trusted. */
const whatCounts = (place: string, wider: string) => ({
  q: `Does "remote" mean I can apply from ${place}?`,
  a: `Not always. Many remote posts are open only to the US, Canada, the UK or the EU, even when the title just says "remote". On this page, a remote post counts if it says anyone, anywhere can apply, or if it names ${place}${wider}. Posts that only say "remote" without any location rules are left out, because many of them turn out to be US-only once you ask. Our grader reads every post for this, so check the post itself before you apply.`,
});

const NEVER_PAY = {
  q: "How do you know if a remote job is legit?",
  a: "A real employer never asks you to pay: no registration fee, no training fee, no buying equipment from them. Be wary of pay that's high for very little work (liking posts, \"reviewing\" products, chatting), and of anyone who moves you to Telegram or WhatsApp before saying who they are. Every job here is checked for these signs, and likely scams are hidden.",
};

type Hub = Pick<CategoryProfile, "blurb" | "about" | "tips"> & { slug: string; place: PlaceProfile };

const hub = ({ slug, place, ...p }: Hub): CategoryProfile => ({
  slug,
  path: `/remote/${slug}`,
  role: null,
  // The page uses the live link from categoryLive(), with the region values its jobs actually use.
  boardHref: "/?mode=remote",
  noun: `remote jobs in ${place.name}`,
  name: `Remote jobs in ${place.name}`,
  place,
  ...p,
});

export const COUNTRIES: CategoryProfile[] = [
  hub({
    slug: "pakistan",
    place: {
      name: "Pakistan",
      regions: SOUTH_ASIA,
      faq: [
        {
          q: "Can I work for US clients from Pakistan?",
          a: "Yes, as long as the job is open to you. Plenty of US companies and founders hire contractors in Pakistan, especially for development, design, video editing and virtual assistant work. When a post says \"US only\", it's usually about payroll and tax, not skill, so don't apply to those, but contract and freelance posts are often open to anyone.",
        },
        {
          q: "PayPal doesn't work in Pakistan, so how do freelancers get paid?",
          a: "PayPal doesn't let Pakistani residents receive money, so most freelancers use Payoneer, which gives you US, UK or EU account details a client can pay into, and then withdraw to a Pakistani bank. A direct bank wire (SWIFT) to your own account also works. Wise has changed what it allows for Pakistani residents, so check its site before you count on it. Agree on the method before you start work.",
        },
        {
          q: "Does anyone actually get hired from r/hiringpakistan?",
          a: "Yes. Many of its posts are real jobs, and it's one of the busiest boards for remote work open to Pakistanis. It gets the same scams as everywhere else, though, so we grade its posts the same way. If a post asks you to pay anything to get the job, skip it.",
        },
        whatCounts("Pakistan", ', or a wider region that includes it, like "South Asia" or "APAC"'),
        NEVER_PAY,
      ],
    },
    blurb: "Remote jobs from Reddit that you can apply for from Pakistan: the ones open worldwide, plus the ones that name Pakistan.",
    about: [
      "Most remote posts on Reddit don't say who can apply, and many that do are open only to the US, Canada, the UK or the EU. This page keeps the two kinds that work from Pakistan: posts that say anyone, anywhere can apply, and posts that name Pakistan or a region that includes it.",
      "Pakistan is one of the countries remote posts name most often, mostly thanks to r/hiringpakistan, where local and overseas employers post remote roles for Pakistani applicants. The worldwide posts come from everywhere else: r/forhire, r/RemoteJobs, the developer boards and the small-gig boards.",
      "The work is mixed: web and app development, design, video editing, content writing, virtual assistants and sales. Pay is often in US dollars when the employer is overseas, and in rupees on local posts.",
    ],
    tips: [
      "Ask how you'll be paid before you do any work, and say up front that PayPal doesn't work in Pakistan.",
      "Quote in US dollars for overseas clients, and check the time zone they expect you to work in.",
      "Don't claim to be somewhere you're not to get past a \"US only\" rule. It usually ends at the payment step, or with a closed account.",
    ],
  }),
  hub({
    slug: "india",
    place: {
      name: "India",
      regions: [...SOUTH_ASIA, "Kerala"],
      faq: [
        {
          q: "Is it really possible to earn more working remotely for a US company from India?",
          a: "It can be. Overseas clients often pay contractors in India well above local rates, especially for software, AI and design work, and India is one of the countries remote posts name most. Most of these are contract roles, so there are no benefits and you handle your own tax, and many clients want some overlap with US or European working hours.",
        },
        {
          q: "How do I receive payments from foreign clients in India?",
          a: "Common routes are a direct bank wire to your Indian account, Payoneer, Wise, and PayPal, which works in India but is slower and costlier for business payments. Your bank may ask for an invoice and a purpose code for export of services, so send a proper invoice with every payment. Fees and rules change, so compare them before you pick one.",
        },
        whatCounts("India", ', or a wider region that includes it, like "South Asia" or "APAC"'),
        NEVER_PAY,
      ],
    },
    blurb: "Remote jobs from Reddit that you can apply for from India: the ones open worldwide, plus the ones that name India.",
    about: [
      "Most remote posts on Reddit don't say who can apply, and many that do are open only to the US, Canada, the UK or the EU. This page keeps the two kinds that work from India: posts that say anyone, anywhere can apply, and posts that name India or a region that includes it.",
      "India is one of the countries remote posts name most. The jobs come from the developer boards (r/developerjobs, r/PythonJobs, r/remotejs), the general boards like r/forhire and r/hiring, and the small-gig boards.",
      "Software and AI work make up a big share, alongside design, writing, video editing and virtual assistant roles.",
    ],
    tips: [
      "Check the hours. A US client may want you online for part of their day, which is late evening in India.",
      "Invoice every payment, even small ones. Your bank will likely ask for it.",
      "Be careful with \"assessments\" that ask you to install software or run code from a stranger. Fake interviews are a known way to steal passwords and crypto wallets.",
    ],
  }),
  hub({
    slug: "philippines",
    place: {
      name: "the Philippines",
      regions: ["Philippines", "Southeast Asia", "South East Asia", "SEA", "Asia", "APAC", "Asia Pacific", "Asia-Pacific"],
      faq: [
        {
          q: "Where can I find remote jobs that hire Filipinos?",
          a: "On Reddit, this page collects them: every remote post from the job subreddits we read that's open worldwide or names the Philippines. The Philippines is one of the biggest sources of remote virtual assistants, customer support and admin staff for US and Australian businesses, and many posts name it directly. Most are contractor roles paid hourly or monthly.",
        },
        {
          q: "Wise, Payoneer or PayPal: what's best for getting paid in the Philippines?",
          a: "Most Filipino freelancers use Wise, Payoneer or PayPal, and withdraw to a local bank or an e-wallet like GCash or Maya. Wise is usually the cheapest of the three and PayPal the most expensive, but PayPal is the one clients most often already have. Make sure the name on every account matches, or withdrawals can get stuck.",
        },
        whatCounts("the Philippines", ', or a wider region that includes it, like "Southeast Asia" or "APAC"'),
        NEVER_PAY,
      ],
    },
    blurb: "Remote jobs from Reddit that you can apply for from the Philippines: the ones open worldwide, plus the ones that name the Philippines.",
    about: [
      "Most remote posts on Reddit don't say who can apply, and many that do are open only to the US, Canada, the UK or the EU. This page keeps the two kinds that work from the Philippines: posts that say anyone, anywhere can apply, and posts that name the Philippines or a region that includes it.",
      "Posts that name the Philippines are mostly virtual assistant, customer support, admin, bookkeeping and social media roles, often for small US and Australian businesses. The worldwide posts add development, design, writing and video editing.",
    ],
    tips: [
      "Ask for the hours in writing. Many VA roles want you on US hours, which means night shifts in Manila.",
      "Agree on a monthly or hourly rate before a trial period, and get paid for the trial.",
      "Never pay a \"training fee\" or buy a starter kit. Real VA jobs don't charge you to start.",
    ],
  }),
  hub({
    slug: "nigeria",
    place: {
      name: "Nigeria",
      regions: AFRICA,
      faq: [
        {
          q: "How can I land my first remote job from Nigeria?",
          a: "Apply only to the jobs that are open to you. Few posts name Nigeria directly, but posts open worldwide or open to Africa are, and those are what this page lists. Skip posts limited to the US or Europe: they usually can't pay or contract with someone in Nigeria. Small paid tasks on r/slavelabour and r/DoneDirtCheap are a common way to get a first client and a first review.",
        },
        {
          q: "How do I get paid in dollars in Nigeria?",
          a: "Payoneer is the most common way. It gives you account details a client can pay into, and you can withdraw to a domiciliary account. USD account apps like Grey are popular too. PayPal accounts in Nigeria have limits on receiving, and Wise's support for Nigeria has changed, so check both before you rely on them. Agree on the method with the client before you start.",
        },
        {
          q: "Why do some posts say they can't hire from Nigeria?",
          a: "Usually it's about payments and compliance on their side, not about you. Don't hide your location to get past it: the job tends to fall apart at the payment step, and some platforms close accounts for it.",
        },
        whatCounts("Nigeria", ', or Africa or a part of it, like "West Africa"'),
        NEVER_PAY,
      ],
    },
    blurb: "Remote jobs from Reddit that you can apply for from Nigeria: the ones open worldwide, plus the ones that name Nigeria or Africa.",
    about: [
      "Most remote posts on Reddit don't say who can apply, and many that do are open only to the US, Canada, the UK or the EU. This page keeps the two kinds that work from Nigeria: posts that say anyone, anywhere can apply, and posts that name Nigeria or Africa.",
      "Few posts name Nigeria directly, so most of the list is worldwide jobs: development, design, writing, video editing, virtual assistants and AI training work, from r/forhire, r/RemoteJobs, the developer boards and the small-gig boards.",
    ],
    tips: [
      "Ask how you'll be paid before you do any work, and say which methods work for you in Nigeria.",
      "Quote in US dollars, and agree whether fees come out of your side or theirs.",
      "Be wary of crypto payment offers from strangers and of \"jobs\" that ask you to receive and forward money. That's money laundering, and it's you who takes the risk.",
    ],
  }),
  hub({
    slug: "africa",
    place: {
      name: "Africa",
      regions: [...AFRICA, ...AFRICAN_COUNTRIES],
      faq: [
        {
          q: "How hard is it to find a fully remote job from Africa?",
          a: "Harder than it should be, because most remote posts are limited to the US, Canada, the UK or the EU, or don't say who can apply. The realistic targets are the posts open worldwide or open to Africa. This page lists the remote jobs on Reddit that say anyone, anywhere can apply, plus the ones that name Africa or an African country. A few posts are aimed at Africa on purpose, for the time zone overlap with Europe or for specific language skills.",
        },
        {
          q: "How do I get paid from abroad in Africa?",
          a: "It depends on the country. Payoneer works across most of Africa. Kenya has PayPal to M-Pesa, South Africa has PayPal and Wise, and Nigeria and Ghana have USD account apps like Grey. Check what your country supports before you agree a method with a client.",
        },
        whatCounts("Africa", ", or any African country or region"),
        NEVER_PAY,
      ],
    },
    blurb: "Remote jobs from Reddit that you can apply for from anywhere in Africa: the ones open worldwide, plus the ones that name Africa or an African country.",
    about: [
      "Most remote posts on Reddit don't say who can apply, and many that do are open only to the US, Canada, the UK or the EU. This page keeps the two kinds that work from Africa: posts that say anyone, anywhere can apply, and posts that name Africa or a country in it.",
      "Country boards like r/Nigeria, r/Kenya and r/Uganda share jobs too, but most of the remote hiring comes from r/forhire, r/RemoteJobs, the developer boards and the small-gig boards, and that's what this list is built from.",
    ],
    tips: [
      "Mention your time zone. For European clients, it's often a plus.",
      "Ask how you'll be paid before you do any work, and say which methods work in your country.",
      "Never pay a fee to get a job, and never receive and forward money for an \"employer\".",
    ],
  }),
  hub({
    slug: "latin-america",
    place: {
      name: "Latin America",
      regions: [...LATAM, ...LATAM_COUNTRIES],
      faq: [
        {
          q: "Why do so many US companies hire remote from Latin America?",
          a: "Time zones. Most of Latin America shares working hours with the US, which Asia and Africa can't, so a lot of posts ask for \"LATAM\" by name, especially for development, design and support roles.",
        },
        {
          q: "How do I get paid by US clients in Latin America without losing it all to PayPal fees?",
          a: "PayPal works across Latin America, but withdrawal fees and its exchange rate take a big cut. Common alternatives are Wise, Payoneer, a contractor platform like Deel, or a US bank account through a fintech app. Ask the client to pay there, and agree on the currency and who pays the fees before you start.",
        },
        whatCounts("Latin America", ", or a country in it, or \"the Americas\""),
        NEVER_PAY,
      ],
    },
    blurb: "Remote jobs from Reddit that you can apply for from Latin America: the ones open worldwide, plus the ones that name LATAM or a Latin American country.",
    about: [
      "Most remote posts on Reddit don't say who can apply, and many that do are open only to the US, Canada, the UK or the EU. This page keeps the two kinds that work from Latin America: posts that say anyone, anywhere can apply, and posts that name Latin America or a country in it.",
      "Posts that name Latin America are mostly software, design and support roles at US companies that want overlap with their working day. Some ask for Spanish or Portuguese as well as English.",
    ],
    tips: [
      "Say which time zone you're in up front. For US clients it's the main reason to hire in Latin America.",
      "Quote in US dollars and agree on how you'll be paid before the first invoice.",
      "A paid trial is normal. An unpaid one that's really the work isn't.",
    ],
  }),
];

export function countryCategory(slug: string): CategoryProfile | undefined {
  return COUNTRIES.find((c) => c.slug === slug);
}
