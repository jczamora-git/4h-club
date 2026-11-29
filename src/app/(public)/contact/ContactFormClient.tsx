"use client";

import { useState } from "react";
import { CheckCircle2, Mail, MapPin, Phone } from "lucide-react";
import { UI } from "@/lib/ui";
import type { SiteSettingsMap } from "@/lib/settings";

export function ContactFormClient({ settings }: { settings: SiteSettingsMap }) {
  const [form, setForm] = useState({
    name: "",
    email: "",
    subject: "",
    message: "",
    website: "",
  });
  const [status, setStatus] = useState<"idle" | "submitting" | "success" | "error">("idle");
  const [feedback, setFeedback] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setStatus("submitting");
    setFeedback("");
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatus("error");
        setFeedback(data.error || "Unable to send message.");
        return;
      }
      setStatus("success");
      setFeedback("Your message has been logged with the 4-H Club Calapan City Federation.");
      setForm({ name: "", email: "", subject: "", message: "", website: "" });
    } catch {
      setStatus("error");
      setFeedback("Network error while sending your message.");
    }
  }

  return (
    <div className="bg-[#F6F5F0] text-[#17231D]">
      <div className="mx-auto max-w-[1280px] px-4 py-12 sm:px-6 lg:px-10 lg:py-16">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
          {/* Left Secretariat Column */}
          <div className="flex flex-col justify-between gap-8 lg:col-span-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#163B2B]">
                Contact
              </p>
              <h1 className="display-lg mt-2 font-semibold text-[#17231D]">
                Let&rsquo;s Connect With Us
              </h1>
              <p className="mt-4 text-sm leading-relaxed text-[#17231D]/75">
                For barangay chapter coordination, club formation inquiries, or membership
                support in Calapan City, send an inquiry directly to our federation office.
              </p>
            </div>

            <div className="border-t border-[#17231D]/15 pt-6">
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#BB9462]">
                Federation Office &mdash; Calapan City
              </h2>
              <ul className="mt-4 space-y-4 text-sm text-[#17231D]">
                <li className="flex items-start gap-3">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#163B2B]" aria-hidden="true" />
                  <span>{settings.office_address}</span>
                </li>
                <li className="flex items-start gap-3">
                  <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[#163B2B]" aria-hidden="true" />
                  <a
                    href={`mailto:${settings.contact_email}`}
                    className="font-medium text-[#163B2B] hover:underline"
                  >
                    {settings.contact_email}
                  </a>
                </li>
                <li className="flex items-start gap-3">
                  <Phone className="mt-0.5 h-4 w-4 shrink-0 text-[#163B2B]" aria-hidden="true" />
                  <div className="flex flex-wrap gap-x-2 gap-y-1">
                    {settings.contact_phone
                      .split(/[/;]+/)
                      .map((p) => p.trim())
                      .filter(Boolean)
                      .map((phone, idx) => (
                        <span key={phone} className="inline-flex items-center gap-2">
                          {idx > 0 && <span aria-hidden="true">/</span>}
                          <a
                            href={`tel:${phone.replace(/[^+\d]/g, "")}`}
                            className="font-medium text-[#163B2B] hover:underline"
                          >
                            {phone}
                          </a>
                        </span>
                      ))}
                  </div>
                </li>
              </ul>
            </div>
          </div>

          {/* Right Form Column */}
          <div className="lg:col-span-8">
            <form
              onSubmit={handleSubmit}
              className="rounded-2xl border border-[#172E23]/15 bg-white p-6 sm:p-10"
            >
              {status === "success" && (
                <div
                  role="status"
                  className="mb-6 flex items-center gap-3 rounded-sm border border-[#163B2B]/30 bg-[#F6F5F0] p-4 text-sm text-[#163B2B]"
                >
                  <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span>{feedback}</span>
                </div>
              )}
              {status === "error" && (
                <div
                  role="alert"
                  className="mb-6 rounded-sm border border-red-700/30 bg-red-50 p-4 text-sm text-red-800"
                >
                  {feedback}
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

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="contact-name" className="block text-sm font-medium text-[#17231D]">
                    Full Name
                  </label>
                  <input
                    id="contact-name"
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className={`mt-1.5 ${UI.input}`}
                  />
                </div>
                <div>
                  <label htmlFor="contact-email" className="block text-sm font-medium text-[#17231D]">
                    Email Address
                  </label>
                  <input
                    id="contact-email"
                    type="email"
                    required
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className={`mt-1.5 ${UI.input}`}
                  />
                </div>
              </div>

              <div className="mt-5">
                <label htmlFor="contact-subject" className="block text-sm font-medium text-[#17231D]">
                  Subject
                </label>
                <input
                  id="contact-subject"
                  type="text"
                  required
                  value={form.subject}
                  onChange={(e) => setForm({ ...form, subject: e.target.value })}
                  className={`mt-1.5 ${UI.input}`}
                />
              </div>

              <div className="mt-5">
                <label htmlFor="contact-message" className="block text-sm font-medium text-[#17231D]">
                  Message
                </label>
                <textarea
                  id="contact-message"
                  rows={5}
                  required
                  value={form.message}
                  onChange={(e) => setForm({ ...form, message: e.target.value })}
                  className={`mt-1.5 ${UI.textarea}`}
                />
              </div>

              <button
                type="submit"
                disabled={status === "submitting"}
                className={`mt-6 ${UI.btnPrimary}`}
              >
                {status === "submitting" ? "Sending..." : "Send Message"}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
