import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth";
import { ChapterWorkspaceClient } from "./ChapterWorkspaceClient";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Chapter Membership Workspace",
  robots: { index: false, follow: false },
};

export default async function ChapterWorkspacePage({
  params,
}: {
  params: Promise<{ chapterId: string }>;
}) {
  const session = await getAdminSession();
  if (!session) {
    redirect("/admin");
  }

  const { chapterId } = await params;
  const parsedId = Number(chapterId);
  if (!Number.isInteger(parsedId) || parsedId <= 0) {
    redirect("/admin");
  }

  return (
    <Suspense
      fallback={
        <div className="rounded-2xl border border-[#172E23]/12 bg-white p-12 text-center text-sm text-[#828D6C]">
          Loading chapter workspace...
        </div>
      }
    >
      <ChapterWorkspaceClient chapterId={parsedId} admin={session} />
    </Suspense>
  );
}
