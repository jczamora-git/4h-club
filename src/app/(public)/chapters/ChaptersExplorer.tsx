"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { MapPin, Search } from "lucide-react";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { UI } from "@/lib/ui";

interface PublicChapter {
  id: number;
  slug: string;
  name: string;
  province: string;
  municipality: string;
  barangay: string | null;
  description: string;
  coordinatorName: string | null;
}

export function ChaptersExplorer({ chapters }: { chapters: PublicChapter[] }) {
  const [query, setQuery] = useState("");
  const [province, setProvince] = useState("all");

  const provinces = useMemo(
    () => Array.from(new Set(chapters.map((c) => c.province))).sort(),
    [chapters]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return chapters.filter((c) => {
      if (province !== "all" && c.province !== province) return false;
      if (
        q &&
        !c.name.toLowerCase().includes(q) &&
        !c.municipality.toLowerCase().includes(q) &&
        !c.province.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [chapters, query, province]);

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
            aria-label="Search chapters"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search chapter or municipality..."
            className={UI.searchInput}
          />
        </div>

        <CustomSelect
          aria-label="Filter by province"
          value={province}
          onValueChange={setProvince}
          options={[
            { value: "all", label: "All Provinces" },
            ...provinces.map((p) => ({ value: p, label: p })),
          ]}
          className="w-full sm:w-52"
        />
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-sm border border-[#18382B]/15 bg-white p-10 text-center">
          <p className="text-base font-medium text-[#18382B]">
            No active chapters found in the directory.
          </p>
          <p className="mt-1 text-sm text-[#738269]">
            Verified 4-H chapters added by administrators will be listed here.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#18382B]/15 border-t border-b border-[#18382B]/15 bg-white px-6">
          {filtered.map((ch) => (
            <article
              key={ch.id}
              className="grid grid-cols-1 gap-4 py-6 sm:grid-cols-12 sm:items-center"
            >
              <div className="sm:col-span-4">
                <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[#738269]">
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  {ch.municipality}, {ch.province}
                </p>
                <h2 className="mt-1 text-lg font-semibold text-[#18382B]">
                  <Link href={`/chapters/${ch.slug}`} className="hover:underline">
                    {ch.name}
                  </Link>
                </h2>
              </div>
              <div className="sm:col-span-6">
                <p className="line-clamp-2 text-sm text-[#202923]/80">{ch.description}</p>
              </div>
              <div className="flex justify-end sm:col-span-2">
                <Link
                  href={`/chapters/${ch.slug}`}
                  className="text-sm font-medium text-[#18382B] underline underline-offset-4"
                >
                  View Chapter
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
