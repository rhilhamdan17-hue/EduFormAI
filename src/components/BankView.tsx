import { useMemo, useRef, useState } from "react";
import {
  CheckSquare,
  Database,
  Download,
  Edit3,
  FilePlus2,
  Filter,
  Search,
  Square,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type {
  DifficultyLevel,
  QuestionItem,
  QuestionType,
} from "../types/question";
import { ConfirmModal } from "./ConfirmModal";

interface BankViewProps {
  bankQuestions: QuestionItem[];
  onUpdateBankQuestion: (updated: QuestionItem) => void;
  onDeleteBankQuestions: (ids: string[]) => void;
  onImportBankJson: (items: QuestionItem[]) => void;
  onCreateExamPacket: (selected: QuestionItem[]) => void;
  onNavigateGenerate: () => void;
  onNotify: (type: "success" | "error" | "info", title: string, message?: string) => void;
}

const OPTION_LETTERS = ["A", "B", "C", "D", "E", "F"];
const QUESTION_TYPES: QuestionType[] = [
  "Pilihan Ganda",
  "Pilihan Ganda Kompleks",
  "Benar/Salah",
  "Isian Singkat",
  "Uraian",
];
const DIFFICULTIES: DifficultyLevel[] = ["Mudah", "Sedang", "Sulit"];

export function BankView({
  bankQuestions,
  onUpdateBankQuestion,
  onDeleteBankQuestions,
  onImportBankJson,
  onCreateExamPacket,
  onNavigateGenerate,
  onNotify,
}: BankViewProps) {
  const [search, setSearch] = useState("");
  const [subjectFilter, setSubjectFilter] = useState("all");
  const [gradeFilter, setGradeFilter] = useState("all");
  const [topicFilter, setTopicFilter] = useState("all");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [editingQuestion, setEditingQuestion] = useState<QuestionItem | null>(
    null
  );
  const [confirmDeleteIds, setConfirmDeleteIds] = useState<string[] | null>(
    null
  );
  const jsonInputRef = useRef<HTMLInputElement | null>(null);

  const subjects = useMemo(
    () =>
      Array.from(
        new Set(bankQuestions.map((q) => q.subject).filter(Boolean))
      ).sort(),
    [bankQuestions]
  );

  const grades = useMemo(
    () =>
      Array.from(
        new Set(bankQuestions.map((q) => q.grade).filter(Boolean))
      ).sort(),
    [bankQuestions]
  );

  const topics = useMemo(
    () =>
      Array.from(
        new Set(bankQuestions.map((q) => q.topic).filter(Boolean))
      ).sort(),
    [bankQuestions]
  );

  const hasActiveFilter =
    search.trim().length > 0 ||
    subjectFilter !== "all" ||
    gradeFilter !== "all" ||
    topicFilter !== "all";

  const filtered = useMemo(() => {
    if (!hasActiveFilter) {
      return [];
    }
    const query = search.trim().toLowerCase();
    return bankQuestions.filter((q) => {
      if (subjectFilter !== "all" && q.subject !== subjectFilter) return false;
      if (gradeFilter !== "all" && q.grade !== gradeFilter) return false;
      if (topicFilter !== "all" && q.topic !== topicFilter) return false;
      if (!query) return true;
      return (
        q.stem.toLowerCase().includes(query) ||
        q.topic.toLowerCase().includes(query) ||
        q.subject.toLowerCase().includes(query) ||
        q.answerKey.toLowerCase().includes(query)
      );
    });
  }, [
    bankQuestions,
    hasActiveFilter,
    search,
    subjectFilter,
    gradeFilter,
    topicFilter,
  ]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((q) => selectedIds.includes(q.id));

  const toggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      const filteredSet = new Set(filtered.map((q) => q.id));
      setSelectedIds((prev) => prev.filter((id) => !filteredSet.has(id)));
    } else {
      const merged = new Set([...selectedIds, ...filtered.map((q) => q.id)]);
      setSelectedIds(Array.from(merged));
    }
  };

  const handleExportJsonBank = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      version: 1,
      total: bankQuestions.length,
      questions: bankQuestions,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `bank_soal_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onNotify("success", "Bank Soal Diekspor", "Berkas JSON berhasil diunduh.");
  };

  const handleImportJsonFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as
        | { questions?: unknown[] }
        | unknown[];
      const rawList = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.questions)
          ? parsed.questions
          : null;

      if (!rawList || rawList.length === 0) {
        onNotify(
          "error",
          "Format JSON Tidak Valid",
          "Berkas JSON tidak memuat daftar soal yang valid."
        );
        return;
      }

      const now = new Date().toISOString();
      const normalized: QuestionItem[] = rawList
        .filter(
          (item): item is Record<string, unknown> =>
            typeof item === "object" && item !== null && typeof (item as Record<string, unknown>).stem === "string"
        )
        .map((item) => ({
          id:
            typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
              ? crypto.randomUUID()
              : `imp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          stem: String(item.stem).trim(),
          type: QUESTION_TYPES.includes(item.type as QuestionType)
            ? (item.type as QuestionType)
            : "Pilihan Ganda",
          options: Array.isArray(item.options)
            ? item.options.map((o) => String(o))
            : [],
          answerKey: typeof item.answerKey === "string" ? item.answerKey : "",
          explanation:
            typeof item.explanation === "string" ? item.explanation : "",
          difficulty: DIFFICULTIES.includes(item.difficulty as DifficultyLevel)
            ? (item.difficulty as DifficultyLevel)
            : "Sedang",
          weight: Number(item.weight) > 0 ? Number(item.weight) : 10,
          subject: typeof item.subject === "string" ? item.subject : "Umum",
          grade: typeof item.grade === "string" ? item.grade : "Umum",
          topic: typeof item.topic === "string" ? item.topic : "Umum",
          learningObjective:
            typeof item.learningObjective === "string"
              ? item.learningObjective
              : "",
          source: "import",
          createdAt: now,
          updatedAt: now,
        }));

      if (normalized.length === 0) {
        onNotify(
          "error",
          "Tidak Ada Soal Terbaca",
          "Tidak ditemukan butir soal yang valid pada berkas JSON tersebut."
        );
        return;
      }

      onImportBankJson(normalized);
      onNotify(
        "success",
        "Bank Soal Diimpor",
        `${normalized.length} butir soal ditambahkan ke Bank Soal.`
      );
    } catch {
      onNotify(
        "error",
        "Gagal Membaca JSON",
        "Pastikan berkas berformat JSON yang valid."
      );
    }
  };

  const selectedQuestions = useMemo(
    () => bankQuestions.filter((q) => selectedIds.includes(q.id)),
    [bankQuestions, selectedIds]
  );

  return (
    <div className="space-y-5">
      {/* Header & JSON Import/Export Actions */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Bank Soal Lokal
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
              {hasActiveFilter
                ? `Total ${bankQuestions.length} butir soal tersimpan · ${filtered.length} tampil sesuai filter`
                : `Total ${bankQuestions.length} butir soal tersimpan · Pilih filter atau ketik pencarian untuk menampilkan soal`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <input
              ref={jsonInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleImportJsonFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => jsonInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <Upload className="h-4 w-4 text-blue-600" />
              <span>Impor JSON</span>
            </button>
            <button
              type="button"
              onClick={handleExportJsonBank}
              disabled={bankQuestions.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="h-4 w-4 text-slate-600" />
              <span>Ekspor JSON</span>
            </button>
          </div>
        </div>

        {/* Search & Filters */}
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari pertanyaan atau materi..."
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <select
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            aria-label="Filter Mata Pelajaran"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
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
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          >
            <option value="all">Semua Kelas / Fase</option>
            {grades.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>

          <select
            value={topicFilter}
            onChange={(e) => setTopicFilter(e.target.value)}
            aria-label="Filter Materi"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          >
            <option value="all">Semua Materi</option>
            {topics.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>

        {hasActiveFilter && (
          <div className="mt-3 flex justify-end">
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setSubjectFilter("all");
                setGradeFilter("all");
                setTopicFilter("all");
              }}
              className="text-xs font-semibold text-blue-600 hover:text-blue-700"
            >
              Reset Semua Filter
            </button>
          </div>
        )}
      </section>

      {/* Selection Bar */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-5 py-3">
          <span className="text-sm font-semibold text-blue-950 tabular-nums">
            {selectedIds.length} soal terpilih
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onCreateExamPacket(selectedQuestions)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap"
            >
              <FilePlus2 className="h-4 w-4" />
              <span>Buat Paket Ujian &amp; Preview</span>
            </button>
            <button
              type="button"
              onClick={() => setConfirmDeleteIds(selectedIds)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-xs font-semibold text-red-700 transition-colors hover:bg-red-50 whitespace-nowrap"
            >
              <Trash2 className="h-4 w-4" />
              <span>Hapus Terpilih</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="rounded-lg px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-blue-100"
            >
              Batal Pilih
            </button>
          </div>
        </div>
      )}

      {/* Question List */}
      <section className="rounded-xl border border-slate-200 bg-white">
        {bankQuestions.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-20 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
              <Database className="h-6 w-6" />
            </div>
            <p className="mt-3 text-sm font-semibold text-slate-900">
              Bank Soal Masih Kosong
            </p>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-500">
              Buat soal baru dengan Gemini AI atau impor dari dokumen PDF/DOCX,
              lalu simpan ke Bank Soal agar dapat disusun menjadi paket ujian.
            </p>
            <button
              type="button"
              onClick={onNavigateGenerate}
              className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700"
            >
              Buat Soal dengan AI
            </button>
          </div>
        ) : !hasActiveFilter ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <Filter className="h-6 w-6" />
            </div>
            <p className="mt-3 text-sm font-semibold text-slate-900">
              Filter Soal Terlebih Dahulu
            </p>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-500">
              Tersedia {bankQuestions.length} butir soal di Bank Soal. Pilih
              Mata Pelajaran, Kelas / Fase, Materi, atau masukkan kata kunci
              pencarian di atas untuk menampilkan soal.
            </p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <p className="text-sm font-semibold text-slate-800">
              Tidak ada soal yang cocok dengan filter
            </p>
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setSubjectFilter("all");
                setGradeFilter("all");
                setTopicFilter("all");
              }}
              className="mt-3 text-xs font-semibold text-blue-600 hover:text-blue-700"
            >
              Reset Semua Filter
            </button>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
              <button
                type="button"
                onClick={toggleSelectAllFiltered}
                className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 hover:text-slate-900"
              >
                {allFilteredSelected ? (
                  <CheckSquare className="h-4 w-4 text-blue-600" />
                ) : (
                  <Square className="h-4 w-4 text-slate-400" />
                )}
                <span>Pilih Semua yang Tampil ({filtered.length})</span>
              </button>
            </div>

            <div className="divide-y divide-slate-100">
              {filtered.map((q, idx) => {
                const isSelected = selectedIds.includes(q.id);
                return (
                  <div
                    key={q.id}
                    className={`flex items-start gap-3.5 px-5 py-4 transition-colors ${
                      isSelected ? "bg-blue-50/40" : "hover:bg-slate-50/70"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleSelect(q.id)}
                      className="mt-1 shrink-0 text-slate-500 hover:text-blue-600"
                      aria-label={`Pilih soal ${idx + 1}`}
                    >
                      {isSelected ? (
                        <CheckSquare className="h-4 w-4 text-blue-600" />
                      ) : (
                        <Square className="h-4 w-4 text-slate-400" />
                      )}
                    </button>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-semibold text-slate-800">
                          {q.subject}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{q.grade}</span>
                        <span aria-hidden="true">·</span>
                        <span>{q.topic}</span>
                        <span aria-hidden="true">·</span>
                        <span>{q.type}</span>
                        <span aria-hidden="true">·</span>
                        <span>{q.difficulty}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          Bobot {q.weight}
                        </span>
                      </div>

                      <p className="mt-1.5 text-sm leading-relaxed text-slate-900">
                        {q.stem}
                      </p>

                      {q.options.length > 0 && (
                        <div className="mt-2 grid grid-cols-1 gap-1 text-xs text-slate-600 sm:grid-cols-2">
                          {q.options.map((opt, optIdx) => (
                            <div key={optIdx} className="truncate">
                              <span className="font-mono font-semibold text-slate-500">
                                {q.type === "Benar/Salah"
                                  ? "•"
                                  : `${OPTION_LETTERS[optIdx] || optIdx + 1}.`}
                              </span>{" "}
                              {opt}
                            </div>
                          ))}
                        </div>
                      )}

                      <p className="mt-2 text-xs text-slate-600">
                        <span className="font-semibold text-slate-800">
                          Kunci:
                        </span>{" "}
                        <span className="text-blue-700">
                          {q.answerKey || "(Belum diisi)"}
                        </span>
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setEditingQuestion({ ...q })}
                        className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-blue-600"
                        aria-label="Edit soal"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteIds([q.id])}
                        className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-red-50 hover:text-red-600"
                        aria-label="Hapus soal"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>

      {/* Edit Bank Question Modal */}
      {editingQuestion && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-display text-base font-bold text-slate-900">
                Edit Soal di Bank Soal
              </h3>
              <button
                type="button"
                onClick={() => setEditingQuestion(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Mata Pelajaran
                  </label>
                  <input
                    type="text"
                    value={editingQuestion.subject}
                    onChange={(e) =>
                      setEditingQuestion({
                        ...editingQuestion,
                        subject: e.target.value,
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Kelas / Fase
                  </label>
                  <input
                    type="text"
                    value={editingQuestion.grade}
                    onChange={(e) =>
                      setEditingQuestion({
                        ...editingQuestion,
                        grade: e.target.value,
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Materi
                  </label>
                  <input
                    type="text"
                    value={editingQuestion.topic}
                    onChange={(e) =>
                      setEditingQuestion({
                        ...editingQuestion,
                        topic: e.target.value,
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Jenis Soal
                  </label>
                  <select
                    value={editingQuestion.type}
                    onChange={(e) => {
                      const nextType = e.target.value as QuestionType;
                      let nextOptions = editingQuestion.options;
                      if (nextType === "Benar/Salah") {
                        nextOptions = ["Benar", "Salah"];
                      } else if (
                        nextType === "Isian Singkat" ||
                        nextType === "Uraian"
                      ) {
                        nextOptions = [];
                      } else if (nextOptions.length < 2) {
                        nextOptions = ["Opsi A", "Opsi B", "Opsi C", "Opsi D"];
                      }
                      setEditingQuestion({
                        ...editingQuestion,
                        type: nextType,
                        options: nextOptions,
                      });
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  >
                    {QUESTION_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Kesulitan
                  </label>
                  <select
                    value={editingQuestion.difficulty}
                    onChange={(e) =>
                      setEditingQuestion({
                        ...editingQuestion,
                        difficulty: e.target.value as DifficultyLevel,
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  >
                    {DIFFICULTIES.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Bobot Nilai
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={editingQuestion.weight}
                    onChange={(e) =>
                      setEditingQuestion({
                        ...editingQuestion,
                        weight: Math.max(1, Number(e.target.value) || 1),
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-sm tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Pertanyaan
                </label>
                <textarea
                  rows={3}
                  value={editingQuestion.stem}
                  onChange={(e) =>
                    setEditingQuestion({
                      ...editingQuestion,
                      stem: e.target.value,
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              {editingQuestion.options.length > 0 && (
                <div className="space-y-2">
                  <span className="block text-xs font-semibold text-slate-700">
                    Pilihan Jawaban
                  </span>
                  {editingQuestion.options.map((opt, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <span className="w-5 font-mono text-xs font-semibold text-slate-500">
                        {OPTION_LETTERS[idx] || idx + 1}.
                      </span>
                      <input
                        type="text"
                        value={opt}
                        onChange={(e) => {
                          const next = [...editingQuestion.options];
                          next[idx] = e.target.value;
                          setEditingQuestion({
                            ...editingQuestion,
                            options: next,
                          });
                        }}
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                      />
                    </div>
                  ))}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Kunci Jawaban
                </label>
                <input
                  type="text"
                  value={editingQuestion.answerKey}
                  onChange={(e) =>
                    setEditingQuestion({
                      ...editingQuestion,
                      answerKey: e.target.value,
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Pembahasan
                </label>
                <textarea
                  rows={2}
                  value={editingQuestion.explanation}
                  onChange={(e) =>
                    setEditingQuestion({
                      ...editingQuestion,
                      explanation: e.target.value,
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2.5 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setEditingQuestion(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  onUpdateBankQuestion({
                    ...editingQuestion,
                    updatedAt: new Date().toISOString(),
                  });
                  setEditingQuestion(null);
                  onNotify("success", "Soal Diperbarui");
                }}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
              >
                Simpan Perubahan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete Modal */}
      <ConfirmModal
        open={confirmDeleteIds !== null}
        title="Hapus Soal dari Bank Soal?"
        message={
          confirmDeleteIds && confirmDeleteIds.length > 1
            ? `Anda akan menghapus ${confirmDeleteIds.length} butir soal dari Bank Soal lokal. Tindakan ini tidak dapat dibatalkan.`
            : "Anda akan menghapus butir soal ini dari Bank Soal lokal. Tindakan ini tidak dapat dibatalkan."
        }
        confirmLabel="Ya, Hapus"
        variant="danger"
        onCancel={() => setConfirmDeleteIds(null)}
        onConfirm={() => {
          if (confirmDeleteIds) {
            onDeleteBankQuestions(confirmDeleteIds);
            setSelectedIds((prev) =>
              prev.filter((id) => !confirmDeleteIds.includes(id))
            );
          }
          setConfirmDeleteIds(null);
        }}
      />
    </div>
  );
}
