import type { ReactNode } from "react";
import { requireAdminSession } from "@/lib/auth";
import { AdminShell } from "@/components/admin/AdminShell";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Admin Portal | 4-H Club Calapan City Federation",
  robots: { index: false, follow: false },
};

export default async function AdminLayout({ children }: { children: ReactNode }) {
  let session = null;
  try {
    session = await requireAdminSession();
  } catch {
    session = null;
  }
  return <AdminShell initialAdmin={session}>{children}</AdminShell>;
}
