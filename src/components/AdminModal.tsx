"use client";

import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";

interface AdminModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidthClassName?: string;
  children: ReactNode;
  footer?: ReactNode;
}

export function AdminModal({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClassName = "max-w-2xl",
  children,
  footer,
}: AdminModalProps) {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-3xl border border-[#172E23]/15 bg-white shadow-2xl ${maxWidthClassName}`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#172E23]/10 px-6 py-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[#172E23]">{title}</h2>
            {subtitle && (
              <p className="mt-0.5 text-xs text-[#172E23]/60">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#172E23]/15 text-[#172E23]/70 transition-colors hover:bg-[#F5F4EE] hover:text-[#172E23]"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>

        {footer && (
          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[#172E23]/10 bg-[#F5F4EE]/60 px-6 py-3.5">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
