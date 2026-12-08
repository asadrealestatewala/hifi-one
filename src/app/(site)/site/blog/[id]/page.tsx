import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CtaBand, formatDate } from "../../../_components/Blocks";
import { Icon } from "../../../_components/Icon";
import { postById, postExcerpt, POSTS } from "../../../_content/blog";
import { COMPANY, SITE_URL } from "../../../_content/site";

export const dynamicParams = false;
export function generateStaticParams() {
  return POSTS.map((p) => ({ id: p.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const post = postById(Number((await params).id));
  if (!post) return {};
  const description = post.description ?? postExcerpt(post, 155);
  const image = { url: post.cover.src, width: post.cover.width, height: post.cover.height, alt: post.cover.alt ?? post.title };
  return {
    title: post.title,
    description,
    keywords: post.keywords,
    alternates: { canonical: `/site/blog/${post.slug}` },
    openGraph: { type: "article", title: post.title, description, publishedTime: post.date, images: [image] },
    twitter: { card: "summary_large_image", title: post.title, description, images: [post.cover.src] },
  };
}

export default async function PostPage({ params }: { params: Promise<{ id: string }> }) {
  const post = postById(Number((await params).id));
  if (!post) notFound();
  const jsonLd = {
    "@context": "https://schema.org", "@type": "NewsArticle", headline: post.title, datePublished: post.date,
    description: post.description ?? postExcerpt(post, 155),
    ...(post.keywords ? { keywords: post.keywords.join(", ") } : {}),
    image: [`${SITE_URL}${post.cover.src}`],
    mainEntityOfPage: `${SITE_URL}/site/blog/${post.slug}`,
    author: { "@type": "Organization", name: COMPANY, url: SITE_URL },
    publisher: { "@type": "Organization", name: COMPANY, url: SITE_URL },
  };
  let firstImage = true;
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <section className="hs-section">
        <article className="hs-container hs-article">
          <nav aria-label="Breadcrumb">
            <ol className="hs-crumbs"><li><Link href="/site/blog">News &amp; media</Link></li></ol>
          </nav>
          <h1>{post.title}</h1>
          <p className="hs-meta" style={{ marginBottom: 28 }}><Icon name="calendar" size={15} /> <time dateTime={post.date}>{formatDate(post.date)}</time></p>
          <div className="hs-prose">
            {post.blocks.map((b, i) => {
              if (b.type === "image") {
                const priority = firstImage;
                firstImage = false;
                return <figure key={i}><Image src={b.src} alt={b.alt ?? ""} width={b.width} height={b.height} sizes="(max-width: 760px) 100vw, 586px" priority={priority} /></figure>;
              }
              if (b.type === "list") {
                return <ul key={i}>{b.items.map((t) => <li key={t}><Icon name="check" size={16} /> <span>{t}</span></li>)}</ul>;
              }
              if (b.type === "gallery") {
                return (
                  <div key={i} className="hs-post-gallery">
                    {b.images.map((g) => <figure key={g.src}><Image src={g.src} alt={g.alt ?? ""} width={g.width} height={g.height} sizes="(max-width: 760px) 100vw, 360px" /></figure>)}
                  </div>
                );
              }
              if (b.type === "video") {
                return (
                  <figure key={i} className="hs-post-video">
                    <video controls playsInline preload="metadata" poster={b.poster} width={b.width} height={b.height} aria-label={b.title}>
                      <source src={b.src} type="video/mp4" />
                      {b.captions && <track kind="captions" src={b.captions} srcLang="en" label="English" default />}
                    </video>
                  </figure>
                );
              }
              if (b.type === "store") {
                return (
                  <p key={i} className="hs-post-store">
                    <a href={b.href} target="_blank" rel="noopener noreferrer" aria-label={b.label}>
                      <Image src="/site/images/google-play-badge.png" alt="" width={188} height={56} />
                    </a>
                  </p>
                );
              }
              return b.type === "heading" ? <h2 key={i}>{b.text}</h2> : <p key={i}>{b.text}</p>;
            })}
          </div>
          <p style={{ marginTop: 40 }}><Link href="/site/blog" className="hs-link"><Icon name="back" size={16} /> All news</Link></p>
        </article>
      </section>
      <CtaBand title="Work with a team that delivers globally" />
    </>
  );
}
