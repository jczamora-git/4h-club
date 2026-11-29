import { getSiteSettings } from "@/lib/settings";
import { ContactFormClient } from "./ContactFormClient";

export const dynamic = "force-dynamic";

export default async function ContactPage() {
  const settings = await getSiteSettings();
  return <ContactFormClient settings={settings} />;
}
