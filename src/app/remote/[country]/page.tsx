import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CategoryPage, categoryMetadata } from "@/components/CategoryPage";
import { countryCategory, COUNTRIES } from "@/lib/countries";

export const dynamicParams = false;

export function generateStaticParams() {
  return COUNTRIES.map((c) => ({ country: c.slug }));
}

export async function generateMetadata({ params }: PageProps<"/remote/[country]">): Promise<Metadata> {
  const cat = countryCategory((await params).country);
  if (!cat) return { title: "Country not found", robots: { index: false } };
  return categoryMetadata(cat);
}

export default async function CountryPage({ params }: PageProps<"/remote/[country]">) {
  const cat = countryCategory((await params).country);
  if (!cat) notFound();
  return <CategoryPage cat={cat} />;
}
