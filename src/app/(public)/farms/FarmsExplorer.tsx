"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo, useState } from "react";
import { List, Map as MapIcon, MapPin, Search } from "lucide-react";
import type { FarmOffering } from "@/db/schema";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { UI } from "@/lib/ui";

const LeafletMap = dynamic(
  () => import("@/components/LeafletMap").then((m) => m.LeafletMap),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[420px] items-center justify-center rounded-sm border border-[#18382B]/15 bg-[#E9E9E1] text-sm text-[#738269]">
        Loading interactive map...
      </div>
    ),
  }
);

interface PublicFarm {
  id: number;
  slug: string;
  name: string;
  ownerDisplayName: string;
  description: string;
  province: string;
  municipality: string;
  publicLocationLabel: string;
  approximateLat: number | null;
  approximateLng: number | null;
  productCategories: string[];
  offerings: FarmOffering[];
  locationConsent: boolean;
}

export function FarmsExplorer({ farms }: { farms: PublicFarm[] }) {
  const [query, setQuery] = useState("");
  const [province, setProvince] = useState("all");
  const [category, setCategory] = useState("all");
  const [mobileView, setMobileView] = useState<"list" | "map">("list");
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const provinces = useMemo(
    () => Array.from(new Set(farms.map((f) => f.province))).sort(),
    [farms]
  );

  const categories = useMemo(
    () => Array.from(new Set(farms.flatMap((f) => f.productCategories || []))).sort(),
    [farms]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return farms.filter((f) => {
      if (province !== "all" && f.province !== province) return false;
      if (category !== "all" && !(f.productCategories || []).includes(category)) return false;
      if (
        q &&
        !f.name.toLowerCase().includes(q) &&
        !f.municipality.toLowerCase().includes(q) &&
        !f.description.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [farms, query, province, category]);

  const mapMarkers = useMemo(
    () =>
      filtered
        .filter(
          (f) => f.locationConsent && f.approximateLat != null && f.approximateLng != null
        )
        .map((f) => ({
          id: f.id,
          slug: f.slug,
          title: f.name,
          subtitle: f.publicLocationLabel,
          lat: f.approximateLat!,
          lng: f.approximateLng!,
          href: `/farms/${f.slug}`,
        })),
    [filtered]
  );

  function handleMobileViewChange(v: "list" | "map") {
    setMobileView(v);
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }

  return (
    <div className="space-y-6">
      {/* Filter Bar */}
      <div className="flex flex-col gap-3 border-b border-[#172E23]/15 pb-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:flex lg:flex-1 lg:items-center">
          <div className="relative lg:w-72">
            <Search
              className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-[#828D6C]"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Search farms"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search farm or crop..."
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
            className="sm:min-w-[11rem]"
          />

          <CustomSelect
            aria-label="Filter by product category"
            value={category}
            onValueChange={setCategory}
            options={[
              { value: "all", label: "All Categories" },
              ...categories.map((c) => ({ value: c, label: c })),
            ]}
            className="sm:min-w-[11.5rem]"
          />
        </div>

        {/* Mobile List/Map Switch */}
        <div className="inline-flex self-start rounded-full border border-[#172E23]/20 bg-white p-1 lg:hidden">
          <button
            type="button"
            onClick={() => handleMobileViewChange("list")}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
              mobileView === "list" ? "bg-[#172E23] text-white" : "text-[#172E23]"
            }`}
          >
            <List className="h-4 w-4" aria-hidden="true" />
            List ({filtered.length})
          </button>
          <button
            type="button"
            onClick={() => handleMobileViewChange("map")}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
              mobileView === "map" ? "bg-[#172E23] text-white" : "text-[#172E23]"
            }`}
          >
            <MapIcon className="h-4 w-4" aria-hidden="true" />
            Map ({mapMarkers.length})
          </button>
        </div>
      </div>

      {/* Desktop Split / Mobile Toggle */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div
          className={`space-y-4 lg:col-span-5 ${
            mobileView === "map" ? "hidden lg:block" : "block"
          }`}
        >
          {filtered.length === 0 ? (
            <div className="rounded-sm border border-[#18382B]/15 bg-white p-8 text-center">
              <p className="text-base font-medium text-[#18382B]">
                No published farms match your filters.
              </p>
              <p className="mt-1 text-sm text-[#738269]">
                Approved 4-H affiliated farms added by administrators will appear here.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#172E23]/15 overflow-hidden rounded-2xl border border-[#172E23]/15 bg-white">
              {filtered.map((farm) => (
                <article
                  key={farm.id}
                  onMouseEnter={() => setSelectedId(farm.id)}
                  className={`p-5 transition-colors ${
                    selectedId === farm.id ? "bg-[#F7F6F0]" : "bg-white"
                  }`}
                >
                  <p className="inline-flex items-center gap-1.5 text-xs text-[#738269]">
                    <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                    {farm.publicLocationLabel}
                  </p>
                  <h2 className="mt-1 text-lg font-semibold text-[#18382B]">
                    <Link href={`/farms/${farm.slug}`} className="hover:underline">
                      {farm.name}
                    </Link>
                  </h2>
                  <p className="mt-1.5 line-clamp-2 text-sm text-[#202923]/80">
                    {farm.description}
                  </p>
                  {farm.productCategories.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {farm.productCategories.map((cat) => (
                        <span
                          key={cat}
                          className="rounded-full border border-[#172E23]/15 bg-[#F5F4EE] px-2.5 py-0.5 text-[11px] font-medium text-[#172E23]"
                        >
                          {cat}
                        </span>
                      ))}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>

        <div
          className={`lg:col-span-7 ${
            mobileView === "list" ? "hidden lg:block" : "block"
          }`}
        >
          <div className="lg:sticky lg:top-24 lg:h-[560px]">
            <LeafletMap
              markers={mapMarkers}
              selectedId={selectedId}
              onSelect={(id) => setSelectedId(id)}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
