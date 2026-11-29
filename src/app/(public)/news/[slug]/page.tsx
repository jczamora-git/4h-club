import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { getDb } from "@/db";

export const dynamic = "force-dynamic";

export default async function ArticleDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const db = await getDb();
  const article = await db.query.articles.findFirst({
    where: (a) => and(eq(a.slug, slug), eq(a.isPublished, true)),
  });

  if (!article) {
    notFound();
  }

  return (
    <div className="bg-[#F7F6F0]">
      <div className="mx-auto max-w-[820px] px-4 py-12 sm:px-6 lg:px-8">
        <Link
          href="/news"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#18382B] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to News &amp; Activities
        </Link>

        <article className="mt-8 rounded-sm border border-[#18382B]/15 bg-white p-6 sm:p-10">
          <span className="text-xs font-semibold uppercase tracking-[0.14em] text-[#BD9455]">
            {article.category.replace("_", " ")}
          </span>
          <h1 className="mt-2 text-3xl font-semibold leading-tight tracking-tight text-[#18382B] sm:text-4xl">
            {article.title}
          </h1>
          <p className="mt-4 text-xs text-[#738269]">
            By {article.authorName} &middot;{" "}
            {new Date(article.publishedAt ?? article.createdAt).toLocaleDateString("en-US", {
              year: "numeric",
              month: "long",
              day: "numeric",
            })}
          </p>

          {article.imageUrl && (
            <img
              src={article.imageUrl}
              alt={article.title}
              className="mt-6 aspect-[16/9] w-full rounded-sm border border-[#18382B]/15 object-cover"
            />
          )}

          <p className="mt-6 border-l-2 border-[#BD9455] pl-4 font-serif text-lg leading-relaxed text-[#202923]">
            {article.excerpt}
          </p>

          <div className="mt-6 whitespace-pre-line text-base leading-relaxed text-[#202923]/90">
            {article.content}
          </div>
        </article>
      </div>
    </div>
  );
}
