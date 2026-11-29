import crypto from "crypto";
import { cookies } from "next/headers";

const ADMIN_COOKIE_NAME = "4h_admin_session";
const MEMBER_ID_COOKIE_NAME = "4h_member_id_token";

export type AdminRole = "super_admin" | "editor" | "chapter_lead";

export interface AdminSession {
  adminId: number;
  email: string;
  name: string;
  role: AdminRole;
  exp: number;
}

export interface MemberIdSession {
  memberId: number;
  membershipNumber: string;
  exp: number;
}

function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (secret && secret.length >= 16) {
    return secret;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("SESSION_SECRET must be configured in production (min 16 characters).");
  }
  return "dev-only-4h-platform-session-secret-key";
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function hashToken(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function signPayload(payload: object): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

function verifySignedPayload<T extends { exp: number }>(token: string | undefined): T | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(encoded)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as T;
    if (!parsed.exp || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function setAdminSessionCookie(session: Omit<AdminSession, "exp">) {
  const payload: AdminSession = {
    ...session,
    exp: Date.now() + 1000 * 60 * 60 * 12, // 12 hours
  };
  const cookieStore = await cookies();
  cookieStore.set(ADMIN_COOKIE_NAME, signPayload(payload), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 12,
  });
}

export async function clearAdminSessionCookie() {
  const cookieStore = await cookies();
  cookieStore.delete(ADMIN_COOKIE_NAME);
}

export async function getAdminSession(): Promise<AdminSession | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  return verifySignedPayload<AdminSession>(raw);
}

export async function requireAdminSession(allowedRoles?: AdminRole[]): Promise<AdminSession> {
  const session = await getAdminSession();
  if (!session) {
    throw new Error("UNAUTHORIZED");
  }
  if (allowedRoles && !allowedRoles.includes(session.role)) {
    throw new Error("FORBIDDEN");
  }
  return session;
}

export async function setMemberIdSessionCookie(session: Omit<MemberIdSession, "exp">) {
  const payload: MemberIdSession = {
    ...session,
    exp: Date.now() + 1000 * 60 * 30, // 30 minutes
  };
  const cookieStore = await cookies();
  cookieStore.set(MEMBER_ID_COOKIE_NAME, signPayload(payload), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 30,
  });
}

export async function clearMemberIdSessionCookie() {
  const cookieStore = await cookies();
  cookieStore.delete(MEMBER_ID_COOKIE_NAME);
}

export async function getMemberIdSession(): Promise<MemberIdSession | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(MEMBER_ID_COOKIE_NAME)?.value;
  return verifySignedPayload<MemberIdSession>(raw);
}
