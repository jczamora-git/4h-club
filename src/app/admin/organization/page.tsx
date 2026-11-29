import { getAdminSession } from "@/lib/auth";
import { AdminPortalClient } from "../AdminPortalClient";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Organizational Chart | Admin Portal",
  robots: { index: false, follow: false },
};

export default async function AdminOrganizationPage() {
  const session = await getAdminSession();
  return <AdminPortalClient initialAdmin={session} activeTab="org_chart" />;
}
