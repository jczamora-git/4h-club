import { AdminProfileClient } from "./AdminProfileClient";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "My Profile | Admin Portal",
  robots: { index: false, follow: false },
};

export default function AdminProfilePage() {
  return <AdminProfileClient />;
}
