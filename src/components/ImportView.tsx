import { useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  BookmarkPlus,
  CheckCircle2,
  FileEdit,
  FileText,
  FileUp,
  Loader2,
  Trash2,
} from "lucide-react";
import type { QuestionItem } from "../types/question";

interface ImportViewProps {
  importedQuestions: QuestionItem[];
  importSummary: {
    fileName: string;
    summary: string;
    detectedSubject: string;
    detectedGrade: string;
  } | null;
  isImporting: boolean;
  errorMsg: string | null;
  onUploadFile: (file: File) => Promise<void>;
  onUpdateImportedQuestion: (updated: QuestionItem) => void;
  onRemoveImportedQuestion: (id: string) => void;
  onClearImported: () => void;
  onSaveToBank: (items: QuestionItem[]) => void;
  onOpenInEditor: (items: QuestionItem[]) => void;
}

const OPTION_LETTERS = ["A", "B", "C", "D", "E", "F"];
const ACCEPTED_EXT = [".pdf", ".doc", ".docx"];

export function ImportView({
  importedQuestions,
  importSummary,
  isImporting,
  errorMsg,
  onUploadFile,
  onUpdateImportedQuestion,
  onRemoveImportedQuestion,
  onClearImported,
  onSaveToBank,
  onOpenInEditor,
}: ImportViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [savedFlag, setSavedFlag] = useState(false);

  const validateAndUpload = async (file: File) => {
    setLocalError(null);
    const lower = file.name.toLowerCase();
    const valid = ACCEPTED_EXT.some((ext) => lower.endsWith(ext));
    if (!valid) {
      setLocalError(
        "Format file tidak didukung. Gunakan berkas berformat PDF, DOC, atau DOCX."
      );
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setLocalError("Ukuran berkas melebihi batas maksimum 20 MB.");
      return;
    }
    setSavedFlag(false);
    await onUploadFile(file);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void validateAndUpload(file);
    }
    e.target.value = "";
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void validateAndUpload(file);
    }
  };

  const needVerificationCount = importedQuestions.filter(
    (q) => q.needsVerification
  ).length;

  const handleMarkVerified = (q: QuestionItem) => {
    onUpdateImportedQuestion({
      ...q,
      needsVerification: false,
      verificationReason: "",
      updatedAt: new Date().toISOString(),
    });
  };

  const handleSaveAll = () => {
    if (importedQuestions.length === 0) return;
    onSaveToBank(importedQuestions);
    setSavedFlag(true);
  };

  return (
    <div className="space-y-6">
      {/* Upload Section */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="max-w-2xl">
          <h2 className="font-display text-lg font-bold text-slate-900">
            Import Dokumen Soal (PDF, DOC, DOCX)
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-600">
            Unggah naskah soal yang sudah ada. Sistem akan membaca teks dokumen
            (termasuk OCR otomatis untuk PDF hasil pindaian), mengekstrak
            pertanyaan beserta opsi jawaban, dan menandai butir soal yang belum
            memiliki kunci jawaban agar dapat Anda verifikasi terlebih dahulu.
          </p>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
          className={`mt-5 flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
            dragOver
              ? "border-blue-600 bg-blue-50/60"
              : "border-slate-300 bg-slate-50/70 hover:border-slate-400"
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            onChange={handleFileChange}
            className="hidden"
          />

          {isImporting ? (
            <div className="flex flex-col items-center">
              <Loader2 className="h-9 w-9 animate-spin text-blue-600" />
              <p className="mt-3 text-sm font-semibold text-slate-900">
                Sedang membaca dan mengekstrak dokumen...
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Proses OCR dan penyusunan struktur soal membutuhkan beberapa
                detik.
              </p>
            </div>
          ) : (
            <>
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                <FileUp className="h-6 w-6" />
              </div>
              <p className="mt-3 text-sm font-semibold text-slate-900">
                Seret dan lepaskan berkas soal di sini
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Mendukung format PDF (teks &amp; scan OCR), DOC, dan DOCX hingga
                20 MB
              </p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="mt-4 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700"
              >
                <FileText className="h-4 w-4" />
                <span>Pilih Berkas dari Perangkat</span>
              </button>
            </>
          )}
        </div>

        {(localError || errorMsg) && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm text-red-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <span>{localError || errorMsg}</span>
          </div>
        )}
      </section>

      {/* Extracted Results */}
      {importSummary && (
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex flex-col gap-4 border-b border-slate-100 pb-5 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="font-semibold text-slate-800">
                  {importSummary.fileName}
                </span>
                {importSummary.detectedSubject && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{importSummary.detectedSubject}</span>
                  </>
                )}
                {importSummary.detectedGrade && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{importSummary.detectedGrade}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {importedQuestions.length} butir diekstrak
                </span>
              </div>
              <h3 className="mt-1 font-display text-lg font-bold text-slate-900">
                Hasil Ekstraksi untuk Diperiksa Guru
              </h3>
              {importSummary.summary && (
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {importSummary.summary}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleSaveAll}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
              >
                {savedFlag ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                ) : (
                  <BookmarkPlus className="h-4 w-4 text-blue-600" />
                )}
                <span>
                  {savedFlag ? "Tersimpan di Bank" : "Simpan ke Bank Soal"}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onOpenInEditor(importedQuestions)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B192C] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap"
              >
                <FileEdit className="h-4 w-4" />
                <span>Buka di Editor & Preview</span>
              </button>
              <button
                type="button"
                onClick={onClearImported}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 transition-colors hover:bg-red-50 hover:text-red-700 whitespace-nowrap"
              >
                <Trash2 className="h-4 w-4" />
                <span>Bersihkan</span>
              </button>
            </div>
          </div>

          {needVerificationCount > 0 && (
            <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <span>
                Terdapat{" "}
                <strong className="tabular-nums">
                  {needVerificationCount} butir soal
                </strong>{" "}
                dengan status <strong>Perlu Verifikasi</strong> (misalnya kunci
                jawaban tidak tercantum di dokumen atau hasil OCR perlu
                dipastikan). Sistem tidak mengarang kunci jawaban secara
                otomatis.
              </span>
            </div>
          )}

          <div className="divide-y divide-slate-200">
            {importedQuestions.map((q, idx) => (
              <div key={q.id} className="py-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      Soal {idx + 1}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{q.type}</span>
                    <span aria-hidden="true">·</span>
                    <span>{q.difficulty}</span>
                  </div>

                  <div className="flex items-center gap-2">
                    {q.needsVerification ? (
                      <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900">
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                        <span>Perlu Verifikasi</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        <span>Terverifikasi</span>
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => onRemoveImportedQuestion(q.id)}
                      className="rounded p-1 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
                      aria-label={`Hapus soal ${idx + 1}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {q.needsVerification && q.verificationReason && (
                  <p className="mt-2 text-xs text-amber-800">
                    Alasan verifikasi: {q.verificationReason}
                  </p>
                )}

                <div className="mt-3 space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600">
                      Teks Pertanyaan
                    </label>
                    <textarea
                      rows={2}
                      value={q.stem}
                      onChange={(e) =>
                        onUpdateImportedQuestion({
                          ...q,
                          stem: e.target.value,
                          updatedAt: new Date().toISOString(),
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                    />
                  </div>

                  {q.options.length > 0 && (
                    <div className="space-y-1.5">
                      <span className="block text-xs font-medium text-slate-600">
                        Pilihan Jawaban
                      </span>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {q.options.map((opt, optIdx) => (
                          <div key={optIdx} className="flex items-center gap-2">
                            <span className="w-5 shrink-0 font-mono text-xs font-semibold text-slate-500">
                              {OPTION_LETTERS[optIdx] || optIdx + 1}.
                            </span>
                            <input
                              type="text"
                              value={opt}
                              onChange={(e) => {
                                const nextOpts = [...q.options];
                                nextOpts[optIdx] = e.target.value;
                                onUpdateImportedQuestion({
                                  ...q,
                                  options: nextOpts,
                                  updatedAt: new Date().toISOString(),
                                });
                              }}
                              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-medium text-slate-600">
                        Kunci Jawaban{" "}
                        {!q.answerKey && (
                          <span className="text-amber-700">
                            (Belum tercantum di dokumen)
                          </span>
                        )}
                      </label>
                      <input
                        type="text"
                        value={q.answerKey}
                        onChange={(e) =>
                          onUpdateImportedQuestion({
                            ...q,
                            answerKey: e.target.value,
                            updatedAt: new Date().toISOString(),
                          })
                        }
                        placeholder="Isi kunci jawaban yang benar..."
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-600">
                        Pembahasan (Opsional)
                      </label>
                      <input
                        type="text"
                        value={q.explanation}
                        onChange={(e) =>
                          onUpdateImportedQuestion({
                            ...q,
                            explanation: e.target.value,
                            updatedAt: new Date().toISOString(),
                          })
                        }
                        placeholder="Tambahkan pembahasan singkat..."
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                      />
                    </div>
                  </div>

                  {q.needsVerification && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleMarkVerified(q)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Tandai Sudah Diverifikasi</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
