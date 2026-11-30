import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";
import { detectImageType, MAX_IMAGE_BYTES } from "@/lib/media-storage";

const MEDIA_BUCKET = "media";

function getStorageAdminClient() {
  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const serviceKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;

  if (!supabaseUrl || !serviceKey) {
    throw new Error("STORAGE_NOT_CONFIGURED");
  }

  return createClient(supabaseUrl, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

export async function uploadPrivateAdminAvatar(
  adminId: number,
  file: File
): Promise<{ key: string; mime: string; size: number }> {
  if (!file || typeof file.arrayBuffer !== "function") {
    throw new Error("NO_FILE");
  }
  if (file.size <= 0) {
    throw new Error("EMPTY_FILE");
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error("FILE_TOO_LARGE");
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const detected = detectImageType(buffer);
  if (!detected) {
    throw new Error("UNSUPPORTED_TYPE");
  }

  const client = getStorageAdminClient();
  const key = `admin-avatars/${adminId}/${crypto.randomUUID()}.${detected.ext}`;

  const { error } = await client.storage.from(MEDIA_BUCKET).upload(key, buffer, {
    contentType: detected.mime,
    upsert: false,
  });

  if (error) {
    throw new Error(`STORAGE_UPLOAD_FAILED: ${error.message}`);
  }

  return { key, mime: detected.mime, size: buffer.length };
}

export async function downloadPrivateStorageObject(
  key: string
): Promise<{ buffer: Buffer; mime: string } | null> {
  const client = getStorageAdminClient();
  const { data, error } = await client.storage.from(MEDIA_BUCKET).download(key);
  if (error || !data) {
    return null;
  }

  const arrayBuffer = await data.arrayBuffer();
  const lower = key.toLowerCase();
  const mime = lower.endsWith(".png")
    ? "image/png"
    : lower.endsWith(".webp")
      ? "image/webp"
      : "image/jpeg";

  return { buffer: Buffer.from(arrayBuffer), mime };
}

export async function deletePrivateStorageObject(
  key: string | null | undefined
): Promise<void> {
  if (!key) return;
  try {
    const client = getStorageAdminClient();
    await client.storage.from(MEDIA_BUCKET).remove([key]);
  } catch (err) {
    console.error("Failed to remove old Supabase Storage object:", err);
  }
}
