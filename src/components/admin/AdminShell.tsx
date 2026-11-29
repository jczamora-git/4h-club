"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  Building2,
  Calendar,
  ExternalLink,
  FileText,
  LayoutDashboard,
  LogOut,
  Network,
  Settings,
  Sprout,
  Users,
} from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { UI } from "@/lib/ui";

export interface AdminShellUser {
  adminId: number;
  email: string;
  name: string;
  role: string;
}

const ADMIN_NAV: Array<{
  href: string;
  label: string;
  match: (pathname: string) => boolean;
  icon: ReactNode;
}> = [
  {
    href: "/admin",
    label: "Overview",
    match: (p) => p === "/admin",
    icon: <LayoutDashboard className="h-4 w-4" aria-hidden="true" />,
  },
  {
    href: "/admin/members",
    label: "Members & IDs",
    match: (p) => p === "/admin/members" || p.startsWith("/admin/members/"),
    icon: <Users className="h-4 w-4" aria-hidden="true" />,
  },
  {
    href: "/admin/events",
    label: "Events",
    match: (p) => p === "/admin/events" || p.startsWith("/admin/events/"),
    icon: <Calendar className="h-4 w-4" aria-hidden="true" />,
  },
  {
    href: "/admin/news",
    label: "News & Articles",
    match: (p) => p === "/admin/news" || p.startsWith("/admin/news/"),
    icon: <FileText className="h-4 w-4" aria-hidden="true" />,
  },
  {
    href: "/admin/chapters",
    label: "Chapters",
    match: (p) => p === "/admin/chapters" || p.startsWith("/admin/chapters/"),
    icon: <Building2 className="h-4 w-4" aria-hidden="true" />,
  },
  {
    href: "/admin/organization",
    label: "Organizational Chart",
    match: (p) => p === "/admin/organization" || p.startsWith("/admin/organization/"),
    icon: <Network className="h-4 w-4" aria-hidden="true" />,
  },
  {
    href: "/admin/farms",
    label: "Farms",
    match: (p) => p === "/admin/farms" || p.startsWith("/admin/farms/"),
    icon: <Sprout className="h-4 w-4" aria-hidden="true" />,
  },
  {
    href: "/admin/resources",
    label: "Resources",
    match: (p) => p === "/admin/resources" || p.startsWith("/admin/resources/"),
    icon: <ExternalLink className="h-4 w-4" aria-hidden="true" />,
  },
  {
    href: "/admin/settings",
    label: "Website Settings",
    match: (p) => p === "/admin/settings" || p.startsWith("/admin/settings/"),
    icon: <Settings className="h-4 w-4" aria-hidden="true" />,
  },
];

export function AdminShell({
  initialAdmin,
  children,
}: {
  initialAdmin: AdminShellUser | null;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [localAdmin, setLocalAdmin] = useState<AdminShellUser | null>(initialAdmin);
  const admin = initialAdmin ?? localAdmin;
  const [loginForm, setLoginForm] = useState({ email: "", password: "" });
  const [loginError, setLoginError] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [pathname]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginLoading(true);
    setLoginError("");
    try {
      const res = await fetch("/api/admin/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(loginForm),
      });
      const data = await res.json();
      if (!res.ok) {
        setLoginError(data.error || "Sign in failed.");
        return;
      }
      setLocalAdmin(data.admin);
      router.refresh();
    } catch {
      setLoginError("Network error during sign in.");
    } finally {
      setLoginLoading(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/admin/auth", { method: "DELETE" });
    setLocalAdmin(null);
    router.push("/admin");
    router.refresh();
  }

  if (!admin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F4EE] px-4">
        <div className="w-full max-w-md rounded-2xl border border-[#172E23]/15 bg-white p-8 shadow-sm">
          <div className="flex items-center gap-3">
            <BrandMark className="h-9 w-9 rounded-full" />
            <div>
              <h1 className="text-lg font-semibold text-[#172E23]">4-H Calapan Admin</h1>
              <p className="text-xs text-[#828D6C]">4-H Club Calapan City Federation</p>
            </div>
          </div>

          {loginError && (
            <div
              role="alert"
              className="mt-5 rounded-xl border border-red-700/30 bg-red-50 p-3 text-sm text-red-800"
            >
              {loginError}
            </div>
          )}

          <form onSubmit={handleLogin} className="mt-6 space-y-4">
            <div>
              <label htmlFor="admin-email" className="block text-sm font-medium text-[#172E23]">
                Email
              </label>
              <input
                id="admin-email"
                type="email"
                required
                value={loginForm.email}
                onChange={(e) => setLoginForm({ ...loginForm, email: e.target.value })}
                className={`mt-1.5 ${UI.input}`}
              />
            </div>
            <div>
              <label
                htmlFor="admin-password"
                className="block text-sm font-medium text-[#172E23]"
              >
                Password
              </label>
              <input
                id="admin-password"
                type="password"
                required
                value={loginForm.password}
                onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                className={`mt-1.5 ${UI.input}`}
              />
            </div>
            <button
              type="submit"
              disabled={loginLoading}
              className={`w-full ${UI.btnPrimary}`}
            >
              {loginLoading ? "Signing in..." : "Sign In"}
            </button>
          </form>

          <div className="mt-6 border-t border-[#172E23]/12 pt-4 text-center">
            <Link href="/" className="text-xs text-[#828D6C] hover:text-[#172E23] hover:underline">
              Return to Public Website
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#F5F4EE] lg:flex-row">
      {/* Shared Forest-Green Admin Sidebar */}
      <aside className="w-full border-b border-[#172E23]/15 bg-[#172E23] text-[#F5F4EE] lg:w-64 lg:shrink-0 lg:border-r lg:border-b-0">
        <div className="flex items-center justify-between border-b border-[#F5F4EE]/15 px-5 py-4">
          <Link href="/admin" className="flex items-center gap-2.5">
            <BrandMark className="h-8 w-8 rounded-full border border-[#F5F4EE]/25" />
            <div>
              <p className="text-sm font-semibold">4-H Calapan</p>
              <p className="text-[11px] text-[#F5F4EE]/70">{admin.role}</p>
            </div>
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Sign out"
            className="rounded-full p-2 text-[#F5F4EE]/80 transition-colors hover:bg-white/10 hover:text-white"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <nav
          aria-label="Admin Portal navigation"
          className="flex gap-1.5 overflow-x-auto p-3 lg:flex-col lg:gap-1.5 lg:p-3"
        >
          {ADMIN_NAV.map((item) => {
            const isActive = item.match(pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`flex shrink-0 items-center gap-2.5 rounded-full px-4 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-white text-[#172E23] shadow-sm"
                    : "text-[#F5F4EE]/85 hover:bg-white/10"
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="hidden border-t border-[#F5F4EE]/15 p-4 lg:block">
          <p className="truncate text-xs text-[#F5F4EE]/80">{admin.name}</p>
          <Link
            href="/"
            className="mt-2 inline-flex items-center gap-1 text-xs text-[#DCEB97] hover:underline"
          >
            View Public Website
          </Link>
        </div>
      </aside>

      <main className="min-w-0 flex-1 p-5 sm:p-8">{children}</main>
    </div>
  );
}
