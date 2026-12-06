import "dotenv/config";
import express from "express";
import type { Request, Response } from "express";
import path from "path";
import multer from "multer";
import mammoth from "mammoth";
import WordExtractor from "word-extractor";
import { GoogleGenAI, Type } from "@google/genai";
import {
  detectEducationLevel,
  getOptionCountForLevel,
  getOptionRangeForLevel,
  OPTION_LETTERS,
  stripLeadingOptionLabel,
  stripLeadingQuestionNumber,
  type EducationLevel,
} from "./src/lib/educationLevel.ts";

const MODEL_NAME = "gemini-4-hydrogen";

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    throw new Error(
      "Kunci API Gemini belum tersedia di server. Silakan atur GEMINI_API_KEY pada Environment Variables hosting Anda."
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

async function withRetry<T>(fn: () => Promise<T>, retries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes("503") ||
        msg.includes("500") ||
        msg.includes("UNAVAILABLE") ||
        msg.includes("ETIMEDOUT") ||
        msg.includes("ECONNRESET");
      if (!isTransient || attempt === retries) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 700 * (attempt + 1)));
    }
  }
  throw lastError;
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes("GEMINI_API_KEY") || raw.includes("API_KEY_INVALID") || raw.includes("400")) {
    if (raw.includes("API_KEY_INVALID")) {
      return {
        status: 400,
        message:
          "Kunci API Gemini tidak valid. Periksa pengaturan GEMINI_API_KEY di Environment Variables.",
      };
    }
  }
  if (raw.includes("PERMISSION_DENIED") || raw.includes("403")) {
    return {
      status: 403,
      message:
        "Akses ke Gemini API ditolak. Periksa izin kunci API GEMINI_API_KEY Anda.",
    };
  }
  if (raw.includes("RESOURCE_EXHAUSTED") || raw.includes("429")) {
    return {
      status: 429,
      message:
        "Batas kuota Gemini API sementara tercapai. Tunggu beberapa saat lalu coba lagi.",
    };
  }
  if (raw.includes("NOT_FOUND") || raw.includes("404")) {
    return {
      status: 502,
      message:
        "Model AI tidak ditemukan atau sedang tidak tersedia. Silakan coba kembali beberapa saat lagi.",
    };
  }
  return {
    status: 500,
    message: raw || "Terjadi kesalahan saat memproses permintaan AI.",
  };
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 20 * 1024 * 1024, // 20 MB max
  },
});

const GENERATED_QUESTION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    questions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          stem: {
            type: Type.STRING,
            description:
              "Teks pertanyaan lengkap tanpa nomor urut di awal.",
          },
          type: {
            type: Type.STRING,
            description:
              "Salah satu dari: Pilihan Ganda, Pilihan Ganda Kompleks, Benar/Salah, Isian Singkat, Uraian.",
          },
          options: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description:
              "Pilihan jawaban tanpa huruf prefix A./B./C. Untuk Benar/Salah gunakan ['Benar', 'Salah']. Untuk Isian Singkat atau Uraian gunakan array kosong [].",
          },
          answerKey: {
            type: Type.STRING,
            description:
              "Kunci jawaban. Untuk Pilihan Ganda isi huruf A/B/C/D/E. Untuk Pilihan Ganda Kompleks isi huruf dipisah koma misal 'A, C'. Untuk Benar/Salah isi 'Benar' atau 'Salah'. Untuk Isian Singkat/Uraian isi jawaban singkat atau poin kunci jawaban.",
          },
          explanation: {
            type: Type.STRING,
            description: "Pembahasan pedagogis yang jelas dan ringkas mengapa jawaban tersebut benar.",
          },
          difficulty: {
            type: Type.STRING,
            description: "Salah satu dari: Mudah, Sedang, Sulit.",
          },
          weight: {
            type: Type.INTEGER,
            description: "Bobot nilai soal (bilangan bulat positif, misal 5, 10, atau 20).",
          },
        },
        required: [
          "stem",
          "type",
          "options",
          "answerKey",
          "explanation",
          "difficulty",
          "weight",
        ],
      },
    },
  },
  required: ["questions"],
};

const EXTRACTED_DOCUMENT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    documentSummary: {
      type: Type.STRING,
      description: "Ringkasan singkat isi dokumen soal yang diimpor.",
    },
    detectedSubject: {
      type: Type.STRING,
      description: "Mata pelajaran yang terdeteksi dari dokumen (kosongkan jika tidak tertera).",
    },
    detectedGrade: {
      type: Type.STRING,
      description: "Kelas atau fase yang terdeteksi dari dokumen (kosongkan jika tidak tertera).",
    },
    questions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          stem: {
            type: Type.STRING,
            description: "Teks pertanyaan yang diekstrak tanpa nomor urut di awal.",
          },
          type: {
            type: Type.STRING,
            description:
              "Salah satu dari: Pilihan Ganda, Pilihan Ganda Kompleks, Benar/Salah, Isian Singkat, Uraian.",
          },
          options: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description:
              "Pilihan jawaban yang ditemukan di dokumen tanpa prefix A./B./C. Kosongkan [] jika tidak ada pilihan.",
          },
          answerKey: {
            type: Type.STRING,
            description:
              "Kunci jawaban HANYA jika tertulis secara eksplisit di dalam dokumen. Jika tidak ada di dokumen, WAJIB string kosong ''.",
          },
          explanation: {
            type: Type.STRING,
            description:
              "Pembahasan HANYA jika tertulis secara eksplisit di dalam dokumen. Jika tidak ada, WAJIB string kosong ''.",
          },
          difficulty: {
            type: Type.STRING,
            description: "Perkiraan tingkat kesulitan: Mudah, Sedang, atau Sulit.",
          },
          needsVerification: {
            type: Type.BOOLEAN,
            description:
              "True jika kunci jawaban tidak tersedia di dokumen, teks soal terpotong/kurang jelas (misal hasil scan OCR), atau pilihan jawaban tidak lengkap.",
          },
          verificationReason: {
            type: Type.STRING,
            description:
              "Alasan spesifik mengapa guru perlu memverifikasi soal ini, atau string kosong jika sudah lengkap dan terverifikasi.",
          },
        },
        required: [
          "stem",
          "type",
          "options",
          "answerKey",
          "explanation",
          "difficulty",
          "needsVerification",
          "verificationReason",
        ],
      },
    },
  },
  required: ["documentSummary", "detectedSubject", "detectedGrade", "questions"],
};

const ANALYZE_QUESTION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    feedback: {
      type: Type.STRING,
      description: "Penilaian menyeluruh tentang kejelasan redaksi, kesesuaian dengan tujuan pembelajaran, dan kualitas pengecoh.",
    },
    issues: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: "Daftar poin perbaikan atau temuan spesifik (array kosong jika soal sudah sangat baik).",
    },
    improvedQuestion: {
      type: Type.OBJECT,
      properties: {
        stem: { type: Type.STRING },
        options: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
        answerKey: { type: Type.STRING },
        explanation: { type: Type.STRING },
        difficulty: { type: Type.STRING },
      },
      required: ["stem", "options", "answerKey", "explanation", "difficulty"],
    },
  },
  required: ["feedback", "issues", "improvedQuestion"],
};

export function createApiApp(): express.Express {
  const app = express();
  app.use(express.json({ limit: "10mb" }));

  // Allow cross-origin requests from static frontends (e.g. GitHub Pages) to /api/*
  const allowedOriginsRaw = (process.env.ALLOWED_ORIGIN || "*").trim();
  const allowedOrigins = allowedOriginsRaw
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);

  app.use("/api", (req: Request, res: Response, next) => {
    const reqOrigin = req.headers.origin;
    if (allowedOrigins.includes("*")) {
      res.setHeader("Access-Control-Allow-Origin", "*");
    } else if (reqOrigin && allowedOrigins.includes(reqOrigin)) {
      res.setHeader("Access-Control-Allow-Origin", reqOrigin);
      res.setHeader("Vary", "Origin");
    }
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization"
    );
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({ status: "ok" });
  });

  app.post("/api/questions/generate", async (req: Request, res: Response) => {
    try {
      const {
        subject,
        grade,
        educationLevel,
        topic,
        learningObjective,
        count,
        questionType,
        difficulty,
        language,
        sourceMaterialText,
      } = req.body ?? {};

      if (
        !subject ||
        typeof subject !== "string" ||
        !grade ||
        typeof grade !== "string" ||
        !topic ||
        typeof topic !== "string" ||
        !learningObjective ||
        typeof learningObjective !== "string"
      ) {
        res.status(400).json({
          error:
            "Mata pelajaran, kelas/fase, materi, dan tujuan pembelajaran wajib diisi.",
        });
        return;
      }

      const parsedCount = Number(count);
      if (!Number.isInteger(parsedCount) || parsedCount < 1 || parsedCount > 30) {
        res.status(400).json({
          error: "Jumlah soal harus berupa angka antara 1 hingga 30.",
        });
        return;
      }

      const allowedTypes = [
        "Pilihan Ganda",
        "Pilihan Ganda Kompleks",
        "Benar/Salah",
        "Isian Singkat",
        "Uraian",
      ];
      const safeType = allowedTypes.includes(questionType)
        ? questionType
        : "Pilihan Ganda";

      const allowedDifficulties = ["Mudah", "Sedang", "Sulit", "Campuran"];
      const safeDifficulty = allowedDifficulties.includes(difficulty)
        ? difficulty
        : "Sedang";

      const safeLanguage =
        typeof language === "string" && language.trim()
          ? language.trim()
          : "Bahasa Indonesia";

      const safeEducationLevel: EducationLevel =
        educationLevel === "SD" ||
        educationLevel === "SMP" ||
        educationLevel === "SMA/SMK"
          ? educationLevel
          : detectEducationLevel(grade);
      const targetOptionCount = getOptionCountForLevel(safeEducationLevel);
      const optionRange = getOptionRangeForLevel(safeEducationLevel);

      const ai = getGeminiClient();

      const materialContext =
        typeof sourceMaterialText === "string" && sourceMaterialText.trim()
          ? `\nGunakan ringkasan materi referensi berikut sebagai sumber utama penyusunan soal:\n"""\n${sourceMaterialText.trim().slice(0, 12000)}\n"""\n`
          : "";

      const prompt = `Buatlah tepat ${parsedCount} butir soal ujian yang bermutu tinggi, relevan, tidak berulang satu sama lain, bebas ambiguitas, dan selaras dengan tujuan pembelajaran berikut:

- Mata Pelajaran: ${subject.trim()}
- Jenjang Pendidikan: ${safeEducationLevel} (${targetOptionCount} opsi pilihan ganda: ${optionRange})
- Kelas / Fase: ${grade.trim()}
- Materi Pokok: ${topic.trim()}
- Tujuan Pembelajaran: ${learningObjective.trim()}
- Jenis Soal: ${safeType}
- Tingkat Kesulitan: ${safeDifficulty} ${safeDifficulty === "Campuran" ? "(distribusikan secara proporsional antara Mudah, Sedang, dan Sulit, dan tulis label kesulitan sebenarnya pada setiap item: Mudah, Sedang, atau Sulit)" : ""}
- Bahasa Soal: ${safeLanguage}
${materialContext}
Ketentuan ketat format:
1. Tulis semua soal, pilihan jawaban, kunci jawaban, dan pembahasan dalam ${safeLanguage}.
2. Untuk Pilihan Ganda: berikan tepat ${targetOptionCount} pilihan jawaban (${optionRange}) yang masuk akal (tanpa awalan huruf A./B./C.), dan isi answerKey dengan satu huruf kapital dari rentang ${optionRange}.
3. Untuk Pilihan Ganda Kompleks: berikan tepat ${targetOptionCount} pernyataan/pilihan (${optionRange}) tanpa awalan huruf dengan lebih dari satu jawaban benar, dan isi answerKey dengan huruf-huruf yang benar dipisahkan koma (misal "A, C").
4. Untuk Benar/Salah: isi options dengan ["Benar", "Salah"], dan answerKey dengan "Benar" atau "Salah".
5. Untuk Isian Singkat: isi options dengan [], dan answerKey dengan jawaban singkat yang tepat.
6. Untuk Uraian: isi options dengan [], dan answerKey dengan poin-poin kunci jawaban/rubrik singkat.
7. Sertakan pembahasan yang mendidik dan akurat pada field explanation.
8. Pastikan setiap soal menguji aspek berbeda dari materi agar tidak ada duplikasi konsep maupun kalimat.`;

      const response = await withRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: prompt,
          config: {
            systemInstruction:
              "Anda adalah pakar evaluasi pendidikan dan penulis soal profesional kurikulum sekolah. Selalu keluarkan JSON valid sesuai skema tanpa teks tambahan.",
            responseMimeType: "application/json",
            responseSchema: GENERATED_QUESTION_SCHEMA,
          },
        })
      );

      const rawText = (response.text ?? "").trim();
      if (!rawText) {
        res.status(502).json({
          error: "AI tidak mengembalikan hasil soal. Silakan coba lagi.",
        });
        return;
      }

      const parsed = JSON.parse(rawText) as {
        questions?: Array<{
          stem: string;
          type: string;
          options: string[];
          answerKey: string;
          explanation: string;
          difficulty: string;
          weight: number;
        }>;
      };

      if (!Array.isArray(parsed.questions) || parsed.questions.length === 0) {
        res.status(502).json({
          error: "Format soal dari AI tidak valid. Silakan coba kembali.",
        });
        return;
      }

      const normalizedQuestions = parsed.questions.map((item) => {
        const cleanStem = stripLeadingQuestionNumber(item.stem || "") || item.stem;
        const cleanOptions = Array.isArray(item.options)
          ? item.options.map((o) => stripLeadingOptionLabel(String(o || ""))).filter(Boolean)
          : [];
        return {
          ...item,
          stem: cleanStem,
          options: cleanOptions,
        };
      });

      res.json({ questions: normalizedQuestions });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post("/api/questions/analyze", async (req: Request, res: Response) => {
    try {
      const { question, subject, grade, topic, learningObjective } =
        req.body ?? {};

      if (!question || typeof question.stem !== "string" || !question.stem.trim()) {
        res.status(400).json({ error: "Data soal yang akan dianalisis tidak valid." });
        return;
      }

      const ai = getGeminiClient();
      const prompt = `Analisis kualitas butir soal berikut dari sisi kejelasan bahasa, ketepatan konsep, kualitas pengecoh (jika pilihan ganda), kesesuaian dengan tujuan pembelajaran, dan kelengkapan pembahasan. Lalu berikan versi perbaikan soal yang lebih baik tanpa mengubah jenis soalnya (${question.type}).

Konteks:
- Mata Pelajaran: ${subject || question.subject || "-"}
- Kelas/Fase: ${grade || question.grade || "-"}
- Materi: ${topic || question.topic || "-"}
- Tujuan Pembelajaran: ${learningObjective || question.learningObjective || "-"}

Soal Saat Ini:
- Jenis: ${question.type}
- Tingkat Kesulitan: ${question.difficulty}
- Pertanyaan: ${question.stem}
- Pilihan Jawaban: ${JSON.stringify(question.options || [])}
- Kunci Jawaban: ${question.answerKey || "(belum diisi)"}
- Pembahasan: ${question.explanation || "(belum diisi)"}

Catatan:
- Jika jenis soal adalah Pilihan Ganda atau Pilihan Ganda Kompleks, pastikan pilihan tidak diawali prefix A./B./C. dan pengecoh bersifat homogen dan logis.
- Jika jenis soal adalah Benar/Salah, pertahankan options ["Benar", "Salah"].
- Jika Isian Singkat atau Uraian, pertahankan options [].`;

      const response = await withRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: prompt,
          config: {
            systemInstruction:
              "Anda adalah penelaah soal ujian dan psikometri pendidikan yang teliti. Kembalikan JSON terstruktur sesuai skema.",
            responseMimeType: "application/json",
            responseSchema: ANALYZE_QUESTION_SCHEMA,
          },
        })
      );

      const rawText = (response.text ?? "").trim();
      if (!rawText) {
        res.status(502).json({
          error: "AI tidak mengembalikan hasil analisis soal.",
        });
        return;
      }

      const parsed = JSON.parse(rawText);
      res.json(parsed);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post(
    "/api/documents/import",
    upload.single("file"),
    async (req: Request, res: Response) => {
      try {
        const file = req.file;
        if (!file) {
          res.status(400).json({ error: "Tidak ada berkas yang diunggah." });
          return;
        }

        const ext = path.extname(file.originalname).toLowerCase();
        const allowedExt = [".pdf", ".doc", ".docx"];
        if (!allowedExt.includes(ext)) {
          res.status(400).json({
            error:
              "Format berkas tidak didukung. Unggah berkas berformat PDF, DOC, atau DOCX.",
          });
          return;
        }

        if (!file.buffer || file.buffer.length === 0) {
          res.status(400).json({ error: "Berkas kosong atau tidak dapat dibaca." });
          return;
        }

        const ai = getGeminiClient();

        const extractionInstructions = `Tugas Anda adalah membaca dokumen soal yang diberikan dan mengekstrak seluruh butir soal ke format terstruktur.

ATURAN KETAT (WAJIB DIPATUHI):
1. Baca seluruh isi dokumen secara cermat (termasuk lakukan OCR apabila dokumen PDF berupa hasil pindaian/gambar).
2. Ekstrak setiap pertanyaan, kenali pilihan jawabannya (hapus prefix huruf seperti "A.", "B.", "1." di awal opsi jika ada), kenali jenis soal (Pilihan Ganda, Pilihan Ganda Kompleks, Benar/Salah, Isian Singkat, Uraian).
3. JANGAN PERNAH MENGARANG ATAU MENEBAK KUNCI JAWABAN jika kunci jawaban tidak tertulis secara eksplisit di dalam dokumen. Jika tidak ada kunci jawaban di dokumen, isi answerKey dengan string kosong "" dan wajib set needsVerification = true dengan verificationReason = "Kunci jawaban tidak ditemukan dalam dokumen".
4. JANGAN PERNAH MENGARANG PEMBAHASAN jika pembahasan tidak tertulis di dalam dokumen. Jika tidak ada, isi explanation dengan "".
5. Tandai juga needsVerification = true apabila teks soal tampak terpotong, hasil OCR kurang jelas/ambigu, atau pilihan jawaban tidak lengkap, dan jelaskan alasannya pada verificationReason.
6. Jika dokumen tidak mengandung soal ujian sama sekali atau teks sama sekali tidak terbaca, kembalikan array questions kosong [] dan jelaskan pada documentSummary.`;

        let contents: unknown;
        let extractionMode = "text";

        if (ext === ".pdf") {
          extractionMode = "pdf-multimodal-ocr";
          contents = {
            parts: [
              {
                inlineData: {
                  mimeType: "application/pdf",
                  data: file.buffer.toString("base64"),
                },
              },
              {
                text: `${extractionInstructions}\n\nNama berkas: ${file.originalname}`,
              },
            ],
          };
        } else if (ext === ".docx") {
          extractionMode = "docx-mammoth";
          let extractedText = "";
          try {
            const result = await mammoth.extractRawText({ buffer: file.buffer });
            extractedText = (result.value ?? "").trim();
          } catch {
            res.status(422).json({
              error:
                "Berkas DOCX rusak atau terproteksi kata sandi sehingga tidak dapat dibaca.",
            });
            return;
          }

          if (!extractedText) {
            res.status(422).json({
              error:
                "Dokumen DOCX tidak berisi teks yang dapat diekstrak. Pastikan dokumen berisi teks soal (bukan gambar kosong).",
            });
            return;
          }

          contents = `${extractionInstructions}\n\nNama berkas: ${file.originalname}\n\nIsi Dokumen:\n"""\n${extractedText.slice(0, 60000)}\n"""`;
        } else {
          extractionMode = "doc-word-extractor";
          let extractedText = "";
          try {
            const extractor = new WordExtractor();
            const doc = await extractor.extract(file.buffer);
            const parts = [
              doc.getHeaders({ includeFooters: false }),
              doc.getBody(),
              doc.getFooters(),
            ]
              .filter(Boolean)
              .join("\n");
            extractedText = parts.trim();
          } catch {
            res.status(422).json({
              error:
                "Berkas DOC tidak dapat dibaca. Pastikan berkas berformat Microsoft Word (.doc) yang valid dan tidak terenkripsi.",
            });
            return;
          }

          if (!extractedText) {
            res.status(422).json({
              error:
                "Dokumen DOC tidak mengandung teks yang terbaca.",
            });
            return;
          }

          contents = `${extractionInstructions}\n\nNama berkas: ${file.originalname}\n\nIsi Dokumen:\n"""\n${extractedText.slice(0, 60000)}\n"""`;
        }

        const response = await withRetry(() =>
          ai.models.generateContent({
            model: MODEL_NAME,
            contents: contents as Parameters<typeof ai.models.generateContent>[0]["contents"],
            config: {
              systemInstruction:
                "Anda adalah sistem ekstraksi dan OCR dokumen soal ujian yang jujur dan presisi. Dilarang keras mengarang kunci jawaban atau pembahasan yang tidak ada di dokumen.",
              responseMimeType: "application/json",
              responseSchema: EXTRACTED_DOCUMENT_SCHEMA,
            },
          })
        );

        const rawText = (response.text ?? "").trim();
        if (!rawText) {
          res.status(502).json({
            error: "AI gagal mengekstrak isi dokumen. Silakan coba kembali.",
          });
          return;
        }

        const parsed = JSON.parse(rawText) as {
          documentSummary: string;
          detectedSubject: string;
          detectedGrade: string;
          questions: Array<{
            stem: string;
            type: string;
            options: string[];
            answerKey: string;
            explanation: string;
            difficulty: string;
            needsVerification: boolean;
            verificationReason: string;
          }>;
        };

        if (!Array.isArray(parsed.questions) || parsed.questions.length === 0) {
          res.status(422).json({
            error:
              parsed.documentSummary ||
              "Tidak ditemukan butir soal yang dapat diekstrak dari dokumen ini.",
          });
          return;
        }

        const normalizedQuestions = parsed.questions.map((q) => {
          const hasAnswerKey =
            typeof q.answerKey === "string" && q.answerKey.trim().length > 0;
          const needsVerif = Boolean(q.needsVerification) || !hasAnswerKey;
          const reason =
            q.verificationReason?.trim() ||
            (!hasAnswerKey
              ? "Kunci jawaban tidak tercantum dalam dokumen."
              : "");
          return {
            ...q,
            answerKey: hasAnswerKey ? q.answerKey.trim() : "",
            explanation: (q.explanation ?? "").trim(),
            needsVerification: needsVerif,
            verificationReason: needsVerif ? reason : "",
          };
        });

        res.json({
          fileName: file.originalname,
          extractionMode,
          documentSummary: parsed.documentSummary,
          detectedSubject: parsed.detectedSubject || "",
          detectedGrade: parsed.detectedGrade || "",
          questions: normalizedQuestions,
        });
      } catch (err) {
        const formatted = formatGeminiError(err);
        res.status(formatted.status).json({ error: formatted.message });
      }
    }
  );

  // Google Forms & Drive integration endpoint (uses user's OAuth Bearer token)
  app.post("/api/google-forms/create", async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization || "";
      const tokenMatch = authHeader.match(/^Bearer\s+(.+)$/i);
      const accessToken = tokenMatch?.[1]?.trim();

      if (!accessToken) {
        res.status(401).json({
          code: "AUTH_REQUIRED",
          error:
            "Token akses Google tidak tersedia. Silakan klik Login dengan Google terlebih dahulu.",
        });
        return;
      }

      const { config, questions } = (req.body ?? {}) as {
        config?: {
          title?: string;
          description?: string;
          subject?: string;
          grade?: string;
          educationLevel?: EducationLevel;
          teacherName?: string;
          instructions?: string;
          isQuiz?: boolean;
          emailCollection?: string;
          shuffleOptions?: boolean;
          autoNumberQuestions?: boolean;
          autoLabelOptions?: boolean;
          shuffleQuestionsOnCreate?: boolean;
          includeIdentitySection?: boolean;
          wantLimitOneResponse?: boolean;
          wantShuffleQuestions?: boolean;
          wantReleaseScoreImmediately?: boolean;
          targetFolderId?: string;
          targetFolderName?: string;
        };
        questions?: Array<{
          stem?: string;
          type?: string;
          options?: string[];
          answerKey?: string;
          explanation?: string;
          weight?: number;
        }>;
      };

      if (!config || typeof config.title !== "string" || !config.title.trim()) {
        res.status(400).json({
          error: "Judul Google Form wajib diisi.",
        });
        return;
      }

      if (!Array.isArray(questions) || questions.length === 0) {
        res.status(400).json({
          error: "Minimal 1 butir soal harus dipilih untuk membuat Google Form.",
        });
        return;
      }

      if (questions.length > 100) {
        res.status(400).json({
          error: "Maksimal 100 soal dalam satu Google Form.",
        });
        return;
      }

      for (let i = 0; i < questions.length; i++) {
        const q = questions[i];
        if (!q || typeof q.stem !== "string" || !q.stem.trim()) {
          res.status(400).json({
            error: `Soal nomor ${i + 1} belum memiliki teks pertanyaan.`,
          });
          return;
        }
        const qType = q.type || "Pilihan Ganda";
        if (
          qType === "Pilihan Ganda" ||
          qType === "Pilihan Ganda Kompleks" ||
          qType === "Benar/Salah"
        ) {
          const cleanOpts = (Array.isArray(q.options) ? q.options : [])
            .map((o) => String(o).replace(/[\r\n]+/g, " ").trim())
            .filter(Boolean);
          if (cleanOpts.length < 2) {
            res.status(400).json({
              error: `Soal nomor ${i + 1} (${qType}) minimal harus memiliki 2 pilihan jawaban.`,
            });
            return;
          }
        }
      }

      const googleFetch = async (
        url: string,
        init: RequestInit
      ): Promise<Record<string, unknown>> => {
        const resp = await fetch(url, {
          ...init,
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
            ...(init.headers ?? {}),
          },
        });
        const body = (await resp.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;
        if (!resp.ok) {
          const errObj = body.error as
            | { message?: string; status?: string; code?: number }
            | undefined;
          const apiMsg =
            errObj?.message ||
            `Google API mengembalikan status ${resp.status}.`;
          const error = new Error(apiMsg) as Error & {
            statusCode?: number;
            apiStatus?: string;
          };
          error.statusCode = resp.status;
          error.apiStatus = errObj?.status;
          throw error;
        }
        return body;
      };

      const formTitle = config.title.replace(/[\r\n]+/g, " ").trim();
      const createdForm = (await googleFetch(
        "https://forms.googleapis.com/v1/forms",
        {
          method: "POST",
          body: JSON.stringify({
            info: {
              title: formTitle,
              documentTitle: formTitle,
            },
          }),
        }
      )) as {
        formId?: string;
        responderUri?: string;
      };

      const formId = createdForm.formId;
      if (!formId) {
        throw new Error("Google Forms API tidak mengembalikan Form ID.");
      }
      const safeFormId = encodeURIComponent(formId);

      const includeIdentitySection = config.includeIdentitySection !== false;
      const isQuiz = config.isQuiz !== false;

      const descParts: string[] = [];
      if (config.description?.trim()) {
        descParts.push(config.description.trim());
      }
      const metaLines: string[] = [];
      if (config.subject?.trim())
        metaLines.push(`Mata Pelajaran: ${config.subject.trim()}`);
      if (config.grade?.trim()) metaLines.push(`Kelas/Fase: ${config.grade.trim()}`);
      if (config.teacherName?.trim())
        metaLines.push(`Guru Pengampu: ${config.teacherName.trim()}`);
      if (metaLines.length > 0) {
        descParts.push(metaLines.join(" | "));
      }
      if (includeIdentitySection) {
        descParts.push(
          "Bagian 1 (Identitas Siswa): Silakan isi Nama Lengkap, Kelas, dan Tanggal terlebih dahulu sebelum masuk ke soal kuis."
        );
      } else if (config.instructions?.trim()) {
        descParts.push(`Petunjuk Pengerjaan:\n${config.instructions.trim()}`);
      }
      const fullDescription = descParts.join("\n\n");
      const requestedEmail =
        config.wantLimitOneResponse &&
        (!config.emailCollection || config.emailCollection === "DO_NOT_COLLECT")
          ? "VERIFIED"
          : config.emailCollection || "DO_NOT_COLLECT";
      const appliedNotes: string[] = [];
      const manualSettingsNotes: string[] = [];

      const applySettings = async (includeEmail: boolean) => {
        const settingsPayload: Record<string, unknown> = {
          quizSettings: { isQuiz },
        };
        const masks = ["quizSettings.isQuiz"];
        if (includeEmail && requestedEmail !== "DO_NOT_COLLECT") {
          settingsPayload.emailCollectionType = requestedEmail;
          masks.push("emailCollectionType");
        }

        const requests: Array<Record<string, unknown>> = [
          {
            updateFormInfo: {
              info: {
                title: formTitle,
                description: fullDescription,
              },
              updateMask: "title,description",
            },
          },
          {
            updateSettings: {
              settings: settingsPayload,
              updateMask: masks.join(","),
            },
          },
        ];

        await googleFetch(
          `https://forms.googleapis.com/v1/forms/${safeFormId}:batchUpdate`,
          {
            method: "POST",
            body: JSON.stringify({ requests }),
          }
        );
      };

      let verifiedEmailEnabled = false;
      try {
        await applySettings(true);
        if (requestedEmail === "VERIFIED") {
          verifiedEmailEnabled = true;
          appliedNotes.push(
            "Pengumpulan email Google terverifikasi (VERIFIED) diaktifkan otomatis sebagai syarat pembatasan 1 respons."
          );
        } else if (requestedEmail === "RESPONDER_INPUT") {
          appliedNotes.push("Pengumpulan email (input responden) diaktifkan.");
        }
      } catch (settingsErr) {
        const sErr = settingsErr as Error & { statusCode?: number };
        if (
          sErr.statusCode === 400 &&
          requestedEmail !== "DO_NOT_COLLECT"
        ) {
          await applySettings(false);
          manualSettingsNotes.push(
            "Pengumpulan email tidak dapat diaktifkan otomatis melalui API pada akun ini. Silakan aktifkan di Setelan Google Forms."
          );
        } else {
          throw settingsErr;
        }
      }

      if (config.shuffleOptions) {
        appliedNotes.push(
          "Acak urutan opsi jawaban diterapkan pada seluruh soal pilihan."
        );
      }

      if (config.wantLimitOneResponse) {
        manualSettingsNotes.push(
          verifiedEmailEnabled
            ? "Verifikasi akun Google sudah diaktifkan, namun saklar 'Batasi ke 1 jawaban' belum disediakan Google Forms API v1. Buka Link Edit Form > Setelan > Jawaban lalu aktifkan 'Batasi ke 1 jawaban'."
            : "Saklar 'Batasi ke 1 jawaban' belum tersedia di Google Forms API v1. Buka Link Edit Form > Setelan > Jawaban lalu aktifkan 'Batasi ke 1 jawaban'."
        );
      }
      if (config.wantShuffleQuestions) {
        manualSettingsNotes.push(
          "Acak urutan soal per siswa (dinamis saat murid membuka form) belum tersedia di Google Forms API v1. Aktifkan di Link Edit Form > Setelan > Presentasi > Acak urutan pertanyaan."
        );
      }
      if (config.wantReleaseScoreImmediately) {
        manualSettingsNotes.push(
          "Pengaturan rilis nilai otomatis segera setelah pengiriman tidak diekspos oleh Google Forms API v1 (mengikuti default Setelan Kuis akun Anda). Periksa tab Setelan > Kuis di halaman edit Google Form."
        );
      }

      const safeEducationLevel: EducationLevel =
        config.educationLevel === "SD" ||
        config.educationLevel === "SMP" ||
        config.educationLevel === "SMA/SMK"
          ? config.educationLevel
          : detectEducationLevel(config.grade);
      const targetOptionCount = getOptionCountForLevel(safeEducationLevel);
      const autoNumberQuestions = config.autoNumberQuestions !== false;
      const autoLabelOptions = config.autoLabelOptions !== false;

      const sanitizeUniqueOptions = (
        rawOptions: string[],
        stripLetterPrefix: boolean
      ): string[] => {
        const seen = new Set<string>();
        const result: string[] = [];
        for (const raw of rawOptions) {
          let base = String(raw).replace(/[\r\n]+/g, " ").trim();
          if (stripLetterPrefix) {
            base = stripLeadingOptionLabel(base);
          }
          if (!base) continue;
          let candidate = base;
          let suffix = 2;
          while (seen.has(candidate)) {
            candidate = `${base} (${suffix})`;
            suffix++;
          }
          seen.add(candidate);
          result.push(candidate);
        }
        return result;
      };

      const resolveChoiceAnswers = (
        answerKey: string,
        options: string[],
        isMultiple: boolean,
        isTrueFalse: boolean
      ): string[] => {
        const raw = (answerKey || "").trim();
        if (!raw || options.length === 0) return [];

        if (isTrueFalse) {
          const lower = raw.toLowerCase();
          if (
            lower === "a" ||
            lower === "1" ||
            lower === "benar" ||
            lower === "true"
          ) {
            const match =
              options.find((o) => o.toLowerCase().includes("benar")) ||
              options[0];
            return match ? [match] : [];
          }
          if (
            lower === "b" ||
            lower === "2" ||
            lower === "salah" ||
            lower === "false"
          ) {
            const match =
              options.find((o) => o.toLowerCase().includes("salah")) ||
              options[1];
            return match ? [match] : [];
          }
        }

        const tokens = isMultiple
          ? raw
              .split(/[,;&]+/)
              .map((t) => t.trim())
              .filter(Boolean)
          : [raw];

        const matched: string[] = [];

        for (const token of tokens) {
          const cleanLetter = token.replace(/\.$/, "").toUpperCase();
          const letterIdx = OPTION_LETTERS.indexOf(
            cleanLetter as (typeof OPTION_LETTERS)[number]
          );
          if (letterIdx !== -1 && letterIdx < options.length) {
            if (!matched.includes(options[letterIdx])) {
              matched.push(options[letterIdx]);
            }
            continue;
          }
          const strippedToken = stripLeadingOptionLabel(token).toLowerCase();
          const directMatch = options.find(
            (o) =>
              o.toLowerCase() === token.toLowerCase() ||
              o.toLowerCase() === strippedToken
          );
          if (directMatch && !matched.includes(directMatch)) {
            matched.push(directMatch);
          }
        }
        return matched;
      };

      const shouldShuffleQuestions = Boolean(config.shuffleQuestionsOnCreate);
      const orderedQuestions = [...questions];
      if (shouldShuffleQuestions && orderedQuestions.length > 1) {
        for (let i = orderedQuestions.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          const temp = orderedQuestions[i];
          orderedQuestions[i] = orderedQuestions[j];
          orderedQuestions[j] = temp;
        }
      }

      let totalPoints = 0;
      let hasEssayQuestions = false;
      let hasChoiceQuestions = false;
      const paddedOptionQuestions: number[] = [];
      const trimmedOptionQuestions: number[] = [];

      const identitySectionRequests: Array<Record<string, unknown>> = [];
      if (includeIdentitySection) {
        const sectionTwoDescParts: string[] = [];
        if (config.instructions?.trim()) {
          sectionTwoDescParts.push(
            `Petunjuk Pengerjaan:\n${config.instructions.trim()}`
          );
        }
        if (isQuiz) {
          sectionTwoDescParts.push(
            "Jawablah seluruh pertanyaan berikut dengan cermat. Setiap soal memiliki poin penilaian."
          );
        }
        const sectionTwoDescription = sectionTwoDescParts.join("\n\n");

        // Halaman 1: Identitas Siswa (tanpa grading / tanpa score)
        identitySectionRequests.push(
          {
            createItem: {
              item: {
                title: "Nama Lengkap",
                questionItem: {
                  question: {
                    required: true,
                    textQuestion: { paragraph: false },
                  },
                },
              },
              location: { index: 0 },
            },
          },
          {
            createItem: {
              item: {
                title: "Kelas",
                ...(config.grade?.trim()
                  ? { description: `Contoh: ${config.grade.trim()}` }
                  : {}),
                questionItem: {
                  question: {
                    required: true,
                    textQuestion: { paragraph: false },
                  },
                },
              },
              location: { index: 1 },
            },
          },
          {
            createItem: {
              item: {
                title: "Tanggal",
                questionItem: {
                  question: {
                    required: true,
                    dateQuestion: {
                      includeYear: true,
                      includeTime: false,
                    },
                  },
                },
              },
              location: { index: 2 },
            },
          },
          // Halaman 2: Pemisah halaman menuju Bagian Soal Kuis
          {
            createItem: {
              item: {
                title: isQuiz ? "Bagian 2: Soal Kuis" : "Bagian 2: Daftar Soal",
                ...(sectionTwoDescription
                  ? { description: sectionTwoDescription }
                  : {}),
                pageBreakItem: {},
              },
              location: { index: 3 },
            },
          }
        );
      }

      const itemOffset = identitySectionRequests.length;

      const questionItemRequests = orderedQuestions.map((q, index) => {
        const rawStem = (q.stem ?? "").trim();
        const stemLines = rawStem
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        const rawFirstLine = (stemLines[0] || rawStem).replace(/[\r\n]+/g, " ");
        const cleanFirstLine =
          stripLeadingQuestionNumber(rawFirstLine) || rawFirstLine;
        const itemTitle = autoNumberQuestions
          ? `${index + 1}. ${cleanFirstLine}`
          : rawFirstLine;
        const itemDescription =
          stemLines.length > 1 ? stemLines.slice(1).join("\n") : undefined;

        const qType = q.type || "Pilihan Ganda";
        const points = Math.max(0, Math.round(Number(q.weight) || 0));
        totalPoints += points;
        const explanationText = (q.explanation || "").trim();

        const questionPayload: Record<string, unknown> = {
          required: true,
        };

        if (
          qType === "Pilihan Ganda" ||
          qType === "Pilihan Ganda Kompleks" ||
          qType === "Benar/Salah"
        ) {
          const isMultiple = qType === "Pilihan Ganda Kompleks";
          const isTrueFalse = qType === "Benar/Salah";
          const rawOpts =
            isTrueFalse && (!q.options || q.options.length < 2)
              ? ["Benar", "Salah"]
              : q.options || [];

          const baseOpts = sanitizeUniqueOptions(rawOpts, !isTrueFalse);
          const resolvedBeforeAdjust = resolveChoiceAnswers(
            q.answerKey || "",
            baseOpts,
            isMultiple,
            isTrueFalse
          );

          let adjustedOpts = [...baseOpts];
          if (!isTrueFalse) {
            hasChoiceQuestions = true;
            if (adjustedOpts.length < targetOptionCount) {
              paddedOptionQuestions.push(index + 1);
              const existingSet = new Set(adjustedOpts);
              while (adjustedOpts.length < targetOptionCount) {
                const letter =
                  OPTION_LETTERS[adjustedOpts.length] ||
                  String(adjustedOpts.length + 1);
                let candidate = `Pilihan ${letter}`;
                let suffix = 2;
                while (existingSet.has(candidate)) {
                  candidate = `Pilihan ${letter} (${suffix})`;
                  suffix++;
                }
                existingSet.add(candidate);
                adjustedOpts.push(candidate);
              }
            } else if (adjustedOpts.length > targetOptionCount) {
              trimmedOptionQuestions.push(index + 1);
              const kept = adjustedOpts.slice(0, targetOptionCount);
              for (const ans of resolvedBeforeAdjust) {
                if (!kept.includes(ans)) {
                  const replaceIdx = kept.findIndex(
                    (opt) => !resolvedBeforeAdjust.includes(opt)
                  );
                  if (replaceIdx !== -1) {
                    kept[replaceIdx] = ans;
                  }
                }
              }
              adjustedOpts = kept;
            }
          }

          const correctIndices = resolvedBeforeAdjust
            .map((val) => adjustedOpts.indexOf(val))
            .filter((idx) => idx !== -1);

          const finalOpts =
            !isTrueFalse && autoLabelOptions
              ? adjustedOpts.map(
                  (opt, optIdx) =>
                    `${OPTION_LETTERS[optIdx] || optIdx + 1}. ${opt}`
                )
              : adjustedOpts;

          questionPayload.choiceQuestion = {
            type: isMultiple ? "CHECKBOX" : "RADIO",
            options: finalOpts.map((value) => ({ value })),
            shuffle: Boolean(config.shuffleOptions),
          };

          if (isQuiz) {
            const correctValues = correctIndices
              .map((idx) => finalOpts[idx])
              .filter(Boolean);
            const grading: Record<string, unknown> = {
              pointValue: points,
            };
            if (correctValues.length > 0) {
              grading.correctAnswers = {
                answers: correctValues.map((value) => ({ value })),
              };
              if (explanationText) {
                grading.whenRight = { text: explanationText };
                grading.whenWrong = { text: explanationText };
              }
            } else if (explanationText) {
              grading.generalFeedback = { text: explanationText };
            }
            questionPayload.grading = grading;
          }
        } else if (qType === "Isian Singkat") {
          questionPayload.textQuestion = { paragraph: false };
          if (isQuiz) {
            const cleanAnswer = (q.answerKey || "")
              .replace(/[\r\n]+/g, " ")
              .trim();
            const grading: Record<string, unknown> = {
              pointValue: points,
            };
            if (cleanAnswer) {
              grading.correctAnswers = {
                answers: [{ value: cleanAnswer }],
              };
              if (explanationText) {
                grading.whenRight = { text: explanationText };
                grading.whenWrong = { text: explanationText };
              }
            } else if (explanationText) {
              grading.generalFeedback = { text: explanationText };
            }
            questionPayload.grading = grading;
          }
        } else {
          hasEssayQuestions = true;
          questionPayload.textQuestion = { paragraph: true };
          if (isQuiz) {
            const rubricParts: string[] = [];
            if (q.answerKey?.trim()) {
              rubricParts.push(`Kunci / Poin Penilaian: ${q.answerKey.trim()}`);
            }
            if (explanationText) {
              rubricParts.push(`Pembahasan: ${explanationText}`);
            }
            const grading: Record<string, unknown> = {
              pointValue: points,
            };
            if (rubricParts.length > 0) {
              grading.generalFeedback = {
                text: rubricParts.join("\n"),
              };
            }
            questionPayload.grading = grading;
          }
        }

        const item: Record<string, unknown> = {
          title: itemTitle,
          questionItem: {
            question: questionPayload,
          },
        };
        if (itemDescription) {
          item.description = itemDescription;
        }

        return {
          createItem: {
            item,
            location: { index: itemOffset + index },
          },
        };
      });

      const itemRequests = [...identitySectionRequests, ...questionItemRequests];

      await googleFetch(
        `https://forms.googleapis.com/v1/forms/${safeFormId}:batchUpdate`,
        {
          method: "POST",
          body: JSON.stringify({ requests: itemRequests }),
        }
      );

      if (includeIdentitySection) {
        appliedNotes.push(
          "Halaman 1 disiapkan khusus untuk Identitas (Nama Lengkap, Kelas, dan Tanggal) tanpa skor/poin, lalu Halaman 2 berisi soal kuis."
        );
      }
      if (isQuiz) {
        appliedNotes.push(
          `Mode Kuis (Quiz) diaktifkan dengan total bobot ${totalPoints} poin diterapkan langsung ke setiap soal.`
        );
      }
      if (shouldShuffleQuestions && orderedQuestions.length > 1) {
        appliedNotes.push(
          "Urutan soal telah diacak otomatis sebelum Google Form dibuat."
        );
      }
      if (autoNumberQuestions) {
        appliedNotes.push(
          "Penomoran soal otomatis (1., 2., 3., ...) diterapkan pada setiap butir soal."
        );
      }
      if (hasChoiceQuestions && autoLabelOptions) {
        appliedNotes.push(
          `Label pilihan ganda (${getOptionRangeForLevel(safeEducationLevel)}) untuk jenjang ${safeEducationLevel} diterapkan otomatis.`
        );
      }
      if (paddedOptionQuestions.length > 0) {
        appliedNotes.push(
          `Soal nomor ${paddedOptionQuestions.join(", ")} dilengkapi opsi tambahan agar memenuhi ${targetOptionCount} opsi jenjang ${safeEducationLevel}.`
        );
      }
      if (trimmedOptionQuestions.length > 0) {
        appliedNotes.push(
          `Soal nomor ${trimmedOptionQuestions.join(", ")} disesuaikan menjadi ${targetOptionCount} opsi sesuai jenjang ${safeEducationLevel}.`
        );
      }
      if (hasEssayQuestions) {
        appliedNotes.push(
          "Soal Uraian menggunakan format paragraf dan memerlukan pemeriksaan nilai manual oleh guru."
        );
      }

      const verifiedForm = (await googleFetch(
        `https://forms.googleapis.com/v1/forms/${safeFormId}`,
        { method: "GET" }
      )) as {
        formId?: string;
        responderUri?: string;
      };

      const editUrl = `https://docs.google.com/forms/d/${safeFormId}/edit`;
      const responderUrl =
        verifiedForm.responderUri ||
        createdForm.responderUri ||
        `https://docs.google.com/forms/d/${safeFormId}/viewform`;

      let driveFolderId = "";
      let driveFolderName = "My Drive";
      let driveFolderUrl = "";
      try {
        let targetFolderId = config.targetFolderId?.trim() || "";
        let targetFolderName = config.targetFolderName?.trim() || "";

        if (targetFolderId === "root") {
          driveFolderId = "root";
          driveFolderName = "Drive Saya (My Drive)";
          driveFolderUrl = "https://drive.google.com/drive/my-drive";
          appliedNotes.push(
            'Google Form disimpan langsung di root "Drive Saya (My Drive)".'
          );
        } else {
          if (!targetFolderId) {
            const defaultFolderTitle = "AI Question Generator - Google Forms";
            const query = encodeURIComponent(
              `name = '${defaultFolderTitle}' and 'root' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
            );
            const searchRes = (await googleFetch(
              `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name,webViewLink)`,
              { method: "GET" }
            )) as {
              files?: Array<{ id: string; name: string; webViewLink?: string }>;
            };

            targetFolderId = searchRes.files?.[0]?.id || "";
            targetFolderName = searchRes.files?.[0]?.name || defaultFolderTitle;

            if (!targetFolderId) {
              const createdFolder = (await googleFetch(
                "https://www.googleapis.com/drive/v3/files?fields=id,name,webViewLink",
                {
                  method: "POST",
                  body: JSON.stringify({
                    name: defaultFolderTitle,
                    mimeType: "application/vnd.google-apps.folder",
                  }),
                }
              )) as { id?: string; name?: string; webViewLink?: string };
              targetFolderId = createdFolder.id || "";
              targetFolderName = createdFolder.name || defaultFolderTitle;
            }
          }

          if (targetFolderId) {
            const fileMeta = (await googleFetch(
              `https://www.googleapis.com/drive/v3/files/${safeFormId}?supportsAllDrives=true&fields=id,parents`,
              { method: "GET" }
            )) as { parents?: string[] };

            const previousParents = Array.isArray(fileMeta.parents)
              ? fileMeta.parents.filter((p) => p !== targetFolderId).join(",")
              : "";

            const patchParams = new URLSearchParams({
              addParents: targetFolderId,
              supportsAllDrives: "true",
              fields: "id,parents",
            });
            if (previousParents) {
              patchParams.set("removeParents", previousParents);
            }

            await googleFetch(
              `https://www.googleapis.com/drive/v3/files/${safeFormId}?${patchParams.toString()}`,
              { method: "PATCH", body: JSON.stringify({}) }
            );

            driveFolderId = targetFolderId;
            driveFolderName = targetFolderName || "Folder Google Drive";
            driveFolderUrl = `https://drive.google.com/drive/folders/${encodeURIComponent(targetFolderId)}`;
            appliedNotes.push(
              `Google Form dimasukkan ke folder Google Drive "${driveFolderName}".`
            );
          }
        }
      } catch (driveErr) {
        console.error("[Google Drive Folder Move Error]", driveErr);
        const driveErrMsg =
          driveErr instanceof Error ? driveErr.message : "Gagal memindahkan ke folder";
        appliedNotes.push("Google Form tersimpan di Google Drive (My Drive).");
        manualSettingsNotes.push(
          `Form berhasil dibuat, namun belum masuk ke folder tujuan (${driveErrMsg}). Anda dapat memindahkannya secara manual di Google Drive.`
        );
      }

      res.json({
        formId,
        title: formTitle,
        editUrl,
        responderUrl,
        driveFolderId,
        driveFolderName,
        driveFolderUrl,
        questionCount: questions.length,
        totalPoints,
        hasEssayQuestions,
        appliedNotes,
        manualSettingsNotes,
      });
    } catch (err) {
      const e = err as Error & { statusCode?: number; apiStatus?: string };
      if (e.statusCode === 401 || e.apiStatus === "UNAUTHENTICATED") {
        res.status(401).json({
          code: "TOKEN_EXPIRED",
          error:
            "Sesi otorisasi Google telah kedaluwarsa. Silakan klik perbarui login Google untuk melanjutkan.",
        });
        return;
      }
      if (e.statusCode === 403) {
        res.status(403).json({
          code: "PERMISSION_DENIED",
          error: `Akses ditolak oleh Google API: ${e.message}. Pastikan izin Google Forms dan Google Drive disetujui saat login.`,
        });
        return;
      }
      if (e.statusCode === 429) {
        res.status(429).json({
          error:
            "Batas kuota permintaan Google Forms API tercapai sementara. Coba lagi beberapa saat lagi.",
        });
        return;
      }
      res.status(e.statusCode && e.statusCode >= 400 ? e.statusCode : 500).json({
        error: e.message || "Gagal membuat Google Form melalui API.",
      });
    }
  });

  const inspectGoogleTokenScopes = async (
    accessToken: string
  ): Promise<{ valid: boolean; scopes: string[] }> => {
    try {
      const resp = await fetch("https://oauth2.googleapis.com/tokeninfo", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ access_token: accessToken }).toString(),
      });
      if (!resp.ok) {
        return { valid: false, scopes: [] };
      }
      const info = (await resp.json().catch(() => ({}))) as {
        scope?: string;
      };
      const scopes =
        typeof info.scope === "string"
          ? info.scope.split(/\s+/).filter(Boolean)
          : [];
      return { valid: true, scopes };
    } catch {
      return { valid: true, scopes: [] };
    }
  };

  const parseDriveApiError = async (
    status: number,
    errObj?: {
      message?: string;
      status?: string;
      errors?: Array<{ reason?: string; message?: string }>;
    },
    accessToken?: string
  ): Promise<{ httpStatus: number; code: string; error: string }> => {
    const rawMsg = errObj?.message || "";
    const reason = errObj?.errors?.[0]?.reason || "";

    if (status === 401 || errObj?.status === "UNAUTHENTICATED") {
      return {
        httpStatus: 401,
        code: "TOKEN_EXPIRED",
        error:
          "Sesi otorisasi Google telah kedaluwarsa. Silakan perbarui login Google.",
      };
    }

    if (
      status === 403 &&
      (reason === "accessNotConfigured" ||
        /has not been used in project|API.*disabled/i.test(rawMsg))
    ) {
      return {
        httpStatus: 403,
        code: "DRIVE_API_DISABLED",
        error: `Google Drive API belum aktif pada proyek Google Cloud aplikasi ini. Detail Google: ${rawMsg}`,
      };
    }

    if (
      status === 403 &&
      (reason === "insufficientFilePermissions" ||
        reason === "cannotAddFolderToParent" ||
        /does not have sufficient permissions for this file|cannot add.*parent/i.test(
          rawMsg
        ))
    ) {
      return {
        httpStatus: 403,
        code: "FOLDER_PERMISSION_DENIED",
        error:
          "Folder induk yang Anda buka bersifat hanya-baca atau Anda tidak memiliki izin edit di dalamnya. Pilih folder lain yang Anda miliki atau bagikan sebagai Editor.",
      };
    }

    if (status === 403) {
      if (accessToken) {
        const tokenCheck = await inspectGoogleTokenScopes(accessToken);
        if (!tokenCheck.valid) {
          return {
            httpStatus: 401,
            code: "TOKEN_EXPIRED",
            error:
              "Token akses Google sudah tidak berlaku. Silakan klik Perbarui Izin Google Drive.",
          };
        }
        const hasDriveFull = tokenCheck.scopes.includes(
          "https://www.googleapis.com/auth/drive"
        );
        const hasDriveFile = tokenCheck.scopes.includes(
          "https://www.googleapis.com/auth/drive.file"
        );
        if (tokenCheck.scopes.length > 0 && !hasDriveFull && !hasDriveFile) {
          return {
            httpStatus: 403,
            code: "INSUFFICIENT_SCOPE",
            error:
              "Izin Google Drive belum dicentang/disetujui pada saat login Google. Klik 'Perbarui Izin Google Drive' lalu centang semua kotak izin Google Drive.",
          };
        }
        if (hasDriveFile && !hasDriveFull && reason === "insufficientPermissions") {
          return {
            httpStatus: 403,
            code: "INSUFFICIENT_SCOPE",
            error:
              "Sesi saat ini hanya memiliki izin dasar Google Drive (drive.file) dan belum memiliki izin penuh (drive). Klik 'Perbarui Izin Google Drive' untuk menyetujui akses penuh.",
          };
        }
      }

      if (
        reason === "insufficientPermissions" ||
        /insufficient.*scope|insufficient authentication scopes|insufficient permission/i.test(
          rawMsg
        )
      ) {
        return {
          httpStatus: 403,
          code: "INSUFFICIENT_SCOPE",
          error: `Izin Google Drive belum disetujui pada sesi login Anda (${rawMsg || reason}). Klik 'Perbarui Izin Google Drive' lalu centang izin Google Drive saat login.`,
        };
      }

      return {
        httpStatus: 403,
        code: "PERMISSION_DENIED",
        error: `Google Drive menolak permintaan (${reason || errObj?.status || "403"}): ${rawMsg || "Akses ke Google Drive ditolak oleh Google."}`,
      };
    }

    if (status === 404) {
      if (accessToken) {
        const tokenCheck = await inspectGoogleTokenScopes(accessToken);
        if (!tokenCheck.valid) {
          return {
            httpStatus: 401,
            code: "TOKEN_EXPIRED",
            error:
              "Token akses Google sudah kedaluwarsa. Silakan klik Perbarui Izin Google Drive.",
          };
        }
        const hasDriveFull = tokenCheck.scopes.includes(
          "https://www.googleapis.com/auth/drive"
        );
        if (!hasDriveFull) {
          return {
            httpStatus: 403,
            code: "INSUFFICIENT_SCOPE",
            error:
              "Folder tujuan tidak dapat diakses karena token login saat ini belum memiliki izin penuh Google Drive (drive). Klik 'Perbarui Izin Google Drive' lalu centang seluruh izin Google Drive saat login.",
          };
        }
      }
      return {
        httpStatus: 404,
        code: "FOLDER_NOT_FOUND",
        error: `Folder Google Drive tidak ditemukan atau tidak dibagikan ke akun Google yang sedang Anda gunakan (${rawMsg || "404 Not Found"}). Pastikan folder tersebut milik akun ini atau sudah dibagikan dengan izin Editor.`,
      };
    }

    return {
      httpStatus: status >= 400 ? status : 500,
      code: "DRIVE_ERROR",
      error: rawMsg || "Gagal berkomunikasi dengan Google Drive API.",
    };
  };

  const escapeDriveQueryValue = (val: string) =>
    val.replace(/\\/g, "\\\\").replace(/'/g, "\\'");

  app.get("/api/drive/folders", async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization || "";
      const tokenMatch = authHeader.match(/^Bearer\s+(.+)$/i);
      const accessToken = tokenMatch?.[1]?.trim();

      if (!accessToken) {
        res.status(401).json({
          code: "AUTH_REQUIRED",
          error: "Silakan Login dengan Google terlebih dahulu.",
        });
        return;
      }

      const rawParentId =
        typeof req.query.parentId === "string" ? req.query.parentId.trim() : "";
      const rawMode =
        typeof req.query.mode === "string" ? req.query.mode.trim() : "my-drive";
      const rawSearch =
        typeof req.query.search === "string" ? req.query.search.trim() : "";

      let driveQuery =
        "mimeType = 'application/vnd.google-apps.folder' and trashed = false";
      if (rawSearch) {
        driveQuery = `name contains '${escapeDriveQueryValue(rawSearch)}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
      } else if (rawMode === "shared" && (!rawParentId || rawParentId === "shared")) {
        driveQuery =
          "sharedWithMe = true and mimeType = 'application/vnd.google-apps.folder' and trashed = false";
      } else {
        const effectiveParent = rawParentId && rawParentId !== "shared" ? rawParentId : "root";
        driveQuery = `'${escapeDriveQueryValue(effectiveParent)}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
      }

      const query = encodeURIComponent(driveQuery);
      const driveRes = await fetch(
        `https://www.googleapis.com/drive/v3/files?q=${query}&pageSize=100&includeItemsFromAllDrives=true&supportsAllDrives=true&fields=files(id,name,webViewLink,createdTime,modifiedTime,parents)`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        }
      );

      const data = (await driveRes.json().catch(() => ({}))) as {
        files?: Array<{
          id: string;
          name: string;
          webViewLink?: string;
          createdTime?: string;
          modifiedTime?: string;
          parents?: string[];
        }>;
        error?: {
          message?: string;
          status?: string;
          errors?: Array<{ reason?: string; message?: string }>;
        };
      };

      if (!driveRes.ok) {
        console.error("[Drive API GET /folders]", driveRes.status, data);
        const parsed = await parseDriveApiError(
          driveRes.status,
          data.error,
          accessToken
        );
        res.status(parsed.httpStatus).json({
          code: parsed.code,
          error: parsed.error,
        });
        return;
      }

      const folders = (data.files ?? [])
        .map((f) => ({
          id: f.id,
          name: f.name,
          webViewLink:
            f.webViewLink ||
            `https://drive.google.com/drive/folders/${encodeURIComponent(f.id)}`,
          createdTime: f.createdTime || "",
          modifiedTime: f.modifiedTime || "",
          parents: Array.isArray(f.parents) ? f.parents : [],
        }))
        .sort((a, b) =>
          a.name.localeCompare(b.name, "id", { sensitivity: "base" })
        );

      res.json({ folders });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : "Gagal memuat folder Google Drive.",
      });
    }
  });

  app.get("/api/drive/folder-info", async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization || "";
      const tokenMatch = authHeader.match(/^Bearer\s+(.+)$/i);
      const accessToken = tokenMatch?.[1]?.trim();

      if (!accessToken) {
        res.status(401).json({
          code: "AUTH_REQUIRED",
          error: "Silakan Login dengan Google terlebih dahulu.",
        });
        return;
      }

      const folderId =
        typeof req.query.folderId === "string" ? req.query.folderId.trim() : "";
      if (!folderId || !/^[a-zA-Z0-9_-]{5,}$/.test(folderId)) {
        res.status(400).json({ error: "ID folder Google Drive tidak valid." });
        return;
      }

      const driveRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(folderId)}?supportsAllDrives=true&fields=id,name,webViewLink,mimeType,createdTime,modifiedTime,parents`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        }
      );

      const data = (await driveRes.json().catch(() => ({}))) as {
        id?: string;
        name?: string;
        webViewLink?: string;
        mimeType?: string;
        createdTime?: string;
        modifiedTime?: string;
        parents?: string[];
        error?: {
          message?: string;
          status?: string;
          errors?: Array<{ reason?: string; message?: string }>;
        };
      };

      if (!driveRes.ok || !data.id) {
        console.error("[Drive API GET /folder-info]", driveRes.status, data);
        const parsed = await parseDriveApiError(
          driveRes.status || 500,
          data.error,
          accessToken
        );
        res.status(parsed.httpStatus).json({
          code: parsed.code,
          error: parsed.error,
        });
        return;
      }

      if (
        data.mimeType &&
        data.mimeType !== "application/vnd.google-apps.folder"
      ) {
        res.status(400).json({
          error: "Tautan yang diberikan bukan merupakan folder Google Drive.",
        });
        return;
      }

      res.json({
        folder: {
          id: data.id,
          name: data.name || "Folder Google Drive",
          webViewLink:
            data.webViewLink ||
            `https://drive.google.com/drive/folders/${encodeURIComponent(data.id)}`,
          createdTime: data.createdTime || "",
          modifiedTime: data.modifiedTime || "",
          parents: Array.isArray(data.parents) ? data.parents : [],
        },
      });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : "Gagal mengambil informasi folder Google Drive.",
      });
    }
  });

  app.post("/api/drive/folders", async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization || "";
      const tokenMatch = authHeader.match(/^Bearer\s+(.+)$/i);
      const accessToken = tokenMatch?.[1]?.trim();

      if (!accessToken) {
        res.status(401).json({
          code: "AUTH_REQUIRED",
          error: "Silakan Login dengan Google terlebih dahulu.",
        });
        return;
      }

      const { name, parentFolderId } = (req.body ?? {}) as {
        name?: string;
        parentFolderId?: string;
      };

      const cleanName =
        typeof name === "string"
          ? name.replace(/[\r\n\t]+/g, " ").trim()
          : "";
      if (!cleanName) {
        res.status(400).json({ error: "Nama folder tidak boleh kosong." });
        return;
      }
      if (cleanName.length > 120) {
        res
          .status(400)
          .json({ error: "Nama folder maksimal 120 karakter." });
        return;
      }

      const metadata: Record<string, unknown> = {
        name: cleanName,
        mimeType: "application/vnd.google-apps.folder",
      };
      const cleanParent =
        typeof parentFolderId === "string" ? parentFolderId.trim() : "";
      if (cleanParent && cleanParent !== "root" && cleanParent !== "shared") {
        metadata.parents = [cleanParent];
      }

      const driveRes = await fetch(
        "https://www.googleapis.com/drive/v3/files?supportsAllDrives=true&fields=id,name,webViewLink,createdTime,modifiedTime,parents",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(metadata),
        }
      );

      const data = (await driveRes.json().catch(() => ({}))) as {
        id?: string;
        name?: string;
        webViewLink?: string;
        createdTime?: string;
        modifiedTime?: string;
        parents?: string[];
        error?: {
          message?: string;
          status?: string;
          errors?: Array<{ reason?: string; message?: string }>;
        };
      };

      if (!driveRes.ok || !data.id) {
        console.error("[Drive API POST /folders]", driveRes.status, data);
        const parsed = await parseDriveApiError(
          driveRes.status || 500,
          data.error,
          accessToken
        );
        res.status(parsed.httpStatus).json({
          code: parsed.code,
          error: parsed.error,
        });
        return;
      }

      res.json({
        folder: {
          id: data.id,
          name: data.name || cleanName,
          webViewLink:
            data.webViewLink ||
            `https://drive.google.com/drive/folders/${encodeURIComponent(data.id)}`,
          createdTime: data.createdTime || new Date().toISOString(),
          modifiedTime: data.modifiedTime || new Date().toISOString(),
          parents: Array.isArray(data.parents) ? data.parents : [],
        },
      });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : "Gagal membuat folder di Google Drive.",
      });
    }
  });

  app.use(
    (
      err: unknown,
      _req: Request,
      res: Response,
      next: (err?: unknown) => void
    ) => {
      if (err instanceof multer.MulterError) {
        if (err.code === "LIMIT_FILE_SIZE") {
          res.status(400).json({
            error: "Ukuran berkas melebihi batas maksimum 20 MB.",
          });
          return;
        }
        res.status(400).json({ error: `Gagal mengunggah berkas: ${err.message}` });
        return;
      }
      next(err);
    }
  );

  return app;
}
