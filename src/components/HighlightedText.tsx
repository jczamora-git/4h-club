import React from "react";

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function HighlightedText({
  text,
  query,
}: {
  text: string;
  query: string;
}) {
  const tokens = query
    .trim()
    .split(/\s+/)
    .filter((t) => t.length >= 2)
    .map(escapeRegExp);

  if (tokens.length === 0) {
    return <>{text}</>;
  }

  const regex = new RegExp(`(${tokens.join("|")})`, "gi");
  const parts = text.split(regex);

  return (
    <>
      {parts.map((part, idx) => {
        const isMatch = tokens.some(
          (t) => part.toLowerCase() === t.replace(/\\/g, "").toLowerCase()
        );
        return isMatch ? (
          <mark
            key={idx}
            className="rounded bg-[#DCEB97] px-0.5 font-semibold text-[#172E23]"
          >
            {part}
          </mark>
        ) : (
          <React.Fragment key={idx}>{part}</React.Fragment>
        );
      })}
    </>
  );
}
