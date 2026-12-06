import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  Clock,
  Copy,
  ExternalLink,
  GraduationCap,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
} from "lucide-react";
import { BankView } from "./components/BankView";
import { DashboardView } from "./components/DashboardView";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { FormHistoryView } from "./components/FormHistoryView";
import { GenerateView } from "./components/GenerateView";
import { GoogleFormView } from "./components/GoogleFormView";
import { GoogleSignInButton } from "./components/GoogleSignInButton";
import { ImportView } from "./components/ImportView";
import { PreviewEditorView } from "./components/PreviewEditorView";
import { SettingsView } from "./components/SettingsView";
import { ShareView } from "./components/ShareView";
import { Sidebar } from "./components/Sidebar";
import { ToastContainer, type ToastMessage } from "./components/Toast";
import { TopBar } from "./components/TopBar";
import {
  createDriveFolderViaApi,
  createGoogleFormViaApi,
  fetchDriveFolderInfoViaApi,
  fetchDriveFoldersViaApi,
  generateQuestionsViaApi,
  GoogleFormApiError,
  importDocumentViaApi,
} from "./lib/api";
import {
  DEFAULT_DRIVE_FOLDER_ID,
  DEFAULT_DRIVE_FOLDER_NAME,
  extractDriveFolderId,
} from "./lib/driveUtils";
import {
  clearCachedAccessToken,
  getCachedAccessToken,
  GoogleAuthError,
  logoutGoogle,
  signInWithGoogle,
  subscribeGoogleAuth,
} from "./lib/firebaseAuth";
import { detectEducationLevel } from "./lib/educationLevel";
import {
  clearAllAppState,
  DEFAULT_SETTINGS,
  INITIAL_STATE,
  loadAppState,
  saveAppState,
  type PersistedAppState,
} from "./lib/storage";
import {
  ADMIN_EMAIL,
  DEFAULT_SHARE_SETTINGS,
  formatInviteExpiryDate,
  formatInviteRemaining,
  getInvitePackageLabel,
  readUrlDriveMode,
  readUrlInviteCode,
  subscribeUserInviteAccess,
  verifyUserInviteAccess,
} from "./lib/shareService";
import type {
  ActivityLog,
  AppSettings,
  CreateGoogleFormResponse,
  DriveBreadcrumb,
  DriveBrowseMode,
  DriveFolder,
  ExamDocumentMeta,
  GenerateFormValues,
  GoogleFormConfig,
  GoogleFormHistoryItem,
  GoogleUserProfile,
  NavPage,
  QuestionItem,
  ShareDriveMode,
  UserShareAccessState,
} from "./types/question";

interface DriveVariantState {
  folders: DriveFolder[];
  loaded: boolean;
  breadcrumbs: DriveBreadcrumb[];
  browseMode: DriveBrowseMode;
  searchQuery: string;
  targetFolderId: string;
  targetFolderName: string;
  error: {
    message: string;
    needsReauth: boolean;
    code?: string;
    source?: "list" | "create";
  } | null;
}

function createInitialDriveStates(): Record<ShareDriveMode, DriveVariantState> {
  return {
    terpilih: {
      folders: [],
      loaded: false,
      breadcrumbs: [
        { id: DEFAULT_DRIVE_FOLDER_ID, name: DEFAULT_DRIVE_FOLDER_NAME },
      ],
      browseMode: "my-drive",
      searchQuery: "",
      targetFolderId: DEFAULT_DRIVE_FOLDER_ID,
      targetFolderName: DEFAULT_DRIVE_FOLDER_NAME,
      error: null,
    },
    sendiri: {
      folders: [],
      loaded: false,
      breadcrumbs: [{ id: "root", name: "Drive Saya" }],
      browseMode: "my-drive",
      searchQuery: "",
      targetFolderId: "root",
      targetFolderName: "Drive Saya (My Drive)",
      error: null,
    },
  };
}

function createLogId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `act_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export default function App() {
  const [hydrated, setHydrated] = useState(false);
  const [appState, setAppState] = useState<PersistedAppState>(INITIAL_STATE);
  const [activePage, setActivePage] = useState<NavPage>("dashboard");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Google OAuth 2.0 state (access token is kept strictly in memory in firebaseAuth.ts)
  const [authResolved, setAuthResolved] = useState(false);
  const [googleUser, setGoogleUser] = useState<GoogleUserProfile | null>(null);
  const [hasAccessToken, setHasAccessToken] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);

  // Share & Invite access verification state
  const [shareAccess, setShareAccess] = useState<UserShareAccessState>(() => ({
    checking: false,
    isAdmin: false,
    hasAccess: false,
    requireInvite: true,
    invite: null,
    settings: DEFAULT_SHARE_SETTINGS,
    matchedUrlCode: readUrlInviteCode(),
    blockReason: null,
    error: null,
  }));
  const [unauthorizedDomainInfo, setUnauthorizedDomainInfo] = useState<{
    hostname: string;
    projectId: string;
  } | null>(null);
  const [oauthConsentBlockedInfo, setOauthConsentBlockedInfo] = useState<{
    projectId: string;
  } | null>(null);
  const [copiedDomain, setCopiedDomain] = useState(false);

  // Generate Soal workspace state
  const [generateForm, setGenerateForm] = useState<GenerateFormValues>({
    subject: DEFAULT_SETTINGS.defaultSubject,
    grade: DEFAULT_SETTINGS.defaultGrade,
    educationLevel: detectEducationLevel(
      DEFAULT_SETTINGS.defaultGrade,
      DEFAULT_SETTINGS.schoolName
    ),
    topic: "",
    learningObjective: "",
    count: 5,
    questionType: "Pilihan Ganda",
    difficulty: "Sedang",
    language: DEFAULT_SETTINGS.defaultLanguage,
    sourceMaterialText: "",
  });
  const [generatedPreview, setGeneratedPreview] = useState<QuestionItem[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);

  // Import workspace loading/error state
  const [isImporting, setIsImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  // Active exam metadata for Preview & Export
  const [examMeta, setExamMeta] = useState<ExamDocumentMeta>({
    schoolName: DEFAULT_SETTINGS.schoolName,
    subject: DEFAULT_SETTINGS.defaultSubject,
    grade: DEFAULT_SETTINGS.defaultGrade,
    teacherName: DEFAULT_SETTINGS.teacherName,
    examTitle: DEFAULT_SETTINGS.examTitle,
    instructions: DEFAULT_SETTINGS.defaultInstructions,
  });

  // Google Form Creator state
  const [googleFormConfig, setGoogleFormConfig] = useState<GoogleFormConfig>({
    title: DEFAULT_SETTINGS.examTitle,
    description: "",
    subject: DEFAULT_SETTINGS.defaultSubject,
    grade: DEFAULT_SETTINGS.defaultGrade,
    educationLevel: detectEducationLevel(
      DEFAULT_SETTINGS.defaultGrade,
      DEFAULT_SETTINGS.schoolName
    ),
    teacherName: DEFAULT_SETTINGS.teacherName,
    instructions: DEFAULT_SETTINGS.defaultInstructions,
    isQuiz: true,
    emailCollection: "VERIFIED",
    shuffleOptions: false,
    autoNumberQuestions: true,
    autoLabelOptions: true,
    shuffleQuestionsOnCreate: true,
    includeIdentitySection: true,
    targetFolderId: DEFAULT_DRIVE_FOLDER_ID,
    targetFolderName: DEFAULT_DRIVE_FOLDER_NAME,
    wantLimitOneResponse: true,
    wantShuffleQuestions: true,
    wantReleaseScoreImmediately: false,
  });
  const [googleFormSelectedIds, setGoogleFormSelectedIds] = useState<string[]>(
    []
  );
  const [isCreatingForm, setIsCreatingForm] = useState(false);
  const [createFormError, setCreateFormError] = useState<string | null>(null);
  const [tokenExpiredError, setTokenExpiredError] = useState(false);
  const [createdFormResult, setCreatedFormResult] =
    useState<CreateGoogleFormResponse | null>(null);
  const [initialUrlDriveMode] = useState<ShareDriveMode>(() =>
    readUrlDriveMode()
  );
  const [preferredDriveVariant, setPreferredDriveVariant] =
    useState<ShareDriveMode>(() =>
      readUrlDriveMode() === "sendiri" || Boolean(readUrlInviteCode())
        ? "sendiri"
        : "terpilih"
    );
  const [driveStates, setDriveStates] = useState<
    Record<ShareDriveMode, DriveVariantState>
  >(() => createInitialDriveStates());
  const [isLoadingFolders, setIsLoadingFolders] = useState(false);
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);

  const isShareLinkSession =
    Boolean(shareAccess.matchedUrlCode) || initialUrlDriveMode === "sendiri";
  const isSharedNonAdminUser =
    Boolean(googleUser) && !shareAccess.checking && !shareAccess.isAdmin;
  const showSelectedFolderMenu = !(isShareLinkSession || isSharedNonAdminUser);

  const activeDriveVariant: ShareDriveMode =
    activePage === "google-form-personal" || !showSelectedFolderMenu
      ? "sendiri"
      : "terpilih";
  const activeDriveState = driveStates[activeDriveVariant];

  useEffect(() => {
    if (!showSelectedFolderMenu) {
      setPreferredDriveVariant("sendiri");
      if (activePage === "google-form") {
        setActivePage("google-form-personal");
      }
    }
  }, [showSelectedFolderMenu, activePage]);

  const notify = useCallback(
    (type: "success" | "error" | "info", title: string, message?: string) => {
      const id = createLogId();
      setToasts((prev) => [...prev, { id, type, title, message }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  // Subscribe to Firebase Auth state
  useEffect(() => {
    const unsubscribe = subscribeGoogleAuth(
      (profile, tokenAvailable) => {
        setGoogleUser(profile);
        setHasAccessToken(tokenAvailable);
        setAuthResolved(true);
      },
      () => {
        setGoogleUser(null);
        setHasAccessToken(false);
        setAuthResolved(true);
      }
    );
    return unsubscribe;
  }, []);

  const refreshShareAccess = useCallback(async () => {
    const urlCode = readUrlInviteCode();
    if (!googleUser) {
      setShareAccess({
        checking: false,
        isAdmin: false,
        hasAccess: false,
        requireInvite: true,
        invite: null,
        settings: DEFAULT_SHARE_SETTINGS,
        matchedUrlCode: urlCode,
        blockReason: null,
        error: null,
      });
      return;
    }

    setShareAccess((prev) => ({
      ...prev,
      checking: true,
      error: null,
      matchedUrlCode: urlCode,
    }));

    try {
      const next = await verifyUserInviteAccess(urlCode);
      setShareAccess(next);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Gagal memeriksa status undangan guru.";
      setShareAccess((prev) => ({
        ...prev,
        checking: false,
        error: msg,
      }));
    }
  }, [googleUser]);

  useEffect(() => {
    void refreshShareAccess();
  }, [refreshShareAccess]);

  // Real-time listener so non-admin access stops immediately when Admin deactivates/modifies invite
  useEffect(() => {
    if (
      !authResolved ||
      !googleUser ||
      !googleUser.emailVerified ||
      !googleUser.email ||
      shareAccess.checking ||
      shareAccess.isAdmin
    ) {
      return;
    }

    const unsubscribe = subscribeUserInviteAccess({
      email: googleUser.email,
      isAdmin: false,
      settings: shareAccess.settings,
      matchedUrlCode: shareAccess.matchedUrlCode,
      onUpdate: (next) => {
        setShareAccess((prev) => {
          if (prev.hasAccess && !next.hasAccess) {
            if (next.blockReason === "revoked") {
              notify(
                "error",
                "Akses Dinonaktifkan",
                "Admin menonaktifkan akses undangan akun Anda."
              );
            } else if (next.blockReason === "expired") {
              notify(
                "error",
                "Paket Akses Berakhir",
                "Masa aktif paket akses Anda telah habis."
              );
            }
          }
          return {
            ...prev,
            checking: false,
            hasAccess: next.hasAccess,
            invite: next.invite,
            blockReason: next.blockReason,
          };
        });
      },
    });

    return unsubscribe;
  }, [
    authResolved,
    googleUser,
    shareAccess.checking,
    shareAccess.isAdmin,
    shareAccess.settings,
    shareAccess.matchedUrlCode,
    notify,
  ]);

  // Automatic expiration check if package time runs out during an active session
  useEffect(() => {
    if (
      !googleUser ||
      shareAccess.isAdmin ||
      !shareAccess.hasAccess ||
      !shareAccess.invite?.expiresAt
    ) {
      return;
    }

    const expiryMs = new Date(shareAccess.invite.expiresAt).getTime();
    if (!Number.isFinite(expiryMs)) return;

    const msLeft = expiryMs - Date.now();
    if (msLeft <= 0) {
      setShareAccess((prev) => ({
        ...prev,
        hasAccess: false,
        blockReason: "expired",
      }));
      return;
    }

    const delay = Math.min(msLeft + 500, 2147483647);
    const timer = setTimeout(() => {
      setShareAccess((prev) => ({
        ...prev,
        hasAccess: false,
        blockReason: "expired",
      }));
      notify(
        "error",
        "Masa Aktif Paket Berakhir",
        "Waktu paket akses Anda telah habis. Hubungi Admin untuk perpanjangan."
      );
    }, delay);

    return () => clearTimeout(timer);
  }, [
    googleUser,
    shareAccess.isAdmin,
    shareAccess.hasAccess,
    shareAccess.invite?.expiresAt,
    notify,
  ]);

  // Hydrate persisted state from IndexedDB / localStorage on mount
  useEffect(() => {
    let active = true;
    loadAppState()
      .then((loaded) => {
        if (!active) return;
        setAppState(loaded);
        setGenerateForm((prev) => ({
          ...prev,
          subject: loaded.settings.defaultSubject || prev.subject,
          grade: loaded.settings.defaultGrade || prev.grade,
          educationLevel: detectEducationLevel(
            loaded.settings.defaultGrade,
            loaded.settings.schoolName
          ),
          language: loaded.settings.defaultLanguage || prev.language,
        }));
        setExamMeta({
          schoolName: loaded.settings.schoolName,
          subject: loaded.settings.defaultSubject,
          grade: loaded.settings.defaultGrade,
          teacherName: loaded.settings.teacherName,
          examTitle: loaded.settings.examTitle,
          instructions: loaded.settings.defaultInstructions,
        });
        setGoogleFormConfig((prev) => ({
          ...prev,
          title: loaded.settings.examTitle,
          subject: loaded.settings.defaultSubject,
          grade: loaded.settings.defaultGrade,
          educationLevel: detectEducationLevel(
            loaded.settings.defaultGrade,
            loaded.settings.schoolName
          ),
          teacherName: loaded.settings.teacherName,
          instructions: loaded.settings.defaultInstructions,
        }));
        setGoogleFormSelectedIds(loaded.workingQuestions.map((q) => q.id));
      })
      .finally(() => {
        if (active) setHydrated(true);
      });
    return () => {
      active = false;
    };
  }, []);

  // Persist every state change once hydrated
  useEffect(() => {
    if (!hydrated) return;
    void saveAppState(appState);
  }, [appState, hydrated]);

  const appendActivity = useCallback(
    (
      prev: PersistedAppState,
      entry: Omit<ActivityLog, "id" | "timestamp">
    ): ActivityLog[] => {
      const log: ActivityLog = {
        ...entry,
        id: createLogId(),
        timestamp: new Date().toISOString(),
      };
      return [log, ...prev.activities].slice(0, 40);
    },
    []
  );

  const loadDriveRootForVariant = useCallback(
    async (variant: ShareDriveMode, explicitToken?: string) => {
      const accessToken = explicitToken || getCachedAccessToken();
      if (!accessToken) return;

      setIsLoadingFolders(true);
      setDriveStates((prev) => ({
        ...prev,
        [variant]: {
          ...prev[variant],
          error: null,
        },
      }));

      try {
        if (variant === "terpilih") {
          const [folderInfo, folders] = await Promise.all([
            fetchDriveFolderInfoViaApi(
              accessToken,
              DEFAULT_DRIVE_FOLDER_ID
            ).catch(() => null),
            fetchDriveFoldersViaApi(accessToken, {
              parentId: DEFAULT_DRIVE_FOLDER_ID,
              mode: "my-drive",
            }),
          ]);

          setDriveStates((prev) => ({
            ...prev,
            terpilih: {
              ...prev.terpilih,
              folders,
              loaded: true,
              error: null,
              breadcrumbs: folderInfo?.name
                ? [{ id: folderInfo.id, name: folderInfo.name }]
                : prev.terpilih.breadcrumbs,
              targetFolderName:
                prev.terpilih.targetFolderId === DEFAULT_DRIVE_FOLDER_ID &&
                folderInfo?.name
                  ? folderInfo.name
                  : prev.terpilih.targetFolderName,
            },
          }));
        } else {
          const folders = await fetchDriveFoldersViaApi(accessToken, {
            parentId: "root",
            mode: "my-drive",
          });
          setDriveStates((prev) => ({
            ...prev,
            sendiri: {
              ...prev.sendiri,
              folders,
              loaded: true,
              error: null,
              browseMode: "my-drive",
              breadcrumbs: [{ id: "root", name: "Drive Saya" }],
              targetFolderId: prev.sendiri.targetFolderId || "root",
              targetFolderName:
                prev.sendiri.targetFolderName || "Drive Saya (My Drive)",
            },
          }));
        }
      } catch (err) {
        const isApiErr = err instanceof GoogleFormApiError;
        const isTokenExpired =
          isApiErr &&
          (err.status === 401 ||
            err.code === "TOKEN_EXPIRED" ||
            err.code === "AUTH_REQUIRED");
        const needsReauth =
          isTokenExpired ||
          (isApiErr &&
            err.code !== "DRIVE_API_DISABLED" &&
            err.code !== "FOLDER_PERMISSION_DENIED" &&
            (err.code === "INSUFFICIENT_SCOPE" ||
              err.code === "PERMISSION_DENIED" ||
              err.status === 403));

        if (isTokenExpired) {
          clearCachedAccessToken();
          setHasAccessToken(false);
          setTokenExpiredError(true);
        }
        const msg =
          err instanceof Error
            ? err.message
            : "Gagal memuat daftar folder Google Drive.";
        setDriveStates((prev) => ({
          ...prev,
          [variant]: {
            ...prev[variant],
            loaded: true,
            error: {
              message: msg,
              needsReauth,
              code: isApiErr ? err.code : undefined,
              source: "list",
            },
          },
        }));
      } finally {
        setIsLoadingFolders(false);
      }
    },
    []
  );

  useEffect(() => {
    if (
      (activePage === "google-form" || activePage === "google-form-personal") &&
      googleUser &&
      hasAccessToken &&
      !driveStates[activeDriveVariant].loaded &&
      !isLoadingFolders
    ) {
      void loadDriveRootForVariant(activeDriveVariant);
    }
  }, [
    activePage,
    activeDriveVariant,
    googleUser,
    hasAccessToken,
    driveStates,
    isLoadingFolders,
    loadDriveRootForVariant,
  ]);

  const handleBrowseDriveFolders = useCallback(
    async (options: {
      parentId?: string;
      mode?: DriveBrowseMode;
      search?: string;
      breadcrumbs?: DriveBreadcrumb[];
    }) => {
      const variant = activeDriveVariant;
      const current = driveStates[variant];
      const nextBreadcrumbs = options.breadcrumbs ?? current.breadcrumbs;
      const nextMode = options.mode ?? current.browseMode;
      const nextSearch =
        options.search !== undefined ? options.search : current.searchQuery;
      const defaultParent =
        variant === "sendiri"
          ? nextMode === "shared"
            ? "shared"
            : "root"
          : DEFAULT_DRIVE_FOLDER_ID;
      const activeParentId =
        options.parentId ??
        nextBreadcrumbs[nextBreadcrumbs.length - 1]?.id ??
        defaultParent;

      setDriveStates((prev) => ({
        ...prev,
        [variant]: {
          ...prev[variant],
          breadcrumbs: nextBreadcrumbs,
          browseMode: nextMode,
          searchQuery: nextSearch,
        },
      }));

      const accessToken = getCachedAccessToken();
      if (!accessToken) {
        setHasAccessToken(false);
        setTokenExpiredError(true);
        setDriveStates((prev) => ({
          ...prev,
          [variant]: {
            ...prev[variant],
            error: {
              message:
                "Sesi akses Google Drive belum aktif. Klik tombol di bawah untuk mengaktifkan izin Google Drive.",
              needsReauth: true,
            },
          },
        }));
        return;
      }

      setIsLoadingFolders(true);
      setDriveStates((prev) => ({
        ...prev,
        [variant]: {
          ...prev[variant],
          error: null,
        },
      }));
      try {
        const folders = await fetchDriveFoldersViaApi(accessToken, {
          parentId: activeParentId,
          mode: nextMode,
          search: nextSearch,
        });
        setDriveStates((prev) => ({
          ...prev,
          [variant]: {
            ...prev[variant],
            folders,
            loaded: true,
          },
        }));
      } catch (err) {
        const isApiErr = err instanceof GoogleFormApiError;
        const isTokenExpired =
          isApiErr &&
          (err.status === 401 ||
            err.code === "TOKEN_EXPIRED" ||
            err.code === "AUTH_REQUIRED");
        const needsReauth =
          isTokenExpired ||
          (isApiErr &&
            err.code !== "DRIVE_API_DISABLED" &&
            err.code !== "FOLDER_PERMISSION_DENIED" &&
            (err.code === "INSUFFICIENT_SCOPE" ||
              err.code === "PERMISSION_DENIED" ||
              err.status === 403));

        if (isTokenExpired) {
          clearCachedAccessToken();
          setHasAccessToken(false);
          setTokenExpiredError(true);
        }
        const msg =
          err instanceof Error
            ? err.message
            : "Gagal memuat daftar folder Google Drive.";
        setDriveStates((prev) => ({
          ...prev,
          [variant]: {
            ...prev[variant],
            error: {
              message: msg,
              needsReauth,
              code: isApiErr ? err.code : undefined,
              source: "list",
            },
          },
        }));
        notify("error", "Gagal Memuat Folder", msg);
      } finally {
        setIsLoadingFolders(false);
      }
    },
    [activeDriveVariant, driveStates, notify]
  );

  const handleRefreshDriveFolders = useCallback(async () => {
    await handleBrowseDriveFolders({});
  }, [handleBrowseDriveFolders]);

  const handleCreateDriveFolder = async (
    folderName: string,
    parentFolderId?: string
  ): Promise<boolean> => {
    const variant = activeDriveVariant;
    const current = driveStates[variant];
    const accessToken = getCachedAccessToken();
    if (!accessToken) {
      setHasAccessToken(false);
      setTokenExpiredError(true);
      const msg = "Silakan Login dengan Google terlebih dahulu.";
      setDriveStates((prev) => ({
        ...prev,
        [variant]: {
          ...prev[variant],
          error: {
            message: msg,
            needsReauth: true,
            code: "AUTH_REQUIRED",
            source: "create",
          },
        },
      }));
      notify("error", "Sesi Google Diperlukan", msg);
      return false;
    }

    const activeCrumbId =
      parentFolderId ??
      current.breadcrumbs[current.breadcrumbs.length - 1]?.id ??
      (variant === "sendiri" ? "root" : DEFAULT_DRIVE_FOLDER_ID);
    const apiParentId =
      variant === "sendiri"
        ? activeCrumbId && activeCrumbId !== "root" && activeCrumbId !== "shared"
          ? activeCrumbId
          : "root"
        : activeCrumbId && activeCrumbId !== "root" && activeCrumbId !== "shared"
          ? activeCrumbId
          : DEFAULT_DRIVE_FOLDER_ID;

    setIsCreatingFolder(true);
    setDriveStates((prev) => ({
      ...prev,
      [variant]: {
        ...prev[variant],
        error: null,
      },
    }));
    try {
      const folder = await createDriveFolderViaApi(
        accessToken,
        folderName,
        apiParentId
      );

      const parentLabel =
        variant === "sendiri" && current.browseMode === "shared" && current.breadcrumbs[0]?.id === "shared"
          ? "Drive Saya"
          : current.breadcrumbs.map((b) => b.name).join(" / ");
      const displayPath = parentLabel
        ? `${parentLabel} / ${folder.name}`
        : folder.name;

      setDriveStates((prev) => ({
        ...prev,
        [variant]: {
          ...prev[variant],
          folders: [
            folder,
            ...prev[variant].folders.filter((f) => f.id !== folder.id),
          ].sort((a, b) => a.name.localeCompare(b.name, "id")),
          targetFolderId: folder.id,
          targetFolderName: displayPath,
        },
      }));

      notify(
        "success",
        "Folder Drive Dibuat",
        `Folder "${displayPath}" siap digunakan untuk menyimpan Google Form.`
      );
      return true;
    } catch (err) {
      const isApiErr = err instanceof GoogleFormApiError;
      const isTokenExpired =
        isApiErr &&
        (err.status === 401 ||
          err.code === "TOKEN_EXPIRED" ||
          err.code === "AUTH_REQUIRED");
      const needsReauth =
        isTokenExpired ||
        (isApiErr &&
          err.code !== "DRIVE_API_DISABLED" &&
          err.code !== "FOLDER_PERMISSION_DENIED" &&
          (err.code === "INSUFFICIENT_SCOPE" ||
            err.code === "PERMISSION_DENIED" ||
            err.status === 403));

      if (isTokenExpired) {
        clearCachedAccessToken();
        setHasAccessToken(false);
        setTokenExpiredError(true);
      }
      const msg =
        err instanceof Error
          ? err.message
          : "Gagal membuat folder baru di Google Drive.";
      setDriveStates((prev) => ({
        ...prev,
        [variant]: {
          ...prev[variant],
          error: {
            message: msg,
            needsReauth,
            code: isApiErr ? err.code : undefined,
            source: "create",
          },
        },
      }));
      notify("error", "Gagal Membuat Folder", msg);
      return false;
    } finally {
      setIsCreatingFolder(false);
    }
  };

  // Google Login & Logout handlers
  const handleLoginGoogle = async (
    requestWorkspaceScopes = false,
    compatibleDriveOnly = false
  ) => {
    setIsSigningIn(true);
    setCreateFormError(null);
    setTokenExpiredError(false);
    setUnauthorizedDomainInfo(null);
    setOauthConsentBlockedInfo(null);
    const variantToPreload = activeDriveVariant;
    setDriveStates((prev) => ({
      ...prev,
      [variantToPreload]: {
        ...prev[variantToPreload],
        error: null,
        searchQuery: "",
      },
    }));
    try {
      const { profile, accessToken } = await signInWithGoogle(
        requestWorkspaceScopes,
        compatibleDriveOnly
      );
      setGoogleUser(profile);
      setHasAccessToken(Boolean(accessToken));
      notify(
        "success",
        "Login Google Berhasil",
        `Masuk sebagai ${profile.email || profile.displayName}.`
      );

      // Only preload Google Drive folders when Workspace access token was explicitly requested
      if (accessToken) {
        void loadDriveRootForVariant(variantToPreload, accessToken);
      }
    } catch (err) {
      if (
        err instanceof GoogleAuthError &&
        err.code === "auth/unauthorized-domain" &&
        err.hostname &&
        err.projectId
      ) {
        setUnauthorizedDomainInfo({
          hostname: err.hostname,
          projectId: err.projectId,
        });
      } else if (
        err instanceof GoogleAuthError &&
        err.code === "auth/oauth-consent-blocked" &&
        err.projectId
      ) {
        setOauthConsentBlockedInfo({
          projectId: err.projectId,
        });
      }
      const msg =
        err instanceof Error
          ? err.message
          : "Gagal login dengan akun Google.";
      notify("error", "Login Google Gagal", msg);
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleOpenDriveFolderByLink = useCallback(
    async (urlOrId: string): Promise<boolean> => {
      const variant = activeDriveVariant;
      const folderId = extractDriveFolderId(urlOrId);
      if (!folderId) {
        notify(
          "error",
          "Link Folder Tidak Valid",
          "Tempel tautan folder Google Drive yang valid (contoh: https://drive.google.com/drive/folders/...)."
        );
        return false;
      }

      const accessToken = getCachedAccessToken();
      if (!accessToken) {
        setHasAccessToken(false);
        setTokenExpiredError(true);
        setDriveStates((prev) => ({
          ...prev,
          [variant]: {
            ...prev[variant],
            error: {
              message:
                "Sesi akses Google Drive belum aktif. Klik Perbarui Izin Google Drive terlebih dahulu.",
              needsReauth: true,
              code: "AUTH_REQUIRED",
              source: "list",
            },
          },
        }));
        return false;
      }

      setIsLoadingFolders(true);
      setDriveStates((prev) => ({
        ...prev,
        [variant]: {
          ...prev[variant],
          error: null,
        },
      }));
      try {
        const [folderInfo, subFolders] = await Promise.all([
          fetchDriveFolderInfoViaApi(accessToken, folderId),
          fetchDriveFoldersViaApi(accessToken, {
            parentId: folderId,
            mode: "my-drive",
          }),
        ]);

        setDriveStates((prev) => ({
          ...prev,
          [variant]: {
            ...prev[variant],
            searchQuery: "",
            browseMode: "my-drive",
            loaded: true,
            breadcrumbs: [{ id: folderInfo.id, name: folderInfo.name }],
            folders: subFolders,
            targetFolderId: folderInfo.id,
            targetFolderName: folderInfo.name,
            error: null,
          },
        }));
        notify(
          "success",
          "Folder Drive Dipilih",
          `Upload Google Form & pembuatan folder baru kini diarahkan ke "${folderInfo.name}".`
        );
        return true;
      } catch (err) {
        const isApiErr = err instanceof GoogleFormApiError;
        const isTokenExpired =
          isApiErr &&
          (err.status === 401 ||
            err.code === "TOKEN_EXPIRED" ||
            err.code === "AUTH_REQUIRED");
        const needsReauth =
          isTokenExpired ||
          (isApiErr &&
            err.code !== "DRIVE_API_DISABLED" &&
            err.code !== "FOLDER_PERMISSION_DENIED" &&
            (err.code === "INSUFFICIENT_SCOPE" ||
              err.code === "PERMISSION_DENIED" ||
              err.status === 403));

        if (isTokenExpired) {
          clearCachedAccessToken();
          setHasAccessToken(false);
          setTokenExpiredError(true);
        }
        const msg =
          err instanceof Error
            ? err.message
            : "Gagal membuka folder dari tautan Google Drive.";
        setDriveStates((prev) => ({
          ...prev,
          [variant]: {
            ...prev[variant],
            error: {
              message: msg,
              needsReauth,
              code: isApiErr ? err.code : undefined,
              source: "list",
            },
          },
        }));
        notify("error", "Gagal Membuka Folder", msg);
        return false;
      } finally {
        setIsLoadingFolders(false);
      }
    },
    [activeDriveVariant, notify]
  );

  const handleLogoutGoogle = async () => {
    try {
      await logoutGoogle();
      setGoogleUser(null);
      setHasAccessToken(false);
      setDriveStates(createInitialDriveStates());
      notify("info", "Berhasil Logout", "Sesi Google Anda telah diakhiri.");
    } catch {
      notify("error", "Gagal Logout");
    }
  };

  // Generate Questions handler
  const handleGenerateQuestions = async () => {
    setIsGenerating(true);
    setGenerateError(null);
    try {
      const items = await generateQuestionsViaApi({
        ...generateForm,
        language: generateForm.language.trim() || "Bahasa Indonesia",
      });
      setGeneratedPreview(items);
      setAppState((prev) => ({
        ...prev,
        stats: {
          ...prev.stats,
          totalGenerated: prev.stats.totalGenerated + items.length,
        },
        activities: appendActivity(prev, {
          action: "generate",
          title: `${generateForm.subject} — ${generateForm.topic}`,
          detail: `${generateForm.grade} · ${generateForm.questionType} · ${generateForm.difficulty}`,
          count: items.length,
        }),
      }));
      notify(
        "success",
        "Soal Berhasil Dibuat",
        `${items.length} butir soal siap ditinjau dan diedit.`
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Gagal membuat soal dengan AI.";
      setGenerateError(msg);
      notify("error", "Gagal Membuat Soal", msg);
    } finally {
      setIsGenerating(false);
    }
  };

  // Import Document handler
  const handleImportDocument = async (file: File) => {
    setIsImporting(true);
    setImportError(null);
    try {
      const payload = await importDocumentViaApi(file);
      const summaryObj = {
        fileName: payload.fileName,
        summary: payload.documentSummary,
        detectedSubject: payload.detectedSubject,
        detectedGrade: payload.detectedGrade,
      };
      setAppState((prev) => ({
        ...prev,
        importedQuestions: payload.questions,
        importSummary: summaryObj,
        stats: {
          ...prev.stats,
          totalImportedDocs: prev.stats.totalImportedDocs + 1,
        },
        activities: appendActivity(prev, {
          action: "import",
          title: `Impor ${payload.fileName}`,
          detail:
            payload.detectedSubject ||
            "Dokumen soal diekstrak untuk pemeriksaan guru",
          count: payload.questions.length,
        }),
      }));
      notify(
        "success",
        "Dokumen Berhasil Diekstrak",
        `${payload.questions.length} butir soal ditemukan dalam ${payload.fileName}.`
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Dokumen tidak dapat dibaca atau diproses.";
      setImportError(msg);
      notify("error", "Import Dokumen Gagal", msg);
    } finally {
      setIsImporting(false);
    }
  };

  // Save array of questions into Bank Soal (upsert by id)
  const handleSaveToBank = useCallback(
    (items: QuestionItem[]) => {
      if (items.length === 0) return;
      setAppState((prev) => {
        const map = new Map(prev.bankQuestions.map((q) => [q.id, q]));
        for (const item of items) {
          map.set(item.id, { ...item, updatedAt: new Date().toISOString() });
        }
        const merged = Array.from(map.values());
        return {
          ...prev,
          bankQuestions: merged,
          activities: appendActivity(prev, {
            action: "save_bank",
            title: "Menyimpan Soal ke Bank Lokal",
            detail: `${items[0]?.subject || "Campuran"} · ${items[0]?.grade || "-"}`,
            count: items.length,
          }),
        };
      });
      notify(
        "success",
        "Tersimpan di Bank Soal",
        `${items.length} butir soal berhasil disimpan.`
      );
    },
    [appendActivity, notify]
  );

  // Open questions in Preview & Editor workspace
  const handleOpenInEditor = useCallback((items: QuestionItem[]) => {
    const cloned = items.map((q) => ({ ...q }));
    setAppState((prev) => ({
      ...prev,
      workingQuestions: cloned,
    }));
    setGoogleFormSelectedIds(cloned.map((q) => q.id));
    const first = cloned[0];
    if (first) {
      setExamMeta((prev) => ({
        ...prev,
        subject:
          first.subject && first.subject !== "Umum"
            ? first.subject
            : prev.subject,
        grade:
          first.grade && first.grade !== "Umum" ? first.grade : prev.grade,
      }));
      setGoogleFormConfig((prev) => {
        const nextGrade =
          first.grade && first.grade !== "Umum" ? first.grade : prev.grade;
        return {
          ...prev,
          title:
            first.subject && first.subject !== "Umum"
              ? `Evaluasi ${first.subject} - ${first.topic || first.grade || ""}`.replace(/\s+-\s*$/, "")
              : prev.title,
          subject:
            first.subject && first.subject !== "Umum"
              ? first.subject
              : prev.subject,
          grade: nextGrade,
          educationLevel: detectEducationLevel(nextGrade, appState.settings.schoolName),
        };
      });
    }
    setCreatedFormResult(null);
    setActivePage("preview");
  }, []);

  // Create real Google Form via backend proxy
  const handleSubmitCreateForm = async (selectedQuestions: QuestionItem[]) => {
    const accessToken = getCachedAccessToken();
    if (!accessToken) {
      setHasAccessToken(false);
      setTokenExpiredError(true);
      setCreateFormError(
        "Sesi akses Google Forms belum aktif. Silakan klik Perbarui Login Google untuk melanjutkan."
      );
      return;
    }

    const effectiveConfig: GoogleFormConfig = {
      ...googleFormConfig,
      targetFolderId: activeDriveState.targetFolderId,
      targetFolderName: activeDriveState.targetFolderName,
    };

    setIsCreatingForm(true);
    setCreateFormError(null);
    setTokenExpiredError(false);
    try {
      const result = await createGoogleFormViaApi(
        accessToken,
        effectiveConfig,
        selectedQuestions
      );
      setCreatedFormResult(result);

      const historyEntry: GoogleFormHistoryItem = {
        id: createLogId(),
        formId: result.formId,
        title: result.title,
        subject: googleFormConfig.subject || "Umum",
        grade: googleFormConfig.grade || "-",
        teacherName: googleFormConfig.teacherName || "-",
        questionCount: result.questionCount,
        totalPoints: result.totalPoints,
        editUrl: result.editUrl,
        responderUrl: result.responderUrl,
        driveFolderId: result.driveFolderId,
        driveFolderName: result.driveFolderName,
        driveFolderUrl: result.driveFolderUrl,
        createdAt: new Date().toISOString(),
        appliedNotes: result.appliedNotes,
        manualSettingsNotes: result.manualSettingsNotes,
      };

      setAppState((prev) => ({
        ...prev,
        formHistory: [historyEntry, ...prev.formHistory],
        stats: {
          ...prev.stats,
          totalGoogleForms: prev.stats.totalGoogleForms + 1,
        },
        activities: appendActivity(prev, {
          action: "google_form",
          title: result.title,
          detail: `${googleFormConfig.subject || "-"} · ${googleFormConfig.grade || "-"} · ID: ${result.formId}`,
          count: result.questionCount,
        }),
      }));

      notify(
        "success",
        "Google Form Berhasil Dibuat",
        `Form "${result.title}" kini aktif di akun Google Anda.`
      );
    } catch (err) {
      if (
        err instanceof GoogleFormApiError &&
        (err.status === 401 || err.code === "TOKEN_EXPIRED" || err.code === "AUTH_REQUIRED")
      ) {
        clearCachedAccessToken();
        setHasAccessToken(false);
        setTokenExpiredError(true);
      }
      const msg =
        err instanceof Error
          ? err.message
          : "Gagal membuat Google Form melalui API.";
      setCreateFormError(msg);
      notify("error", "Pembuatan Google Form Gagal", msg);
    } finally {
      setIsCreatingForm(false);
    }
  };

  const handleUpdateImportedQuestion = (updated: QuestionItem) => {
    setAppState((prev) => ({
      ...prev,
      importedQuestions: prev.importedQuestions.map((q) =>
        q.id === updated.id ? updated : q
      ),
    }));
  };

  const handleRemoveImportedQuestion = (id: string) => {
    setAppState((prev) => ({
      ...prev,
      importedQuestions: prev.importedQuestions.filter((q) => q.id !== id),
    }));
  };

  const handleClearImported = () => {
    setAppState((prev) => ({
      ...prev,
      importedQuestions: [],
      importSummary: null,
    }));
  };

  const handleUpdateBankQuestion = (updated: QuestionItem) => {
    setAppState((prev) => ({
      ...prev,
      bankQuestions: prev.bankQuestions.map((q) =>
        q.id === updated.id ? updated : q
      ),
    }));
  };

  const handleDeleteBankQuestions = (ids: string[]) => {
    const idSet = new Set(ids);
    setAppState((prev) => ({
      ...prev,
      bankQuestions: prev.bankQuestions.filter((q) => !idSet.has(q.id)),
    }));
    notify(
      "info",
      "Soal Dihapus",
      `${ids.length} butir soal telah dihapus dari Bank Soal.`
    );
  };

  const handleImportBankJson = (items: QuestionItem[]) => {
    setAppState((prev) => ({
      ...prev,
      bankQuestions: [...items, ...prev.bankQuestions],
      activities: appendActivity(prev, {
        action: "import",
        title: "Impor Cadangan JSON Bank Soal",
        detail: "Data bank soal dipulihkan ke penyimpanan lokal",
        count: items.length,
      }),
    }));
  };

  const handleSaveSettings = (next: AppSettings) => {
    setAppState((prev) => ({
      ...prev,
      settings: next,
    }));
    setExamMeta((prev) => ({
      ...prev,
      schoolName: next.schoolName,
      teacherName: next.teacherName,
      examTitle: next.examTitle,
      instructions: next.defaultInstructions,
    }));
    setGoogleFormConfig((prev) => ({
      ...prev,
      teacherName: next.teacherName,
      instructions: next.defaultInstructions,
    }));
  };

  const handleResetAllData = async () => {
    await clearAllAppState();
    setAppState(INITIAL_STATE);
    setGeneratedPreview([]);
    setGoogleFormSelectedIds([]);
    setCreatedFormResult(null);
    setGenerateForm({
      subject: DEFAULT_SETTINGS.defaultSubject,
      grade: DEFAULT_SETTINGS.defaultGrade,
      educationLevel: detectEducationLevel(
        DEFAULT_SETTINGS.defaultGrade,
        DEFAULT_SETTINGS.schoolName
      ),
      topic: "",
      learningObjective: "",
      count: 5,
      questionType: "Pilihan Ganda",
      difficulty: "Sedang",
      language: DEFAULT_SETTINGS.defaultLanguage,
      sourceMaterialText: "",
    });
    setExamMeta({
      schoolName: DEFAULT_SETTINGS.schoolName,
      subject: DEFAULT_SETTINGS.defaultSubject,
      grade: DEFAULT_SETTINGS.defaultGrade,
      teacherName: DEFAULT_SETTINGS.teacherName,
      examTitle: DEFAULT_SETTINGS.examTitle,
      instructions: DEFAULT_SETTINGS.defaultInstructions,
    });
    setGoogleFormConfig((prev) => ({
      ...prev,
      title: DEFAULT_SETTINGS.examTitle,
      description: "",
      subject: DEFAULT_SETTINGS.defaultSubject,
      grade: DEFAULT_SETTINGS.defaultGrade,
      teacherName: DEFAULT_SETTINGS.teacherName,
      instructions: DEFAULT_SETTINGS.defaultInstructions,
    }));
    notify(
      "info",
      "Data Lokal Direset",
      "Seluruh bank soal, draf, dan riwayat telah dibersihkan."
    );
  };

  const navigateTo = useCallback(
    (page: NavPage) => {
      const targetPage =
        page === "google-form" && !showSelectedFolderMenu
          ? "google-form-personal"
          : page;
      if (targetPage === "google-form") {
        setPreferredDriveVariant("terpilih");
        setCreatedFormResult(null);
      } else if (targetPage === "google-form-personal") {
        setPreferredDriveVariant("sendiri");
        setCreatedFormResult(null);
      }
      setActivePage(targetPage);
    },
    [showSelectedFolderMenu]
  );

  const authDiagnosticAlerts = (
    <>
      {unauthorizedDomainInfo && (
        <div className="mb-6 rounded-xl border border-red-200 bg-red-50/80 p-4 sm:p-5 text-sm text-red-950">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-sm font-bold text-red-900 sm:text-base">
                  Domain Belum Diizinkan di Firebase Authentication
                </h3>
                <button
                  type="button"
                  onClick={() => setUnauthorizedDomainInfo(null)}
                  className="rounded-md border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-800 hover:bg-red-100"
                >
                  Tutup
                </button>
              </div>
              <p className="text-xs leading-relaxed text-red-900 sm:text-sm">
                Login Google diblokir karena domain aplikasi di bawah ini belum
                terdaftar pada <strong>Authorized domains</strong> di Firebase
                Console:
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <code className="rounded-md border border-red-200 bg-white px-3 py-1.5 font-mono text-xs font-semibold text-red-900">
                  {unauthorizedDomainInfo.hostname}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard
                      .writeText(unauthorizedDomainInfo.hostname)
                      .then(() => {
                        setCopiedDomain(true);
                        notify("success", "Domain Disalin");
                        setTimeout(() => setCopiedDomain(false), 2000);
                      });
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-900 hover:bg-red-100"
                >
                  {copiedDomain ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedDomain ? "Tersalin" : "Salin Domain"}</span>
                </button>
                <a
                  href={`https://console.firebase.google.com/project/${encodeURIComponent(
                    unauthorizedDomainInfo.projectId
                  )}/authentication/settings`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                >
                  <span>Buka Pengaturan Firebase Auth</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
              <p className="text-xs text-red-800">
                Langkah cepat: buka link di atas → pilih tab{" "}
                <strong>Authorized domains</strong> → klik{" "}
                <strong>Add domain</strong> → tempel domain di atas → Simpan,
                lalu klik Login dengan Google lagi.
              </p>
            </div>
          </div>
        </div>
      )}

      {oauthConsentBlockedInfo && (
        <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50/80 p-4 sm:p-5 text-sm text-amber-950">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-sm font-bold text-amber-950 sm:text-base">
                  Akun Google Lain Diblokir oleh Layar Persetujuan OAuth (Status
                  Testing)
                </h3>
                <button
                  type="button"
                  onClick={() => setOauthConsentBlockedInfo(null)}
                  className="rounded-md border border-amber-200 bg-white px-2.5 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100"
                >
                  Tutup
                </button>
              </div>
              <p className="text-xs leading-relaxed text-amber-900 sm:text-sm">
                Pesan{" "}
                <em>&ldquo;belum menyelesaikan proses verifikasi Google&rdquo;</em>{" "}
                muncul karena status <strong>OAuth consent screen</strong> di
                Google Cloud masih <strong>Testing</strong>. Agar akun teman
                guru lain bisa login melalui link undangan:
              </p>
              <ol className="list-decimal space-y-1 pl-4 text-xs text-amber-900">
                <li>
                  Buka{" "}
                  <a
                    href={`https://console.cloud.google.com/apis/credentials/consent?project=${encodeURIComponent(
                      oauthConsentBlockedInfo.projectId
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-0.5 font-semibold underline hover:text-amber-950"
                  >
                    <span>Google Cloud OAuth Consent Screen</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </li>
                <li>
                  Klik tombol <strong>PUBLISH APP</strong> (ubah ke{" "}
                  <em>In production</em>) agar semua email guru bisa login
                  standar tanpa blokir Google.
                </li>
                <li>
                  Jika ingin tetap memakai mode <em>Testing</em> (atau agar guru
                  lain bisa langsung ekspor ke Drive/Forms sebelum verifikasi),
                  tambahkan email teman guru pada bagian{" "}
                  <strong>Test users</strong>.
                </li>
              </ol>
            </div>
          </div>
        </div>
      )}
    </>
  );

  if (!hydrated || !authResolved) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex items-center gap-3 text-sm font-medium text-slate-600">
          <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
          <span>Memuat portal AI Question Generator...</span>
        </div>
      </div>
    );
  }

  // Portal Login Gate when user is not signed in yet
  if (!googleUser) {
    return (
      <div className="flex min-h-screen flex-col justify-center bg-slate-50 p-4 sm:p-6">
        <div className="mx-auto w-full max-w-lg">
          {authDiagnosticAlerts}

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="bg-[#0B192C] px-6 py-6 text-white sm:px-8 sm:py-7">
              <div className="flex items-center gap-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white">
                  <GraduationCap className="h-6 w-6" />
                </div>
                <div>
                  <h1 className="font-display text-lg font-bold tracking-tight sm:text-xl">
                    AI Question Generator
                  </h1>
                  <p className="text-xs text-slate-300 sm:text-sm">
                    Portal Login &amp; Pembuat Google Form Otomatis
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-5 p-6 sm:p-8">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 sm:text-lg">
                  Masuk ke Ruang Kerja Aplikasi
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                  Silakan login dengan akun Google yang terdaftar untuk
                  mengakses pembuatan soal AI, impor dokumen, bank soal, dan
                  ekspor Google Form.
                </p>
              </div>

              {shareAccess.matchedUrlCode && (
                <div className="flex items-start gap-3 rounded-lg border border-blue-200 bg-blue-50/70 p-3.5 text-xs text-blue-950 sm:text-sm">
                  <Mail className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                  <div>
                    Anda membuka tautan undangan khusus{" "}
                    <span className="font-mono font-semibold">
                      ({shareAccess.matchedUrlCode})
                    </span>
                    . Masuk menggunakan email Google yang didaftarkan oleh Admin
                    untuk memverifikasi paket akses Anda.
                  </div>
                </div>
              )}

              <div className="pt-1">
                <GoogleSignInButton
                  user={null}
                  hasAccessToken={false}
                  isSigningIn={isSigningIn}
                  onLogin={(force) => void handleLoginGoogle(force)}
                  onLogout={() => void handleLogoutGoogle()}
                />
              </div>

              <div className="border-t border-slate-100 pt-4 text-xs text-slate-500">
                Akses aplikasi mengikuti status aktif dan masa paket (3, 7, 14,
                atau 30 hari) yang ditentukan Admin.
              </div>
            </div>
          </div>
        </div>

        <ToastContainer
          toasts={toasts}
          onDismiss={(id) =>
            setToasts((prev) => prev.filter((toast) => toast.id !== id))
          }
        />
      </div>
    );
  }

  // Checking share invite / package status after sign-in
  if (shareAccess.checking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-6 py-4 text-sm font-medium text-slate-700">
          <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
          <span>Memverifikasi akses portal &amp; masa aktif paket Anda...</span>
        </div>
      </div>
    );
  }

  // Access Denied / Stopped / Expired Portal Gate (hides Sidebar & workspace completely)
  if (!shareAccess.hasAccess) {
    const blockReason = shareAccess.blockReason;
    const blockedInvite = shareAccess.invite;
    const blockTitle =
      blockReason === "revoked"
        ? "Akses Aplikasi Dinonaktifkan"
        : blockReason === "expired"
          ? "Masa Aktif Paket Anda Berakhir"
          : "Akun Belum Terdaftar di Portal";
    const blockDescription =
      blockReason === "revoked"
        ? `Akses akun ${googleUser.email} saat ini dihentikan / dinonaktifkan oleh Admin.`
        : blockReason === "expired"
          ? `Masa aktif ${getInvitePackageLabel(
              blockedInvite?.durationDays || 0
            )} untuk akun ${googleUser.email} telah berakhir${
              blockedInvite?.expiresAt
                ? ` pada ${formatInviteExpiryDate(blockedInvite.expiresAt)}`
                : ""
            }.`
          : `Portal aplikasi ini hanya dapat diakses oleh Admin dan akun email guru yang sudah didaftarkan. Email ${googleUser.email} belum terdaftar pada daftar undangan aktif.`;

    return (
      <div className="flex min-h-screen flex-col justify-center bg-slate-50 p-4 sm:p-6">
        <div className="mx-auto w-full max-w-xl">
          {authDiagnosticAlerts}

          <div className="rounded-xl border border-amber-200 bg-white p-6 shadow-sm sm:p-8">
            <div className="flex items-start gap-4">
              <div
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ${
                  blockReason === "expired"
                    ? "bg-red-50 text-red-600"
                    : "bg-amber-50 text-amber-700"
                }`}
              >
                {blockReason === "expired" ? (
                  <Clock className="h-6 w-6" />
                ) : (
                  <Lock className="h-6 w-6" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-lg font-bold text-slate-900">
                  {blockTitle}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  {blockDescription}
                </p>
                <p className="mt-2 text-xs text-slate-500">
                  Silakan hubungi Admin ({ADMIN_EMAIL}) untuk mengaktifkan atau
                  memperpanjang paket akses Anda, atau keluar untuk masuk dengan
                  akun Google lain.
                </p>

                <div className="mt-5 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void refreshShareAccess()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Periksa Ulang Akses</span>
                  </button>
                  <GoogleSignInButton
                    user={googleUser}
                    hasAccessToken={hasAccessToken}
                    isSigningIn={isSigningIn}
                    compact
                    onLogin={(force) => void handleLoginGoogle(force)}
                    onLogout={() => void handleLogoutGoogle()}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        <ToastContainer
          toasts={toasts}
          onDismiss={(id) =>
            setToasts((prev) => prev.filter((toast) => toast.id !== id))
          }
        />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <Sidebar
        activePage={activePage}
        onNavigate={navigateTo}
        bankCount={appState.bankQuestions.length}
        draftCount={appState.workingQuestions.length}
        formHistoryCount={appState.formHistory.length}
        showSelectedFolderMenu={showSelectedFolderMenu}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          activePage={activePage}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onQuickCreate={() => setActivePage("generate")}
          googleUser={googleUser}
          hasAccessToken={hasAccessToken}
          isSigningIn={isSigningIn}
          onLoginGoogle={(force) => void handleLoginGoogle(force)}
          onLogoutGoogle={() => void handleLogoutGoogle()}
        />

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6 lg:p-8">
          {authDiagnosticAlerts}

          {!shareAccess.isAdmin &&
            shareAccess.invite &&
            shareAccess.invite.durationDays > 0 && (
              <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-xs text-blue-950">
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 shrink-0 text-blue-600" />
                  <span>
                    <strong>
                      {getInvitePackageLabel(shareAccess.invite.durationDays)}
                    </strong>{" "}
                    · Berlaku hingga{" "}
                    <strong>
                      {formatInviteExpiryDate(shareAccess.invite.expiresAt)}
                    </strong>
                  </span>
                </div>
                <span className="font-semibold text-blue-800">
                  {formatInviteRemaining(shareAccess.invite)}
                </span>
              </div>
            )}

          {activePage === "dashboard" && (
            <DashboardView
              stats={appState.stats}
              bankQuestions={appState.bankQuestions}
              workingQuestions={appState.workingQuestions}
              formHistory={appState.formHistory}
              activities={appState.activities}
              googleUser={googleUser}
              hasAccessToken={hasAccessToken}
              isSigningIn={isSigningIn}
              onLoginGoogle={(force) => void handleLoginGoogle(force)}
              onLogoutGoogle={() => void handleLogoutGoogle()}
              onNavigate={navigateTo}
            />
          )}

          {activePage === "generate" && (
            <GenerateView
              formValues={generateForm}
              onChangeForm={setGenerateForm}
              generatedPreview={generatedPreview}
              isGenerating={isGenerating}
              errorMsg={generateError}
              onSubmitGenerate={handleGenerateQuestions}
              onSaveToBank={handleSaveToBank}
              onOpenInEditor={handleOpenInEditor}
            />
          )}

          {activePage === "import" && (
            <ImportView
              importedQuestions={appState.importedQuestions}
              importSummary={appState.importSummary}
              isImporting={isImporting}
              errorMsg={importError}
              onUploadFile={handleImportDocument}
              onUpdateImportedQuestion={handleUpdateImportedQuestion}
              onRemoveImportedQuestion={handleRemoveImportedQuestion}
              onClearImported={handleClearImported}
              onSaveToBank={handleSaveToBank}
              onOpenInEditor={handleOpenInEditor}
            />
          )}

          {activePage === "bank" && (
            <BankView
              bankQuestions={appState.bankQuestions}
              onUpdateBankQuestion={handleUpdateBankQuestion}
              onDeleteBankQuestions={handleDeleteBankQuestions}
              onImportBankJson={handleImportBankJson}
              onCreateExamPacket={handleOpenInEditor}
              onNavigateGenerate={() => navigateTo("generate")}
              onNotify={notify}
            />
          )}

          {activePage === "preview" && (
            <PreviewEditorView
              questions={appState.workingQuestions}
              examMeta={examMeta}
              onChangeExamMeta={setExamMeta}
              onChangeQuestions={(next) => {
                setAppState((prev) => ({ ...prev, workingQuestions: next }));
                setGoogleFormSelectedIds((prevIds) => {
                  const existingSet = new Set(prevIds);
                  const nextIds = next.map((q) => q.id);
                  const added = nextIds.filter((id) => !existingSet.has(id));
                  return [
                    ...prevIds.filter((id) => nextIds.includes(id)),
                    ...added,
                  ];
                });
              }}
              onSaveAllToBank={handleSaveToBank}
              onGoToGoogleForm={() => {
                setCreatedFormResult(null);
                setGoogleFormConfig((prev) => {
                  const nextGrade = examMeta.grade || prev.grade;
                  return {
                    ...prev,
                    subject: examMeta.subject || prev.subject,
                    grade: nextGrade,
                    educationLevel:
                      prev.educationLevel ||
                      detectEducationLevel(nextGrade, examMeta.schoolName),
                    teacherName: examMeta.teacherName || prev.teacherName,
                    instructions: examMeta.instructions || prev.instructions,
                  };
                });
                if (googleFormSelectedIds.length === 0) {
                  setGoogleFormSelectedIds(
                    appState.workingQuestions.map((q) => q.id)
                  );
                }
                navigateTo(
                  !showSelectedFolderMenu || preferredDriveVariant === "sendiri"
                    ? "google-form-personal"
                    : "google-form"
                );
              }}
              onRecordExport={(format, count) =>
                setAppState((prev) => ({
                  ...prev,
                  activities: appendActivity(prev, {
                    action: "export",
                    title: `Ekspor Lembar Ujian (${format})`,
                    detail: `${examMeta.subject || "-"} · ${examMeta.grade || "-"}`,
                    count,
                  }),
                }))
              }
              onRecordAnalyze={() =>
                setAppState((prev) => ({
                  ...prev,
                  activities: appendActivity(prev, {
                    action: "analyze",
                    title: "Analisis & Perbaikan Soal AI",
                    detail: `${examMeta.subject || "Lembar Kerja"}`,
                    count: 1,
                  }),
                }))
              }
              onNotify={notify}
            />
          )}

          {(activePage === "google-form" ||
            activePage === "google-form-personal") && (
            <GoogleFormView
              driveVariant={activeDriveVariant}
              driveBrowseMode={activeDriveState.browseMode}
              showSelectedFolderMenu={showSelectedFolderMenu}
              onSwitchDriveVariant={(variant) =>
                navigateTo(
                  variant === "sendiri" || !showSelectedFolderMenu
                    ? "google-form-personal"
                    : "google-form"
                )
              }
              googleUser={googleUser}
              hasAccessToken={hasAccessToken}
              isSigningIn={isSigningIn}
              onLoginGoogle={handleLoginGoogle}
              onLogoutGoogle={handleLogoutGoogle}
              workingQuestions={appState.workingQuestions}
              onChangeWorkingQuestions={(next) =>
                setAppState((prev) => ({
                  ...prev,
                  workingQuestions: next,
                }))
              }
              bankQuestions={appState.bankQuestions}
              formConfig={{
                ...googleFormConfig,
                targetFolderId: activeDriveState.targetFolderId,
                targetFolderName: activeDriveState.targetFolderName,
              }}
              onChangeFormConfig={(next) => {
                setGoogleFormConfig(next);
                if (
                  next.targetFolderId !== activeDriveState.targetFolderId ||
                  next.targetFolderName !== activeDriveState.targetFolderName
                ) {
                  setDriveStates((prev) => ({
                    ...prev,
                    [activeDriveVariant]: {
                      ...prev[activeDriveVariant],
                      targetFolderId:
                        next.targetFolderId ??
                        prev[activeDriveVariant].targetFolderId,
                      targetFolderName:
                        next.targetFolderName ??
                        prev[activeDriveVariant].targetFolderName,
                    },
                  }));
                }
              }}
              selectedIds={googleFormSelectedIds}
              onChangeSelectedIds={setGoogleFormSelectedIds}
              isCreating={isCreatingForm}
              createError={createFormError}
              tokenExpiredError={tokenExpiredError}
              createdResult={createdFormResult}
              onSubmitCreateForm={handleSubmitCreateForm}
              onResetResult={() => setCreatedFormResult(null)}
              driveFolders={activeDriveState.folders}
              isLoadingFolders={isLoadingFolders}
              isCreatingFolder={isCreatingFolder}
              driveFolderError={activeDriveState.error}
              driveBreadcrumbs={activeDriveState.breadcrumbs}
              driveSearchQuery={activeDriveState.searchQuery}
              onBrowseDriveFolders={handleBrowseDriveFolders}
              onRefreshDriveFolders={handleRefreshDriveFolders}
              onCreateDriveFolder={handleCreateDriveFolder}
              onOpenDriveFolderByLink={handleOpenDriveFolderByLink}
              onLoadFromBank={() => {
                const cloned = appState.bankQuestions.map((q) => ({ ...q }));
                setAppState((prev) => ({
                  ...prev,
                  workingQuestions: cloned,
                }));
                setGoogleFormSelectedIds(cloned.map((q) => q.id));
                notify(
                  "info",
                  "Bank Soal Dimuat",
                  `${cloned.length} soal dari Bank Soal siap dipilih.`
                );
              }}
              onGoToEditor={() => navigateTo("preview")}
              onGoToGenerate={() => navigateTo("generate")}
              onNotify={notify}
            />
          )}

          {activePage === "history" && (
            <FormHistoryView
              history={appState.formHistory}
              onDeleteHistoryItem={(id) => {
                setAppState((prev) => ({
                  ...prev,
                  formHistory: prev.formHistory.filter((h) => h.id !== id),
                }));
                notify("info", "Catatan Riwayat Dihapus");
              }}
              onCreateNewForm={() => {
                setCreatedFormResult(null);
                navigateTo(
                  !showSelectedFolderMenu || preferredDriveVariant === "sendiri"
                    ? "google-form-personal"
                    : "google-form"
                );
              }}
              onNotify={notify}
            />
          )}

          {activePage === "share" && (
            <ErrorBoundary fallbackTitle="Kendala pada Menu Berbagi Aplikasi">
              <ShareView
                googleUser={googleUser}
                hasAccessToken={hasAccessToken}
                isSigningIn={isSigningIn}
                onLoginGoogle={(force) => void handleLoginGoogle(force)}
                onLogoutGoogle={() => void handleLogoutGoogle()}
                shareAccess={shareAccess}
                onRefreshAccess={refreshShareAccess}
                onNotify={notify}
              />
            </ErrorBoundary>
          )}

          {activePage === "settings" && (
            <SettingsView
              settings={appState.settings}
              bankQuestions={appState.bankQuestions}
              onSaveSettings={handleSaveSettings}
              onResetAllData={handleResetAllData}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) =>
          setToasts((prev) => prev.filter((toast) => toast.id !== id))
        }
      />
    </div>
  );
}
