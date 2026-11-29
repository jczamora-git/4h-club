import { getAdminSession } from "@/lib/auth";
import { AdminPortalClient } from "../AdminPortalClient";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "News & Articles | Admin Portal",
  robots: { index: false, follow: false },
};

export default async function AdminNewsPage() {
  const session = await getAdminSession();
  return <AdminPortalClient initialAdmin={session} activeTab="articles" />;
}
