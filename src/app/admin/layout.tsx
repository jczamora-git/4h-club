import type { ReactNode } from "react";
import { getAdminSession } from "@/lib/auth";
import { AdminShell } from "@/components/admin/AdminShell";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Admin Portal | 4-H Club Calapan City Federation",
  robots: { index: false, follow: false },
};

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const session = await getAdminSession();
  return <AdminShell initialAdmin={session}>{children}</AdminShell>;
}
