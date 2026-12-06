import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronRight,
  Copy,
  Edit3,
  ExternalLink,
  FileCheck2,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Info,
  Loader2,
  PlusCircle,
  RefreshCw,
  Search,
  Send,
  Shuffle,
  Square,
  X,
} from "lucide-react";
import {
  DEFAULT_DRIVE_FOLDER_ID,
  DEFAULT_DRIVE_FOLDER_NAME,
} from "../lib/driveUtils";
import {
  detectEducationLevel,
  EDUCATION_LEVEL_OPTIONS,
  getOptionCountForLevel,
  getOptionRangeForLevel,
  OPTION_LETTERS,
  stripLeadingOptionLabel,
  stripLeadingQuestionNumber,
  type EducationLevel,
} from "../lib/educationLevel";
import type {
  CreateGoogleFormResponse,
  DriveBreadcrumb,
  DriveBrowseMode,
  DriveFolder,
  EmailCollectionMode,
  GoogleFormConfig,
  GoogleUserProfile,
  QuestionItem,
  ShareDriveMode,
} from "../types/question";
import { GoogleSignInButton } from "./GoogleSignInButton";

interface GoogleFormViewProps {
  driveVariant: ShareDriveMode;
  driveBrowseMode: DriveBrowseMode;
  showSelectedFolderMenu?: boolean;
  onSwitchDriveVariant?: (variant: ShareDriveMode) => void;
  googleUser: GoogleUserProfile | null;
  hasAccessToken: boolean;
  isSigningIn: boolean;
  onLoginGoogle: (
    forceConsent?: boolean,
    compatibleDriveOnly?: boolean
  ) => Promise<void>;
  onLogoutGoogle: () => Promise<void>;
  workingQuestions: QuestionItem[];
  onChangeWorkingQuestions: (next: QuestionItem[]) => void;
  bankQuestions: QuestionItem[];
  formConfig: GoogleFormConfig;
  onChangeFormConfig: (next: GoogleFormConfig) => void;
  selectedIds: string[];
  onChangeSelectedIds: (ids: string[]) => void;
  isCreating: boolean;
  createError: string | null;
  tokenExpiredError: boolean;
  createdResult: CreateGoogleFormResponse | null;
  onSubmitCreateForm: (selectedQuestions: QuestionItem[]) => Promise<void>;
  onResetResult: () => void;
  driveFolders: DriveFolder[];
  isLoadingFolders: boolean;
  isCreatingFolder: boolean;
  driveFolderError: {
    message: string;
    needsReauth: boolean;
    code?: string;
    source?: "list" | "create";
  } | null;
  driveBreadcrumbs: DriveBreadcrumb[];
  driveSearchQuery: string;
  onBrowseDriveFolders: (options: {
    parentId?: string;
    mode?: DriveBrowseMode;
    search?: string;
    breadcrumbs?: DriveBreadcrumb[];
  }) => Promise<void>;
  onRefreshDriveFolders: () => Promise<void>;
  onCreateDriveFolder: (
    folderName: string,
    parentFolderId?: string
  ) => Promise<boolean>;
  onOpenDriveFolderByLink: (urlOrId: string) => Promise<boolean>;
  onLoadFromBank: () => void;
  onGoToEditor: () => void;
  onGoToGenerate: () => void;
  onNotify: (
    type: "success" | "error" | "info",
    title: string,
    message?: string
  ) => void;
}

export function GoogleFormView({
  driveVariant,
  driveBrowseMode,
  showSelectedFolderMenu = true,
  onSwitchDriveVariant,
  googleUser,
  hasAccessToken,
  isSigningIn,
  onLoginGoogle,
  onLogoutGoogle,
  workingQuestions,
  onChangeWorkingQuestions,
  bankQuestions,
  formConfig,
  onChangeFormConfig,
  selectedIds,
  onChangeSelectedIds,
  isCreating,
  createError,
  tokenExpiredError,
  createdResult,
  onSubmitCreateForm,
  onResetResult,
  driveFolders,
  isLoadingFolders,
  isCreatingFolder,
  driveFolderError,
  driveBreadcrumbs,
  driveSearchQuery,
  onBrowseDriveFolders,
  onRefreshDriveFolders,
  onCreateDriveFolder,
  onOpenDriveFolderByLink,
  onLoadFromBank,
  onGoToEditor,
  onGoToGenerate,
  onNotify,
}: GoogleFormViewProps) {
  const [validationError, setValidationError] = useState<string | null>(null);
  const [newFolderName, setNewFolderName] = useState("");
  const [folderError, setFolderError] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState(driveSearchQuery);
  const [driveLinkInput, setDriveLinkInput] = useState("");
  const [targetTotalPointsInput, setTargetTotalPointsInput] = useState("100");
  const [uniformPointInput, setUniformPointInput] = useState("10");

  useEffect(() => {
    setSearchInput(driveSearchQuery);
  }, [driveSearchQuery]);

  const selectedQuestions = useMemo(() => {
    const idSet = new Set(selectedIds);
    return workingQuestions.filter((q) => idSet.has(q.id));
  }, [workingQuestions, selectedIds]);

  const activeLevel: EducationLevel =
    formConfig.educationLevel || detectEducationLevel(formConfig.grade);
  const targetOptionCount = getOptionCountForLevel(activeLevel);
  const optionRange = getOptionRangeForLevel(activeLevel);
  const autoNumberQuestions = formConfig.autoNumberQuestions !== false;
  const autoLabelOptions = formConfig.autoLabelOptions !== false;
  const shuffleQuestionsOnCreate =
    formConfig.shuffleQuestionsOnCreate !== false;
  const includeIdentitySection = formConfig.includeIdentitySection !== false;

  const optionMismatchCount = useMemo(
    () =>
      selectedQuestions.filter(
        (q) =>
          (q.type === "Pilihan Ganda" || q.type === "Pilihan Ganda Kompleks") &&
          q.options.filter((o) => o.trim()).length !== targetOptionCount
      ).length,
    [selectedQuestions, targetOptionCount]
  );

  const totalSelectedPoints = useMemo(
    () =>
      selectedQuestions.reduce(
        (sum, q) => sum + Math.max(0, Math.round(Number(q.weight) || 0)),
        0
      ),
    [selectedQuestions]
  );

  const allSelected =
    workingQuestions.length > 0 &&
    workingQuestions.every((q) => selectedIds.includes(q.id));

  const toggleSelect = (id: string) => {
    if (selectedIds.includes(id)) {
      onChangeSelectedIds(selectedIds.filter((x) => x !== id));
    } else {
      onChangeSelectedIds([...selectedIds, id]);
    }
  };

  const toggleSelectAll = () => {
    if (allSelected) {
      onChangeSelectedIds([]);
    } else {
      onChangeSelectedIds(workingQuestions.map((q) => q.id));
    }
  };

  const handleUpdateQuestionWeight = (id: string, rawValue: string) => {
    const parsed = Math.max(0, Math.min(1000, Math.round(Number(rawValue) || 0)));
    const now = new Date().toISOString();
    onChangeWorkingQuestions(
      workingQuestions.map((q) =>
        q.id === id ? { ...q, weight: parsed, updatedAt: now } : q
      )
    );
  };

  const handleApplyTargetTotalPoints = () => {
    if (selectedQuestions.length === 0) {
      onNotify(
        "info",
        "Belum Ada Soal Dipilih",
        "Centang minimal 1 soal terlebih dahulu untuk membagi poin."
      );
      return;
    }
    const targetTotal = Math.max(
      1,
      Math.min(10000, Math.round(Number(targetTotalPointsInput) || 100))
    );
    const count = selectedQuestions.length;
    const basePoint = Math.floor(targetTotal / count);
    const remainder = targetTotal % count;
    const weightMap = new Map<string, number>();
    selectedQuestions.forEach((q, idx) => {
      weightMap.set(q.id, basePoint + (idx < remainder ? 1 : 0));
    });
    const now = new Date().toISOString();
    onChangeWorkingQuestions(
      workingQuestions.map((q) =>
        weightMap.has(q.id)
          ? { ...q, weight: weightMap.get(q.id)!, updatedAt: now }
          : q
      )
    );
    onNotify(
      "success",
      "Poin Soal Diperbarui",
      `Total ${targetTotal} poin telah dibagi rata ke ${count} soal terpilih.`
    );
  };

  const handleApplyUniformPoints = () => {
    if (selectedQuestions.length === 0) {
      onNotify(
        "info",
        "Belum Ada Soal Dipilih",
        "Centang minimal 1 soal terlebih dahulu untuk menerapkan poin."
      );
      return;
    }
    const perQuestion = Math.max(
      0,
      Math.min(1000, Math.round(Number(uniformPointInput) || 0))
    );
    const selectedSet = new Set(selectedQuestions.map((q) => q.id));
    const now = new Date().toISOString();
    onChangeWorkingQuestions(
      workingQuestions.map((q) =>
        selectedSet.has(q.id)
          ? { ...q, weight: perQuestion, updatedAt: now }
          : q
      )
    );
    onNotify(
      "success",
      "Poin Disamakan",
      `${selectedQuestions.length} soal terpilih kini bernilai ${perQuestion} poin per soal.`
    );
  };

  const handleShuffleWorkingQuestions = () => {
    if (workingQuestions.length < 2) return;
    const shuffled = [...workingQuestions];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const temp = shuffled[i];
      shuffled[i] = shuffled[j];
      shuffled[j] = temp;
    }
    onChangeWorkingQuestions(shuffled);
    onNotify(
      "info",
      "Urutan Soal Diacak",
      "Daftar urutan soal di lembar kerja telah diacak."
    );
  };

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotify("success", `${label} Disalin`, "Tautan siap dibagikan.");
    } catch {
      onNotify("error", "Gagal Menyalin", "Salin tautan secara manual.");
    }
  };

  const handleCreateClick = async () => {
    setValidationError(null);

    if (!formConfig.title.trim()) {
      setValidationError("Judul Google Form wajib diisi.");
      return;
    }
    if (selectedQuestions.length === 0) {
      setValidationError(
        "Pilih minimal 1 butir soal untuk dimasukkan ke Google Form."
      );
      return;
    }

    for (let i = 0; i < selectedQuestions.length; i++) {
      const q = selectedQuestions[i];
      if (!q.stem.trim()) {
        setValidationError(`Soal terpilih ke-${i + 1} belum memiliki pertanyaan.`);
        return;
      }
      if (
        (q.type === "Pilihan Ganda" ||
          q.type === "Pilihan Ganda Kompleks" ||
          q.type === "Benar/Salah") &&
        q.options.filter((o) => o.trim()).length < 2
      ) {
        setValidationError(
          `Soal terpilih ke-${i + 1} (${q.type}) minimal membutuhkan 2 opsi jawaban.`
        );
        return;
      }
    }

    if (!googleUser || !hasAccessToken) {
      setValidationError(
        "Silakan Login dengan Google dan setujui izin Google Forms & Drive terlebih dahulu."
      );
      return;
    }

    await onSubmitCreateForm(selectedQuestions);
  };

  // RESULT VIEW (Section I)
  if (createdResult) {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <section className="rounded-xl border border-emerald-200 bg-white p-6">
          <div className="flex flex-col gap-4 border-b border-slate-100 pb-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <div>
                <p className="text-xs font-semibold text-emerald-700">
                  Berhasil Dibuat di Akun Google Anda
                </p>
                <h2 className="mt-0.5 font-display text-xl font-bold text-slate-900">
                  {createdResult.title}
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="tabular-nums">
                    {createdResult.questionCount} butir soal
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    Total {createdResult.totalPoints} poin
                  </span>
                  {createdResult.driveFolderName && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <FolderOpen className="h-3.5 w-3.5 text-blue-600" />
                        {createdResult.driveFolderName}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onResetResult}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B192C] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <PlusCircle className="h-4 w-4" />
              <span>Buat Form Baru</span>
            </button>
          </div>

          {/* Real Links from Google Forms API */}
          <div className="mt-5 space-y-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-xs font-bold text-slate-900">
                    Link untuk Murid Mengerjakan (Responder URL)
                  </p>
                  <p className="mt-0.5 break-all font-mono text-xs text-blue-700">
                    {createdResult.responderUrl}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopy(createdResult.responderUrl, "Link Murid")
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>Salin Link</span>
                  </button>
                  <a
                    href={createdResult.responderUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Buka Form</span>
                  </a>
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-xs font-bold text-slate-900">
                    Link Edit Google Form (Untuk Guru)
                  </p>
                  <p className="mt-0.5 break-all font-mono text-xs text-slate-600">
                    {createdResult.editUrl}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopy(createdResult.editUrl, "Link Edit Form")
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>Salin Link</span>
                  </button>
                  <a
                    href={createdResult.editUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Buka Editor</span>
                  </a>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-slate-500">
              <span>
                Form ID:{" "}
                <span className="font-mono text-slate-800">
                  {createdResult.formId}
                </span>
              </span>
              {createdResult.driveFolderUrl && (
                <a
                  href={createdResult.driveFolderUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-semibold text-blue-600 hover:text-blue-700"
                >
                  <FolderOpen className="h-4 w-4" />
                  <span>
                    Buka Folder Drive ({createdResult.driveFolderName})
                  </span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          </div>

          {/* Applied Notes */}
          {createdResult.appliedNotes.length > 0 && (
            <div className="mt-5 rounded-lg border border-blue-200 bg-blue-50/70 p-4">
              <p className="flex items-center gap-1.5 text-xs font-bold text-blue-950">
                <FileCheck2 className="h-4 w-4 text-blue-600" />
                <span>Diterapkan Otomatis melalui Google Forms &amp; Drive API</span>
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-slate-700">
                {createdResult.appliedNotes.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Honest Manual Settings Disclosure */}
          {createdResult.manualSettingsNotes.length > 0 && (
            <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <p className="flex items-center gap-1.5 text-xs font-bold text-amber-950">
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                  <span>Langkah 1-Klik di Setelan Google Form</span>
                </p>
                <a
                  href={createdResult.editUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800 whitespace-nowrap"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Buka Setelan Google Form</span>
                </a>
              </div>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-amber-900">
                {createdResult.manualSettingsNotes.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Step 1: Google Account Connection Card */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Koneksi Akun Google (OAuth 2.0)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {googleUser && hasAccessToken
                ? "Akun terhubung dengan izin Google Forms dan Google Drive."
                : googleUser
                  ? "Akun Google terdeteksi. Aktifkan sesi akses untuk membuat Google Form."
                  : "Masuk dengan akun Google Anda agar aplikasi dapat membuat dan menyimpan Google Form langsung ke Google Drive Anda."}
            </p>
          </div>
          <GoogleSignInButton
            user={googleUser}
            hasAccessToken={hasAccessToken}
            isSigningIn={isSigningIn}
            onLogin={() => void onLoginGoogle(true)}
            onLogout={() => void onLogoutGoogle()}
          />
        </div>
      </section>

      {/* Step 2: Google Drive Folder Explorer */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-base font-bold text-slate-900">
                {driveVariant === "sendiri"
                  ? "Folder Google Drive Sendiri / Link Manual"
                  : "Folder Google Drive Terpilih"}
              </h2>
              <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                {driveVariant === "sendiri"
                  ? "Drive Pribadi & Manual"
                  : "Folder Shared Admin"}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              {driveVariant === "sendiri"
                ? "Pilih folder di Drive Saya, Dibagikan ke Saya, atau tempel tautan folder Google Drive Anda secara manual."
                : "Google Form disimpan ke folder Google Drive terpilih atau ke subfolder baru yang Anda buat di dalamnya."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onSwitchDriveVariant &&
              (driveVariant === "terpilih" || showSelectedFolderMenu) && (
              <button
                type="button"
                onClick={() =>
                  onSwitchDriveVariant(
                    driveVariant === "sendiri" ? "terpilih" : "sendiri"
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100 whitespace-nowrap"
              >
                {driveVariant === "sendiri" ? (
                  <>
                    <FolderOpen className="h-3.5 w-3.5" />
                    <span>Gunakan Folder Terpilih</span>
                  </>
                ) : (
                  <>
                    <HardDrive className="h-3.5 w-3.5" />
                    <span>Pakai Drive Sendiri / Manual</span>
                  </>
                )}
              </button>
            )}
            {googleUser && hasAccessToken && (
              <button
                type="button"
                onClick={() => void onRefreshDriveFolders()}
                disabled={isLoadingFolders}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isLoadingFolders ? "animate-spin" : ""}`}
                />
                <span>Muat Ulang Folder</span>
              </button>
            )}
          </div>
        </div>

        {(!googleUser || !hasAccessToken) && (
          <div className="mt-4 flex flex-col gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 sm:flex-row sm:items-center sm:justify-between">
            <span>
              {googleUser
                ? "Sesi akses Google Drive perlu diaktifkan agar Anda bisa menjelajahi atau membuat folder baru."
                : "Hubungkan akun Google Anda terlebih dahulu untuk menjelajahi atau membuat folder Google Drive."}
            </span>
            <button
              type="button"
              onClick={() => void onLoginGoogle(true)}
              disabled={isSigningIn}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800 disabled:opacity-60 whitespace-nowrap"
            >
              {isSigningIn ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              <span>
                {googleUser ? "Aktifkan Izin Google Drive" : "Login dengan Google"}
              </span>
            </button>
          </div>
        )}

        {driveFolderError && (
          <div
            role="alert"
            className="mt-4 flex flex-col gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs text-red-900 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span className="leading-relaxed">{driveFolderError.message}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {driveFolderError.code === "DRIVE_API_DISABLED" && (
                <a
                  href="https://console.cloud.google.com/apis/library/drive.googleapis.com?project=gen-lang-client-0335421500"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800 whitespace-nowrap"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Aktifkan Drive API di Google Cloud</span>
                </a>
              )}
              {(driveFolderError.code === "FOLDER_NOT_FOUND" ||
                driveFolderError.code === "FOLDER_PERMISSION_DENIED") && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      if (driveVariant === "sendiri") {
                        void onBrowseDriveFolders({
                          parentId: "root",
                          mode: "my-drive",
                          search: "",
                          breadcrumbs: [{ id: "root", name: "Drive Saya" }],
                        });
                      } else {
                        void onOpenDriveFolderByLink(DEFAULT_DRIVE_FOLDER_ID);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-800 hover:bg-red-100 whitespace-nowrap"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    <span>
                      {driveVariant === "sendiri"
                        ? "Kembali ke Drive Saya"
                        : "Kembali ke Folder Utama"}
                    </span>
                  </button>
                  {driveVariant === "terpilih" && onSwitchDriveVariant && (
                    <button
                      type="button"
                      onClick={() => onSwitchDriveVariant("sendiri")}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800 whitespace-nowrap"
                    >
                      <HardDrive className="h-3.5 w-3.5" />
                      <span>Pakai Drive Sendiri</span>
                    </button>
                  )}
                </>
              )}
              {driveFolderError.needsReauth && (
                <button
                  type="button"
                  onClick={() => void onLoginGoogle(true, false)}
                  disabled={isSigningIn}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-60 whitespace-nowrap"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Perbarui Izin Google Drive</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Active Destination Summary */}
        <div className="mt-4 flex flex-col gap-2.5 rounded-lg border border-blue-200 bg-blue-50/60 p-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5 min-w-0">
            {driveVariant === "sendiri" ? (
              <HardDrive className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
            ) : (
              <FolderOpen className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
            )}
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-900">
                {driveVariant === "sendiri"
                  ? "Lokasi Penyimpanan Drive Sendiri"
                  : "Lokasi Penyimpanan & Pembuatan Folder Terpilih"}
              </p>
              <p className="mt-0.5 truncate text-sm font-bold text-slate-900">
                {formConfig.targetFolderName ||
                  (driveVariant === "sendiri"
                    ? "Drive Saya (My Drive)"
                    : DEFAULT_DRIVE_FOLDER_NAME)}
              </p>
              {formConfig.targetFolderId && (
                <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
                  ID Folder:{" "}
                  {formConfig.targetFolderId === "root"
                    ? "Drive Saya (root)"
                    : formConfig.targetFolderId}
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {formConfig.targetFolderId && (
              <a
                href={
                  formConfig.targetFolderId === "root"
                    ? "https://drive.google.com/drive/my-drive"
                    : `https://drive.google.com/drive/folders/${encodeURIComponent(formConfig.targetFolderId)}`
                }
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <ExternalLink className="h-3.5 w-3.5 text-blue-600" />
                <span>Buka di Drive</span>
              </a>
            )}
            {driveVariant === "terpilih" &&
              formConfig.targetFolderId !== DEFAULT_DRIVE_FOLDER_ID && (
                <button
                  type="button"
                  onClick={() => {
                    onChangeFormConfig({
                      ...formConfig,
                      targetFolderId: DEFAULT_DRIVE_FOLDER_ID,
                      targetFolderName: DEFAULT_DRIVE_FOLDER_NAME,
                    });
                    if (googleUser && hasAccessToken) {
                      void onOpenDriveFolderByLink(DEFAULT_DRIVE_FOLDER_ID);
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-blue-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-50 whitespace-nowrap"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  <span>Gunakan Folder Utama</span>
                </button>
              )}
            {driveVariant === "sendiri" &&
              formConfig.targetFolderId !== "root" && (
                <button
                  type="button"
                  onClick={() => {
                    onChangeFormConfig({
                      ...formConfig,
                      targetFolderId: "root",
                      targetFolderName: "Drive Saya (My Drive)",
                    });
                    if (googleUser && hasAccessToken) {
                      void onBrowseDriveFolders({
                        parentId: "root",
                        mode: "my-drive",
                        search: "",
                        breadcrumbs: [{ id: "root", name: "Drive Saya" }],
                      });
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-blue-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-50 whitespace-nowrap"
                >
                  <HardDrive className="h-3.5 w-3.5" />
                  <span>Reset ke Drive Saya</span>
                </button>
              )}
          </div>
        </div>

        {/* Manual Drive Folder Link / ID Input (Shown in Drive Sendiri mode) */}
        {driveVariant === "sendiri" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!driveLinkInput.trim()) return;
              void onOpenDriveFolderByLink(driveLinkInput.trim()).then((ok) => {
                if (ok) setDriveLinkInput("");
              });
            }}
            className="mt-3 flex flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3 sm:flex-row sm:items-center"
          >
            <div className="flex-1 min-w-0">
              <label
                htmlFor="drive-link-input"
                className="block text-[11px] font-semibold text-slate-700"
              >
                Tempel Link / ID Folder Google Drive Sendiri (Manual)
              </label>
              <input
                id="drive-link-input"
                type="text"
                value={driveLinkInput}
                disabled={!googleUser || !hasAccessToken || isLoadingFolders}
                onChange={(e) => setDriveLinkInput(e.target.value)}
                placeholder="https://drive.google.com/drive/folders/ID_FOLDER_ANDA"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none disabled:bg-slate-100"
              />
            </div>
            <button
              type="submit"
              disabled={
                !googleUser ||
                !hasAccessToken ||
                isLoadingFolders ||
                !driveLinkInput.trim()
              }
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#0B192C] px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 sm:mt-4 whitespace-nowrap"
            >
              <FolderOpen className="h-3.5 w-3.5 text-blue-400" />
              <span>Buka Folder Link</span>
            </button>
          </form>
        )}

        {/* Drive Folder Explorer */}
        {(() => {
          const isConnected = Boolean(googleUser && hasAccessToken);
          const defaultRootCrumb: DriveBreadcrumb =
            driveVariant === "sendiri"
              ? { id: "root", name: "Drive Saya" }
              : { id: DEFAULT_DRIVE_FOLDER_ID, name: DEFAULT_DRIVE_FOLDER_NAME };
          const activeCrumb =
            driveBreadcrumbs[driveBreadcrumbs.length - 1] ?? defaultRootCrumb;
          const canSelectCurrentFolder =
            !driveSearchQuery.trim() && activeCrumb.id !== "shared";
          const isCurrentSelected =
            formConfig.targetFolderId === activeCrumb.id;
          const createParentName =
            activeCrumb.id === "shared" ? "Drive Saya" : activeCrumb.name;

          const submitCreateFolder = () => {
            setFolderError(null);
            if (!newFolderName.trim()) {
              setFolderError("Masukkan nama folder terlebih dahulu.");
              return;
            }
            if (!isConnected) {
              setFolderError(
                "Aktifkan izin Google Drive terlebih dahulu untuk membuat folder."
              );
              return;
            }
            const parentForCreate =
              activeCrumb.id === "shared" ? "root" : activeCrumb.id;
            void onCreateDriveFolder(
              newFolderName.trim(),
              parentForCreate
            ).then((ok) => {
              if (ok) setNewFolderName("");
            });
          };

          return (
            <div className="mt-4 overflow-hidden rounded-lg border border-slate-200 bg-white">
              {/* Source Switcher Tabs (Drive Saya / Dibagikan ke Saya) for Drive Sendiri */}
              {driveVariant === "sendiri" && (
                <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-100/70 px-3 py-2">
                  <button
                    type="button"
                    disabled={!isConnected || isLoadingFolders}
                    onClick={() => {
                      setSearchInput("");
                      void onBrowseDriveFolders({
                        parentId: "root",
                        mode: "my-drive",
                        search: "",
                        breadcrumbs: [{ id: "root", name: "Drive Saya" }],
                      });
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                      driveBrowseMode === "my-drive"
                        ? "bg-white text-blue-700 shadow-sm"
                        : "text-slate-600 hover:bg-white/60 hover:text-slate-900"
                    } disabled:opacity-60`}
                  >
                    <HardDrive className="h-3.5 w-3.5" />
                    <span>Drive Saya</span>
                  </button>
                  <button
                    type="button"
                    disabled={!isConnected || isLoadingFolders}
                    onClick={() => {
                      setSearchInput("");
                      void onBrowseDriveFolders({
                        parentId: "shared",
                        mode: "shared",
                        search: "",
                        breadcrumbs: [
                          { id: "shared", name: "Dibagikan ke Saya" },
                        ],
                      });
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                      driveBrowseMode === "shared"
                        ? "bg-white text-blue-700 shadow-sm"
                        : "text-slate-600 hover:bg-white/60 hover:text-slate-900"
                    } disabled:opacity-60`}
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    <span>Dibagikan ke Saya</span>
                  </button>
                </div>
              )}

              {/* Explorer Top Toolbar: Breadcrumbs + Search */}
              <div className="flex flex-col gap-2.5 border-b border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-center sm:justify-between">
                <nav
                  aria-label="Navigasi folder tujuan"
                  className="flex flex-wrap items-center gap-1 text-xs"
                >
                  {driveSearchQuery.trim() ? (
                    <span className="font-semibold text-slate-700">
                      Hasil pencarian folder: &ldquo;{driveSearchQuery.trim()}
                      &rdquo;
                    </span>
                  ) : (
                    driveBreadcrumbs.map((crumb, idx) => {
                      const isLast = idx === driveBreadcrumbs.length - 1;
                      return (
                        <div
                          key={`${crumb.id}-${idx}`}
                          className="inline-flex items-center gap-1"
                        >
                          {idx > 0 && (
                            <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                          )}
                          <button
                            type="button"
                            disabled={!isConnected || isLast || isLoadingFolders}
                            onClick={() => {
                              const sliced = driveBreadcrumbs.slice(0, idx + 1);
                              setSearchInput("");
                              void onBrowseDriveFolders({
                                parentId: crumb.id,
                                mode:
                                  crumb.id === "shared"
                                    ? "shared"
                                    : driveBrowseMode,
                                search: "",
                                breadcrumbs: sliced,
                              });
                            }}
                            className={`rounded px-1.5 py-0.5 text-xs transition-colors ${
                              isLast
                                ? "font-bold text-slate-900"
                                : "font-medium text-blue-700 hover:bg-blue-50"
                            } disabled:cursor-default`}
                          >
                            {crumb.name}
                          </button>
                        </div>
                      );
                    })
                  )}
                </nav>

                <div className="flex flex-wrap items-center gap-2">
                  {isConnected && canSelectCurrentFolder && (
                    <button
                      type="button"
                      onClick={() => {
                        const pathLabel = driveBreadcrumbs
                          .map((b) => b.name)
                          .join(" / ");
                        onChangeFormConfig({
                          ...formConfig,
                          targetFolderId: activeCrumb.id,
                          targetFolderName:
                            activeCrumb.id === "root"
                              ? "Drive Saya (My Drive)"
                              : pathLabel,
                        });
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                        isCurrentSelected
                          ? "border border-emerald-300 bg-emerald-50 text-emerald-800"
                          : "border border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100"
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>
                        {isCurrentSelected
                          ? "Folder Ini Dipilih"
                          : "Pilih Folder Ini"}
                      </span>
                    </button>
                  )}

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!isConnected) return;
                      void onBrowseDriveFolders({
                        search: searchInput.trim(),
                      });
                    }}
                    className="flex items-center gap-1.5"
                  >
                    <div className="relative w-44 sm:w-48">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={searchInput}
                        disabled={!isConnected}
                        onChange={(e) => setSearchInput(e.target.value)}
                        placeholder={
                          driveVariant === "sendiri"
                            ? "Cari folder Drive..."
                            : "Cari subfolder..."
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-7 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none disabled:bg-slate-100"
                      />
                      {(searchInput || driveSearchQuery) && (
                        <button
                          type="button"
                          aria-label="Hapus pencarian folder"
                          onClick={() => {
                            setSearchInput("");
                            if (driveSearchQuery) {
                              void onBrowseDriveFolders({ search: "" });
                            }
                          }}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <button
                      type="submit"
                      disabled={!isConnected || isLoadingFolders}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                    >
                      Cari
                    </button>
                  </form>
                </div>
              </div>

              {/* Folder Rows */}
              <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
                {!isConnected ? (
                  <div className="px-4 py-8 text-center text-xs text-slate-500">
                    {driveVariant === "sendiri"
                      ? "Login dengan Google untuk melihat folder Drive Saya, Dibagikan ke Saya, dan membuat folder baru."
                      : "Login dengan Google untuk melihat isi folder yang dibagikan dan membuat folder baru di dalamnya."}
                  </div>
                ) : isLoadingFolders ? (
                  <div className="flex items-center justify-center gap-2 px-4 py-8 text-xs text-slate-500">
                    <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                    <span>Memuat folder dari Google Drive...</span>
                  </div>
                ) : driveFolders.length === 0 ? (
                  <div className="px-4 py-8 text-center text-xs text-slate-500">
                    {driveSearchQuery.trim()
                      ? `Tidak ada folder yang cocok dengan "${driveSearchQuery.trim()}".`
                      : "Belum ada subfolder di lokasi ini. Anda dapat langsung menggunakan lokasi ini atau membuat folder baru di bawah."}
                  </div>
                ) : (
                  driveFolders.map((folder) => {
                    const isSelected = formConfig.targetFolderId === folder.id;
                    const folderPath = driveSearchQuery.trim()
                      ? folder.name
                      : [...driveBreadcrumbs.map((b) => b.name), folder.name].join(
                          " / "
                        );
                    return (
                      <div
                        key={folder.id}
                        className={`flex items-center justify-between gap-3 px-3.5 py-2.5 transition-colors ${
                          isSelected ? "bg-blue-50/70" : "hover:bg-slate-50"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            const baseCrumb =
                              driveBreadcrumbs[0] ?? defaultRootCrumb;
                            const nextCrumbs = driveSearchQuery.trim()
                              ? [baseCrumb, { id: folder.id, name: folder.name }]
                              : [
                                  ...driveBreadcrumbs,
                                  { id: folder.id, name: folder.name },
                                ];
                            setSearchInput("");
                            void onBrowseDriveFolders({
                              parentId: folder.id,
                              mode: driveBrowseMode,
                              search: "",
                              breadcrumbs: nextCrumbs,
                            });
                          }}
                          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                        >
                          {isSelected ? (
                            <FolderOpen className="h-4 w-4 shrink-0 text-blue-600" />
                          ) : (
                            <Folder className="h-4 w-4 shrink-0 text-amber-500" />
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-slate-900">
                              {folder.name}
                            </p>
                            <p className="text-[11px] text-slate-400">
                              Klik untuk buka subfolder
                            </p>
                          </div>
                        </button>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              onChangeFormConfig({
                                ...formConfig,
                                targetFolderId: folder.id,
                                targetFolderName: folderPath,
                              })
                            }
                            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                              isSelected
                                ? "bg-blue-600 text-white"
                                : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                            }`}
                          >
                            {isSelected && <Check className="h-3.5 w-3.5" />}
                            <span>{isSelected ? "Dipilih" : "Pilih"}</span>
                          </button>

                          <a
                            href={
                              folder.webViewLink ||
                              `https://drive.google.com/drive/folders/${encodeURIComponent(folder.id)}`
                            }
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Buka di Google Drive"
                            className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Create New Folder Inside Active Directory */}
              <div className="border-t border-slate-200 bg-slate-50 p-3.5">
                <label
                  htmlFor="new-drive-folder-input"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Buat Folder Baru di &ldquo;{createParentName}&rdquo;
                </label>
                <div className="mt-1.5 flex flex-col gap-2 sm:flex-row sm:items-center">
                  <input
                    id="new-drive-folder-input"
                    type="text"
                    value={newFolderName}
                    onChange={(e) => {
                      setFolderError(null);
                      setNewFolderName(e.target.value);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        submitCreateFolder();
                      }
                    }}
                    placeholder="Contoh: Ujian Akhir Semester 2026"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={isCreatingFolder}
                    onClick={submitCreateFolder}
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#0B192C] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap"
                  >
                    {isCreatingFolder ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <FolderPlus className="h-3.5 w-3.5 text-blue-400" />
                    )}
                    <span>
                      {isCreatingFolder ? "Membuat..." : "Buat Folder"}
                    </span>
                  </button>
                </div>
                {folderError && (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                    <span>{folderError}</span>
                    {!isConnected && (
                      <button
                        type="button"
                        onClick={() => void onLoginGoogle(true, false)}
                        disabled={isSigningIn}
                        className="inline-flex items-center gap-1.5 rounded-md bg-red-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-60"
                      >
                        <RefreshCw className="h-3 w-3" />
                        <span>Aktifkan Izin Google Drive</span>
                      </button>
                    )}
                  </div>
                )}
                {!folderError && driveFolderError?.source === "create" && (
                  <div className="mt-2 flex flex-col gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-900 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-2">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                      <span>{driveFolderError.message}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {driveFolderError.code === "DRIVE_API_DISABLED" && (
                        <a
                          href="https://console.cloud.google.com/apis/library/drive.googleapis.com?project=gen-lang-client-0335421500"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-md bg-red-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-800 whitespace-nowrap"
                        >
                          <ExternalLink className="h-3 w-3" />
                          <span>Aktifkan Drive API</span>
                        </a>
                      )}
                      {(driveFolderError.code === "FOLDER_NOT_FOUND" ||
                        driveFolderError.code === "FOLDER_PERMISSION_DENIED") && (
                        <button
                          type="button"
                          onClick={() => {
                            if (driveVariant === "sendiri") {
                              void onBrowseDriveFolders({
                                parentId: "root",
                                mode: "my-drive",
                                search: "",
                                breadcrumbs: [
                                  { id: "root", name: "Drive Saya" },
                                ],
                              });
                            } else {
                              void onOpenDriveFolderByLink(
                                DEFAULT_DRIVE_FOLDER_ID
                              );
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-red-300 bg-white px-2.5 py-1 text-xs font-semibold text-red-800 hover:bg-red-100 whitespace-nowrap"
                        >
                          <FolderOpen className="h-3 w-3" />
                          <span>
                            {driveVariant === "sendiri"
                              ? "Kembali ke Drive Saya"
                              : "Kembali ke Folder Utama"}
                          </span>
                        </button>
                      )}
                      {driveFolderError.needsReauth && (
                        <button
                          type="button"
                          onClick={() => void onLoginGoogle(true, false)}
                          disabled={isSigningIn}
                          className="inline-flex items-center gap-1 rounded-md bg-red-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-60 whitespace-nowrap"
                        >
                          <RefreshCw className="h-3 w-3" />
                          <span>Perbarui Izin Drive</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })()}
      </section>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left: Google Form Settings (Section G) */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 xl:col-span-5">
          <div className="border-b border-slate-100 pb-4">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Pengaturan Google Form
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Lengkapi judul, identitas ujian, dan pengaturan kuis sebelum
              mengirim ke Google Forms API.
            </p>
          </div>

          <div className="mt-4 space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Judul Google Form *
              </label>
              <input
                type="text"
                value={formConfig.title}
                onChange={(e) =>
                  onChangeFormConfig({ ...formConfig, title: e.target.value })
                }
                placeholder="Contoh: Penilaian Harian Biologi - Kelas XI"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Deskripsi Form
              </label>
              <textarea
                rows={2}
                value={formConfig.description}
                onChange={(e) =>
                  onChangeFormConfig({
                    ...formConfig,
                    description: e.target.value,
                  })
                }
                placeholder="Deskripsi singkat evaluasi pembelajaran..."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Mata Pelajaran
                </label>
                <input
                  type="text"
                  value={formConfig.subject}
                  onChange={(e) =>
                    onChangeFormConfig({
                      ...formConfig,
                      subject: e.target.value,
                    })
                  }
                  placeholder="Contoh: Biologi"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm placeholder:text-slate-400"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Kelas
                </label>
                <input
                  type="text"
                  value={formConfig.grade}
                  onChange={(e) => {
                    const nextGrade = e.target.value;
                    onChangeFormConfig({
                      ...formConfig,
                      grade: nextGrade,
                      educationLevel: detectEducationLevel(nextGrade),
                    });
                  }}
                  placeholder="Contoh: Kelas XI"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm placeholder:text-slate-400"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Nama Guru
                </label>
                <input
                  type="text"
                  value={formConfig.teacherName}
                  onChange={(e) =>
                    onChangeFormConfig({
                      ...formConfig,
                      teacherName: e.target.value,
                    })
                  }
                  placeholder="Contoh: Nama Guru"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm placeholder:text-slate-400"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="gform-education-level"
                className="block text-xs font-semibold text-slate-700"
              >
                Jenjang Pendidikan (Format Pilihan Ganda)
              </label>
              <select
                id="gform-education-level"
                value={activeLevel}
                onChange={(e) =>
                  onChangeFormConfig({
                    ...formConfig,
                    educationLevel: e.target.value as EducationLevel,
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                {EDUCATION_LEVEL_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-slate-500">
                Pilihan ganda otomatis disiapkan {targetOptionCount} opsi (
                {optionRange}) sesuai jenjang {activeLevel}.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Petunjuk Pengerjaan
              </label>
              <textarea
                rows={2}
                value={formConfig.instructions}
                onChange={(e) =>
                  onChangeFormConfig({
                    ...formConfig,
                    instructions: e.target.value,
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Pengumpulan Email Responden
              </label>
              <select
                value={formConfig.emailCollection}
                onChange={(e) =>
                  onChangeFormConfig({
                    ...formConfig,
                    emailCollection: e.target.value as EmailCollectionMode,
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value="DO_NOT_COLLECT">Jangan Kumpulkan Email</option>
                <option value="RESPONDER_INPUT">
                  Input Email oleh Responden
                </option>
                <option value="VERIFIED">
                  Email Terverifikasi Akun Google
                </option>
              </select>
            </div>

            {/* Supported API Quiz Settings */}
            <div className="space-y-2.5 border-t border-slate-100 pt-3">
              <p className="text-xs font-bold text-slate-800">
                Pengaturan Otomatis via Google Forms API
              </p>

              <div>
                <label className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-800">
                  <input
                    type="checkbox"
                    checked={includeIdentitySection}
                    onChange={(e) =>
                      onChangeFormConfig({
                        ...formConfig,
                        includeIdentitySection: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  <span>
                    Pisahkan Halaman 1 (Identitas tanpa skor) &amp; Halaman 2
                    (Quiz berskor)
                  </span>
                </label>
                <p className="mt-0.5 pl-6 text-[11px] text-slate-500">
                  Halaman 1 berisi Nama Lengkap, Kelas, dan Tanggal (0 poin /
                  tanpa skor), lalu Halaman 2 baru berisi soal kuis dengan poin.
                </p>
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-800">
                <input
                  type="checkbox"
                  checked={autoNumberQuestions}
                  onChange={(e) =>
                    onChangeFormConfig({
                      ...formConfig,
                      autoNumberQuestions: e.target.checked,
                    })
                  }
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                <span>
                  Otomatis beri nomor urut di setiap soal (1., 2., 3., ...)
                </span>
              </label>

              <label className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-800">
                <input
                  type="checkbox"
                  checked={autoLabelOptions}
                  onChange={(e) =>
                    onChangeFormConfig({
                      ...formConfig,
                      autoLabelOptions: e.target.checked,
                    })
                  }
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                <span>
                  Otomatis beri huruf pilihan ganda ({optionRange})
                </span>
              </label>

              <label className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-800">
                <input
                  type="checkbox"
                  checked={formConfig.isQuiz}
                  onChange={(e) =>
                    onChangeFormConfig({
                      ...formConfig,
                      isQuiz: e.target.checked,
                    })
                  }
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                <span>Jadikan Form sebagai Kuis (Kunci &amp; Poin)</span>
              </label>

              <div>
                <label className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-800">
                  <input
                    type="checkbox"
                    checked={shuffleQuestionsOnCreate}
                    onChange={(e) =>
                      onChangeFormConfig({
                        ...formConfig,
                        shuffleQuestionsOnCreate: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  <span>
                    Acak urutan soal otomatis saat Google Form dibuat
                  </span>
                </label>
                <p className="mt-0.5 pl-6 text-[11px] text-slate-500">
                  Urutan soal langsung diacak otomatis sebelum dikirim ke Google
                  Forms dan tetap diberi nomor urut rapi.
                </p>
              </div>

              <div>
                <label className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-800">
                  <input
                    type="checkbox"
                    checked={formConfig.shuffleOptions}
                    onChange={(e) =>
                      onChangeFormConfig({
                        ...formConfig,
                        shuffleOptions: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  <span>Acak urutan opsi jawaban per soal</span>
                </label>
                {autoLabelOptions && formConfig.shuffleOptions && (
                  <p className="mt-1 pl-6 text-[11px] text-amber-700">
                    Catatan: Jika opsi diacak, posisi label huruf (A./B./C.)
                    juga ikut teracak pada tampilan murid.
                  </p>
                )}
              </div>
            </div>

            {/* Settings needing final toggle in Google Forms UI */}
            <div className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <div className="flex items-start gap-2">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                <div>
                  <p className="text-xs font-bold text-slate-800">
                    Pembatasan 1 Respons &amp; Setelan Presentasi Google Form
                  </p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">
                    Aplikasi otomatis mengaktifkan verifikasi email Google agar
                    siap dibatasi 1 respons. Karena Google Forms API v1 belum
                    menyediakan saklar finalnya, pengingat akan muncul di hasil
                    form:
                  </p>
                </div>
              </div>

              <div>
                <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-slate-800">
                  <input
                    type="checkbox"
                    checked={formConfig.wantLimitOneResponse}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      onChangeFormConfig({
                        ...formConfig,
                        wantLimitOneResponse: checked,
                        emailCollection:
                          checked &&
                          formConfig.emailCollection === "DO_NOT_COLLECT"
                            ? "VERIFIED"
                            : formConfig.emailCollection,
                      });
                    }}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                  />
                  <span>
                    Siapkan Batasi 1 respons (aktifkan verifikasi email Google
                    otomatis + panduan Setelan)
                  </span>
                </label>
              </div>

              <div>
                <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-slate-800">
                  <input
                    type="checkbox"
                    checked={formConfig.wantShuffleQuestions}
                    onChange={(e) =>
                      onChangeFormConfig({
                        ...formConfig,
                        wantShuffleQuestions: e.target.checked,
                      })
                    }
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                  />
                  <span>
                    Panduan acak urutan soal per siswa (di tab Presentasi Google
                    Form)
                  </span>
                </label>
                {autoNumberQuestions && formConfig.wantShuffleQuestions && (
                  <p className="mt-1 pl-6 text-[11px] text-amber-700">
                    Tips: Jika Anda mengaktifkan acak soal per siswa di tab
                    Presentasi Google Form, nomor tetap (1., 2., 3.) akan ikut
                    teracak. Gunakan &ldquo;Acak urutan soal otomatis saat
                    Google Form dibuat&rdquo; di atas bila ingin nomor tetap
                    berurutan.
                  </p>
                )}
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={formConfig.wantReleaseScoreImmediately}
                  onChange={(e) =>
                    onChangeFormConfig({
                      ...formConfig,
                      wantReleaseScoreImmediately: e.target.checked,
                    })
                  }
                  className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                />
                <span>
                  Ingatkan saya untuk periksa: Tampilkan nilai setelah pengiriman
                </span>
              </label>
            </div>
          </div>
        </section>

        {/* Right: Question Selection & Primary Action */}
        <section className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 xl:col-span-7">
          <div>
            <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Pilih Soal untuk Google Form
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                  {selectedQuestions.length} dari {workingQuestions.length} soal
                  lembar kerja dipilih · Total {totalSelectedPoints} poin
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {workingQuestions.length > 1 && (
                  <button
                    type="button"
                    onClick={handleShuffleWorkingQuestions}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Shuffle className="h-3.5 w-3.5 text-blue-600" />
                    <span>Acak Urutan Soal</span>
                  </button>
                )}
                {bankQuestions.length > 0 && (
                  <button
                    type="button"
                    onClick={onLoadFromBank}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Muat dari Bank ({bankQuestions.length})
                  </button>
                )}
                <button
                  type="button"
                  onClick={onGoToEditor}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>Edit &amp; Urutkan Soal</span>
                </button>
              </div>
            </div>

            {workingQuestions.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <p className="text-sm font-semibold text-slate-900">
                  Belum ada soal di lembar kerja aktif
                </p>
                <p className="mt-1 max-w-md text-xs text-slate-500">
                  Buat soal terlebih dahulu dengan AI, impor dokumen soal, atau
                  muat soal yang tersimpan di Bank Soal.
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={onGoToGenerate}
                    className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    Generate Soal dengan AI
                  </button>
                  {bankQuestions.length > 0 && (
                    <button
                      type="button"
                      onClick={onLoadFromBank}
                      className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Ambil dari Bank Soal
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <>
                {/* Direct Point Management Toolbar */}
                <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="text-xs font-bold text-slate-800">
                        Pengaturan Poin Langsung
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Atur total skor atau poin per soal terpilih di sini
                        (langsung dikirim ke Kuis Google Form).
                      </p>
                    </div>
                    <span className="text-xs font-bold text-blue-700 tabular-nums whitespace-nowrap">
                      Total Terpilih: {totalSelectedPoints} Poin
                    </span>
                  </div>

                  {!formConfig.isQuiz && (
                    <p className="mt-2 rounded border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">
                      Aktifkan opsi &ldquo;Jadikan Form sebagai Kuis&rdquo; di
                      panel kiri agar poin diterapkan di Google Form.
                    </p>
                  )}

                  <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white p-2">
                      <label
                        htmlFor="bulk-total-points"
                        className="text-[11px] font-semibold text-slate-700 whitespace-nowrap"
                      >
                        Total Skor
                      </label>
                      <input
                        id="bulk-total-points"
                        type="number"
                        min={1}
                        max={10000}
                        value={targetTotalPointsInput}
                        onChange={(e) =>
                          setTargetTotalPointsInput(e.target.value)
                        }
                        className="w-20 rounded border border-slate-300 px-2 py-1 text-xs font-semibold text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleApplyTargetTotalPoints}
                        className="ml-auto rounded-md bg-[#0B192C] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
                      >
                        Bagi Rata
                      </button>
                    </div>

                    <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white p-2">
                      <label
                        htmlFor="bulk-uniform-points"
                        className="text-[11px] font-semibold text-slate-700 whitespace-nowrap"
                      >
                        Poin/Soal
                      </label>
                      <input
                        id="bulk-uniform-points"
                        type="number"
                        min={0}
                        max={1000}
                        value={uniformPointInput}
                        onChange={(e) => setUniformPointInput(e.target.value)}
                        className="w-20 rounded border border-slate-300 px-2 py-1 text-xs font-semibold text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleApplyUniformPoints}
                        className="ml-auto rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                      >
                        Samakan Semua
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 py-3">
                  <button
                    type="button"
                    onClick={toggleSelectAll}
                    className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 hover:text-slate-900"
                  >
                    {allSelected ? (
                      <CheckSquare className="h-4 w-4 text-blue-600" />
                    ) : (
                      <Square className="h-4 w-4 text-slate-400" />
                    )}
                    <span>Pilih Semua ({workingQuestions.length})</span>
                  </button>
                  <span className="text-xs text-slate-500">
                    Format jenjang {activeLevel}: PG ({optionRange}) ·{" "}
                    {autoNumberQuestions ? "Bernomor" : "Tanpa nomor"}
                  </span>
                </div>

                {optionMismatchCount > 0 && (
                  <div className="mt-3 flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50/70 p-2.5 text-[11px] text-blue-900">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" />
                    <span>
                      {optionMismatchCount} soal pilihan ganda terpilih saat ini
                      belum berjumlah {targetOptionCount} opsi ({optionRange}).
                      Saat Google Form dibuat, opsi akan disesuaikan otomatis ke
                      format jenjang {activeLevel} (atau Anda dapat melengkapinya
                      di Editor Soal).
                    </span>
                  </div>
                )}

                <div className="max-h-[420px] divide-y divide-slate-100 overflow-y-auto pr-1">
                  {workingQuestions.map((q, idx) => {
                    const checked = selectedIds.includes(q.id);
                    const selectedOrder = checked
                      ? selectedQuestions.findIndex((item) => item.id === q.id) +
                        1
                      : null;
                    const cleanStem =
                      stripLeadingQuestionNumber(q.stem) || q.stem;
                    const displayStem =
                      autoNumberQuestions && selectedOrder
                        ? `${selectedOrder}. ${cleanStem}`
                        : autoNumberQuestions
                          ? `${idx + 1}. ${cleanStem}`
                          : q.stem;
                    const isChoice =
                      q.type === "Pilihan Ganda" ||
                      q.type === "Pilihan Ganda Kompleks";
                    const cleanOpts = q.options
                      .map((o) => stripLeadingOptionLabel(o.trim()))
                      .filter(Boolean);
                    const previewOpts = isChoice
                      ? Array.from(
                          { length: targetOptionCount },
                          (_, optIdx) => {
                            const letter =
                              OPTION_LETTERS[optIdx] || String(optIdx + 1);
                            const text =
                              cleanOpts[optIdx] || `Pilihan ${letter}`;
                            return autoLabelOptions
                              ? `${letter}. ${text}`
                              : text;
                          }
                        )
                      : q.options;

                    return (
                      <div
                        key={q.id}
                        className="flex items-start gap-3 py-3 text-sm"
                      >
                        <button
                          type="button"
                          onClick={() => toggleSelect(q.id)}
                          className="mt-0.5 shrink-0"
                          aria-label={`Pilih soal ${idx + 1}`}
                        >
                          {checked ? (
                            <CheckSquare className="h-4 w-4 text-blue-600" />
                          ) : (
                            <Square className="h-4 w-4 text-slate-400" />
                          )}
                        </button>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono font-semibold text-slate-800 tabular-nums">
                                #{selectedOrder || idx + 1}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{q.type}</span>
                              {q.answerKey && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-blue-700">
                                    Kunci: {q.answerKey}
                                  </span>
                                </>
                              )}
                            </div>

                            <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
                              <span>Poin:</span>
                              <input
                                type="number"
                                min={0}
                                max={1000}
                                value={q.weight}
                                onChange={(e) =>
                                  handleUpdateQuestionWeight(
                                    q.id,
                                    e.target.value
                                  )
                                }
                                aria-label={`Poin soal ${selectedOrder || idx + 1}`}
                                className="w-16 rounded border border-slate-300 bg-white px-2 py-0.5 text-right text-xs font-semibold text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none"
                              />
                            </label>
                          </div>
                          <p className="mt-1 line-clamp-2 text-sm text-slate-900">
                            {displayStem}
                          </p>
                          {previewOpts.length > 0 && (
                            <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500">
                              {previewOpts.map((optText, optIdx) => (
                                <span
                                  key={optIdx}
                                  className="max-w-[210px] truncate"
                                >
                                  {optText}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          <div className="mt-6 space-y-3 border-t border-slate-100 pt-5">
            {(validationError || createError) && (
              <div
                role="alert"
                className="flex flex-col gap-2 rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs text-red-800 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                  <span>{validationError || createError}</span>
                </div>
                {tokenExpiredError && (
                  <button
                    type="button"
                    onClick={() => void onLoginGoogle(true)}
                    className="shrink-0 rounded-lg bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800"
                  >
                    Perbarui Login Google
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleCreateClick()}
              disabled={isCreating || workingQuestions.length === 0}
              className="flex w-full items-center justify-center gap-2.5 rounded-lg bg-blue-600 px-5 py-3 text-sm font-bold tracking-wide text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isCreating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>MEMBUAT GOOGLE FORM DI AKUN GOOGLE ANDA...</span>
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  <span>BUAT GOOGLE FORM SEKARANG</span>
                </>
              )}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
