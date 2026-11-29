"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, CheckCircle2, ShieldCheck } from "lucide-react";
import { calculateAgeFromBirthDate, INTEREST_AREAS } from "@/lib/validation";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { UI } from "@/lib/ui";

interface ChapterOption {
  id: number;
  name: string;
  province: string;
  municipality: string;
}

interface RegistrationConfirmation {
  applicationRef?: string;
  membershipNumber: string | null;
  fullName: string;
  registrationStatus: string;
  verificationStatus: string;
  approvalStatus: string;
  flaggedForReview?: boolean;
}

export function MembershipRegisterForm({ chapters }: { chapters: ChapterOption[] }) {
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    contactNumber: "",
    province: "Oriental Mindoro",
    municipality: "Calapan City",
    barangay: "",
    chapterId: "",
    chapterAffiliationText: "",
    birthDate: "",
    interestArea: INTEREST_AREAS[0] as string,
    eligibilityConfirmed: false,
    guardianName: "",
    guardianContact: "",
    guardianConsent: false,
    privacyConsent: false,
    website: "",
  });

  const computedAge = form.birthDate ? calculateAgeFromBirthDate(form.birthDate) : null;
  const isMinor = computedAge !== null && computedAge >= 12 && computedAge < 18;
  const isOutOfAgeRange = computedAge !== null && (computedAge < 12 || computedAge > 30);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState<RegistrationConfirmation | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError("");

    try {
      const payload = {
        ...form,
        chapterId: form.chapterId ? Number(form.chapterId) : null,
      };
      const res = await fetch("/api/membership/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Registration could not be completed.");
        return;
      }
      setConfirmation(data);
    } catch {
      setError("Network error while submitting registration.");
    } finally {
      setSubmitting(false);
    }
  }

  if (confirmation) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-[#172E23]/20 bg-white p-8 sm:p-10">
        <div className="flex items-center gap-3 text-[#18382B]">
          <CheckCircle2 className="h-6 w-6 shrink-0" aria-hidden="true" />
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#738269]">
            Registration Recorded
          </p>
        </div>

        <h2 className="mt-4 text-2xl font-semibold text-[#172E23]">
          Registration Submitted Successfully
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[#202520]/80">
          Your membership application has been received and is pending administrative
          approval. Your official Membership ID will be assigned once your application is
          approved.
        </p>

        {confirmation.applicationRef && (
          <div className="mt-6 rounded-2xl border border-[#172E23]/15 bg-[#F5F4EE] p-6">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#828D6C]">
              Application Reference (Pending Review)
            </p>
            <p className="mt-2 font-mono text-2xl font-semibold tracking-wider text-[#172E23]">
              {confirmation.applicationRef}
            </p>
          </div>
        )}

        <dl className="mt-6 grid grid-cols-1 gap-4 border-t border-b border-[#18382B]/15 py-5 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs uppercase tracking-wider text-[#738269]">Registration</dt>
            <dd className="mt-1 font-medium capitalize text-[#18382B]">
              {confirmation.registrationStatus}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wider text-[#738269]">Verification</dt>
            <dd className="mt-1 font-medium capitalize text-[#18382B]">
              {confirmation.verificationStatus.replace("_", " ")}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wider text-[#738269]">Approval</dt>
            <dd className="mt-1 font-medium capitalize text-[#BD9455]">
              {confirmation.approvalStatus}
            </dd>
          </div>
        </dl>

        <div className="mt-8 flex flex-wrap gap-3">
          {confirmation.membershipNumber && (
            <Link
              href={`/membership/digital-id?number=${encodeURIComponent(
                confirmation.membershipNumber
              )}`}
              className={UI.btnPrimary}
            >
              Open Digital Membership ID
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          )}
          <Link href="/" className={UI.btnSecondary}>
            Return Home
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-[#172E23]/15 bg-white p-6 sm:p-8 lg:col-span-8"
      >
        {error && (
          <div
            role="alert"
            className="mb-6 rounded-sm border border-red-700/30 bg-red-50 p-4 text-sm text-red-800"
          >
            {error}
          </div>
        )}

        <input
          type="text"
          name="website"
          value={form.website}
          onChange={(e) => setForm({ ...form, website: e.target.value })}
          tabIndex={-1}
          autoComplete="off"
          className="hidden"
          aria-hidden="true"
        />

        <h2 className="border-b border-[#18382B]/15 pb-3 text-lg font-semibold text-[#18382B]">
          Personal &amp; Contact Information
        </h2>

        <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="fullName" className="block text-sm font-medium text-[#18382B]">
              Full Name <span className="text-red-700">*</span>
            </label>
            <input
              id="fullName"
              type="text"
              required
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              placeholder="e.g., Maria Clara Santos"
              className={`mt-1.5 ${UI.input}`}
            />
          </div>

          <div>
            <label htmlFor="email" className="block text-sm font-medium text-[#18382B]">
              Email Address <span className="text-red-700">*</span>
            </label>
            <input
              id="email"
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="you@example.com"
              className={`mt-1.5 ${UI.input}`}
            />
          </div>

          <div>
            <label htmlFor="contactNumber" className="block text-sm font-medium text-[#18382B]">
              Contact Number <span className="text-red-700">*</span>
            </label>
            <input
              id="contactNumber"
              type="tel"
              required
              value={form.contactNumber}
              onChange={(e) => setForm({ ...form, contactNumber: e.target.value })}
              placeholder="+63 9XX XXX XXXX"
              className={`mt-1.5 ${UI.input}`}
            />
          </div>

          <div>
            <label htmlFor="birthDate" className="block text-sm font-medium text-[#18382B]">
              Date of Birth <span className="text-red-700">*</span>
            </label>
            <input
              id="birthDate"
              type="date"
              required
              value={form.birthDate}
              onChange={(e) => setForm({ ...form, birthDate: e.target.value })}
              className={`mt-1.5 ${UI.input}`}
            />
            {isOutOfAgeRange && (
              <p className="mt-1.5 text-xs font-medium text-red-700">
                4-H Club membership is open to Filipino youth aged 12 to 30 years old.
              </p>
            )}
            {isMinor && (
              <p className="mt-1.5 text-xs font-medium text-[#163B2B]">
                Applicant is aged {computedAge} (minor). Parental or guardian consent is
                required below.
              </p>
            )}
          </div>

          <div>
            <label htmlFor="interestArea" className="block text-sm font-medium text-[#18382B]">
              Primary Interest Area <span className="text-red-700">*</span>
            </label>
            <CustomSelect
              id="interestArea"
              aria-label="Primary Interest Area"
              required
              value={form.interestArea}
              onValueChange={(val) => setForm({ ...form, interestArea: val })}
              options={INTEREST_AREAS.map((area) => ({ value: area, label: area }))}
              className="mt-1.5 w-full"
            />
          </div>
        </div>

        <h2 className="mt-8 border-b border-[#18382B]/15 pb-3 text-lg font-semibold text-[#18382B]">
          Location &amp; Chapter Affiliation
        </h2>

        <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-3">
          <div>
            <label htmlFor="province" className="block text-sm font-medium text-[#18382B]">
              Province <span className="text-red-700">*</span>
            </label>
            <input
              id="province"
              type="text"
              required
              value={form.province}
              onChange={(e) => setForm({ ...form, province: e.target.value })}
              className={`mt-1.5 ${UI.input}`}
            />
          </div>

          <div>
            <label htmlFor="municipality" className="block text-sm font-medium text-[#18382B]">
              City / Municipality <span className="text-red-700">*</span>
            </label>
            <input
              id="municipality"
              type="text"
              required
              value={form.municipality}
              onChange={(e) => setForm({ ...form, municipality: e.target.value })}
              className={`mt-1.5 ${UI.input}`}
            />
          </div>

          <div>
            <label htmlFor="barangay" className="block text-sm font-medium text-[#18382B]">
              Barangay <span className="text-red-700">*</span>
            </label>
            <input
              id="barangay"
              type="text"
              required
              value={form.barangay}
              onChange={(e) => setForm({ ...form, barangay: e.target.value })}
              className={`mt-1.5 ${UI.input}`}
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="chapterId" className="block text-sm font-medium text-[#18382B]">
              Chapter Affiliation (if applicable)
            </label>
            <CustomSelect
              id="chapterId"
              aria-label="Chapter Affiliation"
              searchable
              value={form.chapterId}
              onValueChange={(val) => setForm({ ...form, chapterId: val })}
              options={[
                { value: "", label: "Independent / Not yet assigned" },
                ...chapters.map((ch) => ({
                  value: String(ch.id),
                  label: `${ch.name} (${ch.municipality}, ${ch.province})`,
                })),
              ]}
              className="mt-1.5 w-full"
            />
          </div>

          <div>
            <label
              htmlFor="chapterAffiliationText"
              className="block text-sm font-medium text-[#18382B]"
            >
              Other / School Club Name
            </label>
            <input
              id="chapterAffiliationText"
              type="text"
              value={form.chapterAffiliationText}
              onChange={(e) => setForm({ ...form, chapterAffiliationText: e.target.value })}
              placeholder="Optional"
              className={`mt-1.5 ${UI.input}`}
            />
          </div>
        </div>

        {isMinor && (
          <div className="mt-8 rounded-xl border border-[#172E23]/20 bg-[#F5F4EE] p-5">
            <h2 className="text-base font-semibold text-[#18382B]">
              Parental / Guardian Consent (Required for Ages 12&ndash;17)
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#202520]/75">
              Personal information of minor applicants is protected under applicable
              Philippine Data Privacy rules and is never publicly displayed.
            </p>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="guardianName"
                  className="block text-sm font-medium text-[#18382B]"
                >
                  Parent / Guardian Full Name <span className="text-red-700">*</span>
                </label>
                <input
                  id="guardianName"
                  type="text"
                  required={isMinor}
                  value={form.guardianName}
                  onChange={(e) => setForm({ ...form, guardianName: e.target.value })}
                  placeholder="Full name of parent or legal guardian"
                  className={`mt-1.5 ${UI.input}`}
                />
              </div>
              <div>
                <label
                  htmlFor="guardianContact"
                  className="block text-sm font-medium text-[#18382B]"
                >
                  Parent / Guardian Contact Number
                </label>
                <input
                  id="guardianContact"
                  type="tel"
                  value={form.guardianContact}
                  onChange={(e) => setForm({ ...form, guardianContact: e.target.value })}
                  placeholder="Optional"
                  className={`mt-1.5 ${UI.input}`}
                />
              </div>
            </div>
            <label className="mt-4 flex items-start gap-3 text-sm text-[#202520]">
              <input
                type="checkbox"
                required={isMinor}
                checked={form.guardianConsent}
                onChange={(e) =>
                  setForm({ ...form, guardianConsent: e.target.checked })
                }
                className="mt-1 h-4 w-4 accent-[#172E23]"
              />
              <span>
                I confirm that my parent or legal guardian has reviewed and consented to
                my application and participation in 4-H Club Calapan City Federation
                activities.
              </span>
            </label>
          </div>
        )}

        <div className="mt-8 space-y-4 rounded-xl border border-[#172E23]/15 bg-[#F5F4EE] p-4">
          <label className="flex items-start gap-3 text-sm text-[#202520]">
            <input
              type="checkbox"
              required
              checked={form.eligibilityConfirmed}
              onChange={(e) =>
                setForm({ ...form, eligibilityConfirmed: e.target.checked })
              }
              className="mt-1 h-4 w-4 accent-[#172E23]"
            />
            <span>
              I confirm that I am a single Filipino youth aged 12&ndash;30, joining
              voluntarily to participate in community-based agricultural projects,
              meetings, events, programs, and the required orientation program.
            </span>
          </label>

          <label className="flex items-start gap-3 border-t border-[#172E23]/10 pt-4 text-sm text-[#202520]">
            <input
              type="checkbox"
              required
              checked={form.privacyConsent}
              onChange={(e) => setForm({ ...form, privacyConsent: e.target.checked })}
              className="mt-1 h-4 w-4 accent-[#172E23]"
            />
            <span>
              I consent to the collection and processing of my registration details by the
              4-H Club Calapan City Federation in accordance with applicable Philippine
              Data Privacy requirements, solely for membership administration, chapter
              coordination, and Digital Membership ID verification.
            </span>
          </label>
        </div>

        <div className="mt-6 flex items-center justify-between gap-4">
          <button
            type="submit"
            disabled={submitting}
            className={UI.btnPrimary}
          >
            {submitting ? "Submitting Registration..." : "Submit Registration"}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
          <span className="text-xs text-[#828D6C]">Fields marked * are required</span>
        </div>
      </form>

      <aside className="space-y-6 lg:col-span-4">
        <div className="rounded-2xl border border-[#172E23]/15 bg-white p-6">
          <div className="flex items-center gap-2 text-[#18382B]">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            <h2 className="text-base font-semibold">Membership Requirements</h2>
          </div>
          <ul className="mt-4 space-y-2.5 text-sm text-[#202923]/80">
            <li>&bull; Filipino youth, single, aged 12&ndash;30 years old</li>
            <li>&bull; Open and voluntary membership in community-based agricultural projects</li>
            <li>&bull; Full participation in meetings, events, and programs</li>
            <li>&bull; Accomplish this membership form</li>
            <li>&bull; Attend the orientation program</li>
          </ul>
          <p className="mt-4 rounded-xl bg-[#F5F4EE] p-3 text-xs leading-relaxed text-[#172E23]">
            <strong>Establishing a 4-H Club:</strong> A minimum of 15 active members is
            needed to establish a 4-H Club in a community. Individual applications are
            accepted at any time.
          </p>
        </div>

        <div className="rounded-2xl border border-[#172E23]/15 bg-white p-6">
          <h2 className="text-base font-semibold text-[#18382B]">
            Approval &amp; Digital ID Process
          </h2>
          <ol className="mt-4 space-y-2.5 text-sm text-[#202923]/80">
            <li>1. Submit your membership application without creating a password.</li>
            <li>2. Your application enters review (including duplicate checks).</li>
            <li>3. Attend the orientation program as scheduled by your chapter/federation.</li>
            <li>4. Upon admin approval, your official Membership ID is issued.</li>
            <li>5. Verify your email via OTP to access your Digital Membership ID.</li>
          </ol>
        </div>
      </aside>
    </div>
  );
}
