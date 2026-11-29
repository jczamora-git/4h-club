"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, ChevronDown, Menu, Search, X } from "lucide-react";
import { BrandMark } from "./BrandMark";
import { GlobalSearchOverlay } from "./GlobalSearchOverlay";

export function SiteHeader({ orgName = "4-H Club Calapan City Federation" }: { orgName?: string }) {
  const shortOrgName =
    orgName === "4-H Club Calapan City Federation" ? "4-H Calapan" : orgName;
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState<"explore" | "membership" | null>(null);
  const navRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpenMenu(null);
        setMobileOpen(false);
        setSearchOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setOpenMenu(null);
        setMobileOpen(false);
      }
    }
    function handleClickOutside(e: MouseEvent) {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  return (
    <div ref={navRef} className="no-print sticky top-3 z-50 mx-auto w-full max-w-[1440px] px-3 sm:px-6 lg:px-10">
      <header className="flex items-center justify-between gap-4 rounded-full border border-[#172E23]/12 bg-white/95 px-3 py-2 shadow-[0_8px_30px_rgba(23,46,35,0.08)] backdrop-blur-md sm:px-5">
        {/* Wordmark */}
        <Link
          href="/"
          onClick={() => setOpenMenu(null)}
          className="flex items-center gap-2.5 pl-1 text-[#172E23]"
        >
          <BrandMark className="h-8 w-8 shrink-0 rounded-full" />
          <span className="text-sm font-semibold tracking-tight text-[#172E23] sm:text-base xl:hidden">
            {shortOrgName}
          </span>
          <span className="hidden text-sm font-semibold tracking-tight text-[#172E23] xl:inline">
            {orgName}
          </span>
        </Link>

        {/* Desktop Pill Links */}
        <nav aria-label="Primary navigation" className="hidden items-center gap-1 lg:flex">
          <Link
            href="/"
            className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
              isActive("/")
                ? "bg-[#F5F4EE] text-[#172E23]"
                : "text-[#202520]/75 hover:text-[#172E23]"
            }`}
          >
            Home
          </Link>
          <Link
            href="/about"
            className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
              isActive("/about")
                ? "bg-[#F5F4EE] text-[#172E23]"
                : "text-[#202520]/75 hover:text-[#172E23]"
            }`}
          >
            About
          </Link>

          {/* Explore Dropdown */}
          <div className="relative">
            <button
              type="button"
              aria-expanded={openMenu === "explore"}
              onClick={() => setOpenMenu((m) => (m === "explore" ? null : "explore"))}
              className={`inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                isActive("/chapters") || isActive("/farms")
                  ? "bg-[#F5F4EE] text-[#172E23]"
                  : "text-[#202520]/75 hover:text-[#172E23]"
              }`}
            >
              Explore
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${
                  openMenu === "explore" ? "rotate-180" : ""
                }`}
                aria-hidden="true"
              />
            </button>
            {openMenu === "explore" && (
              <div className="absolute top-full left-0 mt-3 w-52 rounded-2xl border border-[#172E23]/12 bg-white p-2 shadow-lg">
                <Link
                  href="/chapters"
                  onClick={() => setOpenMenu(null)}
                  className="block rounded-xl px-3.5 py-2.5 text-sm font-medium text-[#172E23] hover:bg-[#F5F4EE]"
                >
                  Chapters
                  <span className="block text-[11px] font-normal text-[#202520]/60">
                    Local &amp; provincial groups
                  </span>
                </Link>
                <Link
                  href="/organization"
                  onClick={() => setOpenMenu(null)}
                  className="block rounded-xl px-3.5 py-2.5 text-sm font-medium text-[#172E23] hover:bg-[#F5F4EE]"
                >
                  Organizational Chart
                  <span className="block text-[11px] font-normal text-[#202520]/60">
                    Federation &amp; chapter structure
                  </span>
                </Link>
                <Link
                  href="/farms"
                  onClick={() => setOpenMenu(null)}
                  className="block rounded-xl px-3.5 py-2.5 text-sm font-medium text-[#172E23] hover:bg-[#F5F4EE]"
                >
                  Farm Directory
                  <span className="block text-[11px] font-normal text-[#202520]/60">
                    Interactive map &amp; produce
                  </span>
                </Link>
                <Link
                  href="/resources"
                  onClick={() => setOpenMenu(null)}
                  className="block rounded-xl px-3.5 py-2.5 text-sm font-medium text-[#172E23] hover:bg-[#F5F4EE]"
                >
                  Resources
                  <span className="block text-[11px] font-normal text-[#202520]/60">
                    Agricultural links &amp; guides
                  </span>
                </Link>
              </div>
            )}
          </div>

          <Link
            href="/events"
            className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
              isActive("/events")
                ? "bg-[#F5F4EE] text-[#172E23]"
                : "text-[#202520]/75 hover:text-[#172E23]"
            }`}
          >
            Events
          </Link>
          <Link
            href="/news"
            className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
              isActive("/news")
                ? "bg-[#F5F4EE] text-[#172E23]"
                : "text-[#202520]/75 hover:text-[#172E23]"
            }`}
          >
            News
          </Link>

          {/* Membership Dropdown */}
          <div className="relative">
            <button
              type="button"
              aria-expanded={openMenu === "membership"}
              onClick={() => setOpenMenu((m) => (m === "membership" ? null : "membership"))}
              className={`inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                isActive("/membership")
                  ? "bg-[#F5F4EE] text-[#172E23]"
                  : "text-[#202520]/75 hover:text-[#172E23]"
              }`}
            >
              Membership
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${
                  openMenu === "membership" ? "rotate-180" : ""
                }`}
                aria-hidden="true"
              />
            </button>
            {openMenu === "membership" && (
              <div className="absolute top-full left-0 mt-3 w-56 rounded-2xl border border-[#172E23]/12 bg-white p-2 shadow-lg">
                <Link
                  href="/membership/register"
                  onClick={() => setOpenMenu(null)}
                  className="block rounded-xl px-3.5 py-2.5 text-sm font-medium text-[#172E23] hover:bg-[#F5F4EE]"
                >
                  Join 4-H
                  <span className="block text-[11px] font-normal text-[#202520]/60">
                    Accountless registration
                  </span>
                </Link>
                <Link
                  href="/membership/digital-id"
                  onClick={() => setOpenMenu(null)}
                  className="block rounded-xl px-3.5 py-2.5 text-sm font-medium text-[#172E23] hover:bg-[#F5F4EE]"
                >
                  Digital ID
                  <span className="block text-[11px] font-normal text-[#202520]/60">
                    OTP credential lookup
                  </span>
                </Link>
              </div>
            )}
          </div>
        </nav>

        {/* Right Search, CTA & Mobile Controls */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setOpenMenu(null);
              setMobileOpen(false);
              setSearchOpen(true);
            }}
            aria-label="Open global search (Ctrl+K)"
            className="inline-flex h-9 items-center gap-2 rounded-full border border-[#172E23]/15 bg-[#F5F4EE]/70 px-3 text-xs font-medium text-[#172E23] transition-colors hover:bg-[#F5F4EE]"
          >
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden xl:inline">Search</span>
            <kbd className="hidden rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#828D6C] xl:inline">
              Ctrl+K
            </kbd>
          </button>

          <Link
            href="/membership/register"
            onClick={() => setOpenMenu(null)}
            className="hidden items-center gap-1.5 rounded-full bg-[#172E23] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#202520] sm:inline-flex"
          >
            Join 4-H
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#DCEB97] text-[#172E23]">
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-controls="mobile-floating-menu"
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#172E23]/15 text-[#172E23] lg:hidden"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Mobile Floating Drawer */}
      {mobileOpen && (
        <div
          id="mobile-floating-menu"
          className="mt-2 rounded-3xl border border-[#172E23]/12 bg-white p-5 shadow-xl lg:hidden"
        >
          <nav aria-label="Mobile navigation" className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              {[
                { href: "/", label: "Home" },
                { href: "/about", label: "About" },
                { href: "/events", label: "Events" },
                { href: "/news", label: "News" },
                { href: "/chapters", label: "Chapters" },
                { href: "/organization", label: "Org Chart" },
                { href: "/farms", label: "Farm Directory" },
                { href: "/resources", label: "Resources" },
                { href: "/membership/digital-id", label: "Digital ID" },
                { href: "/contact", label: "Contact" },
              ].map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`rounded-xl px-3.5 py-2.5 text-sm font-medium ${
                    isActive(item.href)
                      ? "bg-[#172E23] text-white"
                      : "bg-[#F5F4EE] text-[#172E23]"
                  }`}
                >
                  {item.label}
                </Link>
              ))}
            </div>
            <Link
              href="/membership/register"
              onClick={() => setMobileOpen(false)}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-[#172E23] px-4 py-3 text-sm font-semibold text-white"
            >
              Join 4-H — Become a Member
              <ArrowUpRight className="h-4 w-4 text-[#DCEB97]" aria-hidden="true" />
            </Link>
          </nav>
        </div>
      )}

      <GlobalSearchOverlay open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}
