"use client";

import { useState } from "react";
import { Minus, Plus } from "lucide-react";

const PILLARS = [
  {
    num: "01",
    title: "EduKabuhayan",
    latin: "Head",
    summary:
      "Core program aligned with the Head pillar for agricultural programs and youth livelihood development.",
    detail:
      "Featured in the official 4-H Club Calapan City Federation brochure as one of the four core programs supporting the four-fold development of youth members.",
    focus: "Head & Livelihood",
  },
  {
    num: "02",
    title: "EduKalinga",
    latin: "Heart",
    summary:
      "Core program aligned with the Heart pillar for community care, cooperation, and civic engagement.",
    detail:
      "Featured in the official 4-H Club Calapan City Federation brochure as one of the four core programs encouraging active participation in community life.",
    focus: "Heart & Community Care",
  },
  {
    num: "03",
    title: "EduKalikasan",
    latin: "Hands",
    summary:
      "Core program aligned with the Hands pillar for Learning by Doing in community-based agricultural projects.",
    detail:
      "Featured in the official 4-H Club Calapan City Federation brochure as one of the four core programs connecting youth with practical agricultural stewardship.",
    focus: "Hands & Agriculture",
  },
  {
    num: "04",
    title: "EduKalusugan",
    latin: "Health",
    summary:
      "Core program aligned with the Health pillar for holistic youth well-being and resilient communities.",
    detail:
      "Featured in the official 4-H Club Calapan City Federation brochure as one of the four core programs supporting healthy youth development.",
    focus: "Health & Well-being",
  },
];

export function FourFoldIndex() {
  const [openNum, setOpenNum] = useState<string>("01");

  return (
    <div className="divide-y divide-[#17231D]/15 border-t border-b border-[#17231D]/15">
      {PILLARS.map((pillar) => {
        const isOpen = openNum === pillar.num;
        return (
          <div key={pillar.num} className="transition-colors hover:bg-white/60">
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setOpenNum(isOpen ? "" : pillar.num)}
              className="grid w-full grid-cols-12 items-baseline gap-4 py-6 text-left sm:py-8"
            >
              <span className="col-span-2 font-mono text-2xl font-semibold text-[#163B2B] sm:col-span-2 sm:text-4xl">
                {pillar.num}
              </span>
              <div className="col-span-8 sm:col-span-4">
                <h3 className="text-2xl font-semibold tracking-tight text-[#172E23] sm:text-3xl">
                  {pillar.title}
                </h3>
                <p className="font-serif text-sm italic text-[#828D6C]">{pillar.latin}</p>
              </div>
              <p className="col-span-12 text-sm leading-relaxed text-[#17231D]/80 sm:col-span-5">
                {pillar.summary}
              </p>
              <span className="col-span-2 flex justify-end text-[#163B2B] sm:col-span-1">
                {isOpen ? (
                  <Minus className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <Plus className="h-5 w-5" aria-hidden="true" />
                )}
              </span>
            </button>

            {isOpen && (
              <div className="grid grid-cols-12 gap-4 pb-8">
                <div className="hidden sm:col-span-2 sm:block" />
                <div className="col-span-12 border-l-2 border-[#BB9462] pl-5 sm:col-span-9">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#163B2B]">
                    Core Program &mdash; {pillar.focus}
                  </p>
                  <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#17231D]/85">
                    {pillar.detail}
                  </p>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
