"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Clock, Search, X } from "lucide-react";
import { HighlightedText } from "./HighlightedText";
import type { GlobalSearchResult, SearchResultType } from "@/lib/global-search";

const RECENT_KEY = "4h_calapan_recent_searches";

const TYPE_LABELS: Record<SearchResultType, string> = {
  chapter: "Chapter",
  event: "Event",
  news: "News",
  farm: "Farm",
  org_chart: "Org Chart",
  resource: "Resource",
  page: "Information",
};

export function GlobalSearchOverlay({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GlobalSearchResult[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => {
      setActiveIndex(-1);
      setError("");
      try {
        const saved = localStorage.getItem(RECENT_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            setRecentSearches(parsed.slice(0, 5));
          }
        }
      } catch {
        // Ignore storage errors
      }
      inputRef.current?.focus();
    }, 10);
    return () => clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      setError("");
      try {
        const res = await fetch(
          `/api/search?q=${encodeURIComponent(trimmed)}&limit=8`,
          { signal: controller.signal }
        );
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "Unable to search right now.");
          return;
        }
        setResults(data.items || []);
        setTotal(data.total || 0);
        setActiveIndex(-1);
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          setError("Network error while searching.");
        }
      } finally {
        setLoading(false);
      }
    }, 220);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, open]);

  function saveRecent(term: string) {
    const clean = term.trim();
    if (clean.length < 2) return;
    try {
      const next = [clean, ...recentSearches.filter((r) => r.toLowerCase() !== clean.toLowerCase())].slice(
        0,
        5
      );
      setRecentSearches(next);
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  }

  function clearRecent() {
    setRecentSearches([]);
    try {
      localStorage.removeItem(RECENT_KEY);
    } catch {
      // Ignore
    }
  }

  function navigateToFullSearch(term: string) {
    const clean = term.trim();
    if (clean.length < 2) return;
    saveRecent(clean);
    onClose();
    router.push(`/search?q=${encodeURIComponent(clean)}`);
  }

  function navigateToResult(item: GlobalSearchResult) {
    saveRecent(query);
    onClose();
    router.push(item.href);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => Math.min(results.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => Math.max(-1, i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (activeIndex >= 0 && results[activeIndex]) {
        navigateToResult(results[activeIndex]);
      } else {
        navigateToFullSearch(query);
      }
    }
  }

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Global website search"
      className="fixed inset-0 z-[100] flex items-start justify-center bg-[#172E23]/55 px-3 pt-16 backdrop-blur-sm sm:px-6 sm:pt-20"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl overflow-hidden rounded-3xl border border-[#172E23]/15 bg-[#F5F4EE] shadow-2xl">
        {/* Top Search Bar */}
        <div className="flex items-center gap-2 border-b border-[#172E23]/12 bg-white p-3 sm:p-4">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-[#828D6C]"
              aria-hidden="true"
            />
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(e) => {
                const nextVal = e.target.value;
                setQuery(nextVal);
                if (nextVal.trim().length < 2) {
                  setResults([]);
                  setTotal(0);
                  setLoading(false);
                }
              }}
              onKeyDown={handleKeyDown}
              placeholder="Search chapters, programs, events, news, farms, officers..."
              aria-label="Search 4-H Club Calapan City Federation"
              className="w-full rounded-full border border-[#172E23]/20 bg-[#F5F4EE]/60 py-2.5 pr-10 pl-11 text-sm text-[#172E23] placeholder:text-[#828D6C] focus:border-[#172E23] focus:bg-white focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  inputRef.current?.focus();
                }}
                aria-label="Clear search"
                className="absolute top-1/2 right-3 -translate-y-1/2 rounded-full p-1 text-[#828D6C] hover:bg-[#F5F4EE] hover:text-[#172E23]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#172E23]/15 text-[#172E23] hover:bg-[#F5F4EE]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Results / Suggestions Body */}
        <div className="max-h-[65vh] overflow-y-auto p-3 sm:p-4">
          {error && (
            <div role="alert" className="rounded-2xl bg-red-50 p-4 text-xs text-red-800">
              {error}
            </div>
          )}

          {query.trim().length < 2 ? (
            <div className="space-y-4 p-2">
              {recentSearches.length > 0 && (
                <div>
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#828D6C]">
                      Recent Searches
                    </p>
                    <button
                      type="button"
                      onClick={clearRecent}
                      className="text-[11px] text-[#828D6C] hover:text-[#172E23] hover:underline"
                    >
                      Clear
                    </button>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {recentSearches.map((term) => (
                      <button
                        key={term}
                        type="button"
                        onClick={() => setQuery(term)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#172E23]/15 bg-white px-3 py-1.5 text-xs font-medium text-[#172E23] hover:bg-[#DCEB97]/40"
                      >
                        <Clock className="h-3 w-3 text-[#828D6C]" aria-hidden="true" />
                        {term}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#828D6C]">
                  Suggested Searches
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {["Balite", "EduKabuhayan", "President", "Membership", "Calapan"].map(
                    (term) => (
                      <button
                        key={term}
                        type="button"
                        onClick={() => setQuery(term)}
                        className="rounded-full border border-[#172E23]/15 bg-white px-3.5 py-1.5 text-xs font-medium text-[#172E23] hover:bg-[#DCEB97]/40"
                      >
                        {term}
                      </button>
                    )
                  )}
                </div>
              </div>
            </div>
          ) : loading ? (
            <p className="py-8 text-center text-xs text-[#828D6C]" role="status">
              Searching across 4-H Club Calapan City Federation...
            </p>
          ) : results.length === 0 ? (
            <div className="rounded-2xl bg-white p-8 text-center">
              <p className="text-sm font-semibold text-[#172E23]">
                No matches found for &ldquo;{query}&rdquo;
              </p>
              <p className="mt-1 text-xs text-[#828D6C]">
                Try searching for a barangay chapter (e.g., Balite), a core program
                (EduKabuhayan), or a topic.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <ul role="listbox" aria-label="Search suggestions" className="space-y-1.5">
                {results.map((item, idx) => (
                  <li key={item.id}>
                    <Link
                      href={item.href}
                      onClick={() => {
                        saveRecent(query);
                        onClose();
                      }}
                      className={`block rounded-2xl border p-3.5 transition-colors ${
                        idx === activeIndex
                          ? "border-[#172E23] bg-[#DCEB97]/35"
                          : "border-[#172E23]/10 bg-white hover:border-[#172E23]/30"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-full bg-[#F5F4EE] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#172E23]">
                          {TYPE_LABELS[item.type]}
                        </span>
                        {item.meta && (
                          <span className="truncate text-[11px] text-[#828D6C]">
                            {item.meta}
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 text-sm font-semibold text-[#172E23]">
                        <HighlightedText text={item.title} query={query} />
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-xs text-[#202520]/75">
                        <HighlightedText text={item.snippet} query={query} />
                      </p>
                    </Link>
                  </li>
                ))}
              </ul>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => navigateToFullSearch(query)}
                  className="flex w-full items-center justify-between rounded-full bg-[#172E23] px-5 py-3 text-xs font-semibold text-white transition-colors hover:bg-[#202520]"
                >
                  <span>
                    View All {total} Result{total === 1 ? "" : "s"} for &ldquo;{query}&rdquo;
                  </span>
                  <ArrowRight className="h-4 w-4 text-[#DCEB97]" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
