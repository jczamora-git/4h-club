"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Download, Lock, Printer, ShieldCheck, User } from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { UI } from "@/lib/ui";

interface DigitalIdCardData {
  membershipNumber: string;
  fullName: string;
  province: string;
  municipality: string;
  chapterName: string;
  interestArea: string;
  registrationStatus: string;
  verificationStatus: string;
  approvalStatus: string;
  createdAt: string;
  qrDataUrl: string;
}

interface PublicVerifyResult {
  valid: boolean;
  membershipNumber?: string;
  approvalStatus?: string;
  verificationStatus?: string;
}

export function DigitalIdClient() {
  const searchParams = useSearchParams();
  const initialNumber = searchParams.get("number") || "";
  const verifyParam = searchParams.get("verify") || "";

  const [membershipNumber, setMembershipNumber] = useState(initialNumber);
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [step, setStep] = useState<"request" | "verify" | "card">("request");
  const [devOtpPreview, setDevOtpPreview] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [card, setCard] = useState<DigitalIdCardData | null>(null);
  const [publicVerify, setPublicVerify] = useState<PublicVerifyResult | null>(null);

  async function refreshSession() {
    try {
      const res = await fetch("/api/membership/digital-id");
      if (res.ok) {
        const data = (await res.json()) as DigitalIdCardData;
        setCard(data);
        setStep("card");
      }
    } catch {
      // Not authenticated yet
    }
  }

  useEffect(() => {
    let active = true;
    fetch("/api/membership/digital-id")
      .then((res) => (res.ok ? (res.json() as Promise<DigitalIdCardData>) : null))
      .then((data) => {
        if (active && data) {
          setCard(data);
          setStep("card");
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!verifyParam) return;
    fetch(`/api/membership/digital-id?verify=${encodeURIComponent(verifyParam)}`)
      .then((r) => r.json())
      .then((d: PublicVerifyResult) => setPublicVerify(d))
      .catch(() => setPublicVerify({ valid: false }));
  }, [verifyParam]);

  async function handleRequestOtp(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    setMessage("");
    setDevOtpPreview(null);
    try {
      const res = await fetch("/api/membership/otp/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ membershipNumber, email }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Unable to send verification code.");
        return;
      }
      setMessage(data.message);
      if (data.devOtpPreview) {
        setDevOtpPreview(data.devOtpPreview);
      }
      setStep("verify");
    } catch {
      setError("Network error while requesting verification code.");
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/membership/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ membershipNumber, otp }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Invalid verification code.");
        return;
      }
      await refreshSession();
    } catch {
      setError("Network error during verification.");
    } finally {
      setLoading(false);
    }
  }

  async function handleLockSession() {
    await fetch("/api/membership/digital-id", { method: "DELETE" });
    setCard(null);
    setOtp("");
    setStep("request");
  }

  async function handleDownloadPng() {
    if (!card) return;
    const canvas = document.createElement("canvas");
    canvas.width = 1000;
    canvas.height = 620;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Background
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Top forest header bar
    ctx.fillStyle = "#18382B";
    ctx.fillRect(0, 0, canvas.width, 130);

    // Ochre accent rule
    ctx.fillStyle = "#BD9455";
    ctx.fillRect(0, 130, canvas.width, 6);

    // Outer border
    ctx.strokeStyle = "#18382B";
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, canvas.width - 4, canvas.height - 4);

    // Header text
    ctx.fillStyle = "#F7F6F0";
    ctx.font = "600 24px sans-serif";
    ctx.fillText("4-H CLUB CALAPAN CITY FEDERATION", 48, 62);
    ctx.fillStyle = "#E9E9E1";
    ctx.font = "400 18px sans-serif";
    ctx.fillText("OFFICIAL DIGITAL MEMBERSHIP CREDENTIAL", 48, 96);

    // Member Info
    ctx.fillStyle = "#738269";
    ctx.font = "600 16px sans-serif";
    ctx.fillText("MEMBER NAME", 48, 195);
    ctx.fillStyle = "#18382B";
    ctx.font = "600 34px sans-serif";
    ctx.fillText(card.fullName, 48, 236);

    ctx.fillStyle = "#738269";
    ctx.font = "600 16px sans-serif";
    ctx.fillText("MEMBERSHIP NUMBER", 48, 295);
    ctx.fillStyle = "#18382B";
    ctx.font = "600 28px monospace";
    ctx.fillText(card.membershipNumber, 48, 332);

    ctx.fillStyle = "#738269";
    ctx.font = "600 16px sans-serif";
    ctx.fillText("CHAPTER AFFILIATION", 48, 390);
    ctx.fillStyle = "#202923";
    ctx.font = "500 22px sans-serif";
    ctx.fillText(card.chapterName, 48, 424);

    ctx.fillStyle = "#738269";
    ctx.font = "600 16px sans-serif";
    ctx.fillText("LOCATION", 48, 482);
    ctx.fillStyle = "#202923";
    ctx.font = "500 20px sans-serif";
    ctx.fillText(`${card.municipality}, ${card.province}`, 48, 514);

    ctx.fillStyle = "#738269";
    ctx.font = "600 16px sans-serif";
    ctx.fillText(
      `APPROVAL STATUS: ${card.approvalStatus.toUpperCase()}  |  VERIFIED: ${card.verificationStatus
        .replace("_", " ")
        .toUpperCase()}`,
      48,
      572
    );

    // Draw QR image
    const qrImg = new Image();
    qrImg.onload = () => {
      ctx.drawImage(qrImg, 750, 220, 190, 190);
      ctx.fillStyle = "#738269";
      ctx.font = "500 14px sans-serif";
      ctx.fillText("SCAN TO VERIFY STATUS", 755, 434);
      const link = document.createElement("a");
      link.download = `4H-ID-${card.membershipNumber}.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
    };
    qrImg.src = card.qrDataUrl;
  }

  return (
    <div className="space-y-8">
      {publicVerify && (
        <div className="no-print rounded-sm border border-[#18382B]/25 bg-white p-5">
          <div className="flex items-center gap-3">
            <ShieldCheck className="h-5 w-5 text-[#18382B]" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-[#18382B]">
                {publicVerify.valid
                  ? `Credential Verification: ${publicVerify.membershipNumber}`
                  : "Credential Verification: Record Not Found"}
              </p>
              {publicVerify.valid && (
                <p className="text-xs text-[#738269]">
                  Approval Status: {publicVerify.approvalStatus?.toUpperCase()} &middot; Email
                  Verification: {publicVerify.verificationStatus?.replace("_", " ").toUpperCase()}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {step !== "card" && (
        <div className="mx-auto max-w-xl rounded-2xl border border-[#172E23]/15 bg-white p-6 sm:p-8">
          {error && (
            <div
              role="alert"
              className="mb-5 rounded-sm border border-red-700/30 bg-red-50 p-3.5 text-sm text-red-800"
            >
              {error}
            </div>
          )}
          {message && (
            <div
              role="status"
              className="mb-5 rounded-sm border border-[#18382B]/25 bg-[#F7F6F0] p-3.5 text-sm text-[#18382B]"
            >
              {message}
              {devOtpPreview && (
                <p className="mt-2 font-mono text-xs font-semibold text-[#18382B]">
                  Local Dev OTP Preview: {devOtpPreview}
                </p>
              )}
            </div>
          )}

          {step === "request" ? (
            <form onSubmit={handleRequestOtp} className="space-y-5">
              <div>
                <label
                  htmlFor="lookup-number"
                  className="block text-sm font-medium text-[#18382B]"
                >
                  Membership Number
                </label>
                <input
                  id="lookup-number"
                  type="text"
                  required
                  value={membershipNumber}
                  onChange={(e) => setMembershipNumber(e.target.value.toUpperCase())}
                  placeholder="4H-20260000001"
                  className={`mt-1.5 font-mono ${UI.input}`}
                />
              </div>

              <div>
                <label
                  htmlFor="lookup-email"
                  className="block text-sm font-medium text-[#18382B]"
                >
                  Registered Email Address
                </label>
                <input
                  id="lookup-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className={`mt-1.5 ${UI.input}`}
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className={`w-full ${UI.btnPrimary}`}
              >
                {loading ? "Sending Verification Code..." : "Send Verification Code"}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-5">
              <div>
                <label htmlFor="otp-input" className="block text-sm font-medium text-[#18382B]">
                  6-Digit Verification Code
                </label>
                <input
                  id="otp-input"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                  placeholder="000000"
                  className={`mt-1.5 font-mono text-lg tracking-widest ${UI.input}`}
                />
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  type="submit"
                  disabled={loading}
                  className={`flex-1 ${UI.btnPrimary}`}
                >
                  {loading ? "Verifying..." : "Verify & View Digital ID"}
                </button>
                <button
                  type="button"
                  onClick={() => setStep("request")}
                  className={UI.btnSecondary}
                >
                  Back
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {step === "card" && card && (
        <div className="mx-auto max-w-3xl space-y-6">
          <div className="no-print flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={handleDownloadPng}
                className={UI.btnPrimary}
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Download PNG
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className={UI.btnSecondary}
              >
                <Printer className="h-4 w-4" aria-hidden="true" />
                Print / Save PDF
              </button>
            </div>
            <button
              type="button"
              onClick={handleLockSession}
              className="inline-flex items-center gap-1.5 text-sm text-[#738269] hover:text-[#18382B]"
            >
              <Lock className="h-4 w-4" aria-hidden="true" />
              Close Credential
            </button>
          </div>

          {/* Institutional Membership ID Card */}
          <div className="print-card overflow-hidden rounded-2xl border border-[#172E23] bg-white">
            <div className="flex items-center justify-between border-b-4 border-[#BD9455] bg-[#18382B] px-6 py-5 text-[#F7F6F0]">
              <div className="flex items-center gap-3.5">
                <BrandMark className="h-10 w-10 rounded-full border border-[#F7F6F0]/25" />
                <div>
                  <p className="text-base font-semibold tracking-wide">
                    4-H CLUB CALAPAN CITY FEDERATION
                  </p>
                  <p className="text-[11px] uppercase tracking-[0.16em] text-[#E9E9E1]/80">
                    Digital Membership Credential
                  </p>
                </div>
              </div>
              <span className="rounded-sm border border-[#F7F6F0]/30 px-2.5 py-1 text-xs font-medium uppercase tracking-wider">
                {card.approvalStatus}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-6 p-6 sm:grid-cols-12 sm:p-8">
              <div className="flex flex-col items-center justify-start sm:col-span-3">
                <div className="flex h-28 w-24 items-center justify-center rounded-sm border border-[#18382B]/20 bg-[#F7F6F0] text-[#738269]">
                  <User className="h-10 w-10" aria-hidden="true" />
                </div>
                <span className="mt-2 text-[11px] uppercase tracking-wider text-[#738269]">
                  Member Record
                </span>
              </div>

              <div className="space-y-4 sm:col-span-6">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#738269]">
                    Member Name
                  </p>
                  <p className="mt-0.5 text-xl font-semibold text-[#18382B]">{card.fullName}</p>
                </div>

                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#738269]">
                    Membership Number
                  </p>
                  <p className="mt-0.5 font-mono text-lg font-semibold tracking-wider text-[#18382B]">
                    {card.membershipNumber}
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#738269]">
                      Chapter Affiliation
                    </p>
                    <p className="mt-0.5 text-sm font-medium text-[#202923]">
                      {card.chapterName}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#738269]">
                      Location
                    </p>
                    <p className="mt-0.5 text-sm font-medium text-[#202923]">
                      {card.municipality}, {card.province}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-col items-center justify-center border-t border-[#18382B]/15 pt-4 sm:col-span-3 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-6">
                <img
                  src={card.qrDataUrl}
                  alt={`QR verification code for ${card.membershipNumber}`}
                  className="h-32 w-32 border border-[#18382B]/15 p-1"
                />
                <span className="mt-2 text-center text-[10px] uppercase tracking-wider text-[#738269]">
                  Scan to verify status
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#18382B]/15 bg-[#F7F6F0] px-6 py-3 text-xs text-[#738269]">
              <span>
                Email Verification:{" "}
                <strong className="text-[#18382B]">
                  {card.verificationStatus.replace("_", " ").toUpperCase()}
                </strong>
              </span>
              <span>
                Issued:{" "}
                {new Date(card.createdAt).toLocaleDateString("en-US", {
                  year: "numeric",
                  month: "short",
                  day: "numeric",
                })}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
