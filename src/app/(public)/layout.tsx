import { asc, eq } from "drizzle-orm";
import { getDb, logDatabaseError, schema } from "@/db";
import { getSiteSettings } from "@/lib/settings";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { ScrollToTop } from "@/components/ScrollToTop";

export const dynamic = "force-dynamic";

export default async function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const settings = await getSiteSettings();
  let links: Array<{ id: number; title: string; url: string; category: string }> = [];
  try {
    const db = await getDb();
    links = await db
      .select({
        id: schema.externalLinks.id,
        title: schema.externalLinks.title,
        url: schema.externalLinks.url,
        category: schema.externalLinks.category,
      })
      .from(schema.externalLinks)
      .where(eq(schema.externalLinks.isActive, true))
      .orderBy(asc(schema.externalLinks.sortOrder), asc(schema.externalLinks.title));
  } catch (err) {
    logDatabaseError("PublicLayout externalLinks", err);
    links = [];
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#F5F4EE] text-[#202520]">
      <ScrollToTop />
      <SiteHeader orgName={settings.org_name} />
      <main className="flex-1">{children}</main>
      <SiteFooter settings={settings} externalLinks={links} />
    </div>
  );
}
