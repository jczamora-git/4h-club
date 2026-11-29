import { getAdminSession } from "@/lib/auth";
import { AdminPortalClient } from "./AdminPortalClient";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Operations Overview | Admin Portal",
  robots: { index: false, follow: false },
};

export default async function AdminPage() {
  const session = await getAdminSession();
  return <AdminPortalClient initialAdmin={session} activeTab="overview" />;
}
