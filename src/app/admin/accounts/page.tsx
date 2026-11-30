import { requireAdminSession } from "@/lib/auth";
import { AdminAccountsClient } from "./AdminAccountsClient";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Admin Accounts | Admin Portal",
  robots: { index: false, follow: false },
};

export default async function AdminAccountsPage() {
  let currentAdminId: number | null = null;
  let forbidden = false;

  try {
    const session = await requireAdminSession(["super_admin"]);
    currentAdminId = session.adminId;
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
          Administrator account management is restricted to Super Admin accounts.
        </p>
      </div>
    );
  }

  return <AdminAccountsClient currentAdminId={currentAdminId} />;
}
