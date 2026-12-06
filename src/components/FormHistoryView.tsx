import { useMemo, useState } from "react";
import {
  Copy,
  ExternalLink,
  FileSpreadsheet,
  FolderOpen,
  Search,
  Trash2,
} from "lucide-react";
import type { GoogleFormHistoryItem } from "../types/question";
import { ConfirmModal } from "./ConfirmModal";

interface FormHistoryViewProps {
  history: GoogleFormHistoryItem[];
  onDeleteHistoryItem: (id: string) => void;
  onCreateNewForm: () => void;
  onNotify: (
    type: "success" | "error" | "info",
    title: string,
    message?: string
  ) => void;
}

function formatDate(iso: string): string {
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

export function FormHistoryView({
  history,
  onDeleteHistoryItem,
  onCreateNewForm,
  onNotify,
}: FormHistoryViewProps) {
  const [search, setSearch] = useState("");
  const [subjectFilter, setSubjectFilter] = useState("all");
  const [gradeFilter, setGradeFilter] = useState("all");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const subjects = useMemo(
    () =>
      Array.from(new Set(history.map((h) => h.subject).filter(Boolean))).sort(),
    [history]
  );

  const grades = useMemo(
    () =>
      Array.from(new Set(history.map((h) => h.grade).filter(Boolean))).sort(),
    [history]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return history.filter((item) => {
      if (subjectFilter !== "all" && item.subject !== subjectFilter)
        return false;
      if (gradeFilter !== "all" && item.grade !== gradeFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.subject.toLowerCase().includes(q) ||
        item.grade.toLowerCase().includes(q) ||
        item.formId.toLowerCase().includes(q)
      );
    });
  }, [history, search, subjectFilter, gradeFilter]);

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotify("success", `${label} Disalin`);
    } catch {
      onNotify("error", "Gagal Menyalin Link");
    }
  };

  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Riwayat Google Form
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
              {history.length} Google Form pernah dibuat · {filtered.length}{" "}
              tampil
            </p>
          </div>
          <button
            type="button"
            onClick={onCreateNewForm}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap"
          >
            <FileSpreadsheet className="h-4 w-4" />
            <span>Buat Google Form Baru</span>
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari judul form, mapel, atau Form ID..."
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <select
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            aria-label="Filter Mata Pelajaran"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
          >
            <option value="all">Semua Mata Pelajaran</option>
            {subjects.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            value={gradeFilter}
            onChange={(e) => setGradeFilter(e.target.value)}
            aria-label="Filter Kelas"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
          >
            <option value="all">Semua Kelas</option>
            {grades.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white">
        {history.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-20 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
              <FileSpreadsheet className="h-6 w-6" />
            </div>
            <p className="mt-3 text-sm font-semibold text-slate-900">
              Belum ada Google Form yang dibuat
            </p>
            <p className="mt-1 max-w-md text-xs text-slate-500">
              Setelah Anda menekan BUAT GOOGLE FORM SEKARANG, riwayat Form ID,
              tautan edit, dan tautan murid akan tersimpan di sini.
            </p>
            <button
              type="button"
              onClick={onCreateNewForm}
              className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              Buat Google Form Pertama
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-14 text-center text-sm text-slate-500">
            Tidak ada riwayat Google Form yang cocok dengan pencarian Anda.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filtered.map((item) => (
              <article
                key={item.id}
                className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-semibold text-slate-800">
                      {item.subject || "Umum"}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{item.grade || "-"}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {item.questionCount} soal ({item.totalPoints} poin)
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {formatDate(item.createdAt)}
                    </span>
                  </div>

                  <h3 className="mt-1 font-display text-base font-bold text-slate-900">
                    {item.title}
                  </h3>
                  <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-xs text-slate-500">
                    <span>Form ID: {item.formId}</span>
                    {item.driveFolderName && (
                      <>
                        <span aria-hidden="true">·</span>
                        {item.driveFolderUrl ? (
                          <a
                            href={item.driveFolderUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-sans font-medium text-blue-600 hover:underline"
                          >
                            <FolderOpen className="h-3.5 w-3.5" />
                            <span>{item.driveFolderName}</span>
                          </a>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-sans">
                            <FolderOpen className="h-3.5 w-3.5" />
                            <span>{item.driveFolderName}</span>
                          </span>
                        )}
                      </>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <a
                    href={item.responderUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Link Murid</span>
                  </a>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopy(item.responderUrl, "Link Murid")
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    aria-label="Salin link murid"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>Salin</span>
                  </button>
                  <a
                    href={item.editUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Edit Form</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(item.id)}
                    className="rounded-lg border border-slate-200 p-1.5 text-slate-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                    aria-label="Hapus catatan riwayat"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <ConfirmModal
        open={confirmDeleteId !== null}
        title="Hapus Catatan Riwayat?"
        message="Catatan riwayat lokal ini akan dihapus dari daftar. Google Form asli di akun Google Drive Anda tidak akan terhapus."
        confirmLabel="Ya, Hapus Catatan"
        variant="danger"
        onCancel={() => setConfirmDeleteId(null)}
        onConfirm={() => {
          if (confirmDeleteId) onDeleteHistoryItem(confirmDeleteId);
          setConfirmDeleteId(null);
        }}
      />
    </div>
  );
}
