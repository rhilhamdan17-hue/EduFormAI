import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  FolderOpen,
  Globe,
  HardDrive,
  Info,
  Link2,
  Loader2,
  Lock,
  Mail,
  MessageSquare,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserX,
  Users,
} from "lucide-react";
import { ConfirmModal } from "./ConfirmModal";
import { GoogleSignInButton } from "./GoogleSignInButton";
import { FIREBASE_PROJECT_ID } from "../lib/firebaseAuth";
import {
  ADMIN_EMAIL,
  buildCustomShareLink,
  computeExpiresAtDate,
  createSharedInvite,
  DEFAULT_SHARE_SETTINGS,
  deleteSharedInvite,
  extractDriveModeFromLink,
  formatInviteExpiryDate,
  formatInviteRemaining,
  getDefaultAppBaseUrl,
  getInvitePackageLabel,
  INVITE_PACKAGE_OPTIONS,
  isInviteExpired,
  isValidEmailAddress,
  listSharedInvites,
  normalizeDurationDays,
  normalizeEmail,
  sanitizeCustomBaseUrl,
  sanitizeInviteSlug,
  saveShareSettings,
  updateSharedInvite,
} from "../lib/shareService";
import type {
  GoogleUserProfile,
  ShareDriveMode,
  SharedInviteItem,
  ShareSettingsConfig,
  UserShareAccessState,
} from "../types/question";

interface ShareViewProps {
  googleUser: GoogleUserProfile | null;
  hasAccessToken: boolean;
  isSigningIn: boolean;
  onLoginGoogle: (forceConsent?: boolean) => void;
  onLogoutGoogle: () => void;
  shareAccess: UserShareAccessState;
  onRefreshAccess: () => Promise<void>;
  onNotify: (
    type: "success" | "error" | "info",
    title: string,
    message?: string
  ) => void;
}

function parseEmailEntries(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[\n,;]+/)
        .map((item) => normalizeEmail(item))
        .filter(Boolean)
    )
  );
}

function buildInviteCodeFromEmail(email: string, fallbackSlug: string): string {
  const localPart = email.split("@")[0] || fallbackSlug;
  return sanitizeInviteSlug(localPart, fallbackSlug);
}

function buildInvitationMessage(params: {
  recipientName: string;
  recipientEmail: string;
  customLink: string;
  welcomeMessage: string;
  durationDays?: number;
  expiresAt?: string | null;
}): string {
  const greeting = params.recipientName
    ? `Halo Bapak/Ibu ${params.recipientName},`
    : "Halo Rekan Guru,";
  const packageLine =
    params.durationDays && params.durationDays > 0
      ? `Masa aktif akses: ${getInvitePackageLabel(params.durationDays)}${
          params.expiresAt
            ? ` (berlaku s/d ${formatInviteExpiryDate(params.expiresAt)})`
            : ""
        }`
      : "";
  return [
    greeting,
    "",
    params.welcomeMessage ||
      "Anda diundang menggunakan aplikasi AI Question Generator & Pembuat Google Form Otomatis.",
    "",
    `Tautan akses aplikasi: ${params.customLink}`,
    `Email Google terdaftar: ${params.recipientEmail}`,
    ...(packageLine ? [packageLine] : []),
    "",
    "Silakan buka tautan di atas dan klik Login dengan Google menggunakan email tersebut.",
  ].join("\n");
}

function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return "-";
  try {
    return new Intl.DateTimeFormat("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(new Date(iso));
  } catch {
    return "-";
  }
}

export function ShareView({
  googleUser,
  hasAccessToken,
  isSigningIn,
  onLoginGoogle,
  onLogoutGoogle,
  shareAccess,
  onRefreshAccess,
  onNotify,
}: ShareViewProps) {
  const [settingsForm, setSettingsForm] = useState<ShareSettingsConfig>(
    shareAccess.settings || DEFAULT_SHARE_SETTINGS
  );
  const [isSavingSettings, setIsSavingSettings] = useState(false);

  const [invites, setInvites] = useState<SharedInviteItem[]>([]);
  const [isLoadingInvites, setIsLoadingInvites] = useState(false);
  const [inviteLoadError, setInviteLoadError] = useState<string | null>(null);

  // Add teacher invite form state
  const [recipientEmailInput, setRecipientEmailInput] = useState("");
  const [recipientNameInput, setRecipientNameInput] = useState("");
  const [schoolOrNoteInput, setSchoolOrNoteInput] = useState("");
  const [customCodeInput, setCustomCodeInput] = useState("");
  const [inviteDriveMode, setInviteDriveMode] =
    useState<ShareDriveMode>("sendiri");
  const [inviteDurationDays, setInviteDurationDays] = useState<number>(7);
  const [isSubmittingInvite, setIsSubmittingInvite] = useState(false);

  // Edit invite state
  const [editingInviteId, setEditingInviteId] = useState<string | null>(null);
  const [editEmail, setEditEmail] = useState("");
  const [editName, setEditName] = useState("");
  const [editNote, setEditNote] = useState("");
  const [editCode, setEditCode] = useState("");
  const [editDriveMode, setEditDriveMode] =
    useState<ShareDriveMode>("sendiri");
  const [editDurationDays, setEditDurationDays] = useState<number>(7);
  const [editResetExpiry, setEditResetExpiry] = useState<boolean>(false);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Copy feedback & confirmations
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteItem, setConfirmDeleteItem] =
    useState<SharedInviteItem | null>(null);
  const [searchTerm, setSearchTerm] = useState("");

  useEffect(() => {
    setSettingsForm(shareAccess.settings || DEFAULT_SHARE_SETTINGS);
  }, [shareAccess.settings]);

  const loadAdminInvites = useCallback(async () => {
    if (!googleUser || !shareAccess.isAdmin) {
      setInvites([]);
      return;
    }
    setIsLoadingInvites(true);
    setInviteLoadError(null);
    try {
      const items = await listSharedInvites();
      setInvites(items);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Gagal memuat daftar undangan guru.";
      setInviteLoadError(msg);
    } finally {
      setIsLoadingInvites(false);
    }
  }, [googleUser, shareAccess.isAdmin]);

  useEffect(() => {
    void loadAdminInvites();
  }, [loadAdminInvites]);

  const effectiveBaseUrlPreview = useMemo(() => {
    try {
      return (
        sanitizeCustomBaseUrl(settingsForm.customBaseUrl) ||
        getDefaultAppBaseUrl()
      );
    } catch {
      return getDefaultAppBaseUrl();
    }
  }, [settingsForm.customBaseUrl]);

  const mainSelectedLinkPreview = useMemo(() => {
    return buildCustomShareLink(
      effectiveBaseUrlPreview,
      settingsForm.defaultSlug || DEFAULT_SHARE_SETTINGS.defaultSlug,
      "terpilih"
    );
  }, [effectiveBaseUrlPreview, settingsForm.defaultSlug]);

  const mainPersonalLinkPreview = useMemo(() => {
    return buildCustomShareLink(
      effectiveBaseUrlPreview,
      settingsForm.defaultSlug || DEFAULT_SHARE_SETTINGS.defaultSlug,
      "sendiri"
    );
  }, [effectiveBaseUrlPreview, settingsForm.defaultSlug]);

  const singleInviteLinkPreview = useMemo(() => {
    const firstEmail = parseEmailEntries(recipientEmailInput)[0] || "";
    const suggestedSlug = customCodeInput.trim()
      ? sanitizeInviteSlug(customCodeInput, settingsForm.defaultSlug)
      : firstEmail
        ? buildInviteCodeFromEmail(firstEmail, settingsForm.defaultSlug)
        : settingsForm.defaultSlug || DEFAULT_SHARE_SETTINGS.defaultSlug;
    return buildCustomShareLink(
      effectiveBaseUrlPreview,
      suggestedSlug,
      inviteDriveMode
    );
  }, [
    customCodeInput,
    effectiveBaseUrlPreview,
    inviteDriveMode,
    recipientEmailInput,
    settingsForm.defaultSlug,
  ]);

  const handleCopyText = async (
    text: string,
    copyKey: string,
    successTitle: string
  ) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(copyKey);
      onNotify("success", successTitle);
      setTimeout(() => {
        setCopiedId((prev) => (prev === copyKey ? null : prev));
      }, 2000);
    } catch {
      onNotify(
        "error",
        "Gagal Menyalin",
        "Browser tidak mengizinkan salin otomatis. Silakan salin teks secara manual."
      );
    }
  };

  const handleSaveGlobalSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingSettings(true);
    try {
      const saved = await saveShareSettings({
        customBaseUrl: settingsForm.customBaseUrl,
        defaultSlug: settingsForm.defaultSlug,
        welcomeMessage: settingsForm.welcomeMessage,
        requireInvite: settingsForm.requireInvite,
      });
      setSettingsForm(saved);
      await onRefreshAccess();
      onNotify(
        "success",
        "Pengaturan Link Disimpan",
        "Link kustom aplikasi dan mode akses telah diperbarui."
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Gagal menyimpan pengaturan link.";
      onNotify("error", "Simpan Pengaturan Gagal", msg);
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleCreateInvites = async (e: React.FormEvent) => {
    e.preventDefault();
    const emails = parseEmailEntries(recipientEmailInput);
    if (emails.length === 0) {
      onNotify(
        "error",
        "Email Guru Kosong",
        "Masukkan minimal satu alamat email teman guru."
      );
      return;
    }

    const invalidEmail = emails.find((email) => !isValidEmailAddress(email));
    if (invalidEmail) {
      onNotify(
        "error",
        "Format Email Tidak Valid",
        `Periksa kembali penulisan email: ${invalidEmail}`
      );
      return;
    }

    setIsSubmittingInvite(true);
    try {
      const createdItems: SharedInviteItem[] = [];
      const baseSlugInput = customCodeInput.trim();

      for (let idx = 0; idx < emails.length; idx++) {
        const email = emails[idx];
        const duplicate = invites.find(
          (inv) => normalizeEmail(inv.recipientEmail) === email
        );
        if (duplicate && emails.length === 1) {
          onNotify(
            "info",
            "Email Sudah Terdaftar",
            `${email} sudah ada di daftar undangan. Anda dapat mengedit atau menyalin linknya di daftar di bawah.`
          );
          setIsSubmittingInvite(false);
          return;
        }
        if (duplicate) {
          continue;
        }

        const slug =
          emails.length === 1
            ? baseSlugInput
              ? sanitizeInviteSlug(baseSlugInput, settingsForm.defaultSlug)
              : buildInviteCodeFromEmail(email, settingsForm.defaultSlug)
            : baseSlugInput
              ? sanitizeInviteSlug(
                  `${baseSlugInput}-${idx + 1}`,
                  settingsForm.defaultSlug
                )
              : buildInviteCodeFromEmail(email, settingsForm.defaultSlug);

        const created = await createSharedInvite({
          recipientEmail: email,
          recipientName: emails.length === 1 ? recipientNameInput : "",
          schoolOrNote: schoolOrNoteInput,
          customCode: slug,
          customBaseUrl: effectiveBaseUrlPreview,
          driveMode: inviteDriveMode,
          durationDays: inviteDurationDays,
        });
        createdItems.push(created);
      }

      if (createdItems.length > 0) {
        setInvites((prev) => [...createdItems, ...prev]);
        setRecipientEmailInput("");
        setRecipientNameInput("");
        setSchoolOrNoteInput("");
        setCustomCodeInput("");
        onNotify(
          "success",
          "Undangan Guru Ditambahkan",
          createdItems.length === 1
            ? `Link ${getInvitePackageLabel(inviteDurationDays)} untuk ${createdItems[0].recipientEmail} siap dibagikan.`
            : `${createdItems.length} email guru (${getInvitePackageLabel(inviteDurationDays)}) berhasil ditambahkan.`
        );
      } else {
        onNotify(
          "info",
          "Tidak Ada Email Baru",
          "Semua email yang dimasukkan sudah ada di daftar."
        );
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Gagal membuat undangan guru.";
      onNotify("error", "Gagal Menambahkan Undangan", msg);
    } finally {
      setIsSubmittingInvite(false);
    }
  };

  const handleStartEdit = (invite: SharedInviteItem) => {
    setEditingInviteId(invite.id);
    setEditEmail(invite.recipientEmail);
    setEditName(invite.recipientName);
    setEditNote(invite.schoolOrNote);
    setEditCode(invite.customCode);
    setEditDriveMode(extractDriveModeFromLink(invite.customLink));
    setEditDurationDays(normalizeDurationDays(invite.durationDays));
    setEditResetExpiry(
      invite.status === "revoked" || isInviteExpired(invite)
    );
  };

  const handleSaveEdit = async (invite: SharedInviteItem) => {
    if (!isValidEmailAddress(editEmail)) {
      onNotify("error", "Email Tidak Valid", "Masukkan email guru yang benar.");
      return;
    }
    setIsSavingEdit(true);
    try {
      const durationChanged =
        normalizeDurationDays(invite.durationDays) !==
        normalizeDurationDays(editDurationDays);
      const updated = await updateSharedInvite(invite.id, {
        recipientEmail: editEmail,
        recipientName: editName,
        schoolOrNote: editNote,
        customCode: editCode || settingsForm.defaultSlug,
        customBaseUrl: effectiveBaseUrlPreview,
        driveMode: editDriveMode,
        status: invite.status,
        durationDays: editDurationDays,
        existingExpiresAt: invite.expiresAt,
        resetExpiryFromNow: editResetExpiry || durationChanged,
      });
      setInvites((prev) =>
        prev.map((item) =>
          item.id === invite.id
            ? {
                ...item,
                ...updated,
                createdAt: item.createdAt,
                acceptedAt: item.acceptedAt,
              }
            : item
        )
      );
      setEditingInviteId(null);
      onNotify("success", "Undangan Diperbarui");
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Gagal memperbarui undangan.";
      onNotify("error", "Gagal Memperbarui", msg);
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleToggleStatus = async (invite: SharedInviteItem) => {
    const expired = isInviteExpired(invite);
    const shouldActivate = invite.status === "revoked" || expired;
    const nextStatus = shouldActivate ? "active" : "revoked";
    const existingMode = extractDriveModeFromLink(invite.customLink);
    const nextDuration =
      shouldActivate && expired && normalizeDurationDays(invite.durationDays) === 0
        ? 7
        : normalizeDurationDays(invite.durationDays);
    try {
      const updated = await updateSharedInvite(invite.id, {
        recipientEmail: invite.recipientEmail,
        recipientName: invite.recipientName,
        schoolOrNote: invite.schoolOrNote,
        customCode: invite.customCode,
        customBaseUrl: effectiveBaseUrlPreview,
        driveMode: existingMode,
        status: nextStatus,
        durationDays: nextDuration,
        existingExpiresAt: invite.expiresAt,
        resetExpiryFromNow: shouldActivate && expired,
      });
      setInvites((prev) =>
        prev.map((item) =>
          item.id === invite.id
            ? {
                ...item,
                ...updated,
                createdAt: item.createdAt,
                acceptedAt: item.acceptedAt,
              }
            : item
        )
      );
      onNotify(
        "info",
        nextStatus === "active"
          ? expired
            ? `Paket ${getInvitePackageLabel(nextDuration)} Diaktifkan Ulang`
            : "Akses Undangan Diaktifkan"
          : "Akses Undangan Dinonaktifkan",
        invite.recipientEmail
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Gagal mengubah status undangan.";
      onNotify("error", "Gagal Mengubah Status", msg);
    }
  };

  const handleRenewPackage = async (
    invite: SharedInviteItem,
    days: number
  ) => {
    const existingMode = extractDriveModeFromLink(invite.customLink);
    try {
      const updated = await updateSharedInvite(invite.id, {
        recipientEmail: invite.recipientEmail,
        recipientName: invite.recipientName,
        schoolOrNote: invite.schoolOrNote,
        customCode: invite.customCode,
        customBaseUrl: effectiveBaseUrlPreview,
        driveMode: existingMode,
        status: "active",
        durationDays: days,
        existingExpiresAt: invite.expiresAt,
        resetExpiryFromNow: true,
      });
      setInvites((prev) =>
        prev.map((item) =>
          item.id === invite.id
            ? {
                ...item,
                ...updated,
                createdAt: item.createdAt,
                acceptedAt: item.acceptedAt,
              }
            : item
        )
      );
      onNotify(
        "success",
        `${getInvitePackageLabel(days)} Diterapkan`,
        `${invite.recipientEmail} aktif hingga ${formatInviteExpiryDate(
          updated.expiresAt
        )}.`
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Gagal memperbarui paket akses.";
      onNotify("error", "Gagal Memperbarui Paket", msg);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteItem) return;
    const target = confirmDeleteItem;
    setConfirmDeleteItem(null);
    try {
      await deleteSharedInvite(target.id);
      setInvites((prev) => prev.filter((item) => item.id !== target.id));
      onNotify("info", "Undangan Dihapus", target.recipientEmail);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Gagal menghapus undangan.";
      onNotify("error", "Gagal Menghapus", msg);
    }
  };

  const filteredInvites = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return invites;
    return invites.filter(
      (item) =>
        item.recipientEmail.toLowerCase().includes(q) ||
        item.recipientName.toLowerCase().includes(q) ||
        item.schoolOrNote.toLowerCase().includes(q) ||
        item.customCode.toLowerCase().includes(q)
    );
  }, [invites, searchTerm]);

  // 1. User not signed in yet
  if (!googleUser) {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
          <div className="flex items-start gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <Users className="h-6 w-6" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-xl font-bold text-slate-900">
                Berbagi Aplikasi ke Teman Guru
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Menu ini digunakan Admin untuk mendaftarkan email teman guru
                serta menyesuaikan link berbagi aplikasi. Untuk membuka panel
                Admin atau memverifikasi undangan guru Anda, silakan login
                menggunakan akun Google terlebih dahulu.
              </p>

              {shareAccess.matchedUrlCode && (
                <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50/70 px-4 py-3 text-sm text-blue-900">
                  Anda membuka tautan dengan kode undangan{" "}
                  <span className="font-mono font-semibold">
                    {shareAccess.matchedUrlCode}
                  </span>
                  . Login dengan email Google yang didaftarkan Admin untuk
                  memverifikasi akses Anda.
                </div>
              )}

              <div className="mt-6">
                <GoogleSignInButton
                  user={googleUser}
                  hasAccessToken={hasAccessToken}
                  isSigningIn={isSigningIn}
                  onLogin={onLoginGoogle}
                  onLogout={onLogoutGoogle}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 2. Signed in as non-admin teacher
  if (!shareAccess.isAdmin) {
    const invite = shareAccess.invite;
    const isActiveInvite = Boolean(invite && invite.status === "active");
    const activeSlug = invite?.customCode || shareAccess.settings.defaultSlug;
    const baseUrl = shareAccess.settings.customBaseUrl || getDefaultAppBaseUrl();
    const inviteDriveMode = invite
      ? extractDriveModeFromLink(invite.customLink)
      : "terpilih";
    const personalDisplayLink = buildCustomShareLink(
      baseUrl,
      activeSlug,
      "sendiri"
    );

    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-5">
            <div className="flex items-start gap-3.5">
              <div
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ${
                  isActiveInvite
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                {isActiveInvite ? (
                  <UserCheck className="h-6 w-6" />
                ) : (
                  <Mail className="h-6 w-6" />
                )}
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Status Akses &amp; Undangan Guru
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Masuk sebagai{" "}
                  <span className="font-semibold text-slate-900">
                    {googleUser.email}
                  </span>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void onRefreshAccess()}
              disabled={shareAccess.checking}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {shareAccess.checking ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              <span>Periksa Ulang</span>
            </button>
          </div>

          <div className="mt-5 space-y-4">
            {isActiveInvite && invite && !isInviteExpired(invite) ? (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-4">
                <p className="text-sm font-semibold text-emerald-900">
                  Email Anda terdaftar dan aktif oleh Admin
                </p>
                <p className="mt-1 text-sm text-emerald-800">
                  {shareAccess.settings.welcomeMessage ||
                    "Anda memiliki akses penuh untuk membuat soal AI, mengimpor dokumen, dan membuat Google Form."}
                </p>
                <div className="mt-3 grid gap-2 border-t border-emerald-200/70 pt-3 text-xs text-emerald-900 sm:grid-cols-2">
                  <div>
                    <span className="text-emerald-700">Kode Undangan: </span>
                    <span className="font-mono font-semibold">
                      {invite.customCode}
                    </span>
                  </div>
                  <div>
                    <span className="text-emerald-700">Mode Link Default: </span>
                    <span className="font-semibold">
                      {inviteDriveMode === "sendiri"
                        ? "Drive Sendiri (Link Manual)"
                        : "Folder Terpilih (Admin)"}
                    </span>
                  </div>
                  <div>
                    <span className="text-emerald-700">Paket Akses: </span>
                    <span className="font-semibold">
                      {getInvitePackageLabel(invite.durationDays)} (
                      {formatInviteRemaining(invite)})
                    </span>
                  </div>
                  <div>
                    <span className="text-emerald-700">Berlaku Hingga: </span>
                    <span className="font-semibold">
                      {formatInviteExpiryDate(invite.expiresAt)}
                    </span>
                  </div>
                  {invite.schoolOrNote && (
                    <div className="sm:col-span-2">
                      <span className="text-emerald-700">Catatan: </span>
                      <span className="font-medium">{invite.schoolOrNote}</span>
                    </div>
                  )}
                </div>
              </div>
            ) : invite && invite.status === "revoked" ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-4">
                <p className="text-sm font-semibold text-amber-900">
                  Undangan Anda saat ini dinonaktifkan oleh Admin
                </p>
                <p className="mt-1 text-sm text-amber-800">
                  Silakan hubungi Admin ({ADMIN_EMAIL}) apabila Anda memerlukan
                  akses kembali.
                </p>
              </div>
            ) : invite && isInviteExpired(invite) ? (
              <div className="rounded-lg border border-red-200 bg-red-50/70 p-4">
                <p className="text-sm font-semibold text-red-900">
                  Masa aktif {getInvitePackageLabel(invite.durationDays)} Anda telah berakhir
                </p>
                <p className="mt-1 text-sm text-red-800">
                  Berakhir pada {formatInviteExpiryDate(invite.expiresAt)}.
                  Hubungi Admin ({ADMIN_EMAIL}) untuk memperpanjang paket akses Anda.
                </p>
              </div>
            ) : (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                <p className="text-sm font-semibold text-slate-900">
                  {shareAccess.requireInvite
                    ? "Email Anda belum terdaftar pada daftar undangan Admin"
                    : "Aplikasi dalam mode akses terbuka"}
                </p>
                <p className="mt-1 text-sm text-slate-600">
                  {shareAccess.requireInvite
                    ? `Admin (${ADMIN_EMAIL}) perlu menambahkan alamat email ${googleUser.email} agar Anda dapat mengakses seluruh menu aplikasi.`
                    : `Pengelolaan daftar undangan dan link kustom hanya tersedia untuk Admin (${ADMIN_EMAIL}).`}
                </p>
              </div>
            )}

            <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Link Aplikasi Anda (Drive Sendiri / Input Manual)
              </p>

              <div className="flex flex-wrap items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800">
                  {personalDisplayLink}
                </code>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopyText(
                      personalDisplayLink,
                      "teacher-link-sendiri",
                      "Link Aplikasi Disalin"
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  {copiedId === "teacher-link-sendiri" ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>Salin Link</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 3. Signed in as Admin
  const activeCount = invites.filter(
    (i) => i.status === "active" && !isInviteExpired(i)
  ).length;
  const previewExpiryDate = computeExpiresAtDate(inviteDurationDays);

  return (
    <div className="space-y-6">
      {/* Header Summary Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                Panel Berbagi Aplikasi &amp; Undangan Guru (Admin)
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Tambahkan email teman guru, buat kode link kustom sesuai
                keinginan Anda, lalu bagikan tautannya via Email atau WhatsApp.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 border-t border-slate-100 pt-3 text-xs sm:border-t-0 sm:pt-0">
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <span className="text-slate-500">Admin: </span>
              <span className="font-semibold text-slate-900">
                {googleUser.email}
              </span>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <span className="text-slate-500">Guru Aktif: </span>
              <span className="font-mono font-bold text-blue-700">
                {activeCount}
              </span>
              <span className="text-slate-400"> / {invites.length}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Column: Add Teacher Invite Form */}
        <section className="space-y-6 lg:col-span-7">
          <form
            onSubmit={(e) => void handleCreateInvites(e)}
            className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6"
          >
            <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
              <Mail className="h-5 w-5 text-blue-600" />
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  Undang Teman Guru via Email
                </h3>
                <p className="text-xs text-slate-500">
                  Input satu email atau beberapa email sekaligus (pisahkan
                  dengan koma atau baris baru).
                </p>
              </div>
            </div>

            <div className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="invite-email-input"
                  className="block text-sm font-medium text-slate-800"
                >
                  Email Teman Guru <span className="text-red-600">*</span>
                </label>
                <textarea
                  id="invite-email-input"
                  rows={2}
                  value={recipientEmailInput}
                  onChange={(e) => setRecipientEmailInput(e.target.value)}
                  placeholder="Contoh: guru.matematika@belajar.id&#10;Atau beberapa email sekaligus dipisah koma / Enter"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  required
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="invite-name-input"
                    className="block text-sm font-medium text-slate-800"
                  >
                    Nama Guru{" "}
                    <span className="text-xs font-normal text-slate-400">
                      (opsional)
                    </span>
                  </label>
                  <input
                    id="invite-name-input"
                    type="text"
                    maxLength={120}
                    value={recipientNameInput}
                    onChange={(e) => setRecipientNameInput(e.target.value)}
                    placeholder="Contoh: Ibu Siti Rahmawati"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="invite-note-input"
                    className="block text-sm font-medium text-slate-800"
                  >
                    Mapel / Sekolah{" "}
                    <span className="text-xs font-normal text-slate-400">
                      (opsional)
                    </span>
                  </label>
                  <input
                    id="invite-note-input"
                    type="text"
                    maxLength={160}
                    value={schoolOrNoteInput}
                    onChange={(e) => setSchoolOrNoteInput(e.target.value)}
                    placeholder="Contoh: Matematika · SMK"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="block text-sm font-medium text-slate-800">
                    Paket Masa Aktif Akses
                  </span>
                  <span className="text-xs text-slate-500">
                    {previewExpiryDate
                      ? `Berakhir: ${formatInviteExpiryDate(
                          previewExpiryDate.toISOString()
                        )}`
                      : "Aktif tanpa batas waktu"}
                  </span>
                </div>
                <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {INVITE_PACKAGE_OPTIONS.map((pkg) => {
                    const selected = inviteDurationDays === pkg.days;
                    return (
                      <button
                        key={pkg.days}
                        type="button"
                        onClick={() => setInviteDurationDays(pkg.days)}
                        className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors ${
                          selected
                            ? "border-blue-600 bg-blue-50 text-blue-800"
                            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <Clock
                          className={`h-3.5 w-3.5 ${
                            selected ? "text-blue-600" : "text-slate-400"
                          }`}
                        />
                        <span>{pkg.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1.5 text-[11px] text-slate-500">
                  Akses teman guru otomatis berhenti saat masa paket berakhir
                  atau saat Anda klik <strong>Nonaktifkan</strong>.
                </p>
              </div>

              <div>
                <span className="block text-sm font-medium text-slate-800">
                  Mode Tujuan Drive pada Link Undangan
                </span>
                <div className="mt-1.5 grid gap-2.5 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setInviteDriveMode("terpilih")}
                    className={`flex items-start gap-2.5 rounded-lg border p-3 text-left transition-colors ${
                      inviteDriveMode === "terpilih"
                        ? "border-blue-600 bg-blue-50/70"
                        : "border-slate-200 bg-white hover:bg-slate-50"
                    }`}
                  >
                    <FolderOpen
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        inviteDriveMode === "terpilih"
                          ? "text-blue-600"
                          : "text-slate-400"
                      }`}
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900">
                        Folder Terpilih (Admin)
                      </p>
                      <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                        Langsung mengarah ke folder shared terpilih yang sudah
                        disiapkan Admin.
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setInviteDriveMode("sendiri")}
                    className={`flex items-start gap-2.5 rounded-lg border p-3 text-left transition-colors ${
                      inviteDriveMode === "sendiri"
                        ? "border-blue-600 bg-blue-50/70"
                        : "border-slate-200 bg-white hover:bg-slate-50"
                    }`}
                  >
                    <HardDrive
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        inviteDriveMode === "sendiri"
                          ? "text-blue-600"
                          : "text-slate-400"
                      }`}
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900">
                        Drive Sendiri (Link Manual)
                      </p>
                      <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                        Guru menggunakan Drive pribadi atau menempel link folder
                        Drive secara manual.
                      </p>
                    </div>
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="invite-code-input"
                  className="block text-sm font-medium text-slate-800"
                >
                  Kode Link Kustom{" "}
                  <span className="text-xs font-normal text-slate-400">
                    (opsional — huruf kecil, angka, tanda -)
                  </span>
                </label>
                <input
                  id="invite-code-input"
                  type="text"
                  maxLength={64}
                  value={customCodeInput}
                  onChange={(e) => setCustomCodeInput(e.target.value)}
                  placeholder="Kosongkan untuk otomatis dari nama email, mis. bu-siti-smk"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
                <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                  <span className="font-medium text-slate-700">
                    Pratinjau Link Undangan:{" "}
                  </span>
                  <span className="break-all font-mono text-blue-700">
                    {singleInviteLinkPreview}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
                <button
                  type="submit"
                  disabled={isSubmittingInvite}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSubmittingInvite ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Plus className="h-4 w-4" />
                  )}
                  <span>
                    {isSubmittingInvite
                      ? "Menyimpan..."
                      : "Tambah & Buat Link Undangan"}
                  </span>
                </button>
              </div>
            </div>
          </form>
        </section>

        {/* Right Column: Global Custom Link Settings */}
        <section className="space-y-6 lg:col-span-5">
          <form
            onSubmit={(e) => void handleSaveGlobalSettings(e)}
            className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6"
          >
            <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
              <Link2 className="h-5 w-5 text-blue-600" />
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  Kustomisasi Link Aplikasi
                </h3>
                <p className="text-xs text-slate-500">
                  Atur domain utama, kode link default, dan pembatasan akses.
                </p>
              </div>
            </div>

            <div className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="custom-base-url"
                  className="flex items-center gap-1.5 text-sm font-medium text-slate-800"
                >
                  <Globe className="h-4 w-4 text-slate-400" />
                  <span>Domain / URL Dasar Aplikasi</span>
                </label>
                <input
                  id="custom-base-url"
                  type="text"
                  maxLength={300}
                  value={settingsForm.customBaseUrl}
                  onChange={(e) =>
                    setSettingsForm((prev) => ({
                      ...prev,
                      customBaseUrl: e.target.value,
                    }))
                  }
                  placeholder={getDefaultAppBaseUrl()}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
                <p className="mt-1 text-xs text-slate-500">
                  Kosongkan untuk mengikuti URL aplikasi saat ini, atau isi
                  domain Vercel Anda (mis.{" "}
                  <span className="font-mono">aplikasi-soal.vercel.app</span>).
                </p>
              </div>

              <div>
                <label
                  htmlFor="default-slug"
                  className="block text-sm font-medium text-slate-800"
                >
                  Kode Link Utama Default
                </label>
                <input
                  id="default-slug"
                  type="text"
                  maxLength={64}
                  required
                  value={settingsForm.defaultSlug}
                  onChange={(e) =>
                    setSettingsForm((prev) => ({
                      ...prev,
                      defaultSlug: e.target.value,
                    }))
                  }
                  placeholder="undangan-guru"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>

              <div className="space-y-2.5 rounded-lg border border-blue-200 bg-blue-50/60 p-3">
                <div>
                  <p className="text-xs font-semibold text-blue-950">
                    1. Link Utama · Folder Terpilih (Shared Admin):
                  </p>
                  <div className="mt-1 flex items-center gap-2">
                    <code className="min-w-0 flex-1 truncate rounded bg-white/80 px-2 py-1 text-xs text-blue-800">
                      {mainSelectedLinkPreview}
                    </code>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyText(
                          mainSelectedLinkPreview,
                          "main-link-terpilih",
                          "Link Folder Terpilih Disalin"
                        )
                      }
                      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-blue-300 bg-white px-2.5 py-1 text-xs font-semibold text-blue-800 hover:bg-blue-50"
                    >
                      {copiedId === "main-link-terpilih" ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>Salin</span>
                    </button>
                  </div>
                </div>

                <div className="border-t border-blue-200/70 pt-2">
                  <p className="text-xs font-semibold text-blue-950">
                    2. Link Utama · Drive Sendiri / Link Manual:
                  </p>
                  <div className="mt-1 flex items-center gap-2">
                    <code className="min-w-0 flex-1 truncate rounded bg-white/80 px-2 py-1 text-xs text-blue-800">
                      {mainPersonalLinkPreview}
                    </code>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyText(
                          mainPersonalLinkPreview,
                          "main-link-sendiri",
                          "Link Drive Sendiri Disalin"
                        )
                      }
                      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-blue-300 bg-white px-2.5 py-1 text-xs font-semibold text-blue-800 hover:bg-blue-50"
                    >
                      {copiedId === "main-link-sendiri" ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>Salin</span>
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label
                  htmlFor="welcome-message"
                  className="block text-sm font-medium text-slate-800"
                >
                  Pesan Sambutan Undangan
                </label>
                <textarea
                  id="welcome-message"
                  rows={2}
                  maxLength={500}
                  value={settingsForm.welcomeMessage}
                  onChange={(e) =>
                    setSettingsForm((prev) => ({
                      ...prev,
                      welcomeMessage: e.target.value,
                    }))
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>

              <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <input
                  type="checkbox"
                  checked={settingsForm.requireInvite}
                  onChange={(e) =>
                    setSettingsForm((prev) => ({
                      ...prev,
                      requireInvite: e.target.checked,
                    }))
                  }
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                />
                <span className="text-xs leading-relaxed text-slate-700">
                  <span className="flex items-center gap-1.5 font-semibold text-slate-900">
                    <Lock className="h-3.5 w-3.5 text-slate-500" />
                    <span>Kunci Portal Login: Khusus Admin &amp; Undangan Aktif</span>
                  </span>
                  Jika diaktifkan, pengguna yang login di Portal Login tetapi
                  emailnya belum didaftarkan, dinonaktifkan, atau paketnya habis
                  tidak dapat masuk ke aplikasi.
                </span>
              </label>

              <button
                type="submit"
                disabled={isSavingSettings}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSavingSettings ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Check className="h-4 w-4" />
                )}
                <span>
                  {isSavingSettings ? "Menyimpan..." : "Simpan Pengaturan Link"}
                </span>
              </button>
            </div>
          </form>

          <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4 sm:p-5 text-xs text-slate-700 space-y-2.5">
            <div className="flex items-center gap-2 font-semibold text-blue-950">
              <Info className="h-4 w-4 shrink-0 text-blue-600" />
              <span>Agar Link Vercel &amp; Akun Guru Lain Bisa Login Tanpa Blokir</span>
            </div>
            <ol className="list-decimal space-y-1.5 pl-4 leading-relaxed">
              <li>
                <strong>Domain Vercel:</strong> Masukkan domain Vercel Anda di
                kolom <em>Domain / URL Dasar Aplikasi</em> di atas, lalu
                daftarkan domain tersebut di{" "}
                <a
                  href={`https://console.firebase.google.com/project/${encodeURIComponent(
                    FIREBASE_PROJECT_ID
                  )}/authentication/settings`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-0.5 font-semibold text-blue-700 underline hover:text-blue-900"
                >
                  <span>Firebase Authorized domains</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
                .
              </li>
              <li>
                <strong>Cegah Error &ldquo;Belum Verifikasi Google&rdquo;:</strong>{" "}
                Buka{" "}
                <a
                  href={`https://console.cloud.google.com/apis/credentials/consent?project=${encodeURIComponent(
                    FIREBASE_PROJECT_ID
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-0.5 font-semibold text-blue-700 underline hover:text-blue-900"
                >
                  <span>Google Cloud OAuth Consent Screen</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
                , lalu klik <strong>PUBLISH APP</strong> (ubah status ke{" "}
                <em>In production</em>) agar semua akun Google guru lain dapat
                login via tautan undangan.
              </li>
            </ol>
          </div>
        </section>
      </div>

      {/* Invited Teachers Directory */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">
              Daftar Email Guru &amp; Link Kustom ({invites.length})
            </h3>
            <p className="text-xs text-slate-500">
              Kelola akses, salin link atau pesan undangan, atau kirim langsung
              ke email guru.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari email, nama, atau kode..."
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void loadAdminInvites()}
              disabled={isLoadingInvites}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${
                  isLoadingInvites ? "animate-spin" : ""
                }`}
              />
              <span>Muat Ulang</span>
            </button>
          </div>
        </div>

        {inviteLoadError && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {inviteLoadError}
          </div>
        )}

        {isLoadingInvites ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
            <span>Memuat daftar undangan guru...</span>
          </div>
        ) : filteredInvites.length === 0 ? (
          <div className="py-10 text-center">
            <Users className="mx-auto h-9 w-9 text-slate-300" />
            <p className="mt-2 text-sm font-medium text-slate-700">
              {invites.length === 0
                ? "Belum ada email guru yang didaftarkan"
                : "Tidak ada data yang cocok dengan pencarian"}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Gunakan formulir di atas untuk menambahkan email teman guru dan
              membuat link undangan kustom.
            </p>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {filteredInvites.map((invite) => {
              const isEditing = editingInviteId === invite.id;
              const inviteDriveMode = extractDriveModeFromLink(invite.customLink);
              const expired = isInviteExpired(invite);
              const effectivelyActive =
                invite.status === "active" && !expired;
              const selectedLink = buildCustomShareLink(
                effectiveBaseUrlPreview,
                invite.customCode,
                "terpilih"
              );
              const personalLink = buildCustomShareLink(
                effectiveBaseUrlPreview,
                invite.customCode,
                "sendiri"
              );
              const liveLink =
                inviteDriveMode === "sendiri" ? personalLink : selectedLink;
              const altLink =
                inviteDriveMode === "sendiri" ? selectedLink : personalLink;
              const inviteMsg = buildInvitationMessage({
                recipientName: invite.recipientName,
                recipientEmail: invite.recipientEmail,
                customLink: liveLink,
                welcomeMessage: settingsForm.welcomeMessage,
                durationDays: invite.durationDays,
                expiresAt: invite.expiresAt,
              });
              const mailtoHref = `mailto:${encodeURIComponent(
                invite.recipientEmail
              )}?subject=${encodeURIComponent(
                "Undangan Akses Aplikasi AI Question Generator"
              )}&body=${encodeURIComponent(inviteMsg)}`;

              return (
                <div
                  key={invite.id}
                  className="rounded-lg border border-slate-200 bg-slate-50/50 p-4 transition-colors hover:border-slate-300"
                >
                  {isEditing ? (
                    <div className="space-y-3">
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
                        <div>
                          <label className="block text-xs font-medium text-slate-700">
                            Email Guru
                          </label>
                          <input
                            type="email"
                            value={editEmail}
                            onChange={(e) => setEditEmail(e.target.value)}
                            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700">
                            Nama Guru
                          </label>
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700">
                            Mapel / Sekolah
                          </label>
                          <input
                            type="text"
                            value={editNote}
                            onChange={(e) => setEditNote(e.target.value)}
                            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700">
                            Kode Link Kustom
                          </label>
                          <input
                            type="text"
                            value={editCode}
                            onChange={(e) => setEditCode(e.target.value)}
                            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700">
                            Mode Drive Link
                          </label>
                          <select
                            value={editDriveMode}
                            onChange={(e) =>
                              setEditDriveMode(
                                e.target.value === "sendiri"
                                  ? "sendiri"
                                  : "terpilih"
                              )
                            }
                            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                          >
                            <option value="sendiri">
                              Drive Sendiri (Manual)
                            </option>
                            <option value="terpilih">Folder Terpilih</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700">
                            Paket Masa Aktif
                          </label>
                          <select
                            value={editDurationDays}
                            onChange={(e) => {
                              setEditDurationDays(Number(e.target.value));
                              setEditResetExpiry(true);
                            }}
                            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                          >
                            {INVITE_PACKAGE_OPTIONS.map((pkg) => (
                              <option key={pkg.days} value={pkg.days}>
                                {pkg.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                          <input
                            type="checkbox"
                            checked={editResetExpiry}
                            onChange={(e) =>
                              setEditResetExpiry(e.target.checked)
                            }
                            className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                          />
                          <span>
                            Hitung ulang masa aktif mulai sekarang
                          </span>
                        </label>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingInviteId(null)}
                            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Batal
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleSaveEdit(invite)}
                            disabled={isSavingEdit}
                            className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                          >
                            {isSavingEdit && (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            )}
                            <span>Simpan Perubahan</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-sm text-slate-900">
                            {invite.recipientEmail}
                          </span>
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                              invite.status === "revoked"
                                ? "border-amber-200 bg-amber-50 text-amber-800"
                                : expired
                                  ? "border-red-200 bg-red-50 text-red-800"
                                  : "border-emerald-200 bg-emerald-50 text-emerald-800"
                            }`}
                          >
                            {invite.status === "revoked"
                              ? "Dinonaktifkan"
                              : expired
                                ? "Kedaluwarsa"
                                : "Aktif"}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                              expired
                                ? "border-red-200 bg-red-50/50 text-red-700"
                                : "border-slate-200 bg-white text-slate-700"
                            }`}
                          >
                            <Clock className="h-3 w-3" />
                            <span>
                              {getInvitePackageLabel(invite.durationDays)}
                              {invite.durationDays > 0 &&
                                ` · ${formatInviteRemaining(invite)}`}
                            </span>
                          </span>
                          <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700">
                            {inviteDriveMode === "sendiri"
                              ? "Drive Sendiri (Manual)"
                              : "Folder Terpilih"}
                          </span>
                          {invite.acceptedAt && (
                            <span className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-800">
                              Sudah Dibuka ({formatShortDate(invite.acceptedAt)})
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                          {invite.recipientName && (
                            <span>{invite.recipientName}</span>
                          )}
                          {invite.schoolOrNote && (
                            <span className="text-slate-500">
                              · {invite.schoolOrNote}
                            </span>
                          )}
                          <span className="text-slate-400">
                            Dibuat {formatShortDate(invite.createdAt)}
                          </span>
                          {invite.expiresAt && (
                            <span
                              className={
                                expired ? "font-medium text-red-600" : "text-slate-500"
                              }
                            >
                              · Berakhir {formatInviteExpiryDate(invite.expiresAt)}
                            </span>
                          )}
                        </div>

                        <div className="pt-1">
                          <code className="block truncate rounded border border-slate-200 bg-white px-2.5 py-1 text-xs text-blue-700">
                            {liveLink}
                          </code>
                        </div>

                        {/* Quick Package Extension Buttons */}
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                            <RotateCcw className="h-3 w-3" />
                            <span>Setel Paket:</span>
                          </span>
                          {[3, 7, 14, 30].map((days) => (
                            <button
                              key={days}
                              type="button"
                              onClick={() => void handleRenewPackage(invite, days)}
                              className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800"
                              title={`Aktifkan / perpanjang akses ${days} hari dari sekarang`}
                            >
                              +{days} Hari
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopyText(
                              liveLink,
                              `link-${invite.id}`,
                              "Link Kustom Disalin"
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                        >
                          {copiedId === `link-${invite.id}` ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span>Salin Link</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            void handleCopyText(
                              altLink,
                              `alt-link-${invite.id}`,
                              inviteDriveMode === "sendiri"
                                ? "Link Folder Terpilih Disalin"
                                : "Link Drive Sendiri Disalin"
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          title={
                            inviteDriveMode === "sendiri"
                              ? "Salin versi link Folder Terpilih"
                              : "Salin versi link Drive Sendiri (Manual)"
                          }
                        >
                          {copiedId === `alt-link-${invite.id}` ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {inviteDriveMode === "sendiri"
                              ? "Versi Terpilih"
                              : "Versi Drive Sendiri"}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            void handleCopyText(
                              inviteMsg,
                              `msg-${invite.id}`,
                              "Pesan Undangan Disalin"
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          title="Salin pesan undangan siap kirim ke WhatsApp/Chat"
                        >
                          {copiedId === `msg-${invite.id}` ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <MessageSquare className="h-3.5 w-3.5" />
                          )}
                          <span>Salin Pesan</span>
                        </button>

                        <a
                          href={mailtoHref}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100"
                        >
                          <Mail className="h-3.5 w-3.5" />
                          <span>Kirim Email</span>
                        </a>

                        <button
                          type="button"
                          onClick={() => handleStartEdit(invite)}
                          className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                          title="Edit email, kode link, atau paket"
                          aria-label={`Edit undangan ${invite.recipientEmail}`}
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleToggleStatus(invite)}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                            effectivelyActive
                              ? "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"
                              : "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                          }`}
                          title={
                            effectivelyActive
                              ? "Nonaktifkan akses sekarang"
                              : "Aktifkan kembali akses"
                          }
                          aria-label={
                            effectivelyActive
                              ? `Nonaktifkan ${invite.recipientEmail}`
                              : `Aktifkan ${invite.recipientEmail}`
                          }
                        >
                          {effectivelyActive ? (
                            <>
                              <UserX className="h-3.5 w-3.5" />
                              <span>Nonaktifkan</span>
                            </>
                          ) : (
                            <>
                              <UserCheck className="h-3.5 w-3.5" />
                              <span>Aktifkan</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => setConfirmDeleteItem(invite)}
                          className="rounded-lg border border-red-200 bg-white p-1.5 text-red-600 hover:bg-red-50"
                          title="Hapus undangan"
                          aria-label={`Hapus undangan ${invite.recipientEmail}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <ConfirmModal
        open={Boolean(confirmDeleteItem)}
        title="Hapus Undangan Guru?"
        message={
          confirmDeleteItem
            ? `Email ${confirmDeleteItem.recipientEmail} beserta link kustomnya (${confirmDeleteItem.customCode}) akan dihapus dari daftar.`
            : ""
        }
        confirmLabel="Hapus Undangan"
        variant="danger"
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setConfirmDeleteItem(null)}
      />
    </div>
  );
}
