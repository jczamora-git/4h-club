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

  return <ChapterWorkspaceClient chapterId={parsedId} admin={session} />;
}
