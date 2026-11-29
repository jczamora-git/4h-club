export const UI = {
  btnPrimary:
    "inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#172E23] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#202520] disabled:opacity-60",
  btnSecondary:
    "inline-flex h-11 items-center justify-center gap-2 rounded-full border border-[#172E23]/25 bg-white px-6 text-sm font-medium text-[#172E23] transition-colors hover:bg-[#F5F4EE]",
  chipActive:
    "inline-flex h-10 items-center justify-center rounded-full bg-[#172E23] px-5 text-sm font-medium text-white transition-colors",
  chipInactive:
    "inline-flex h-10 items-center justify-center rounded-full border border-[#172E23]/20 bg-white px-5 text-sm font-medium text-[#172E23] transition-colors hover:bg-[#F5F4EE]",
  input:
    "h-11 w-full rounded-full border border-[#172E23]/20 bg-[#F5F4EE]/60 px-5 text-sm text-[#202520] transition-colors placeholder:text-[#202520]/45 focus:border-[#172E23] focus:bg-white",
  searchInput:
    "h-11 w-full rounded-full border border-[#172E23]/20 bg-white pr-5 pl-11 text-sm text-[#202520] transition-colors placeholder:text-[#202520]/45 focus:border-[#172E23]",
  textarea:
    "w-full rounded-2xl border border-[#172E23]/20 bg-[#F5F4EE]/60 px-4 py-3 text-sm text-[#202520] transition-colors placeholder:text-[#202520]/45 focus:border-[#172E23] focus:bg-white",
} as const;
