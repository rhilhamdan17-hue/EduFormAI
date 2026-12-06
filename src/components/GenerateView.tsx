import { useState } from "react";
import {
  AlertCircle,
  BookmarkPlus,
  CheckCircle2,
  FileEdit,
  Loader2,
  Sparkles,
} from "lucide-react";
import {
  detectEducationLevel,
  EDUCATION_LEVEL_OPTIONS,
  getOptionCountForLevel,
  type EducationLevel,
} from "../lib/educationLevel";
import type {
  GenerateDifficulty,
  GenerateFormValues,
  QuestionItem,
  QuestionType,
} from "../types/question";

interface GenerateViewProps {
  formValues: GenerateFormValues;
  onChangeForm: (next: GenerateFormValues) => void;
  generatedPreview: QuestionItem[];
  isGenerating: boolean;
  errorMsg: string | null;
  onSubmitGenerate: () => Promise<void>;
  onSaveToBank: (items: QuestionItem[]) => void;
  onOpenInEditor: (items: QuestionItem[]) => void;
}

const QUESTION_TYPES: QuestionType[] = [
  "Pilihan Ganda",
  "Pilihan Ganda Kompleks",
  "Benar/Salah",
  "Isian Singkat",
  "Uraian",
];

const DIFFICULTIES: GenerateDifficulty[] = [
  "Mudah",
  "Sedang",
  "Sulit",
  "Campuran",
];

const LANGUAGE_PRESETS = [
  "Bahasa Indonesia",
  "Bahasa Inggris",
  "Bahasa Arab",
  "Bahasa Jawa",
  "Bahasa Sunda",
];

const OPTION_LETTERS = ["A", "B", "C", "D", "E", "F"];

export function GenerateView({
  formValues,
  onChangeForm,
  generatedPreview,
  isGenerating,
  errorMsg,
  onSubmitGenerate,
  onSaveToBank,
  onOpenInEditor,
}: GenerateViewProps) {
  const [validationError, setValidationError] = useState<string | null>(null);
  const [savedFlag, setSavedFlag] = useState(false);

  const updateField = <K extends keyof GenerateFormValues>(
    field: K,
    value: GenerateFormValues[K]
  ) => {
    setValidationError(null);
    if (field === "grade" && typeof value === "string") {
      onChangeForm({
        ...formValues,
        grade: value,
        educationLevel: detectEducationLevel(value),
      });
      return;
    }
    onChangeForm({ ...formValues, [field]: value });
  };

  const activeLevel: EducationLevel =
    formValues.educationLevel || detectEducationLevel(formValues.grade);
  const activeOptionCount = getOptionCountForLevel(activeLevel);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formValues.subject.trim()) {
      setValidationError("Mata Pelajaran wajib diisi.");
      return;
    }
    if (!formValues.grade.trim()) {
      setValidationError("Kelas atau Fase wajib diisi.");
      return;
    }
    if (!formValues.topic.trim()) {
      setValidationError("Materi pelajaran wajib diisi.");
      return;
    }
    if (!formValues.learningObjective.trim()) {
      setValidationError("Tujuan Pembelajaran wajib diisi agar soal terarah.");
      return;
    }
    if (
      !Number.isInteger(formValues.count) ||
      formValues.count < 1 ||
      formValues.count > 30
    ) {
      setValidationError("Jumlah soal harus antara 1 sampai 30 butir.");
      return;
    }
    if (!formValues.language.trim()) {
      setValidationError("Bahasa soal wajib diisi.");
      return;
    }

    setSavedFlag(false);
    await onSubmitGenerate();
  };

  const handleSaveAll = () => {
    if (generatedPreview.length === 0) return;
    onSaveToBank(generatedPreview);
    setSavedFlag(true);
  };

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      {/* Form Column */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 xl:col-span-5">
        <div className="border-b border-slate-100 pb-4">
          <h2 className="font-display text-lg font-bold text-slate-900">
            Parameter Pembuatan Soal
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            Lengkapi rincian materi dan tujuan pembelajaran. AI Gemini akan
            menyusun soal unik beserta kunci jawaban dan pembahasannya.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="gen-subject"
                className="block text-xs font-semibold text-slate-700"
              >
                Mata Pelajaran *
              </label>
              <input
                id="gen-subject"
                type="text"
                value={formValues.subject}
                onChange={(e) => updateField("subject", e.target.value)}
                placeholder="Contoh: Biologi"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
            </div>

            <div>
              <label
                htmlFor="gen-grade"
                className="block text-xs font-semibold text-slate-700"
              >
                Kelas / Fase *
              </label>
              <input
                id="gen-grade"
                type="text"
                value={formValues.grade}
                onChange={(e) => updateField("grade", e.target.value)}
                placeholder="Contoh: Kelas XI SMK / Fase F"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="gen-level"
              className="block text-xs font-semibold text-slate-700"
            >
              Jenjang Pendidikan (Opsi Pilihan Ganda)
            </label>
            <select
              id="gen-level"
              value={activeLevel}
              onChange={(e) =>
                updateField("educationLevel", e.target.value as EducationLevel)
              }
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
            >
              {EDUCATION_LEVEL_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            {(formValues.questionType === "Pilihan Ganda" ||
              formValues.questionType === "Pilihan Ganda Kompleks") && (
              <p className="mt-1 text-[11px] text-slate-500">
                AI akan menyusun tepat {activeOptionCount} pilihan jawaban per
                soal sesuai jenjang {activeLevel}.
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="gen-topic"
              className="block text-xs font-semibold text-slate-700"
            >
              Materi Pokok *
            </label>
            <input
              id="gen-topic"
              type="text"
              value={formValues.topic}
              onChange={(e) => updateField("topic", e.target.value)}
              placeholder="Contoh: Sistem Peredaran Darah Manusia"
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
            />
          </div>

          <div>
            <label
              htmlFor="gen-objective"
              className="block text-xs font-semibold text-slate-700"
            >
              Tujuan Pembelajaran *
            </label>
            <textarea
              id="gen-objective"
              rows={3}
              value={formValues.learningObjective}
              onChange={(e) => updateField("learningObjective", e.target.value)}
              placeholder="Contoh: Peserta didik mampu menganalisis mekanisme peredaran darah besar dan kecil serta gangguan pada sistem sirkulasi."
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="gen-type"
                className="block text-xs font-semibold text-slate-700"
              >
                Jenis Soal
              </label>
              <select
                id="gen-type"
                value={formValues.questionType}
                onChange={(e) =>
                  updateField("questionType", e.target.value as QuestionType)
                }
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              >
                {QUESTION_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="gen-difficulty"
                className="block text-xs font-semibold text-slate-700"
              >
                Tingkat Kesulitan
              </label>
              <select
                id="gen-difficulty"
                value={formValues.difficulty}
                onChange={(e) =>
                  updateField(
                    "difficulty",
                    e.target.value as GenerateDifficulty
                  )
                }
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              >
                {DIFFICULTIES.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="gen-count"
                className="block text-xs font-semibold text-slate-700"
              >
                Jumlah Soal (1–30)
              </label>
              <input
                id="gen-count"
                type="number"
                min={1}
                max={30}
                value={formValues.count}
                onChange={(e) =>
                  updateField("count", Number(e.target.value) || 1)
                }
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
            </div>

            <div>
              <label
                htmlFor="gen-language"
                className="block text-xs font-semibold text-slate-700"
              >
                Bahasa
              </label>
              <input
                id="gen-language"
                list="language-presets"
                value={formValues.language}
                onChange={(e) => updateField("language", e.target.value)}
                placeholder="Bahasa Indonesia"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
              <datalist id="language-presets">
                {LANGUAGE_PRESETS.map((lang) => (
                  <option key={lang} value={lang} />
                ))}
              </datalist>
            </div>
          </div>

          <div>
            <label
              htmlFor="gen-material"
              className="block text-xs font-semibold text-slate-700"
            >
              Materi Pelajaran / Teks Referensi (Opsional)
            </label>
            <textarea
              id="gen-material"
              rows={4}
              value={formValues.sourceMaterialText}
              onChange={(e) =>
                updateField("sourceMaterialText", e.target.value)
              }
              placeholder="Tempelkan ringkasan materi, teks bacaan, atau modul ajar di sini untuk diubah langsung menjadi butir soal oleh AI."
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
            />
          </div>

          {(validationError || errorMsg) && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{validationError || errorMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isGenerating}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isGenerating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>AI Sedang Menyusun Soal...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                <span>Generate Soal Sekarang</span>
              </>
            )}
          </button>
        </form>
      </section>

      {/* Output Preview Column */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 xl:col-span-7">
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Hasil Generate Soal
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
              {generatedPreview.length > 0
                ? `${generatedPreview.length} butir soal siap ditinjau`
                : "Soal yang dihasilkan AI akan tampil di sini"}
            </p>
          </div>

          {generatedPreview.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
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
                <span>{savedFlag ? "Tersimpan di Bank" : "Simpan ke Bank Soal"}</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenInEditor(generatedPreview)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B192C] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap"
              >
                <FileEdit className="h-4 w-4" />
                <span>Buka di Editor & Preview</span>
              </button>
            </div>
          )}
        </div>

        {isGenerating ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
            <p className="mt-4 text-sm font-semibold text-slate-900">
              Menyusun soal berdasarkan tujuan pembelajaran...
            </p>
            <p className="mt-1 max-w-md text-xs text-slate-500">
              Gemini AI sedang membuat butir soal unik lengkap dengan pilihan
              jawaban, kunci jawaban, dan pembahasan pedagogis.
            </p>
          </div>
        ) : generatedPreview.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
              <Sparkles className="h-6 w-6" />
            </div>
            <p className="mt-3 text-sm font-semibold text-slate-800">
              Belum ada soal yang dibuat
            </p>
            <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-500">
              Isi formulir parameter di sebelah kiri lalu tekan tombol{" "}
              <span className="font-semibold text-slate-700">
                Generate Soal Sekarang
              </span>
              .
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {generatedPreview.map((q, idx) => (
              <article key={q.id} className="py-5 first:pt-4 last:pb-2">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-mono font-semibold text-slate-800 tabular-nums">
                    Soal {idx + 1}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{q.type}</span>
                  <span aria-hidden="true">·</span>
                  <span>Tingkat {q.difficulty}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">Bobot {q.weight}</span>
                </div>

                <p className="mt-2 text-sm leading-relaxed text-slate-900">
                  {q.stem}
                </p>

                {q.options.length > 0 && (
                  <ul className="mt-3 space-y-1.5 pl-1">
                    {q.options.map((opt, optIdx) => (
                      <li
                        key={optIdx}
                        className="flex items-baseline gap-2 text-sm text-slate-700"
                      >
                        <span className="font-mono text-xs font-semibold text-slate-500">
                          {q.type === "Benar/Salah"
                            ? "•"
                            : `${OPTION_LETTERS[optIdx] || optIdx + 1}.`}
                        </span>
                        <span>{opt}</span>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="mt-3.5 rounded-lg bg-slate-50 p-3 text-xs">
                  <p className="font-semibold text-slate-900">
                    Kunci Jawaban:{" "}
                    <span className="text-blue-700">
                      {q.answerKey || "(Belum ditentukan)"}
                    </span>
                  </p>
                  {q.explanation && (
                    <p className="mt-1 leading-relaxed text-slate-600">
                      <span className="font-semibold text-slate-700">
                        Pembahasan:
                      </span>{" "}
                      {q.explanation}
                    </p>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
