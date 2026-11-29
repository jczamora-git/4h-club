import { and, asc, eq, notLike } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { MembershipRegisterForm } from "./MembershipRegisterForm";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Membership Registration",
  description:
    "Apply for membership in the 4-H Club Calapan City Federation without creating an account.",
};

export default async function MembershipRegisterPage() {
  const db = await getDb();
  const chapters = await db
    .select({
      id: schema.chapters.id,
      name: schema.chapters.name,
      province: schema.chapters.province,
      municipality: schema.chapters.municipality,
    })
    .from(schema.chapters)
    .where(and(eq(schema.chapters.status, "active"), notLike(schema.chapters.slug, "demo-%")))
    .orderBy(asc(schema.chapters.province), asc(schema.chapters.name));

  return (
    <div className="bg-[#F6F5F0] text-[#17231D]">
      <div className="mx-auto max-w-[1180px] px-4 pt-10 pb-16 sm:px-6 lg:px-10">
        <div className="border-b border-[#17231D]/15 pb-7">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#163B2B]">
            4-H Club Calapan City Federation &middot; Accountless Registration
          </p>
          <h1 className="display-lg mt-2 font-semibold text-[#17231D]">
            4-H Membership Registration
          </h1>
          <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-[#17231D]/75">
            No username or password is required. Submit your membership form below for
            administrative review. Official Membership IDs are issued only upon admin
            approval.
          </p>
        </div>

        <div className="mt-10">
          <MembershipRegisterForm chapters={chapters} />
        </div>
      </div>
    </div>
  );
}
