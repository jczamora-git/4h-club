"use client";

import { useEffect, useState } from "react";
import { ShieldAlert, Trash2, Upload } from "lucide-react";
import { AdminModal } from "@/components/AdminModal";
import { MemberAvatar } from "@/components/ui/MemberAvatar";
import { UI } from "@/lib/ui";

export interface MemberPhotoModalProps {
  open: boolean;
  onClose: () => void;
  memberId: number;
  memberName: string;
  currentPhotoUrl?: string | null;
  photoPublicConsent?: boolean;
  isMinor?: boolean;
  onSaved: (result: {
    profilePhotoUrl: string | null;
    photoPublicConsent: boolean;
  }) => void | Promise<void>;
}

export function MemberPhotoModal(props: MemberPhotoModalProps) {
  if (!props.open) return null;
  return <MemberPhotoModalInner key={`${props.memberId}-${props.currentPhotoUrl ?? ""}`} {...props} />;
}

function MemberPhotoModalInner({
  open,
  onClose,
  memberId,
  memberName,
  currentPhotoUrl = null,
  photoPublicConsent = false,
  isMinor = false,
  onSaved,
}: MemberPhotoModalProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [consent, setConsent] = useState(photoPublicConsent);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedFile && consent === photoPublicConsent) {
      onClose();
      return;
    }

    setBusy(true);
    setError("");
    try {
      let nextPhotoUrl = currentPhotoUrl;

      if (selectedFile) {
        const formData = new FormData();
        formData.append("file", selectedFile);
        const res = await fetch(`/api/admin/members/${memberId}/photo`, {
          method: "POST",
          body: formData,
        });
        const json = await res.json();
        if (!res.ok) {
          setError(json.error || "Failed to upload photo.");
          return;
        }
        nextPhotoUrl = json.profilePhotoUrl ?? null;
      }

      let nextConsent = consent;
      if (!isMinor && consent !== photoPublicConsent && (nextPhotoUrl || consent === false)) {
        const res = await fetch(`/api/admin/members/${memberId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "update_photo_consent",
            photoPublicConsent: consent,
          }),
        });
        const json = await res.json();
        if (!res.ok) {
          setError(json.error || "Photo saved, but failed to update consent.");
          return;
        }
        nextConsent = Boolean(json.photoPublicConsent);
      }

      await onSaved({
        profilePhotoUrl: nextPhotoUrl,
        photoPublicConsent: nextConsent,
      });
      onClose();
    } catch {
      setError("Network error while saving member photo.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/admin/members/${memberId}/photo`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to remove photo.");
        return;
      }
      await onSaved({
        profilePhotoUrl: null,
        photoPublicConsent: false,
      });
      onClose();
    } catch {
      setError("Network error while removing member photo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AdminModal
      open={open}
      onClose={() => !busy && onClose()}
      title={`Profile Photo — ${memberName}`}
      subtitle="Upload a JPEG, PNG, or WebP image (max 5 MB). Saved directly to the centralized member profile."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-700/30 bg-red-50 p-3 text-xs text-red-800"
          >
            {error}
          </div>
        )}

        <div className="flex items-center gap-4">
          <MemberAvatar
            src={previewUrl || currentPhotoUrl}
            name={memberName}
            size="xl"
          />
          <div className="flex-1">
            <label className="block text-xs font-medium text-[#172E23]">
              Select Image File
            </label>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0] ?? null;
                if (previewUrl) URL.revokeObjectURL(previewUrl);
                setSelectedFile(file);
                setPreviewUrl(file ? URL.createObjectURL(file) : null);
                setError("");
              }}
              className="mt-1.5 block w-full text-xs text-[#202520] file:mr-3 file:rounded-full file:border-0 file:bg-[#172E23] file:px-4 file:py-2 file:text-xs file:font-semibold file:text-white hover:file:bg-[#202520]"
            />
          </div>
        </div>

        <div className="rounded-xl border border-[#172E23]/10 bg-[#F5F4EE]/70 px-3.5 py-2.5 text-xs text-[#172E23]">
          <div className="flex items-start gap-2">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#828D6C]" aria-hidden="true" />
            <div className="space-y-1.5">
              {isMinor ? (
                <p>
                  Minor privacy safeguard active: photos for members under 18 remain private
                  (admin-only) and will not be exposed on public charts.
                </p>
              ) : (
                <>
                  <p>
                    Profile photos are private by default. Public display requires explicit
                    authorization and a published officer assignment.
                  </p>
                  {(previewUrl || currentPhotoUrl) && (
                    <label className="inline-flex cursor-pointer items-center gap-2 font-medium">
                      <input
                        type="checkbox"
                        checked={consent}
                        disabled={busy}
                        onChange={(e) => setConsent(e.target.checked)}
                        className="h-3.5 w-3.5 accent-[#172E23]"
                      />
                      Authorize public photo display for published officer roles
                    </label>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap justify-between gap-2 pt-2">
          {currentPhotoUrl ? (
            <button
              type="button"
              disabled={busy}
              onClick={handleRemove}
              className="inline-flex h-10 items-center gap-1.5 rounded-full border border-red-200 px-4 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-60"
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
              disabled={busy}
              onClick={onClose}
              className={UI.btnSecondary}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || (!selectedFile && consent === photoPublicConsent)}
              className={UI.btnPrimary}
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              {busy ? "Saving..." : "Save Photo"}
            </button>
          </div>
        </div>
      </form>
    </AdminModal>
  );
}
