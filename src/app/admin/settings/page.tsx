import { requireAdminSession } from "@/lib/auth";
import { AdminPortalClient } from "../AdminPortalClient";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Website Settings | Admin Portal",
  robots: { index: false, follow: false },
};

export default async function AdminSettingsPage() {
  let session = null;
  let forbidden = false;

  try {
    session = await requireAdminSession(["super_admin"]);
  } catch (err) {
    if (err instanceof Error && err.message === "FORBIDDEN") {
      forbidden = true;
    }
  }

  if (forbidden) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-red-700/20 bg-white p-8 shadow-sm">
        <h1 className="text-xl font-semibold text-[#172E23]">Access Restricted</h1>
        <p className="mt-2 text-sm text-[#202520]/75">
          Website Settings are restricted to Super Admin accounts.
        </p>
      </div>
    );
  }

  return <AdminPortalClient initialAdmin={session} activeTab="settings" />;
}
