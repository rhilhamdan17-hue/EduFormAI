import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  CheckCircle2,
  Download,
  Eye,
  FileCode,
  FileSpreadsheet,
  FileText,
  Loader2,
  Plus,
  Printer,
  Sparkles,
  Trash2,
  Wrench,
} from "lucide-react";
import { analyzeQuestionViaApi } from "../lib/api";
import {
  detectEducationLevel,
  getOptionCountForLevel,
} from "../lib/educationLevel";
import {
  exportExamToDocx,
  exportExamToJson,
  exportExamToPdf,
  exportExamToTxt,
} from "../lib/exporters";
import type {
  DifficultyLevel,
  ExamDocumentMeta,
  QuestionAnalysisResult,
  QuestionItem,
  QuestionType,
} from "../types/question";
import { ConfirmModal } from "./ConfirmModal";

interface PreviewEditorViewProps {
  questions: QuestionItem[];
  examMeta: ExamDocumentMeta;
  onChangeExamMeta: (meta: ExamDocumentMeta) => void;
  onChangeQuestions: (next: QuestionItem[]) => void;
  onSaveAllToBank: (items: QuestionItem[]) => void;
  onGoToGoogleForm: () => void;
  onRecordExport: (format: string, count: number) => void;
  onRecordAnalyze: () => void;
  onNotify: (
    type: "success" | "error" | "info",
    title: string,
    message?: string
  ) => void;
}

type EditorTab = "editor" | "preview" | "export";

const QUESTION_TYPES: QuestionType[] = [
  "Pilihan Ganda",
  "Pilihan Ganda Kompleks",
  "Benar/Salah",
  "Isian Singkat",
  "Uraian",
];
const DIFFICULTIES: DifficultyLevel[] = ["Mudah", "Sedang", "Sulit"];
const OPTION_LETTERS = ["A", "B", "C", "D", "E", "F"];

export function PreviewEditorView({
  questions,
  examMeta,
  onChangeExamMeta,
  onChangeQuestions,
  onSaveAllToBank,
  onGoToGoogleForm,
  onRecordExport,
  onRecordAnalyze,
  onNotify,
}: PreviewEditorViewProps) {
  const [activeTab, setActiveTab] = useState<EditorTab>("editor");
  const [includeAnswerKey, setIncludeAnswerKey] = useState(true);
  const [analyzingId, setAnalyzingId] = useState<string | null>(null);
  const [analysisResults, setAnalysisResults] = useState<
    Record<string, QuestionAnalysisResult>
  >({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [isExportingDocx, setIsExportingDocx] = useState(false);

  const updateQuestion = (id: string, patch: Partial<QuestionItem>) => {
    onChangeQuestions(
      questions.map((q) =>
        q.id === id
          ? { ...q, ...patch, updatedAt: new Date().toISOString() }
          : q
      )
    );
  };

  const getDefaultOptionsForExam = () => {
    const level = detectEducationLevel(examMeta.grade, examMeta.schoolName);
    const count = getOptionCountForLevel(level);
    return OPTION_LETTERS.slice(0, count).map((l) => `Pilihan ${l}`);
  };

  const handleChangeType = (q: QuestionItem, nextType: QuestionType) => {
    let nextOptions = [...q.options];
    let nextAnswer = q.answerKey;
    if (nextType === "Benar/Salah") {
      nextOptions = ["Benar", "Salah"];
      if (nextAnswer !== "Benar" && nextAnswer !== "Salah") {
        nextAnswer = "Benar";
      }
    } else if (nextType === "Isian Singkat" || nextType === "Uraian") {
      nextOptions = [];
    } else if (nextOptions.length < 2) {
      nextOptions = getDefaultOptionsForExam();
    }
    updateQuestion(q.id, {
      type: nextType,
      options: nextOptions,
      answerKey: nextAnswer,
    });
  };

  const handleMove = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= questions.length) return;
    const copy = [...questions];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    onChangeQuestions(copy);
  };

  const handleAddManualQuestion = () => {
    const now = new Date().toISOString();
    const id =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `man_${Date.now()}`;
    const newItem: QuestionItem = {
      id,
      stem: "Tuliskan pertanyaan baru di sini...",
      type: "Pilihan Ganda",
      options: getDefaultOptionsForExam(),
      answerKey: "A",
      explanation: "",
      difficulty: "Sedang",
      weight: 10,
      subject: examMeta.subject || "Umum",
      grade: examMeta.grade || "Umum",
      topic: "Tambahan Manual",
      source: "manual",
      createdAt: now,
      updatedAt: now,
    };
    onChangeQuestions([...questions, newItem]);
  };

  const handleAnalyzeQuestion = async (q: QuestionItem) => {
    setAnalyzingId(q.id);
    try {
      const result = await analyzeQuestionViaApi(q);
      setAnalysisResults((prev) => ({ ...prev, [q.id]: result }));
      onRecordAnalyze();
      onNotify(
        "success",
        "Analisis AI Selesai",
        "Saran perbaikan soal siap ditinjau."
      );
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Gagal menganalisis soal.";
      onNotify("error", "Analisis Gagal", message);
    } finally {
      setAnalyzingId(null);
    }
  };

  const handleApplyImprovement = (q: QuestionItem) => {
    const result = analysisResults[q.id];
    if (!result) return;
    updateQuestion(q.id, {
      stem: result.improvedQuestion.stem,
      options: result.improvedQuestion.options,
      answerKey: result.improvedQuestion.answerKey,
      explanation: result.improvedQuestion.explanation,
      difficulty: result.improvedQuestion.difficulty,
      needsVerification: false,
      verificationReason: "",
    });
    setAnalysisResults((prev) => {
      const next = { ...prev };
      delete next[q.id];
      return next;
    });
    onNotify("success", "Perbaikan AI Diterapkan");
  };

  const handleExport = async (format: "pdf" | "docx" | "json" | "txt") => {
    if (questions.length === 0) {
      onNotify("error", "Tidak Ada Soal", "Tambahkan minimal 1 soal sebelum mengekspor.");
      return;
    }

    try {
      if (format === "pdf") {
        exportExamToPdf(questions, examMeta, includeAnswerKey);
      } else if (format === "docx") {
        setIsExportingDocx(true);
        await exportExamToDocx(questions, examMeta, includeAnswerKey);
      } else if (format === "json") {
        exportExamToJson(questions, examMeta, includeAnswerKey);
      } else {
        exportExamToTxt(questions, examMeta, includeAnswerKey);
      }
      onRecordExport(format.toUpperCase(), questions.length);
      onNotify(
        "success",
        `Ekspor ${format.toUpperCase()} Berhasil`,
        "Dokumen soal telah diunduh."
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Gagal mengekspor dokumen.";
      onNotify("error", "Ekspor Gagal", msg);
    } finally {
      setIsExportingDocx(false);
    }
  };

  const totalWeight = questions.reduce((sum, q) => sum + (q.weight || 0), 0);

  return (
    <div className="space-y-6">
      {/* Top Toolbar & Segmented Tabs */}
      <div className="no-print flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setActiveTab("editor")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              activeTab === "editor"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Wrench className="h-3.5 w-3.5" />
            <span>Editor Soal</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("preview")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              activeTab === "preview"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            <span>Pratinjau Lembar Ujian</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("export")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              activeTab === "export"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Download className="h-3.5 w-3.5" />
            <span>Ekspor Soal</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 font-mono text-xs text-slate-500 tabular-nums">
            {questions.length} soal · Total Bobot {totalWeight}
          </span>
          <button
            type="button"
            onClick={() => onSaveAllToBank(questions)}
            disabled={questions.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            <BookmarkPlus className="h-3.5 w-3.5 text-blue-600" />
            <span>Simpan ke Bank</span>
          </button>
          <button
            type="button"
            onClick={handleAddManualQuestion}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Tambah Soal</span>
          </button>
          <button
            type="button"
            onClick={onGoToGoogleForm}
            disabled={questions.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B192C] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-blue-400" />
            <span>Buat Google Form</span>
          </button>
        </div>
      </div>

      {/* Exam Metadata Identity Panel */}
      <section className="no-print rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="font-display text-sm font-bold text-slate-900">
          Identitas Lembar Ujian
        </h2>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="block text-xs font-medium text-slate-600">
              Nama Sekolah
            </label>
            <input
              type="text"
              value={examMeta.schoolName}
              onChange={(e) =>
                onChangeExamMeta({ ...examMeta, schoolName: e.target.value })
              }
              placeholder="Contoh: SMK Negeri 1..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">
              Mata Pelajaran
            </label>
            <input
              type="text"
              value={examMeta.subject}
              onChange={(e) =>
                onChangeExamMeta({ ...examMeta, subject: e.target.value })
              }
              placeholder="Contoh: Matematika"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">
              Kelas / Fase
            </label>
            <input
              type="text"
              value={examMeta.grade}
              onChange={(e) =>
                onChangeExamMeta({ ...examMeta, grade: e.target.value })
              }
              placeholder="Contoh: Kelas XI / Fase F"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">
              Nama Guru
            </label>
            <input
              type="text"
              value={examMeta.teacherName}
              onChange={(e) =>
                onChangeExamMeta({ ...examMeta, teacherName: e.target.value })
              }
              placeholder="Contoh: Nama Guru"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-600">
              Judul Ujian
            </label>
            <input
              type="text"
              value={examMeta.examTitle}
              onChange={(e) =>
                onChangeExamMeta({ ...examMeta, examTitle: e.target.value })
              }
              placeholder="Contoh: Penilaian Harian / Evaluasi"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">
              Petunjuk Pengerjaan
            </label>
            <textarea
              rows={2}
              value={examMeta.instructions}
              onChange={(e) =>
                onChangeExamMeta({ ...examMeta, instructions: e.target.value })
              }
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>
      </section>

      {/* TAB 1: EDITOR SOAL */}
      {activeTab === "editor" && (
        <section className="space-y-4">
          {questions.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white px-6 py-16 text-center">
              <p className="text-sm font-semibold text-slate-900">
                Belum ada soal di lembar kerja editor
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Tambahkan soal manual, buat soal lewat menu Generate Soal,
                impor dokumen, atau pilih paket soal dari Bank Soal.
              </p>
              <button
                type="button"
                onClick={handleAddManualQuestion}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Plus className="h-4 w-4" />
                <span>Tambah Soal Manual</span>
              </button>
            </div>
          ) : (
            <>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(true)}
                  className="text-xs font-medium text-red-600 hover:text-red-700"
                >
                  Kosongkan Lembar Kerja
                </button>
              </div>

              {questions.map((q, idx) => {
                const analysis = analysisResults[q.id];
                const isAnalyzing = analyzingId === q.id;
                return (
                  <article
                    key={q.id}
                    className="rounded-xl border border-slate-200 bg-white p-5"
                  >
                    {/* Card Header Controls */}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                          Nomor {idx + 1}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{q.subject}</span>
                        <span aria-hidden="true">·</span>
                        <span>{q.grade}</span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleAnalyzeQuestion(q)}
                          disabled={isAnalyzing}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100 disabled:opacity-60"
                        >
                          {isAnalyzing ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Sparkles className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {isAnalyzing
                              ? "Menganalisis..."
                              : "Analisis & Perbaiki AI"}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleMove(idx, -1)}
                          disabled={idx === 0}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                          aria-label="Pindahkan ke atas"
                        >
                          <ArrowUp className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMove(idx, 1)}
                          disabled={idx === questions.length - 1}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                          aria-label="Pindahkan ke bawah"
                        >
                          <ArrowDown className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(q.id)}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                          aria-label="Hapus soal"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {/* Settings Row */}
                    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-600">
                          Jenis Soal
                        </label>
                        <select
                          value={q.type}
                          onChange={(e) =>
                            handleChangeType(q, e.target.value as QuestionType)
                          }
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900"
                        >
                          {QUESTION_TYPES.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-600">
                          Tingkat Kesulitan
                        </label>
                        <select
                          value={q.difficulty}
                          onChange={(e) =>
                            updateQuestion(q.id, {
                              difficulty: e.target.value as DifficultyLevel,
                            })
                          }
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900"
                        >
                          {DIFFICULTIES.map((d) => (
                            <option key={d} value={d}>
                              {d}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-600">
                          Bobot Nilai
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={q.weight}
                          onChange={(e) =>
                            updateQuestion(q.id, {
                              weight: Math.max(1, Number(e.target.value) || 1),
                            })
                          }
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-sm tabular-nums"
                        />
                      </div>
                    </div>

                    {/* Stem */}
                    <div className="mt-3.5">
                      <label className="block text-xs font-medium text-slate-600">
                        Pertanyaan
                      </label>
                      <textarea
                        rows={3}
                        value={q.stem}
                        onChange={(e) =>
                          updateQuestion(q.id, { stem: e.target.value })
                        }
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                      />
                    </div>

                    {/* Options */}
                    {(q.type === "Pilihan Ganda" ||
                      q.type === "Pilihan Ganda Kompleks" ||
                      q.type === "Benar/Salah") && (
                      <div className="mt-3.5 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-medium text-slate-600">
                            Opsi Jawaban
                          </span>
                          {q.type !== "Benar/Salah" && q.options.length < 6 && (
                            <button
                              type="button"
                              onClick={() =>
                                updateQuestion(q.id, {
                                  options: [
                                    ...q.options,
                                    `Pilihan ${OPTION_LETTERS[q.options.length] || q.options.length + 1}`,
                                  ],
                                })
                              }
                              className="text-xs font-semibold text-blue-600 hover:text-blue-700"
                            >
                              + Tambah Opsi
                            </button>
                          )}
                        </div>
                        <div className="space-y-2">
                          {q.options.map((opt, optIdx) => (
                            <div
                              key={optIdx}
                              className="flex items-center gap-2"
                            >
                              <span className="w-6 shrink-0 font-mono text-xs font-semibold text-slate-500">
                                {q.type === "Benar/Salah"
                                  ? "•"
                                  : `${OPTION_LETTERS[optIdx] || optIdx + 1}.`}
                              </span>
                              <input
                                type="text"
                                value={opt}
                                onChange={(e) => {
                                  const next = [...q.options];
                                  next[optIdx] = e.target.value;
                                  updateQuestion(q.id, { options: next });
                                }}
                                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                              />
                              {q.type !== "Benar/Salah" &&
                                q.options.length > 2 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const next = q.options.filter(
                                        (_, i) => i !== optIdx
                                      );
                                      updateQuestion(q.id, { options: next });
                                    }}
                                    className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                                    aria-label="Hapus opsi"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Answer Key & Explanation */}
                    <div className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-medium text-slate-600">
                          Kunci Jawaban
                        </label>
                        <input
                          type="text"
                          value={q.answerKey}
                          onChange={(e) =>
                            updateQuestion(q.id, { answerKey: e.target.value })
                          }
                          placeholder="Contoh: A atau Benar atau kata kunci"
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-600">
                          Pembahasan
                        </label>
                        <textarea
                          rows={2}
                          value={q.explanation}
                          onChange={(e) =>
                            updateQuestion(q.id, {
                              explanation: e.target.value,
                            })
                          }
                          placeholder="Pembahasan atau rubrik penilaian..."
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                        />
                      </div>
                    </div>

                    {/* AI Analysis Result Panel */}
                    {analysis && (
                      <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50/70 p-4 text-xs">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="font-semibold text-blue-950">
                              Hasil Telaah AI
                            </p>
                            <p className="mt-1 leading-relaxed text-slate-700">
                              {analysis.feedback}
                            </p>
                          </div>
                        </div>

                        {analysis.issues.length > 0 && (
                          <ul className="mt-2 list-disc space-y-1 pl-4 text-slate-700">
                            {analysis.issues.map((issue, i) => (
                              <li key={i}>{issue}</li>
                            ))}
                          </ul>
                        )}

                        <div className="mt-3 rounded-lg border border-blue-200 bg-white p-3">
                          <p className="font-semibold text-slate-900">
                            Saran Pertanyaan Perbaikan:
                          </p>
                          <p className="mt-1 text-sm text-slate-800">
                            {analysis.improvedQuestion.stem}
                          </p>
                          <p className="mt-1.5 text-slate-600">
                            Kunci:{" "}
                            <span className="font-semibold text-blue-700">
                              {analysis.improvedQuestion.answerKey}
                            </span>
                          </p>
                        </div>

                        <div className="mt-3 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleApplyImprovement(q)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Terapkan Perbaikan</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setAnalysisResults((prev) => {
                                const next = { ...prev };
                                delete next[q.id];
                                return next;
                              })
                            }
                            className="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-blue-100"
                          >
                            Abaikan
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </>
          )}
        </section>
      )}

      {/* TAB 2: PRATINJAU LEMBAR UJIAN */}
      {activeTab === "preview" && (
        <div className="space-y-4">
          <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-3.5">
            <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-medium text-slate-800">
              <input
                type="checkbox"
                checked={includeAnswerKey}
                onChange={(e) => setIncludeAnswerKey(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
              <span>Sertakan Lembar Kunci Jawaban &amp; Pembahasan</span>
            </label>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                disabled={questions.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <Printer className="h-4 w-4" />
                <span>Cetak</span>
              </button>
              <button
                type="button"
                onClick={() => void handleExport("pdf")}
                disabled={questions.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                <Download className="h-4 w-4" />
                <span>Unduh PDF</span>
              </button>
              <button
                type="button"
                onClick={() => void handleExport("docx")}
                disabled={questions.length === 0 || isExportingDocx}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B192C] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                <FileText className="h-4 w-4" />
                <span>{isExportingDocx ? "Menyiapkan..." : "Unduh DOCX"}</span>
              </button>
            </div>
          </div>

          {questions.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
              Belum ada soal untuk ditampilkan pada pratinjau lembar ujian.
            </div>
          ) : (
            <div className="print-only-sheet mx-auto max-w-4xl rounded-xl border border-slate-200 bg-white p-8 shadow-sm sm:p-12">
              {/* Exam Paper Header */}
              <div className="border-b-2 border-slate-900 pb-4 text-center">
                <h2 className="font-display text-lg font-extrabold uppercase tracking-wide text-slate-950">
                  {examMeta.schoolName || "NAMA SEKOLAH"}
                </h2>
                <p className="mt-1 text-sm font-bold uppercase text-slate-800">
                  {examMeta.examTitle || "LEMBAR EVALUASI PEMBELAJARAN"}
                </p>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-x-8 gap-y-1.5 border-b border-slate-300 pb-4 text-xs text-slate-800 sm:grid-cols-2">
                <div className="flex justify-between gap-2">
                  <span className="font-semibold">Mata Pelajaran</span>
                  <span>: {examMeta.subject || "-"}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="font-semibold">Guru Pengampu</span>
                  <span>: {examMeta.teacherName || "-"}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="font-semibold">Kelas / Fase</span>
                  <span>: {examMeta.grade || "-"}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="font-semibold">Jumlah Soal</span>
                  <span className="tabular-nums">
                    : {questions.length} butir
                  </span>
                </div>
              </div>

              {examMeta.instructions.trim() && (
                <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50/60 p-3.5 text-xs text-slate-800">
                  <p className="font-bold text-slate-900">
                    Petunjuk Pengerjaan:
                  </p>
                  <p className="mt-1 whitespace-pre-line leading-relaxed">
                    {examMeta.instructions.trim()}
                  </p>
                </div>
              )}

              {/* Questions Sheet */}
              <ol className="mt-6 space-y-5">
                {questions.map((q, idx) => (
                  <li key={q.id} className="text-sm leading-relaxed text-slate-950">
                    <div className="flex items-start gap-2.5">
                      <span className="w-6 shrink-0 font-semibold tabular-nums">
                        {idx + 1}.
                      </span>
                      <div className="min-w-0 flex-1">
                        <p>{q.stem}</p>
                        {q.options.length > 0 ? (
                          <ul className="mt-2 space-y-1">
                            {q.options.map((opt, optIdx) => (
                              <li
                                key={optIdx}
                                className="flex items-start gap-2 text-sm"
                              >
                                <span className="w-5 shrink-0 font-medium">
                                  {q.type === "Benar/Salah"
                                    ? "[ ]"
                                    : `${OPTION_LETTERS[optIdx] || optIdx + 1}.`}
                                </span>
                                <span>{opt}</span>
                              </li>
                            ))}
                          </ul>
                        ) : q.type === "Isian Singkat" ? (
                          <div className="mt-3 border-b border-dotted border-slate-400 pb-2 text-xs text-slate-400">
                            Jawaban:
                          </div>
                        ) : (
                          <div className="mt-3 space-y-4">
                            <div className="border-b border-dotted border-slate-300 pt-3" />
                            <div className="border-b border-dotted border-slate-300 pt-3" />
                          </div>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ol>

              {/* Separate Answer Key Section */}
              {includeAnswerKey && (
                <div className="print-page-break mt-12 border-t-2 border-dashed border-slate-300 pt-8">
                  <div className="text-center">
                    <h3 className="font-display text-base font-bold uppercase text-slate-950">
                      Lembar Kunci Jawaban dan Pembahasan
                    </h3>
                    <p className="mt-1 text-xs text-slate-600">
                      {examMeta.subject || "-"} · {examMeta.grade || "-"} ·{" "}
                      {examMeta.schoolName || "-"}
                    </p>
                  </div>

                  <div className="mt-6 divide-y divide-slate-200">
                    {questions.map((q, idx) => (
                      <div key={q.id} className="py-3 text-xs">
                        <p className="font-semibold text-slate-900">
                          <span className="tabular-nums">{idx + 1}.</span>{" "}
                          Kunci Jawaban:{" "}
                          <span className="text-blue-700">
                            {q.answerKey || "(Belum ditentukan)"}
                          </span>{" "}
                          <span className="font-normal text-slate-500 tabular-nums">
                            (Bobot {q.weight} · {q.difficulty})
                          </span>
                        </p>
                        {q.explanation.trim() && (
                          <p className="mt-1 leading-relaxed text-slate-700">
                            Pembahasan: {q.explanation.trim()}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: EKSPOR DOKUMEN */}
      {activeTab === "export" && (
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                Ekspor Dokumen Ujian
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Unduh lembar soal siap cetak lengkap dengan identitas sekolah,
                petunjuk pengerjaan, dan lembar kunci jawaban terpisah.
              </p>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-800">
              <input
                type="checkbox"
                checked={includeAnswerKey}
                onChange={(e) => setIncludeAnswerKey(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
              <span>Sertakan Kunci Jawaban Terpisah</span>
            </label>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="flex flex-col justify-between rounded-xl border border-slate-200 p-5">
              <div>
                <FileText className="h-6 w-6 text-red-600" />
                <h3 className="mt-3 font-display text-base font-bold text-slate-900">
                  Dokumen PDF
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  Format siap cetak ukuran A4 dengan tata letak rapi dan halaman
                  kunci jawaban terpisah.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleExport("pdf")}
                disabled={questions.length === 0}
                className="mt-5 w-full rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
              >
                Ekspor PDF (.pdf)
              </button>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-slate-200 p-5">
              <div>
                <FileText className="h-6 w-6 text-blue-600" />
                <h3 className="mt-3 font-display text-base font-bold text-slate-900">
                  Microsoft Word
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  Dokumen DOCX yang mudah diedit ulang di Microsoft Word atau
                  LibreOffice Writer.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleExport("docx")}
                disabled={questions.length === 0 || isExportingDocx}
                className="mt-5 w-full rounded-lg bg-[#0B192C] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50"
              >
                {isExportingDocx ? "Menyiapkan DOCX..." : "Ekspor Word (.docx)"}
              </button>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-slate-200 p-5">
              <div>
                <FileCode className="h-6 w-6 text-slate-700" />
                <h3 className="mt-3 font-display text-base font-bold text-slate-900">
                  Format JSON
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  Data terstruktur untuk pertukaran antar perangkat atau cadangan
                  paket soal.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleExport("json")}
                disabled={questions.length === 0}
                className="mt-5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50"
              >
                Ekspor JSON (.json)
              </button>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-slate-200 p-5">
              <div>
                <FileText className="h-6 w-6 text-slate-600" />
                <h3 className="mt-3 font-display text-base font-bold text-slate-900">
                  Teks Polos (TXT)
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  Naskah soal teks sederhana yang ringan untuk disalin ke
                  platform ujian daring.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleExport("txt")}
                disabled={questions.length === 0}
                className="mt-5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50"
              >
                Ekspor Teks (.txt)
              </button>
            </div>
          </div>
        </section>
      )}

      <ConfirmModal
        open={confirmDeleteId !== null}
        title="Hapus Butir Soal?"
        message="Butir soal ini akan dihapus dari lembar kerja editor saat ini."
        confirmLabel="Ya, Hapus"
        variant="danger"
        onCancel={() => setConfirmDeleteId(null)}
        onConfirm={() => {
          if (confirmDeleteId) {
            onChangeQuestions(questions.filter((q) => q.id !== confirmDeleteId));
          }
          setConfirmDeleteId(null);
        }}
      />

      <ConfirmModal
        open={confirmClearAll}
        title="Kosongkan Lembar Kerja Editor?"
        message="Seluruh soal pada lembar kerja Preview/Editor saat ini akan dihapus. Soal yang sudah disimpan di Bank Soal tidak akan terpengaruh."
        confirmLabel="Ya, Kosongkan"
        variant="danger"
        onCancel={() => setConfirmClearAll(false)}
        onConfirm={() => {
          onChangeQuestions([]);
          setConfirmClearAll(false);
        }}
      />
    </div>
  );
}
