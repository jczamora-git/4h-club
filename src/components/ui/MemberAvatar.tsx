"use client";

import { UserCheck } from "lucide-react";

export function MemberAvatar({
  src,
  name,
  size = "md",
  vacant = false,
  className = "",
}: {
  src?: string | null;
  name?: string | null;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  vacant?: boolean;
  className?: string;
}) {
  const sizeMap = {
    xs: "h-6 w-6",
    sm: "h-7 w-7",
    md: "h-8 w-8",
    lg: "h-12 w-12",
    xl: "h-20 w-20",
  };
  const iconMap = {
    xs: "h-3 w-3",
    sm: "h-3.5 w-3.5",
    md: "h-4 w-4",
    lg: "h-5 w-5",
    xl: "h-8 w-8",
  };

  if (src && !vacant) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- Authorized local/API media stream
      <img
        src={src}
        alt={name ? `${name} profile photo` : "Member profile photo"}
        className={`shrink-0 rounded-full border border-[#172E23]/15 object-cover bg-[#F5F4EE] ${sizeMap[size]} ${className}`}
      />
    );
  }

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full ${
        vacant
          ? "bg-[#F5F4EE] text-[#828D6C]"
          : "bg-[#172E23] text-[#DCEB97]"
      } ${sizeMap[size]} ${className}`}
      aria-hidden="true"
    >
      <UserCheck className={iconMap[size]} />
    </span>
  );
}
