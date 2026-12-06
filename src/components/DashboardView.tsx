import {
  ArrowRight,
  Clock,
  Database,
  ExternalLink,
  FileSpreadsheet,
  FileUp,
  Wand2,
} from "lucide-react";
import type {
  ActivityLog,
  AppStats,
  GoogleFormHistoryItem,
  GoogleUserProfile,
  NavPage,
  QuestionItem,
} from "../types/question";
import { GoogleSignInButton } from "./GoogleSignInButton";

interface DashboardViewProps {
  stats: AppStats;
  bankQuestions: QuestionItem[];
  workingQuestions: QuestionItem[];
  formHistory: GoogleFormHistoryItem[];
  activities: ActivityLog[];
  googleUser: GoogleUserProfile | null;
  hasAccessToken: boolean;
  isSigningIn: boolean;
  onLoginGoogle: (forceConsent?: boolean) => void;
  onLogoutGoogle: () => void;
  onNavigate: (page: NavPage) => void;
}

function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

const ACTION_LABELS: Record<ActivityLog["action"], string> = {
  generate: "Generate AI",
  import: "Import Dokumen",
  save_bank: "Simpan ke Bank",
  export: "Ekspor Soal",
  analyze: "Analisis AI",
  google_form: "Buat Google Form",
};

export function DashboardView({
  stats,
  bankQuestions,
  workingQuestions,
  formHistory,
  activities,
  googleUser,
  hasAccessToken,
  isSigningIn,
  onLoginGoogle,
  onLogoutGoogle,
  onNavigate,
}: DashboardViewProps) {
  return (
    <div className="space-y-6">
      {/* Action Hero Banner */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl">
            <h2 className="font-display text-xl font-bold text-slate-900 sm:text-2xl">
              AI Question Generator &amp; Automatic Google Form Creator
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Buat soal ujian dengan EduForm Ai, impor dokumen PDF/DOC/DOCX,
              sunting butir soal beserta kunci dan poin nilai, lalu terbitkan
              langsung sebagai Google Form di akun Google Anda.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate("generate")}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap"
            >
              <Wand2 className="h-4 w-4 shrink-0" />
              <span>Generate Soal</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate("import")}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <FileUp className="h-4 w-4 shrink-0 text-blue-600" />
              <span>Import Soal</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate("google-form")}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0B192C] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap"
            >
              <FileSpreadsheet className="h-4 w-4 shrink-0 text-blue-400" />
              <span>
                Buat Google Form
                {workingQuestions.length > 0
                  ? ` (${workingQuestions.length})`
                  : ""}
              </span>
            </button>
          </div>
        </div>

        {!googleUser && (
          <div className="mt-5 flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-slate-600">
              Hubungkan akun Google Anda untuk mengaktifkan pembuatan Google
              Form otomatis dan penyimpanan ke Google Drive.
            </p>
            <GoogleSignInButton
              user={googleUser}
              hasAccessToken={hasAccessToken}
              isSigningIn={isSigningIn}
              compact
              onLogin={onLoginGoogle}
              onLogout={onLogoutGoogle}
            />
          </div>
        )}
      </section>

      {/* 3 Primary Stat Cards (Section C) */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">
              Total Soal Dibuat
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <Wand2 className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-3 font-display text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
            {stats.totalGenerated}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Butir soal dihasilkan dengan Gemini AI
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">
              Total Google Form Dibuat
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <FileSpreadsheet className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-3 font-display text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
            {stats.totalGoogleForms}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Form diterbitkan melalui Google Forms API
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">
              Total Bank Soal
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-800">
              <Database className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-3 font-display text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
            {bankQuestions.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Butir soal tersimpan di koleksi lokal
          </p>
        </div>
      </section>

      {/* Main Content Grid: Riwayat Pembuatan Form & Riwayat Aktivitas */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Riwayat Pembuatan Form */}
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2.5">
              <FileSpreadsheet className="h-4 w-4 text-blue-600" />
              <h3 className="font-display text-base font-bold text-slate-900">
                Riwayat Pembuatan Google Form
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("history")}
              className="text-xs font-semibold text-blue-600 hover:text-blue-700"
            >
              Lihat Semua
            </button>
          </div>

          {formHistory.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
                <FileSpreadsheet className="h-5 w-5" />
              </div>
              <p className="mt-3 text-sm font-medium text-slate-800">
                Belum ada Google Form dibuat
              </p>
              <p className="mt-1 max-w-sm text-xs text-slate-500">
                Setelah membuat Google Form, tautan edit dan tautan untuk
                murid akan tampil langsung di sini.
              </p>
              <button
                type="button"
                onClick={() => onNavigate("google-form")}
                className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 hover:text-blue-700"
              >
                <span>Buka Pembuat Google Form</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {formHistory.slice(0, 5).map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 py-3.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {item.title}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      {item.subject} · {item.grade} ·{" "}
                      <span className="tabular-nums">
                        {item.questionCount} soal
                      </span>
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <a
                      href={item.responderUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Buka</span>
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Riwayat Aktivitas */}
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2.5">
              <Clock className="h-4 w-4 text-slate-500" />
              <h3 className="font-display text-base font-bold text-slate-900">
                Riwayat Aktivitas
              </h3>
            </div>
            <span className="text-xs text-slate-500 tabular-nums">
              {activities.length} catatan terbaru
            </span>
          </div>

          {activities.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
                <Clock className="h-5 w-5" />
              </div>
              <p className="mt-3 text-sm font-medium text-slate-800">
                Belum ada riwayat aktivitas
              </p>
              <p className="mt-1 max-w-sm text-xs text-slate-500">
                Aktivitas pembuatan soal, impor dokumen, penyimpanan bank soal,
                dan pembuatan Google Form tercatat otomatis di sini.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {activities.slice(0, 6).map((act) => (
                <div
                  key={act.id}
                  className="flex flex-col gap-1 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="font-medium text-blue-700">
                        {ACTION_LABELS[act.action]}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{act.count} item</span>
                    </div>
                    <p className="mt-0.5 truncate text-sm font-medium text-slate-900">
                      {act.title}
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      {act.detail}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-xs text-slate-400 tabular-nums">
                    {formatDateTime(act.timestamp)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
