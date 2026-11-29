"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  Building2,
  Camera,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  History,
  Link2,
  Network,
  Plus,
  ShieldAlert,
  Sprout,
  Trash2,
  Upload,
  User,
} from "lucide-react";
import { AdminModal } from "@/components/AdminModal";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { MemberAvatar } from "@/components/ui/MemberAvatar";
import { UI } from "@/lib/ui";

type ProfileTab = "overview" | "chapter" | "officers" | "farms" | "history";

interface MemberProfilePayload {
  member: {
    id: number;
    membershipNumber: string | null;
    fullName: string;
    email: string;
    contactNumber: string;
    province: string;
    municipality: string;
    barangay: string;
    chapterId: number | null;
    chapterAffiliationText: string | null;
    birthDate: string;
    interestArea: string;
    registrationStatus: string;
    verificationStatus: string;
    approvalStatus: string;
    approvedAt: string | null;
    isRevoked: boolean;
    revokedAt: string | null;
    revocationReason: string | null;
    isArchived: boolean;
    archivedAt: string | null;
    archiveReason: string | null;
    orientationStatus: string;
    profileImageKey: string | null;
    profilePhotoUrl: string | null;
    photoPublicConsent: boolean;
    createdAt: string;
    age: number | null;
    isMinor: boolean;
    chapter: {
      id: number;
      name: string;
      slug: string;
      municipality: string;
      province: string;
    } | null;
  };
  chapterHistory: Array<{
    id: number;
    chapterId: number;
    chapterName: string;
    joinedAt: string;
    leftAt: string | null;
    assignmentReason: string;
    leftReason: string | null;
  }>;
  officerAssignments: Array<{
    id: number;
    positionId: number;
    positionTitle: string;
    chartId: number;
    chartTitle: string;
    scopeType: string;
    chapterId: number | null;
    startDate: string;
    endDate: string | null;
    termLabel: string | null;
    publicConsent: boolean;
    status: string;
    notes: string | null;
  }>;
  farms: Array<{
    linkId: number;
    relationshipType: string;
    isPrimary: boolean;
    notes: string | null;
    farmId: number;
    slug: string;
    name: string;
    publicLocationLabel: string;
    municipality: string;
    province: string;
    offerings: Array<{ name: string; category: string }>;
    imageUrl: string | null;
    isPublished: boolean;
  }>;
  membershipRecords: Array<{
    id: number;
    recordType: string;
    notes: string;
    createdAt: string;
  }>;
  allFarms: Array<{
    id: number;
    name: string;
    municipality: string;
    province: string;
    isPublished: boolean;
  }>;
}

const RELATIONSHIP_LABELS: Record<string, string> = {
  owner: "Owner",
  steward: "Steward / Manager",
  member_affiliated: "Member-Affiliated",
};

const VALID_PROFILE_TABS = new Set<ProfileTab>([
  "overview",
  "chapter",
  "officers",
  "farms",
  "history",
]);

export function MemberProfileClient({
  memberId,
}: {
  memberId: number;
  adminName?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const rawTab = searchParams.get("tab") as ProfileTab | null;
  const tab: ProfileTab = rawTab && VALID_PROFILE_TABS.has(rawTab) ? rawTab : "overview";

  const setTab = useCallback(
    (nextTab: ProfileTab) => {
      const params = new URLSearchParams(searchParams.toString());
      if (nextTab === "overview") {
        params.delete("tab");
      } else {
        params.set("tab", nextTab);
      }
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams]
  );

  const [data, setData] = useState<MemberProfilePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  // Photo Upload Modal
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState("");

  // Link Existing Farm Modal
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [linkFarmId, setLinkFarmId] = useState("");
  const [linkRelType, setLinkRelType] = useState("steward");
  const [linkNotes, setLinkNotes] = useState("");
  const [linkBusy, setLinkBusy] = useState(false);

  // Add Farm for Member Modal
  const [addFarmOpen, setAddFarmOpen] = useState(false);
  const [newFarm, setNewFarm] = useState({
    name: "",
    ownerDisplayName: "",
    relationshipType: "steward",
    province: "Oriental Mindoro",
    municipality: "Calapan City",
    publicLocationLabel: "",
    description: "",
    productCategories: "",
    publicContact: "",
    isPublished: false,
  });
  const [addFarmBusy, setAddFarmBusy] = useState(false);

  const loadProfile = useCallback(async () => {
    setError("");
    const res = await fetch(`/api/admin/members/${memberId}`);
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Failed to load member profile.");
      setLoading(false);
      return;
    }
    setData(json);
    setLoading(false);
  }, [memberId]);

  useEffect(() => {
    let active = true;
    fetch(`/api/admin/members/${memberId}`)
      .then(async (res) => {
        const json = await res.json();
        if (!active) return;
        if (!res.ok) {
          setError(json.error || "Failed to load member profile.");
          setLoading(false);
          return;
        }
        setData(json);
        setLoading(false);
      })
      .catch(() => {
        if (active) {
          setError("Network error loading member profile.");
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [memberId]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  async function handlePhotoUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedFile) return;
    setPhotoBusy(true);
    setPhotoError("");
    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      const res = await fetch(`/api/admin/members/${memberId}/photo`, {
        method: "POST",
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) {
        setPhotoError(json.error || "Failed to upload photo.");
        return;
      }
      setPhotoModalOpen(false);
      setSelectedFile(null);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
      setFeedback("Member profile photo updated.");
      await loadProfile();
    } finally {
      setPhotoBusy(false);
    }
  }

  async function handlePhotoRemove() {
    setPhotoBusy(true);
    setPhotoError("");
    try {
      const res = await fetch(`/api/admin/members/${memberId}/photo`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) {
        setPhotoError(json.error || "Failed to remove photo.");
        return;
      }
      setPhotoModalOpen(false);
      setFeedback("Member profile photo removed.");
      await loadProfile();
    } finally {
      setPhotoBusy(false);
    }
  }

  async function handleTogglePhotoConsent(nextConsent: boolean) {
    setError("");
    setFeedback("");
    const res = await fetch(`/api/admin/members/${memberId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_photo_consent",
        photoPublicConsent: nextConsent,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Failed to update photo consent.");
      return;
    }
    setFeedback(
      nextConsent
        ? "Public photo publication authorized for eligible published officer roles."
        : "Member profile photo set to private (admin-only)."
    );
    await loadProfile();
  }

  async function handleLinkExistingFarm(e: React.FormEvent) {
    e.preventDefault();
    if (!linkFarmId) return;
    setLinkBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/admin/members/${memberId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "link_farm",
          farmId: Number(linkFarmId),
          relationshipType: linkRelType,
          notes: linkNotes,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to link farm.");
        return;
      }
      setLinkModalOpen(false);
      setLinkFarmId("");
      setLinkNotes("");
      setFeedback("Farm linked to member profile.");
      await loadProfile();
    } finally {
      setLinkBusy(false);
    }
  }

  async function handleUnlinkFarm(farmId: number) {
    setError("");
    const res = await fetch(`/api/admin/members/${memberId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "unlink_farm", farmId }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Failed to unlink farm.");
      return;
    }
    setFeedback("Farm association removed from member.");
    await loadProfile();
  }

  async function handleCreateFarmForMember(e: React.FormEvent) {
    e.preventDefault();
    if (!data) return;
    setAddFarmBusy(true);
    setError("");
    try {
      const categories = newFarm.productCategories
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean);
      const res = await fetch("/api/admin/farms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newFarm.name,
          chapterId: data.member.chapterId ?? null,
          primaryMemberId: data.member.id,
          primaryRelationshipType: newFarm.relationshipType,
          ownerDisplayName: newFarm.ownerDisplayName || data.member.fullName,
          province: newFarm.province,
          municipality: newFarm.municipality,
          publicLocationLabel:
            newFarm.publicLocationLabel || `${newFarm.municipality}, ${newFarm.province}`,
          description: newFarm.description,
          productCategories: categories,
          offerings: [],
          publicContact: newFarm.publicContact || null,
          locationConsent: false,
          isPublished: newFarm.isPublished,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to create farm.");
        return;
      }
      setAddFarmOpen(false);
      setNewFarm({
        name: "",
        ownerDisplayName: "",
        relationshipType: "steward",
        province: "Oriental Mindoro",
        municipality: "Calapan City",
        publicLocationLabel: "",
        description: "",
        productCategories: "",
        publicContact: "",
        isPublished: false,
      });
      setFeedback("Farm created and linked to member.");
      await loadProfile();
    } finally {
      setAddFarmBusy(false);
    }
  }

  const m = data?.member;

  return (
    <div className="space-y-6 text-[#202520]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-[#828D6C]">
          <Link href="/admin/members" className="font-medium text-[#172E23] hover:underline">
            Members &amp; IDs
          </Link>
          <span aria-hidden="true">/</span>
          <span>{m ? m.fullName : `Member #${memberId}`}</span>
        </nav>

        <Link
          href="/admin/members"
          className="inline-flex items-center gap-1.5 rounded-full border border-[#172E23]/20 bg-white px-4 py-1.5 text-xs font-medium text-[#172E23] transition-colors hover:bg-[#F5F4EE]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Members
        </Link>
      </div>

      <div>
        {feedback && (
          <div
            role="status"
            className="mb-5 rounded-xl border border-[#172E23]/20 bg-white px-4 py-3 text-sm text-[#172E23]"
          >
            {feedback}
          </div>
        )}
        {error && (
          <div
            role="alert"
            className="mb-5 rounded-xl border border-red-700/30 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {error}
          </div>
        )}

        {loading || !m ? (
          <div className="rounded-2xl border border-[#172E23]/12 bg-white p-12 text-center text-sm text-[#828D6C]">
            {loading ? "Loading member profile..." : error || "Member not found."}
          </div>
        ) : (
          <div className="space-y-6">
            {/* Profile Hero Card */}
            <section className="rounded-2xl border border-[#172E23]/12 bg-white p-6">
              <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-center">
                <div className="flex items-center gap-5">
                  <MemberAvatar
                    src={m.profilePhotoUrl}
                    name={m.fullName}
                    size="xl"
                  />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h1 className="text-2xl font-semibold text-[#172E23]">
                        {m.fullName}
                      </h1>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          m.isRevoked
                            ? "bg-red-100 text-red-800"
                            : m.isArchived
                              ? "bg-[#202520]/10 text-[#202520]/75"
                              : m.approvalStatus === "approved"
                                ? "bg-[#DCEB97] text-[#172E23]"
                                : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {m.isRevoked
                          ? "Revoked"
                          : m.isArchived
                            ? "Archived"
                            : m.approvalStatus}
                      </span>
                      {m.isMinor && (
                        <span className="rounded-full bg-[#F5F4EE] px-2.5 py-0.5 text-xs font-medium text-[#828D6C]">
                          Minor (Protected Privacy)
                        </span>
                      )}
                    </div>
                    <p className="mt-1 font-mono text-xs text-[#828D6C]">
                      {m.membershipNumber
                        ? `Membership ID: ${m.membershipNumber}`
                        : "Pending Applicant (No Official ID Issued Yet)"}
                    </p>
                    <p className="mt-1 text-xs text-[#202520]/70">
                      {m.chapter
                        ? `Chapter: ${m.chapter.name} (${m.chapter.municipality})`
                        : m.chapterAffiliationText || "Independent / Unassigned Chapter"}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setPhotoError("");
                      setSelectedFile(null);
                      setPreviewUrl(null);
                      setPhotoModalOpen(true);
                    }}
                    className={UI.btnSecondary}
                  >
                    <Camera className="h-4 w-4" aria-hidden="true" />
                    {m.profilePhotoUrl ? "Change Photo" : "Upload Photo"}
                  </button>
                  {m.chapter && (
                    <Link
                      href={`/admin/chapters/${m.chapter.id}`}
                      className={UI.btnPrimary}
                    >
                      <Building2 className="h-4 w-4" aria-hidden="true" />
                      Chapter Workspace
                    </Link>
                  )}
                </div>
              </div>

              {/* Photo Privacy Control */}
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#172E23]/10 bg-[#F5F4EE]/70 px-4 py-3 text-xs">
                <div className="flex items-center gap-2 text-[#172E23]">
                  <ShieldAlert className="h-4 w-4 shrink-0 text-[#828D6C]" aria-hidden="true" />
                  <span>
                    {m.isMinor
                      ? "Minor privacy safeguard active: profile photos for members under 18 remain private (admin-only)."
                      : m.photoPublicConsent
                        ? "Photo authorized for public display when assigned to a published organizational chart position."
                        : "Profile photo is private by default (visible to authorized admins only)."}
                  </span>
                </div>
                {!m.isMinor && m.profilePhotoUrl && (
                  <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-[#172E23]">
                    <input
                      type="checkbox"
                      checked={m.photoPublicConsent}
                      onChange={(e) => handleTogglePhotoConsent(e.target.checked)}
                    />
                    Authorize Public Photo Display
                  </label>
                )}
              </div>
            </section>

            {/* Tabs */}
            <nav
              aria-label="Member profile sections"
              className="flex flex-wrap gap-2"
            >
              {(
                [
                  { id: "overview", label: "Overview", icon: User },
                  { id: "chapter", label: "Chapter", icon: Building2 },
                  {
                    id: "officers",
                    label: `Officer Positions (${data.officerAssignments.length})`,
                    icon: Network,
                  },
                  {
                    id: "farms",
                    label: `Farms (${data.farms.length})`,
                    icon: Sprout,
                  },
                  {
                    id: "history",
                    label: `Membership History (${data.membershipRecords.length})`,
                    icon: History,
                  },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={active ? UI.chipActive : UI.chipInactive}
                  >
                    <Icon className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                    {item.label}
                  </button>
                );
              })}
            </nav>

            {/* Tab Content */}
            {tab === "overview" && (
              <section className="grid grid-cols-1 gap-6 md:grid-cols-2">
                <div className="rounded-2xl border border-[#172E23]/12 bg-white p-6">
                  <h2 className="text-sm font-semibold uppercase tracking-[0.12em] text-[#828D6C]">
                    Membership &amp; Status
                  </h2>
                  <dl className="mt-4 space-y-3 text-sm">
                    <div className="flex justify-between gap-4">
                      <dt className="text-[#828D6C]">Membership ID</dt>
                      <dd className="font-mono font-medium text-[#172E23]">
                        {m.membershipNumber || "Pending Approval"}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-[#828D6C]">Approval Status</dt>
                      <dd className="font-medium capitalize text-[#172E23]">
                        {m.approvalStatus}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-[#828D6C]">Email Verification</dt>
                      <dd className="font-medium capitalize text-[#172E23]">
                        {m.verificationStatus.replace("_", " ")}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-[#828D6C]">Orientation</dt>
                      <dd className="font-medium capitalize text-[#172E23]">
                        {m.orientationStatus}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-[#828D6C]">Registered</dt>
                      <dd className="text-[#172E23]">
                        {new Date(m.createdAt).toLocaleDateString()}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-[#828D6C]">Approved Date</dt>
                      <dd className="text-[#172E23]">
                        {m.approvedAt ? new Date(m.approvedAt).toLocaleDateString() : "—"}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="rounded-2xl border border-[#172E23]/12 bg-white p-6">
                  <h2 className="text-sm font-semibold uppercase tracking-[0.12em] text-[#828D6C]">
                    Personal &amp; Contact (Admin-Only)
                  </h2>
                  <dl className="mt-4 space-y-3 text-sm">
                    <div className="flex justify-between gap-4">
                      <dt className="text-[#828D6C]">Email</dt>
                      <dd className="font-medium text-[#172E23]">{m.email}</dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-[#828D6C]">Contact Number</dt>
                      <dd className="font-medium text-[#172E23]">{m.contactNumber}</dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-[#828D6C]">Date of Birth</dt>
                      <dd className="text-[#172E23]">
                        {m.birthDate} {m.age !== null ? `(${m.age} yrs)` : ""}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-[#828D6C]">Address</dt>
                      <dd className="text-right text-[#172E23]">
                        Brgy. {m.barangay}, {m.municipality}, {m.province}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-[#828D6C]">Primary Interest</dt>
                      <dd className="font-medium text-[#172E23]">{m.interestArea}</dd>
                    </div>
                  </dl>
                </div>
              </section>
            )}

            {tab === "chapter" && (
              <section className="rounded-2xl border border-[#172E23]/12 bg-white p-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="text-base font-semibold text-[#172E23]">
                      Chapter Affiliation
                    </h2>
                    <p className="mt-1 text-sm text-[#202520]/75">
                      {m.chapter
                        ? `${m.chapter.name} — ${m.chapter.municipality}, ${m.chapter.province}`
                        : m.chapterAffiliationText || "No assigned chapter"}
                    </p>
                  </div>
                  {m.chapter && (
                    <Link
                      href={`/admin/chapters/${m.chapter.id}`}
                      className={UI.btnSecondary}
                    >
                      Open Chapter Workspace
                    </Link>
                  )}
                </div>

                <h3 className="mt-6 border-t border-[#172E23]/10 pt-4 text-xs font-semibold uppercase tracking-[0.12em] text-[#828D6C]">
                  Chapter Assignment History
                </h3>
                {data.chapterHistory.length === 0 ? (
                  <p className="mt-3 text-sm text-[#828D6C]">
                    No chapter assignment history recorded yet.
                  </p>
                ) : (
                  <div className="mt-3 divide-y divide-[#172E23]/10">
                    {data.chapterHistory.map((h) => (
                      <div
                        key={h.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
                      >
                        <div>
                          <p className="font-medium text-[#172E23]">{h.chapterName}</p>
                          <p className="text-xs text-[#828D6C]">{h.assignmentReason}</p>
                        </div>
                        <div className="text-right text-xs text-[#202520]/70">
                          <p>Joined {new Date(h.joinedAt).toLocaleDateString()}</p>
                          {h.leftAt && (
                            <p>
                              Left {new Date(h.leftAt).toLocaleDateString()} ({h.leftReason})
                            </p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {tab === "officers" && (
              <section className="rounded-2xl border border-[#172E23]/12 bg-white p-6">
                <h2 className="text-base font-semibold text-[#172E23]">
                  Organizational Chart Positions
                </h2>
                {data.officerAssignments.length === 0 ? (
                  <p className="mt-3 text-sm text-[#828D6C]">
                    This member has no federation or chapter officer assignments.
                  </p>
                ) : (
                  <div className="mt-4 divide-y divide-[#172E23]/10">
                    {data.officerAssignments.map((a) => (
                      <div
                        key={a.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                      >
                        <div>
                          <p className="font-semibold text-[#172E23]">{a.positionTitle}</p>
                          <p className="text-xs text-[#828D6C]">{a.chartTitle}</p>
                        </div>
                        <div className="flex items-center gap-3 text-xs">
                          <span className="text-[#202520]/75">
                            {a.termLabel || a.startDate}
                            {a.endDate ? ` – ${a.endDate}` : ""}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 font-semibold ${
                              a.status === "active"
                                ? "bg-[#DCEB97] text-[#172E23]"
                                : "bg-[#F5F4EE] text-[#828D6C]"
                            }`}
                          >
                            {a.status}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {tab === "farms" && (
              <section className="rounded-2xl border border-[#172E23]/12 bg-white p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-[#172E23]">
                      Associated Farms
                    </h2>
                    <p className="mt-0.5 text-xs text-[#828D6C]">
                      Link existing farms or register a new farm affiliated with this member.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setLinkModalOpen(true)}
                      className={UI.btnSecondary}
                    >
                      <Link2 className="h-4 w-4" aria-hidden="true" />
                      Link Existing Farm
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setNewFarm((prev) => ({
                          ...prev,
                          ownerDisplayName: m.fullName,
                          province: m.province,
                          municipality: m.municipality,
                          publicLocationLabel: `${m.municipality}, ${m.province}`,
                        }));
                        setAddFarmOpen(true);
                      }}
                      className={UI.btnPrimary}
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      Add Farm for Member
                    </button>
                  </div>
                </div>

                {data.farms.length === 0 ? (
                  <p className="mt-6 text-sm text-[#828D6C]">
                    No farms associated with this member yet.
                  </p>
                ) : (
                  <div className="mt-5 divide-y divide-[#172E23]/10">
                    {data.farms.map((f) => (
                      <div
                        key={f.farmId}
                        className="flex flex-col justify-between gap-4 py-4 sm:flex-row sm:items-center"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-semibold text-[#172E23]">{f.name}</p>
                            <span className="rounded-full bg-[#F5F4EE] px-2.5 py-0.5 text-xs font-medium text-[#172E23]">
                              {RELATIONSHIP_LABELS[f.relationshipType] || f.relationshipType}
                            </span>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                                f.isPublished
                                  ? "bg-[#DCEB97] text-[#172E23]"
                                  : "bg-[#202520]/10 text-[#202520]/70"
                              }`}
                            >
                              {f.isPublished ? "Published" : "Draft"}
                            </span>
                          </div>
                          <p className="text-xs text-[#828D6C]">{f.publicLocationLabel}</p>
                          {f.offerings && f.offerings.length > 0 && (
                            <p className="text-xs text-[#202520]/75">
                              Offerings: {f.offerings.map((o) => o.name).join(", ")}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          {f.isPublished && (
                            <Link
                              href={`/farms/${f.slug}`}
                              target="_blank"
                              className="inline-flex items-center gap-1 rounded-full border border-[#172E23]/20 px-3 py-1.5 text-xs font-medium text-[#172E23] hover:bg-[#F5F4EE]"
                            >
                              <ExternalLink className="h-3 w-3" aria-hidden="true" />
                              View
                            </Link>
                          )}
                          <Link
                            href="/admin/farms"
                            className="inline-flex items-center gap-1 rounded-full border border-[#172E23]/20 px-3 py-1.5 text-xs font-medium text-[#172E23] hover:bg-[#F5F4EE]"
                          >
                            Manage in Farms
                          </Link>
                          <button
                            type="button"
                            onClick={() => handleUnlinkFarm(f.farmId)}
                            className="inline-flex items-center gap-1 rounded-full border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                          >
                            Unlink
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {tab === "history" && (
              <section className="rounded-2xl border border-[#172E23]/12 bg-white p-6">
                <h2 className="text-base font-semibold text-[#172E23]">
                  Membership Records Timeline
                </h2>
                {data.membershipRecords.length === 0 ? (
                  <p className="mt-3 text-sm text-[#828D6C]">No membership records yet.</p>
                ) : (
                  <div className="mt-4 divide-y divide-[#172E23]/10">
                    {data.membershipRecords.map((r) => (
                      <div
                        key={r.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
                      >
                        <div className="flex items-center gap-2.5">
                          <ClipboardList className="h-4 w-4 text-[#828D6C]" aria-hidden="true" />
                          <div>
                            <p className="font-medium capitalize text-[#172E23]">
                              {r.recordType.replace(/_/g, " ")}
                            </p>
                            <p className="text-xs text-[#202520]/75">{r.notes}</p>
                          </div>
                        </div>
                        <span className="text-xs text-[#828D6C]">
                          {new Date(r.createdAt).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>
        )}
      </div>

      {/* Photo Upload Modal */}
      <AdminModal
        open={photoModalOpen}
        onClose={() => !photoBusy && setPhotoModalOpen(false)}
        title="Member Profile Photo"
        subtitle="Upload a JPEG, PNG, or WebP image (max 5 MB)."
      >
        <form onSubmit={handlePhotoUpload} className="space-y-4">
          {photoError && (
            <div className="rounded-xl border border-red-700/30 bg-red-50 p-3 text-xs text-red-800">
              {photoError}
            </div>
          )}
          <div className="flex items-center gap-4">
            <MemberAvatar
              src={previewUrl || m?.profilePhotoUrl}
              name={m?.fullName}
              size="xl"
            />
            <div className="flex-1">
              <label className="block text-xs font-medium text-[#172E23]">
                Select Image File
              </label>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  if (previewUrl) URL.revokeObjectURL(previewUrl);
                  setSelectedFile(file);
                  setPreviewUrl(file ? URL.createObjectURL(file) : null);
                }}
                className="mt-1.5 block w-full text-xs text-[#202520] file:mr-3 file:rounded-full file:border-0 file:bg-[#172E23] file:px-4 file:py-2 file:text-xs file:font-semibold file:text-white hover:file:bg-[#202520]"
              />
            </div>
          </div>
          <div className="flex flex-wrap justify-between gap-2 pt-2">
            {m?.profilePhotoUrl ? (
              <button
                type="button"
                disabled={photoBusy}
                onClick={handlePhotoRemove}
                className="inline-flex h-10 items-center gap-1.5 rounded-full border border-red-200 px-4 text-xs font-medium text-red-700 hover:bg-red-50"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Remove Photo
              </button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <button
                type="button"
                disabled={photoBusy}
                onClick={() => setPhotoModalOpen(false)}
                className={UI.btnSecondary}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={photoBusy || !selectedFile}
                className={UI.btnPrimary}
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                {photoBusy ? "Uploading..." : "Save Photo"}
              </button>
            </div>
          </div>
        </form>
      </AdminModal>

      {/* Link Existing Farm Modal */}
      <AdminModal
        open={linkModalOpen}
        onClose={() => !linkBusy && setLinkModalOpen(false)}
        title="Link Existing Farm"
        subtitle="Associate an existing farm record with this member without duplicating data."
      >
        <form onSubmit={handleLinkExistingFarm} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#172E23]">
              Select Farm *
            </label>
            <CustomSelect
              aria-label="Select Farm"
              searchable
              required
              placeholder="Choose an existing farm..."
              value={linkFarmId}
              onValueChange={setLinkFarmId}
              options={(data?.allFarms || []).map((f) => ({
                value: String(f.id),
                label: `${f.name} (${f.municipality}, ${f.province})`,
              }))}
              className="mt-1.5 w-full"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#172E23]">
              Relationship Type *
            </label>
            <CustomSelect
              aria-label="Relationship Type"
              value={linkRelType}
              onValueChange={setLinkRelType}
              options={[
                { value: "owner", label: "Owner" },
                { value: "steward", label: "Steward / Manager" },
                { value: "member_affiliated", label: "Member-Affiliated" },
              ]}
              className="mt-1.5 w-full"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#172E23]">
              Notes (Optional)
            </label>
            <input
              type="text"
              value={linkNotes}
              onChange={(e) => setLinkNotes(e.target.value)}
              placeholder="Role or stewardship notes"
              className={`mt-1.5 ${UI.input}`}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={linkBusy}
              onClick={() => setLinkModalOpen(false)}
              className={UI.btnSecondary}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={linkBusy || !linkFarmId}
              className={UI.btnPrimary}
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              {linkBusy ? "Linking..." : "Link Farm"}
            </button>
          </div>
        </form>
      </AdminModal>

      {/* Add Farm for Member Modal */}
      <AdminModal
        open={addFarmOpen}
        onClose={() => !addFarmBusy && setAddFarmOpen(false)}
        title="Add Farm for Member"
        subtitle={`Create a new farm linked to ${m?.fullName || "member"}.`}
      >
        <form onSubmit={handleCreateFarmForMember} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[#172E23]">
              Farm Name *
            </label>
            <input
              required
              value={newFarm.name}
              onChange={(e) => setNewFarm({ ...newFarm, name: e.target.value })}
              placeholder="e.g., Balite Youth Demo Farm"
              className={`mt-1 ${UI.input}`}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#172E23]">
              Relationship Type
            </label>
            <CustomSelect
              aria-label="Relationship Type"
              value={newFarm.relationshipType}
              onValueChange={(val) => setNewFarm({ ...newFarm, relationshipType: val })}
              options={[
                { value: "owner", label: "Owner" },
                { value: "steward", label: "Steward / Manager" },
                { value: "member_affiliated", label: "Member-Affiliated" },
              ]}
              className="mt-1 w-full"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#172E23]">
              Public Steward Display Name *
            </label>
            <input
              required
              value={newFarm.ownerDisplayName}
              onChange={(e) => setNewFarm({ ...newFarm, ownerDisplayName: e.target.value })}
              className={`mt-1 ${UI.input}`}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#172E23]">Province *</label>
            <input
              required
              value={newFarm.province}
              onChange={(e) => setNewFarm({ ...newFarm, province: e.target.value })}
              className={`mt-1 ${UI.input}`}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#172E23]">Municipality *</label>
            <input
              required
              value={newFarm.municipality}
              onChange={(e) => setNewFarm({ ...newFarm, municipality: e.target.value })}
              className={`mt-1 ${UI.input}`}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[#172E23]">
              Public Location Label *
            </label>
            <input
              required
              value={newFarm.publicLocationLabel}
              onChange={(e) =>
                setNewFarm({ ...newFarm, publicLocationLabel: e.target.value })
              }
              placeholder="e.g., Brgy. Balite, Calapan City"
              className={`mt-1 ${UI.input}`}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[#172E23]">Description *</label>
            <textarea
              required
              rows={3}
              value={newFarm.description}
              onChange={(e) => setNewFarm({ ...newFarm, description: e.target.value })}
              className={`mt-1 ${UI.textarea}`}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#172E23]">
              Product Categories (comma-separated)
            </label>
            <input
              value={newFarm.productCategories}
              onChange={(e) =>
                setNewFarm({ ...newFarm, productCategories: e.target.value })
              }
              placeholder="Vegetables, Poultry"
              className={`mt-1 ${UI.input}`}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#172E23]">
              Public Contact (optional)
            </label>
            <input
              value={newFarm.publicContact}
              onChange={(e) => setNewFarm({ ...newFarm, publicContact: e.target.value })}
              className={`mt-1 ${UI.input}`}
            />
          </div>
          <div className="sm:col-span-2 flex items-center justify-between pt-2">
            <label className="flex items-center gap-2 text-xs text-[#172E23]">
              <input
                type="checkbox"
                checked={newFarm.isPublished}
                onChange={(e) =>
                  setNewFarm({ ...newFarm, isPublished: e.target.checked })
                }
              />
              Publish on public Farm Directory
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={addFarmBusy}
                onClick={() => setAddFarmOpen(false)}
                className={UI.btnSecondary}
              >
                Cancel
              </button>
              <button type="submit" disabled={addFarmBusy} className={UI.btnPrimary}>
                {addFarmBusy ? "Saving..." : "Create Farm"}
              </button>
            </div>
          </div>
        </form>
      </AdminModal>
    </div>
  );
}
