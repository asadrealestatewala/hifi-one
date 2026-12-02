import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SeoArticle, seoMetadata } from "../../../_components/SeoArticle";
import { seoPage, seoPages } from "../../../_content/seo";

export const dynamicParams = false;
export function generateStaticParams() {
  return seoPages("solution").map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const page = seoPage("solution", (await params).slug);
  return page ? seoMetadata(page) : {};
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const page = seoPage("solution", (await params).slug);
  if (!page) notFound();
  return <SeoArticle page={page} />;
}
