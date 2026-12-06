import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from "firebase/firestore";
import { auth, db } from "./firebaseAuth";
import type {
  InviteDurationDays,
  InviteStatus,
  ShareBlockReason,
  ShareDriveMode,
  ShareSettingsConfig,
  SharedInviteItem,
  UserShareAccessState,
} from "../types/question";

export const ADMIN_EMAIL = "radenmuksit79@guru.smk.belajar.id";

export const INVITE_PACKAGE_OPTIONS: Array<{
  days: InviteDurationDays;
  label: string;
  shortLabel: string;
}> = [
  { days: 3, label: "Paket 3 Hari", shortLabel: "3 Hari" },
  { days: 7, label: "Paket 7 Hari", shortLabel: "7 Hari" },
  { days: 14, label: "Paket 14 Hari", shortLabel: "14 Hari" },
  { days: 30, label: "Paket 30 Hari", shortLabel: "30 Hari" },
  { days: 0, label: "Tanpa Batas Waktu", shortLabel: "Tanpa Batas" },
];

export const DEFAULT_SHARE_SETTINGS: ShareSettingsConfig = {
  customBaseUrl: "",
  defaultSlug: "undangan-guru",
  welcomeMessage:
    "Selamat datang di AI Question Generator. Gunakan akun Google Anda yang sudah didaftarkan untuk membuat soal dan Google Form otomatis.",
  requireInvite: true,
  updatedAt: null,
};

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: Array<{
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }>;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errMessage = error instanceof Error ? error.message : String(error);
  const errInfo: FirestoreErrorInfo = {
    error: errMessage,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) || [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  if (errMessage.toLowerCase().includes("quota exceeded")) {
    throw new Error(
      "Kuota gratis harian database Firebase telah tercapai. Silakan coba lagi besok atau tingkatkan paket Firebase project Anda."
    );
  }
  throw new Error(JSON.stringify(errInfo));
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidEmailAddress(email: string): boolean {
  const normalized = normalizeEmail(email);
  return (
    normalized.length >= 5 &&
    normalized.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)
  );
}

export function sanitizeInviteSlug(raw: string, fallback = "undangan-guru"): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);

  if (cleaned.length >= 2) {
    return cleaned;
  }
  return fallback;
}

export function getDefaultAppBaseUrl(): string {
  if (typeof window === "undefined") {
    return "https://localhost:3000";
  }
  try {
    const url = new URL(window.location.href);
    url.search = "";
    url.hash = "";
    let pathname = url.pathname.replace(/\/index\.html$/i, "");
    if (pathname.length > 1 && pathname.endsWith("/")) {
      pathname = pathname.slice(0, -1);
    }
    return `${url.origin}${pathname === "/" ? "" : pathname}`;
  } catch {
    return window.location.origin;
  }
}

export function sanitizeCustomBaseUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : trimmed.includes(".") && !/\s/.test(trimmed)
      ? `https://${trimmed}`
      : trimmed;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new Error("URL kustom harus diawali http:// atau https://");
    }
    parsed.search = "";
    parsed.hash = "";
    const normalized = parsed.toString().replace(/\/+$/, "");
    if (normalized.length > 300) {
      throw new Error("URL kustom terlalu panjang (maksimal 300 karakter).");
    }
    return normalized;
  } catch (err) {
    if (err instanceof Error && err.message.includes("URL kustom")) {
      throw err;
    }
    throw new Error(
      "Format URL dasar tidak valid. Contoh yang benar: https://sekolah-anda.vercel.app"
    );
  }
}

export function extractDriveModeFromLink(link: string): ShareDriveMode {
  if (!link) return "terpilih";
  try {
    const parsed = new URL(link);
    const raw = (
      parsed.searchParams.get("drive") ||
      parsed.searchParams.get("mode") ||
      ""
    )
      .trim()
      .toLowerCase();
    if (raw === "sendiri" || raw === "drive-sendiri" || raw === "personal") {
      return "sendiri";
    }
    return "terpilih";
  } catch {
    return /(?:\?|&)(?:drive|mode)=(?:sendiri|drive-sendiri|personal)(?:&|$)/i.test(
      link
    )
      ? "sendiri"
      : "terpilih";
  }
}

export function buildCustomShareLink(
  customBaseUrl: string,
  slug: string,
  driveMode: ShareDriveMode = "terpilih"
): string {
  const safeBase =
    sanitizeCustomBaseUrl(customBaseUrl) || getDefaultAppBaseUrl();
  const safeSlug = sanitizeInviteSlug(slug);
  const url = new URL(safeBase.endsWith("/") ? safeBase : `${safeBase}/`);
  url.searchParams.set("kode", safeSlug);
  if (driveMode === "sendiri") {
    url.searchParams.set("drive", "sendiri");
  }
  const full = url.toString();
  if (full.length > 400) {
    return full.slice(0, 400);
  }
  return full;
}

export function createSafeInviteId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `inv_${crypto.randomUUID().replace(/-/g, "")}`;
  }
  return `inv_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function readUrlInviteCode(): string {
  if (typeof window === "undefined") return "";
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get("kode") || params.get("invite") || "";
    const cleaned = raw
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "");
    return cleaned.slice(0, 64);
  } catch {
    return "";
  }
}

export function readUrlDriveMode(): ShareDriveMode {
  if (typeof window === "undefined") return "terpilih";
  return extractDriveModeFromLink(window.location.href);
}

function timestampToIso(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === "object" && value !== null && "toDate" in value) {
    const fn = (value as { toDate?: () => Date }).toDate;
    if (typeof fn === "function") {
      return fn().toISOString();
    }
  }
  if (typeof value === "string") return value;
  return null;
}

export function normalizeDurationDays(raw: unknown): number {
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(3650, Math.round(n));
}

export function computeExpiresAtDate(
  durationDays: number,
  fromMs = Date.now()
): Date | null {
  const days = normalizeDurationDays(durationDays);
  if (days <= 0) return null;
  return new Date(fromMs + days * 24 * 60 * 60 * 1000);
}

export function isInviteExpired(
  invite: Pick<SharedInviteItem, "expiresAt"> | null | undefined,
  nowMs = Date.now()
): boolean {
  if (!invite?.expiresAt) return false;
  const ms = new Date(invite.expiresAt).getTime();
  if (!Number.isFinite(ms)) return false;
  return ms <= nowMs;
}

export function getInvitePackageLabel(durationDays: number): string {
  const days = normalizeDurationDays(durationDays);
  if (days <= 0) return "Tanpa Batas Waktu";
  return `Paket ${days} Hari`;
}

export function formatInviteExpiryDate(iso: string | null | undefined): string {
  if (!iso) return "Tanpa batas";
  try {
    return new Intl.DateTimeFormat("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return "-";
  }
}

export function formatInviteRemaining(
  invite: Pick<SharedInviteItem, "durationDays" | "expiresAt" | "status">,
  nowMs = Date.now()
): string {
  if (invite.status === "revoked") return "Dinonaktifkan";
  if (!invite.expiresAt) return "Aktif tanpa batas";
  const diffMs = new Date(invite.expiresAt).getTime() - nowMs;
  if (!Number.isFinite(diffMs) || diffMs <= 0) return "Kedaluwarsa";
  const totalHours = Math.ceil(diffMs / (60 * 60 * 1000));
  if (totalHours < 24) {
    return `Sisa ${totalHours} jam`;
  }
  const daysLeft = Math.ceil(diffMs / (24 * 60 * 60 * 1000));
  return `Sisa ${daysLeft} hari`;
}

function mapSharedInviteDoc(
  id: string,
  data: Record<string, unknown>
): SharedInviteItem {
  return {
    id,
    recipientEmail: String(data.recipientEmail || ""),
    recipientName: String(data.recipientName || ""),
    schoolOrNote: String(data.schoolOrNote || ""),
    customCode: String(data.customCode || "undangan-guru"),
    customLink: String(data.customLink || ""),
    status: data.status === "revoked" ? "revoked" : "active",
    durationDays: normalizeDurationDays(data.durationDays),
    expiresAt: timestampToIso(data.expiresAt),
    invitedByUid: String(data.invitedByUid || ""),
    invitedByEmail: String(data.invitedByEmail || ""),
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
    acceptedAt: timestampToIso(data.acceptedAt),
  };
}

export async function checkIsCurrentUserAdmin(): Promise<boolean> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || !user.email) {
    return false;
  }
  if (normalizeEmail(user.email) === ADMIN_EMAIL) {
    return true;
  }
  const path = `admins/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, "admins", user.uid));
    return snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function loadShareSettings(): Promise<ShareSettingsConfig> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    return DEFAULT_SHARE_SETTINGS;
  }
  const path = "shareSettings/default";
  try {
    const snap = await getDoc(doc(db, "shareSettings", "default"));
    if (!snap.exists()) {
      return DEFAULT_SHARE_SETTINGS;
    }
    const data = snap.data();
    return {
      customBaseUrl: String(data.customBaseUrl || ""),
      defaultSlug: sanitizeInviteSlug(
        String(data.defaultSlug || DEFAULT_SHARE_SETTINGS.defaultSlug)
      ),
      welcomeMessage: String(
        data.welcomeMessage ?? DEFAULT_SHARE_SETTINGS.welcomeMessage
      ),
      requireInvite: Boolean(data.requireInvite),
      updatedByUid: String(data.updatedByUid || ""),
      updatedAt: timestampToIso(data.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveShareSettings(input: {
  customBaseUrl: string;
  defaultSlug: string;
  welcomeMessage: string;
  requireInvite: boolean;
}): Promise<ShareSettingsConfig> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error("Silakan login dengan akun Google Admin terlebih dahulu.");
  }

  const sanitizedBaseUrl = sanitizeCustomBaseUrl(input.customBaseUrl);
  const sanitizedSlug = sanitizeInviteSlug(
    input.defaultSlug,
    DEFAULT_SHARE_SETTINGS.defaultSlug
  );
  const trimmedWelcome = input.welcomeMessage.trim().slice(0, 500);

  const path = "shareSettings/default";
  const payload = {
    customBaseUrl: sanitizedBaseUrl,
    defaultSlug: sanitizedSlug,
    welcomeMessage: trimmedWelcome,
    requireInvite: Boolean(input.requireInvite),
    updatedByUid: user.uid,
    updatedAt: serverTimestamp(),
  };

  try {
    const ref = doc(db, "shareSettings", "default");
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, payload);
    }
    return {
      customBaseUrl: sanitizedBaseUrl,
      defaultSlug: sanitizedSlug,
      welcomeMessage: trimmedWelcome,
      requireInvite: Boolean(input.requireInvite),
      updatedByUid: user.uid,
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listSharedInvites(): Promise<SharedInviteItem[]> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    return [];
  }
  const path = "sharedInvites";
  try {
    const q = query(
      collection(db, "sharedInvites"),
      orderBy("createdAt", "desc"),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) =>
      mapSharedInviteDoc(d.id, d.data() as Record<string, unknown>)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createSharedInvite(input: {
  recipientEmail: string;
  recipientName: string;
  schoolOrNote: string;
  customCode: string;
  customBaseUrl: string;
  driveMode?: ShareDriveMode;
  durationDays?: number;
}): Promise<SharedInviteItem> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || !user.email) {
    throw new Error("Silakan login dengan akun Google Admin terlebih dahulu.");
  }

  const normalizedEmail = normalizeEmail(input.recipientEmail);
  if (!isValidEmailAddress(normalizedEmail)) {
    throw new Error("Alamat email guru tidak valid.");
  }

  const recipientName = input.recipientName.trim().slice(0, 120);
  const schoolOrNote = input.schoolOrNote.trim().slice(0, 160);
  const customCode = sanitizeInviteSlug(input.customCode, "undangan-guru");
  const customLink = buildCustomShareLink(
    input.customBaseUrl,
    customCode,
    input.driveMode || "sendiri"
  );
  const durationDays =
    input.durationDays === undefined
      ? 7
      : normalizeDurationDays(input.durationDays);
  const expiresDate = computeExpiresAtDate(durationDays);
  const inviteId = createSafeInviteId();
  const path = `sharedInvites/${inviteId}`;

  try {
    await setDoc(doc(db, "sharedInvites", inviteId), {
      id: inviteId,
      recipientEmail: normalizedEmail,
      recipientName,
      schoolOrNote,
      customCode,
      customLink,
      status: "active",
      durationDays,
      expiresAt: expiresDate ? Timestamp.fromDate(expiresDate) : null,
      invitedByUid: user.uid,
      invitedByEmail: normalizeEmail(user.email),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const nowIso = new Date().toISOString();
    return {
      id: inviteId,
      recipientEmail: normalizedEmail,
      recipientName,
      schoolOrNote,
      customCode,
      customLink,
      status: "active",
      durationDays,
      expiresAt: expiresDate ? expiresDate.toISOString() : null,
      invitedByUid: user.uid,
      invitedByEmail: normalizeEmail(user.email),
      createdAt: nowIso,
      updatedAt: nowIso,
      acceptedAt: null,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSharedInvite(
  inviteId: string,
  input: {
    recipientEmail: string;
    recipientName: string;
    schoolOrNote: string;
    customCode: string;
    customBaseUrl: string;
    driveMode?: ShareDriveMode;
    status: InviteStatus;
    durationDays?: number;
    existingExpiresAt?: string | null;
    resetExpiryFromNow?: boolean;
  }
): Promise<SharedInviteItem> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error("Silakan login dengan akun Google Admin terlebih dahulu.");
  }

  const normalizedEmail = normalizeEmail(input.recipientEmail);
  if (!isValidEmailAddress(normalizedEmail)) {
    throw new Error("Alamat email guru tidak valid.");
  }

  const recipientName = input.recipientName.trim().slice(0, 120);
  const schoolOrNote = input.schoolOrNote.trim().slice(0, 160);
  const customCode = sanitizeInviteSlug(input.customCode, "undangan-guru");
  const customLink = buildCustomShareLink(
    input.customBaseUrl,
    customCode,
    input.driveMode || "sendiri"
  );
  const status: InviteStatus = input.status === "revoked" ? "revoked" : "active";
  const durationDays = normalizeDurationDays(input.durationDays ?? 0);

  let nextExpiresDate: Date | null = null;
  if (durationDays > 0) {
    const existingMs = input.existingExpiresAt
      ? new Date(input.existingExpiresAt).getTime()
      : NaN;
    const hasValidExisting =
      Number.isFinite(existingMs) && existingMs > Date.now();
    if (!input.resetExpiryFromNow && hasValidExisting) {
      nextExpiresDate = new Date(existingMs);
    } else if (status === "active" || input.resetExpiryFromNow) {
      nextExpiresDate = computeExpiresAtDate(durationDays);
    } else if (Number.isFinite(existingMs)) {
      nextExpiresDate = new Date(existingMs);
    } else {
      nextExpiresDate = computeExpiresAtDate(durationDays);
    }
  }

  const path = `sharedInvites/${inviteId}`;

  try {
    await updateDoc(doc(db, "sharedInvites", inviteId), {
      recipientEmail: normalizedEmail,
      recipientName,
      schoolOrNote,
      customCode,
      customLink,
      status,
      durationDays,
      expiresAt: nextExpiresDate ? Timestamp.fromDate(nextExpiresDate) : null,
      updatedAt: serverTimestamp(),
    });
    return {
      id: inviteId,
      recipientEmail: normalizedEmail,
      recipientName,
      schoolOrNote,
      customCode,
      customLink,
      status,
      durationDays,
      expiresAt: nextExpiresDate ? nextExpiresDate.toISOString() : null,
      invitedByUid: user.uid,
      invitedByEmail: normalizeEmail(user.email || ADMIN_EMAIL),
      createdAt: null,
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSharedInvite(inviteId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error("Silakan login dengan akun Google Admin terlebih dahulu.");
  }
  const path = `sharedInvites/${inviteId}`;
  try {
    await deleteDoc(doc(db, "sharedInvites", inviteId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function evaluateInviteAccess(params: {
  isAdmin: boolean;
  settings: ShareSettingsConfig;
  invites: SharedInviteItem[];
  matchedUrlCode: string;
}): Omit<UserShareAccessState, "checking" | "error"> {
  const { isAdmin, settings, invites, matchedUrlCode } = params;

  const activeValidInvite = invites.find(
    (inv) => inv.status === "active" && !isInviteExpired(inv)
  );
  const expiredActiveInvite = invites.find(
    (inv) => inv.status === "active" && isInviteExpired(inv)
  );
  const revokedInvite = invites.find((inv) => inv.status === "revoked");
  const matchedInvite =
    activeValidInvite || expiredActiveInvite || revokedInvite || null;

  if (isAdmin) {
    return {
      isAdmin: true,
      hasAccess: true,
      requireInvite: settings.requireInvite,
      invite: matchedInvite,
      settings,
      matchedUrlCode,
      blockReason: null,
    };
  }

  let blockReason: ShareBlockReason = null;
  let hasAccess = false;

  if (activeValidInvite) {
    hasAccess = true;
    blockReason = null;
  } else if (expiredActiveInvite) {
    hasAccess = false;
    blockReason = "expired";
  } else if (revokedInvite) {
    hasAccess = false;
    blockReason = "revoked";
  } else {
    const enforceInvite =
      settings.requireInvite ||
      Boolean(matchedUrlCode) ||
      readUrlDriveMode() === "sendiri";
    hasAccess = !enforceInvite;
    blockReason = enforceInvite ? "not-invited" : null;
  }

  return {
    isAdmin: false,
    hasAccess,
    requireInvite: settings.requireInvite,
    invite: matchedInvite,
    settings,
    matchedUrlCode,
    blockReason,
  };
}

export async function verifyUserInviteAccess(
  matchedUrlCode: string
): Promise<UserShareAccessState> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || !user.email) {
    return {
      checking: false,
      isAdmin: false,
      hasAccess: false,
      requireInvite: true,
      invite: null,
      settings: DEFAULT_SHARE_SETTINGS,
      matchedUrlCode,
      blockReason: null,
      error: null,
    };
  }

  const normalizedEmail = normalizeEmail(user.email);
  const [isAdmin, settings] = await Promise.all([
    checkIsCurrentUserAdmin(),
    loadShareSettings(),
  ]);

  let invites: SharedInviteItem[] = [];
  const path = "sharedInvites";
  try {
    const q = query(
      collection(db, "sharedInvites"),
      where("recipientEmail", "==", normalizedEmail),
      limit(10)
    );
    const snap = await getDocs(q);
    invites = snap.docs.map((d) =>
      mapSharedInviteDoc(d.id, d.data() as Record<string, unknown>)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }

  const evaluated = evaluateInviteAccess({
    isAdmin,
    settings,
    invites,
    matchedUrlCode,
  });

  // Record acceptedAt timestamp once when an active non-expired invited teacher accesses the app
  if (
    evaluated.invite &&
    evaluated.hasAccess &&
    !isAdmin &&
    !evaluated.invite.acceptedAt
  ) {
    try {
      await updateDoc(doc(db, "sharedInvites", evaluated.invite.id), {
        acceptedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      evaluated.invite = {
        ...evaluated.invite,
        acceptedAt: new Date().toISOString(),
      };
    } catch (claimErr) {
      console.warn("Tidak dapat memperbarui waktu terima undangan:", claimErr);
    }
  }

  return {
    checking: false,
    ...evaluated,
    error: null,
  };
}

export function subscribeUserInviteAccess(params: {
  email: string;
  isAdmin: boolean;
  settings: ShareSettingsConfig;
  matchedUrlCode: string;
  onUpdate: (state: UserShareAccessState) => void;
  onError?: (err: Error) => void;
}): () => void {
  const normalizedEmail = normalizeEmail(params.email);
  const q = query(
    collection(db, "sharedInvites"),
    where("recipientEmail", "==", normalizedEmail),
    limit(10)
  );

  return onSnapshot(
    q,
    (snap) => {
      const invites = snap.docs.map((d) =>
        mapSharedInviteDoc(d.id, d.data() as Record<string, unknown>)
      );
      const evaluated = evaluateInviteAccess({
        isAdmin: params.isAdmin,
        settings: params.settings,
        invites,
        matchedUrlCode: params.matchedUrlCode,
      });
      params.onUpdate({
        checking: false,
        ...evaluated,
        error: null,
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, "sharedInvites");
      } catch (wrapped) {
        params.onError?.(
          wrapped instanceof Error ? wrapped : new Error(String(wrapped))
        );
      }
    }
  );
}
