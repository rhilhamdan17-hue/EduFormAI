import { useEffect, useState } from "react";
import { Download, Save, Trash2 } from "lucide-react";
import type { AppSettings, QuestionItem } from "../types/question";
import { ConfirmModal } from "./ConfirmModal";

interface SettingsViewProps {
  settings: AppSettings;
  bankQuestions: QuestionItem[];
  onSaveSettings: (next: AppSettings) => void;
  onResetAllData: () => Promise<void>;
  onNotify: (
    type: "success" | "error" | "info",
    title: string,
    message?: string
  ) => void;
}

export function SettingsView({
  settings,
  bankQuestions,
  onSaveSettings,
  onResetAllData,
  onNotify,
}: SettingsViewProps) {
  const [form, setForm] = useState<AppSettings>(settings);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSettings(form);
    onNotify(
      "success",
      "Pengaturan Disimpan",
      "Identitas dokumen dan preferensi default telah diperbarui."
    );
  };

  const handleBackupJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      settings: form,
      bankQuestions,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cadangan_ai_question_generator_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onNotify("success", "Cadangan Diunduh", "Berkas JSON cadangan berhasil dibuat.");
  };

  return (
    <div className="max-w-3xl space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="border-b border-slate-100 pb-4">
          <h2 className="font-display text-lg font-bold text-slate-900">
            Identitas Sekolah &amp; Preferensi Default
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Informasi ini otomatis digunakan sebagai kepala dokumen saat
            mencetak atau mengekspor lembar ujian PDF dan DOCX.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Nama Sekolah
              </label>
              <input
                type="text"
                value={form.schoolName}
                onChange={(e) =>
                  setForm({ ...form, schoolName: e.target.value })
                }
                placeholder="Kosongkan jika diisi manual per ujian"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Nama Guru
              </label>
              <input
                type="text"
                value={form.teacherName}
                onChange={(e) =>
                  setForm({ ...form, teacherName: e.target.value })
                }
                placeholder="Kosongkan jika diisi manual per ujian"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Judul Lembar Ujian Default
            </label>
            <input
              type="text"
              value={form.examTitle}
              onChange={(e) => setForm({ ...form, examTitle: e.target.value })}
              placeholder="Contoh: Penilaian Harian / Evaluasi Pembelajaran"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Mata Pelajaran Default
              </label>
              <input
                type="text"
                value={form.defaultSubject}
                onChange={(e) =>
                  setForm({ ...form, defaultSubject: e.target.value })
                }
                placeholder="Opsional"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Kelas / Fase Default
              </label>
              <input
                type="text"
                value={form.defaultGrade}
                onChange={(e) =>
                  setForm({ ...form, defaultGrade: e.target.value })
                }
                placeholder="Opsional"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Bahasa Default
              </label>
              <input
                type="text"
                value={form.defaultLanguage}
                onChange={(e) =>
                  setForm({ ...form, defaultLanguage: e.target.value })
                }
                placeholder="Opsional (default Indonesia)"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Petunjuk Pengerjaan Default
            </label>
            <textarea
              rows={3}
              value={form.defaultInstructions}
              onChange={(e) =>
                setForm({ ...form, defaultInstructions: e.target.value })
              }
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700"
            >
              <Save className="h-4 w-4" />
              <span>Simpan Pengaturan</span>
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h3 className="font-display text-base font-bold text-slate-900">
          Pengelolaan Data Lokal Browser
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-slate-500">
          Seluruh bank soal, draf editor, dan riwayat aktivitas disimpan secara
          lokal di browser menggunakan IndexedDB. Anda dapat membuat cadangan
          JSON atau menghapus seluruh data lokal.
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleBackupJson}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
          >
            <Download className="h-4 w-4 text-blue-600" />
            <span>Ekspor Cadangan Lengkap (.json)</span>
          </button>

          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700 transition-colors hover:bg-red-100"
          >
            <Trash2 className="h-4 w-4" />
            <span>Reset Semua Data Lokal</span>
          </button>
        </div>
      </section>

      <ConfirmModal
        open={confirmReset}
        title="Reset Seluruh Data Lokal?"
        message="Semua soal di Bank Soal, lembar kerja aktif, riwayat aktivitas, dan pengaturan akan dihapus permanen dari penyimpanan browser ini."
        confirmLabel="Ya, Reset Data"
        variant="danger"
        onCancel={() => setConfirmReset(false)}
        onConfirm={async () => {
          await onResetAllData();
          setConfirmReset(false);
        }}
      />
    </div>
  );
}
