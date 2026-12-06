import type {
  CreateGoogleFormResponse,
  DifficultyLevel,
  DriveFolder,
  GenerateFormValues,
  GoogleFormConfig,
  ImportedDocumentPayload,
  QuestionAnalysisResult,
  QuestionItem,
  QuestionType,
} from "../types/question";

function createId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `q_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "")
  .trim()
  .replace(/\/+$/, "");

function buildApiUrl(endpointPath: string): string {
  return API_BASE_URL ? `${API_BASE_URL}${endpointPath}` : endpointPath;
}

async function parseJsonResponse<T>(res: Response): Promise<T> {
  const contentType = res.headers.get("content-type") || "";
  if (!contentType.toLowerCase().includes("application/json")) {
    if (res.status === 404 && !API_BASE_URL) {
      throw new Error(
        "Server API AI belum terhubung di hosting statis ini. Agar fitur AI tetap aktif di GitHub Pages, jalankan backend Node.js (misal di Render/Railway/Cloud Run) lalu isi variabel VITE_API_BASE_URL di pengaturan GitHub Actions."
      );
    }
    throw new Error(
      `Respon server tidak valid (HTTP ${res.status}). Pastikan server backend AI aktif.`
    );
  }
  return (await res.json().catch(() => ({}))) as T;
}

const VALID_TYPES: QuestionType[] = [
  "Pilihan Ganda",
  "Pilihan Ganda Kompleks",
  "Benar/Salah",
  "Isian Singkat",
  "Uraian",
];

const VALID_DIFFICULTIES: DifficultyLevel[] = ["Mudah", "Sedang", "Sulit"];

function normalizeType(input: string): QuestionType {
  if (VALID_TYPES.includes(input as QuestionType)) {
    return input as QuestionType;
  }
  return "Pilihan Ganda";
}

function normalizeDifficulty(input: string): DifficultyLevel {
  if (VALID_DIFFICULTIES.includes(input as DifficultyLevel)) {
    return input as DifficultyLevel;
  }
  return "Sedang";
}

export async function generateQuestionsViaApi(
  values: GenerateFormValues
): Promise<QuestionItem[]> {
  const res = await fetch(buildApiUrl("/api/questions/generate"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(values),
  });

  const data = await parseJsonResponse<{
    error?: string;
    questions?: Array<{
      stem: string;
      type: string;
      options: string[];
      answerKey: string;
      explanation: string;
      difficulty: string;
      weight: number;
    }>;
  }>(res);

  if (!res.ok) {
    throw new Error(data.error || "Gagal membuat soal dengan AI.");
  }

  if (!Array.isArray(data.questions)) {
    throw new Error("Respon server tidak memuat daftar soal.");
  }

  const now = new Date().toISOString();
  return data.questions.map((item) => ({
    id: createId(),
    stem: (item.stem ?? "").trim(),
    type: normalizeType(item.type),
    options: Array.isArray(item.options) ? item.options : [],
    answerKey: (item.answerKey ?? "").trim(),
    explanation: (item.explanation ?? "").trim(),
    difficulty: normalizeDifficulty(item.difficulty),
    weight: Number(item.weight) > 0 ? Number(item.weight) : 10,
    subject: values.subject.trim(),
    grade: values.grade.trim(),
    topic: values.topic.trim(),
    learningObjective: values.learningObjective.trim(),
    source: "ai",
    needsVerification: false,
    createdAt: now,
    updatedAt: now,
  }));
}

export async function analyzeQuestionViaApi(
  question: QuestionItem
): Promise<QuestionAnalysisResult> {
  const res = await fetch(buildApiUrl("/api/questions/analyze"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      question,
      subject: question.subject,
      grade: question.grade,
      topic: question.topic,
      learningObjective: question.learningObjective,
    }),
  });

  const data = await parseJsonResponse<
    QuestionAnalysisResult & {
      error?: string;
    }
  >(res);

  if (!res.ok) {
    throw new Error(data.error || "Gagal menganalisis soal dengan AI.");
  }

  return {
    feedback: data.feedback || "",
    issues: Array.isArray(data.issues) ? data.issues : [],
    improvedQuestion: {
      stem: data.improvedQuestion?.stem || question.stem,
      options: Array.isArray(data.improvedQuestion?.options)
        ? data.improvedQuestion.options
        : question.options,
      answerKey: data.improvedQuestion?.answerKey || question.answerKey,
      explanation: data.improvedQuestion?.explanation || question.explanation,
      difficulty: normalizeDifficulty(
        data.improvedQuestion?.difficulty || question.difficulty
      ),
    },
  };
}

export async function importDocumentViaApi(
  file: File
): Promise<ImportedDocumentPayload> {
  const formData = new FormData();
  formData.append("file", file);

  const res = await fetch(buildApiUrl("/api/documents/import"), {
    method: "POST",
    body: formData,
  });

  const data = await parseJsonResponse<{
    error?: string;
    fileName?: string;
    extractionMode?: string;
    documentSummary?: string;
    detectedSubject?: string;
    detectedGrade?: string;
    questions?: Array<{
      stem: string;
      type: string;
      options: string[];
      answerKey: string;
      explanation: string;
      difficulty: string;
      needsVerification: boolean;
      verificationReason: string;
    }>;
  }>(res);

  if (!res.ok) {
    throw new Error(data.error || "Gagal memproses dokumen yang diunggah.");
  }

  const now = new Date().toISOString();
  const subject = (data.detectedSubject || "Umum").trim();
  const grade = (data.detectedGrade || "Umum").trim();

  const mappedQuestions: QuestionItem[] = (data.questions ?? []).map((item) => ({
    id: createId(),
    stem: (item.stem ?? "").trim(),
    type: normalizeType(item.type),
    options: Array.isArray(item.options) ? item.options : [],
    answerKey: (item.answerKey ?? "").trim(),
    explanation: (item.explanation ?? "").trim(),
    difficulty: normalizeDifficulty(item.difficulty),
    weight: 10,
    subject,
    grade,
    topic: file.name.replace(/\.[^/.]+$/, ""),
    source: "import",
    needsVerification: Boolean(item.needsVerification),
    verificationReason: item.verificationReason || "",
    createdAt: now,
    updatedAt: now,
  }));

  return {
    fileName: data.fileName || file.name,
    extractionMode: data.extractionMode || "text",
    documentSummary: data.documentSummary || "",
    detectedSubject: data.detectedSubject || "",
    detectedGrade: data.detectedGrade || "",
    questions: mappedQuestions,
  };
}

export class GoogleFormApiError extends Error {
  code?: string;
  status: number;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function createGoogleFormViaApi(
  accessToken: string,
  config: GoogleFormConfig,
  questions: QuestionItem[]
): Promise<CreateGoogleFormResponse> {
  const res = await fetch(buildApiUrl("/api/google-forms/create"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      config,
      questions: questions.map((q) => ({
        stem: q.stem,
        type: q.type,
        options: q.options,
        answerKey: q.answerKey,
        explanation: q.explanation,
        weight: q.weight,
      })),
    }),
  });

  const data = await parseJsonResponse<
    Partial<CreateGoogleFormResponse> & {
      error?: string;
      code?: string;
    }
  >(res);

  if (!res.ok) {
    throw new GoogleFormApiError(
      data.error || "Gagal membuat Google Form melalui API.",
      res.status,
      data.code
    );
  }

  return data as CreateGoogleFormResponse;
}

export async function fetchDriveFoldersViaApi(
  accessToken: string,
  options?: {
    parentId?: string;
    mode?: "my-drive" | "shared";
    search?: string;
  }
): Promise<DriveFolder[]> {
  const params = new URLSearchParams();
  if (options?.parentId) params.set("parentId", options.parentId);
  if (options?.mode) params.set("mode", options.mode);
  if (options?.search?.trim()) params.set("search", options.search.trim());
  const qs = params.toString();

  const res = await fetch(
    buildApiUrl(`/api/drive/folders${qs ? `?${qs}` : ""}`),
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  const data = await parseJsonResponse<{
    folders?: DriveFolder[];
    error?: string;
    code?: string;
  }>(res);
  if (!res.ok) {
    throw new GoogleFormApiError(
      data.error || "Gagal memuat daftar folder Google Drive.",
      res.status,
      data.code
    );
  }
  return Array.isArray(data.folders) ? data.folders : [];
}

export async function fetchDriveFolderInfoViaApi(
  accessToken: string,
  folderId: string
): Promise<DriveFolder> {
  const res = await fetch(
    buildApiUrl(
      `/api/drive/folder-info?folderId=${encodeURIComponent(folderId)}`
    ),
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  const data = await parseJsonResponse<{
    folder?: DriveFolder;
    error?: string;
    code?: string;
  }>(res);
  if (!res.ok || !data.folder) {
    throw new GoogleFormApiError(
      data.error || "Gagal membaca informasi folder Google Drive.",
      res.status,
      data.code
    );
  }
  return data.folder;
}

export async function createDriveFolderViaApi(
  accessToken: string,
  name: string,
  parentFolderId?: string
): Promise<DriveFolder> {
  const payload: { name: string; parentFolderId?: string } = { name };
  if (parentFolderId && parentFolderId !== "root" && parentFolderId !== "shared") {
    payload.parentFolderId = parentFolderId;
  }

  const res = await fetch(buildApiUrl("/api/drive/folders"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(payload),
  });
  const data = await parseJsonResponse<{
    folder?: DriveFolder;
    error?: string;
    code?: string;
  }>(res);
  if (!res.ok || !data.folder) {
    throw new GoogleFormApiError(
      data.error || "Gagal membuat folder baru di Google Drive.",
      res.status,
      data.code
    );
  }
  return data.folder;
}

