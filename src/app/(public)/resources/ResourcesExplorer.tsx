"use client";

import { useMemo, useState } from "react";
import { ExternalLink, Globe, Search } from "lucide-react";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { UI } from "@/lib/ui";

interface PublicResource {
  id: number;
  title: string;
  url: string;
  category: string;
  description: string | null;
}

function getSafeDisplayHost(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function ResourcesExplorer({ resources }: { resources: PublicResource[] }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");

  const categories = useMemo(
    () => Array.from(new Set(resources.map((r) => r.category).filter(Boolean))).sort(),
    [resources]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return resources.filter((r) => {
      if (category !== "all" && r.category !== category) return false;
      if (
        q &&
        !r.title.toLowerCase().includes(q) &&
        !(r.description || "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [resources, query, category]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 border-b border-[#172E23]/15 pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search
            className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-[#828D6C]"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Search external resources"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search resource name or topic..."
            className={UI.searchInput}
          />
        </div>

        <CustomSelect
          aria-label="Filter by category"
          value={category}
          onValueChange={setCategory}
          options={[
            { value: "all", label: "All Categories" },
            ...categories.map((c) => ({ value: c, label: c })),
          ]}
          className="w-full sm:w-60"
        />
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-[#172E23]/15 bg-white p-10 text-center">
          <Globe className="mx-auto h-6 w-6 text-[#828D6C]" aria-hidden="true" />
          <p className="mt-3 text-base font-semibold text-[#172E23]">
            {resources.length === 0
              ? "No external resources published yet"
              : "No resources match your search"}
          </p>
          <p className="mt-1 text-sm text-[#202520]/70">
            {resources.length === 0
              ? "Published agricultural guides, partner portals, and educational links will appear here once added."
              : "Try clearing your search or selecting another category."}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#172E23]/12 overflow-hidden rounded-2xl border border-[#172E23]/12 bg-white">
          {filtered.map((item) => {
            const isSafeHttps = item.url.startsWith("https://");
            return (
              <article
                key={item.id}
                className="grid grid-cols-1 gap-4 p-6 transition-colors hover:bg-[#F5F4EE]/55 sm:grid-cols-12 sm:items-center"
              >
                <div className="sm:col-span-8">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="inline-flex rounded-full bg-[#F5F4EE] px-3 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-[#172E23]">
                      {item.category}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs text-[#828D6C]">
                      <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                      {getSafeDisplayHost(item.url)}
                    </span>
                  </div>
                  <h2 className="mt-2 text-lg font-semibold text-[#172E23]">
                    {item.title}
                  </h2>
                  {item.description && (
                    <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-[#202520]/80">
                      {item.description}
                    </p>
                  )}
                </div>

                <div className="flex sm:col-span-4 sm:justify-end">
                  {isSafeHttps ? (
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={UI.btnSecondary}
                    >
                      Visit Website
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
