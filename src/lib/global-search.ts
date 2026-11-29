import { and, desc, eq, notLike } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getSiteSettings } from "@/lib/settings";
import { calculateAgeFromBirthDate } from "@/lib/validation";

export type SearchResultType =
  | "chapter"
  | "event"
  | "news"
  | "farm"
  | "org_chart"
  | "resource"
  | "page";

export interface GlobalSearchResult {
  id: string;
  type: SearchResultType;
  title: string;
  snippet: string;
  href: string;
  imageUrl?: string | null;
  meta?: string | null;
  relatedChapter?: string | null;
  externalUrl?: string | null;
  score: number;
  sortDate?: number;
}

export interface GlobalSearchResponse {
  query: string;
  total: number;
  countsByType: Record<SearchResultType, number>;
  items: GlobalSearchResult[];
}

function normalizeText(value: string): string {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}

function tokenizeQuery(query: string): string[] {
  return normalizeText(query)
    .split(" ")
    .filter((t) => t.length >= 2);
}

function scoreMatch(params: {
  query: string;
  tokens: string[];
  primaryTitle: string;
  secondaryFields?: string[];
  bodyFields?: string[];
  relationshipBoost?: number;
}): number {
  const q = normalizeText(params.query);
  const title = normalizeText(params.primaryTitle);
  const secondary = normalizeText((params.secondaryFields || []).join(" "));
  const body = normalizeText((params.bodyFields || []).join(" "));
  const combined = `${title} ${secondary} ${body}`.trim();

  let score = 0;

  if (title === q) {
    score = 100;
  } else if (title.startsWith(q)) {
    score = 90;
  } else if (title.includes(q)) {
    score = 80;
  } else if (secondary.includes(q)) {
    score = 65;
  } else if (params.tokens.length > 0 && params.tokens.every((t) => combined.includes(t))) {
    const titleHits = params.tokens.filter((t) => title.includes(t)).length;
    score = 55 + titleHits * 8;
  } else if (body.includes(q)) {
    score = 40;
  } else if (params.relationshipBoost && params.relationshipBoost > 0) {
    score = params.relationshipBoost;
  } else if (params.tokens.length > 1) {
    const matchedTokens = params.tokens.filter((t) => combined.includes(t)).length;
    if (matchedTokens === params.tokens.length) {
      score = 45;
    }
  }

  if (score > 0 && params.relationshipBoost) {
    score = Math.min(99, score + Math.round(params.relationshipBoost * 0.25));
  }

  return score;
}

function makeSnippet(text: string, query: string, maxLen = 155): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  const idx = clean.toLowerCase().indexOf(query.toLowerCase());
  if (idx === -1 || idx < 60) {
    return `${clean.slice(0, maxLen).trim()}...`;
  }
  const start = Math.max(0, idx - 45);
  const prefix = start > 0 ? "..." : "";
  const slice = clean.slice(start, start + maxLen).trim();
  return `${prefix}${slice}${start + maxLen < clean.length ? "..." : ""}`;
}

export async function runGlobalSearch(params: {
  query: string;
  type?: SearchResultType | "all";
  limit?: number;
  offset?: number;
}): Promise<GlobalSearchResponse> {
  const rawQuery = params.query.trim().slice(0, 120);
  const tokens = tokenizeQuery(rawQuery);
  const emptyCounts: Record<SearchResultType, number> = {
    chapter: 0,
    event: 0,
    news: 0,
    farm: 0,
    org_chart: 0,
    resource: 0,
    page: 0,
  };

  if (rawQuery.length < 2) {
    return { query: rawQuery, total: 0, countsByType: emptyCounts, items: [] };
  }

  const db = await getDb();
  const settings = await getSiteSettings();
  const isProd = process.env.NODE_ENV === "production";

  const [
    chapterRows,
    eventRows,
    articleRows,
    farmRows,
    chartRows,
    positionRows,
    assignmentRows,
    resourceRows,
  ] = await Promise.all([
    db
      .select()
      .from(schema.chapters)
      .where(
        isProd
          ? and(eq(schema.chapters.status, "active"), notLike(schema.chapters.slug, "demo-%"))
          : eq(schema.chapters.status, "active")
      ),
    db
      .select()
      .from(schema.events)
      .where(
        isProd
          ? and(eq(schema.events.isPublished, true), notLike(schema.events.slug, "demo-%"))
          : eq(schema.events.isPublished, true)
      )
      .orderBy(desc(schema.events.eventDate)),
    db
      .select()
      .from(schema.articles)
      .where(
        isProd
          ? and(eq(schema.articles.isPublished, true), notLike(schema.articles.slug, "demo-%"))
          : eq(schema.articles.isPublished, true)
      )
      .orderBy(desc(schema.articles.publishedAt), desc(schema.articles.createdAt)),
    db
      .select()
      .from(schema.farms)
      .where(
        isProd
          ? and(eq(schema.farms.isPublished, true), notLike(schema.farms.slug, "demo-%"))
          : eq(schema.farms.isPublished, true)
      ),
    db
      .select()
      .from(schema.organizationCharts)
      .where(eq(schema.organizationCharts.status, "published")),
    db
      .select()
      .from(schema.organizationPositions)
      .where(eq(schema.organizationPositions.isActive, true)),
    db
      .select({
        positionId: schema.organizationOfficerAssignments.positionId,
        startDate: schema.organizationOfficerAssignments.startDate,
        termLabel: schema.organizationOfficerAssignments.termLabel,
        publicConsent: schema.organizationOfficerAssignments.publicConsent,
        fullName: schema.members.fullName,
        birthDate: schema.members.birthDate,
        approvalStatus: schema.members.approvalStatus,
        isRevoked: schema.members.isRevoked,
        isArchived: schema.members.isArchived,
      })
      .from(schema.organizationOfficerAssignments)
      .innerJoin(
        schema.members,
        eq(schema.organizationOfficerAssignments.memberId, schema.members.id)
      )
      .where(eq(schema.organizationOfficerAssignments.status, "active")),
    db
      .select()
      .from(schema.externalLinks)
      .where(eq(schema.externalLinks.isActive, true)),
  ]);

  const results: GlobalSearchResult[] = [];
  const chapterById = new Map(chapterRows.map((c) => [c.id, c]));
  const matchedChapterIds = new Set<number>();

  // A. Chapters
  for (const ch of chapterRows) {
    const score = scoreMatch({
      query: rawQuery,
      tokens,
      primaryTitle: ch.name,
      secondaryFields: [
        ch.barangay || "",
        ch.municipality,
        ch.province,
        ch.coordinatorName || "",
      ],
      bodyFields: [ch.description],
    });
    if (score > 0) {
      matchedChapterIds.add(ch.id);
      results.push({
        id: `chapter-${ch.id}`,
        type: "chapter",
        title: ch.name,
        snippet: makeSnippet(ch.description, rawQuery),
        href: `/chapters/${ch.slug}`,
        meta: `${ch.barangay ? `Brgy. ${ch.barangay}, ` : ""}${ch.municipality}`,
        relatedChapter: ch.name,
        score,
      });
    }
  }

  // B. Events (both upcoming & past published events, plus chapter-keyword relationship)
  for (const ev of eventRows) {
    const relatedCh = chapterRows.find(
      (c) =>
        ev.title.toLowerCase().includes((c.barangay || c.name).toLowerCase()) ||
        ev.location.toLowerCase().includes((c.barangay || c.name).toLowerCase()) ||
        ev.description.toLowerCase().includes((c.barangay || c.name).toLowerCase())
    );
    const score = scoreMatch({
      query: rawQuery,
      tokens,
      primaryTitle: ev.title,
      secondaryFields: [ev.location, ev.province, ev.category.replace("_", " ")],
      bodyFields: [ev.summary, ev.description],
      relationshipBoost: relatedCh && matchedChapterIds.has(relatedCh.id) ? 48 : 0,
    });
    if (score > 0) {
      results.push({
        id: `event-${ev.id}`,
        type: "event",
        title: ev.title,
        snippet: makeSnippet(ev.summary || ev.description, rawQuery),
        href: `/events/${ev.slug}`,
        imageUrl: ev.imageUrl,
        meta: `${new Date(ev.eventDate).toLocaleDateString("en-US", {
          year: "numeric",
          month: "short",
          day: "numeric",
        })} · ${ev.location}`,
        relatedChapter: relatedCh?.name ?? null,
        score,
        sortDate: new Date(ev.eventDate).getTime(),
      });
    }
  }

  // C. News & Articles
  for (const art of articleRows) {
    const relatedCh = chapterRows.find(
      (c) =>
        art.title.toLowerCase().includes((c.barangay || c.name).toLowerCase()) ||
        art.content.toLowerCase().includes((c.barangay || c.name).toLowerCase())
    );
    const score = scoreMatch({
      query: rawQuery,
      tokens,
      primaryTitle: art.title,
      secondaryFields: [art.category.replace("_", " "), art.authorName],
      bodyFields: [art.excerpt, art.content],
      relationshipBoost: relatedCh && matchedChapterIds.has(relatedCh.id) ? 46 : 0,
    });
    if (score > 0) {
      results.push({
        id: `news-${art.id}`,
        type: "news",
        title: art.title,
        snippet: makeSnippet(art.excerpt || art.content, rawQuery),
        href: `/news/${art.slug}`,
        imageUrl: art.imageUrl,
        meta: `${art.category.replace("_", " ")} · ${art.authorName}`,
        relatedChapter: relatedCh?.name ?? null,
        score,
        sortDate: art.publishedAt ? new Date(art.publishedAt).getTime() : 0,
      });
    }
  }

  // D. Farms & Offerings (with chapterId foreign key relationship!)
  for (const farm of farmRows) {
    const linkedChapter = farm.chapterId ? chapterById.get(farm.chapterId) : undefined;
    const offeringsText = (farm.offerings || [])
      .map((o) => `${o.name} ${o.category} ${o.notes || ""}`)
      .join(" ");
    const categoriesText = (farm.productCategories || []).join(" ");
    const score = scoreMatch({
      query: rawQuery,
      tokens,
      primaryTitle: farm.name,
      secondaryFields: [
        farm.publicLocationLabel,
        farm.municipality,
        farm.province,
        categoriesText,
        offeringsText,
        linkedChapter?.name || "",
      ],
      bodyFields: [farm.description],
      relationshipBoost:
        farm.chapterId && matchedChapterIds.has(farm.chapterId) ? 52 : 0,
    });
    if (score > 0) {
      results.push({
        id: `farm-${farm.id}`,
        type: "farm",
        title: farm.name,
        snippet: makeSnippet(
          offeringsText ? `${farm.description} Offerings: ${offeringsText}` : farm.description,
          rawQuery
        ),
        href: `/farms/${farm.slug}`,
        imageUrl: farm.imageUrl,
        meta: farm.publicLocationLabel,
        relatedChapter: linkedChapter?.name ?? null,
        score,
      });
    }
  }

  // E. Published Organizational Charts & Authorized Public Officers
  const chartById = new Map(chartRows.map((c) => [c.id, c]));
  const activeAssignmentByPos = new Map<
    number,
    { officerName: string | null; termLabel: string | null; startDate: string }
  >();

  for (const a of assignmentRows) {
    if (a.approvalStatus !== "approved" || a.isRevoked || a.isArchived) continue;
    const age = calculateAgeFromBirthDate(a.birthDate);
    const isMinor = age !== null && age < 18;
    activeAssignmentByPos.set(a.positionId, {
      officerName: a.publicConsent && !isMinor ? a.fullName : null,
      termLabel: a.termLabel,
      startDate: a.startDate,
    });
  }

  for (const pos of positionRows) {
    const chart = chartById.get(pos.chartId);
    if (!chart) continue; // Only published charts!
    const ch = chart.chapterId ? chapterById.get(chart.chapterId) : undefined;
    const active = activeAssignmentByPos.get(pos.id);
    const officerLabel = active?.officerName || "";
    const scopeLabel =
      chart.scopeType === "chapter" && ch ? ch.name : "4-H Club Calapan City Federation";

    const score = scoreMatch({
      query: rawQuery,
      tokens,
      primaryTitle: `${pos.title} — ${scopeLabel}`,
      secondaryFields: [
        pos.title,
        officerLabel,
        chart.title,
        ch?.name || "",
        ch?.barangay || "",
        active?.termLabel || "",
      ],
      relationshipBoost:
        chart.chapterId && matchedChapterIds.has(chart.chapterId) ? 50 : 0,
    });

    if (score > 0) {
      const href =
        chart.scopeType === "chapter" && chart.chapterId
          ? `/organization?scope=chapter&chapterId=${chart.chapterId}&positionId=${pos.id}`
          : `/organization?scope=federation&positionId=${pos.id}`;
      results.push({
        id: `org-pos-${pos.id}`,
        type: "org_chart",
        title: `${pos.title} (${scopeLabel})`,
        snippet: officerLabel
          ? `Assigned Officer: ${officerLabel}${active?.termLabel ? ` · ${active.termLabel}` : ""}`
          : `Published organizational position in ${chart.title}.`,
        href,
        meta: chart.scopeType === "chapter" ? "Chapter Org Chart" : "Federation Org Chart",
        relatedChapter: ch?.name ?? null,
        score,
      });
    }
  }

  // F. External Resources
  for (const res of resourceRows) {
    const score = scoreMatch({
      query: rawQuery,
      tokens,
      primaryTitle: res.title,
      secondaryFields: [res.category],
      bodyFields: [res.description || ""],
    });
    if (score > 0) {
      results.push({
        id: `resource-${res.id}`,
        type: "resource",
        title: res.title,
        snippet: makeSnippet(res.description || res.category, rawQuery),
        href: "/resources",
        externalUrl: res.url,
        meta: res.category,
        score,
      });
    }
  }

  // G. Federation Information, Core Programs & Public Pages
  const publicPages = [
    {
      id: "page-edukabuhayan",
      title: "EduKabuhayan — Head (Core Program)",
      snippet:
        "One of the four core programs of the 4-H Club Calapan City Federation aligned with the Head pillar for agricultural programs and youth livelihood development.",
      href: "/about#four-core-programs",
      keywords: "EduKabuhayan Head core program livelihood agriculture",
    },
    {
      id: "page-edukalinga",
      title: "EduKalinga — Heart (Core Program)",
      snippet:
        "One of the four core programs of the 4-H Club Calapan City Federation aligned with the Heart pillar for community care and youth participation.",
      href: "/about#four-core-programs",
      keywords: "EduKalinga Heart core program community care youth",
    },
    {
      id: "page-edukalikasan",
      title: "EduKalikasan — Hands (Core Program)",
      snippet:
        "One of the four core programs of the 4-H Club Calapan City Federation aligned with the Hands pillar for Learning by Doing in community-based projects.",
      href: "/about#four-core-programs",
      keywords: "EduKalikasan Hands core program environment agriculture learning by doing",
    },
    {
      id: "page-edukalusugan",
      title: "EduKalusugan — Health (Core Program)",
      snippet:
        "One of the four core programs of the 4-H Club Calapan City Federation aligned with the Health pillar for youth well-being and resilient communities.",
      href: "/about#four-core-programs",
      keywords: "EduKalusugan Health core program nutrition well-being",
    },
    {
      id: "page-about",
      title: `About ${settings.org_name}`,
      snippet:
        "Organization of out-of-school youth (OSY) and in-school youth (ISY) in Calapan City. Motto: Make the Best Better. Slogan: Learning by Doing. Minimum 15 active members to establish a 4-H Club.",
      href: "/about",
      keywords: `about mission OSY ISY Make the Best Better Learning by Doing 15 members ${settings.org_name} ${settings.leadership_name}`,
    },
    {
      id: "page-register",
      title: "Membership Registration",
      snippet:
        "Accountless registration for single Filipino youth aged 12–30. Open and voluntary membership in community-based agricultural projects.",
      href: "/membership/register",
      keywords: "join register membership requirements Filipino youth 12 30 orientation",
    },
    {
      id: "page-digital-id",
      title: "Digital Membership ID",
      snippet:
        "Verify your approved 4-H Membership ID and access your official digital credential via email OTP verification.",
      href: "/membership/digital-id",
      keywords: "digital id membership number OTP verification QR credential",
    },
    {
      id: "page-contact",
      title: "Contact Federation Office",
      snippet: `${settings.office_address} · ${settings.contact_email} · ${settings.contact_phone}`,
      href: "/contact",
      keywords: `contact office email phone address ${settings.office_address} ${settings.contact_email} ${settings.contact_phone}`,
    },
    {
      id: "page-organization",
      title: "Organizational Structure",
      snippet:
        "View published organizational charts for the 4-H Club Calapan City Federation and its barangay chapters.",
      href: "/organization",
      keywords: "organizational chart officers structure federation chapter",
    },
  ];

  for (const pg of publicPages) {
    const score = scoreMatch({
      query: rawQuery,
      tokens,
      primaryTitle: pg.title,
      secondaryFields: [pg.keywords],
      bodyFields: [pg.snippet],
    });
    if (score > 0) {
      results.push({
        id: pg.id,
        type: "page",
        title: pg.title,
        snippet: pg.snippet,
        href: pg.href,
        meta: "Federation Information",
        score,
      });
    }
  }

  // Sort by score desc, then recency desc, then title asc
  results.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if ((b.sortDate ?? 0) !== (a.sortDate ?? 0)) return (b.sortDate ?? 0) - (a.sortDate ?? 0);
    return a.title.localeCompare(b.title);
  });

  const countsByType: Record<SearchResultType, number> = { ...emptyCounts };
  for (const r of results) {
    countsByType[r.type] += 1;
  }

  const filtered =
    params.type && params.type !== "all"
      ? results.filter((r) => r.type === params.type)
      : results;

  const offset = Math.max(0, params.offset ?? 0);
  const limit = Math.min(50, Math.max(1, params.limit ?? 20));
  const paged = filtered.slice(offset, offset + limit);

  return {
    query: rawQuery,
    total: filtered.length,
    countsByType,
    items: paged,
  };
}
