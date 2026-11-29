"use client";

import { ArrowUp } from "lucide-react";

export function BackToTopButton() {
  return (
    <button
      type="button"
      onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
      className="inline-flex items-center gap-2 rounded-full border border-[#F5F4EE]/25 px-4 py-2 text-xs font-medium text-[#F5F4EE] transition-colors hover:bg-[#F5F4EE]/10"
    >
      Back to top
      <ArrowUp className="h-3.5 w-3.5 text-[#DCEB97]" aria-hidden="true" />
    </button>
  );
}
