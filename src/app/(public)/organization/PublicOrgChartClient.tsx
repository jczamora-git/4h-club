"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Building2, Network } from "lucide-react";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { OrgChartViewer, type OrgChartNodeData } from "@/components/OrgChartViewer";

interface ChapterOption {
  id: number;
  name: string;
  slug: string;
  barangay: string | null;
  municipality: string;
}

interface PublicChartResponse {
  published: boolean;
  chart: {
    id: number;
    title: string;
    scopeType: string;
    chapterId: number | null;
    updatedAt: string;
  } | null;
  positions: OrgChartNodeData[];
  chapters: ChapterOption[];
}

export function PublicOrgChartClient({
  initialData,
}: {
  initialData: PublicChartResponse;
}) {
  const searchParams = useSearchParams();
  const paramScope = searchParams.get("scope") === "chapter" ? "chapter" : "federation";
  const paramChapterId = searchParams.get("chapterId") || "";
  const paramPositionId = searchParams.get("positionId");
  const highlightedPositionId = paramPositionId ? Number(paramPositionId) : null;

  const [scope, setScope] = useState<"federation" | "chapter">(paramScope);
  const [chapterId, setChapterId] = useState<string>(
    paramChapterId || (initialData.chapters[0] ? String(initialData.chapters[0].id) : "")
  );
  const [data, setData] = useState<PublicChartResponse>(initialData);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    const qs = new URLSearchParams({ scope });
    if (scope === "chapter" && chapterId) {
      qs.set("chapterId", chapterId);
    }
    fetch(`/api/org-chart?${qs.toString()}`)
      .then((res) => (res.ok ? (res.json() as Promise<PublicChartResponse>) : null))
      .then((payload) => {
        if (active && payload) {
          setData(payload);
        }
        if (active) setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [scope, chapterId]);

  return (
    <div className="space-y-8">
      {/* Scope & Chapter Selector Bar */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[#172E23]/12 bg-white p-5 sm:flex-row sm:items-center">
        <div className="inline-flex rounded-full border border-[#172E23]/15 bg-[#F5F4EE] p-1">
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setScope("federation");
            }}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition-colors ${
              scope === "federation"
                ? "bg-[#172E23] text-white"
                : "text-[#172E23]/80 hover:text-[#172E23]"
            }`}
          >
            <Network className="h-3.5 w-3.5" aria-hidden="true" />
            Federation Chart
          </button>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setScope("chapter");
            }}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition-colors ${
              scope === "chapter"
                ? "bg-[#172E23] text-white"
                : "text-[#172E23]/80 hover:text-[#172E23]"
            }`}
          >
            <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
            Chapter Charts
          </button>
        </div>

        {scope === "chapter" && data.chapters.length > 0 && (
          <CustomSelect
            aria-label="Select Chapter"
            value={chapterId}
            onValueChange={(val) => {
              setLoading(true);
              setChapterId(val);
            }}
            options={data.chapters.map((c) => ({
              value: String(c.id),
              label: c.name,
            }))}
            className="w-full sm:w-64"
          />
        )}
      </div>

      {loading ? (
        <div className="rounded-2xl border border-[#172E23]/12 bg-white p-12 text-center text-sm text-[#828D6C]">
          Loading organizational chart...
        </div>
      ) : data.published && data.chart ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-semibold text-[#172E23]">{data.chart.title}</h2>
            <span className="rounded-full bg-[#DCEB97] px-3 py-1 text-xs font-semibold text-[#172E23]">
              Published
            </span>
          </div>
          <OrgChartViewer
            nodes={data.positions}
            highlightedPositionId={highlightedPositionId}
          />
        </div>
      ) : (
        <div className="rounded-2xl border border-[#172E23]/12 bg-white p-12 text-center">
          <p className="text-base font-semibold text-[#172E23]">
            Organizational Chart Coming Soon
          </p>
          <p className="mx-auto mt-2 max-w-md text-sm text-[#202520]/70">
            This organizational chart is currently provisional or in draft review and has
            not yet been published for public viewing.
          </p>
        </div>
      )}
    </div>
  );
}
