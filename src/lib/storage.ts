import type {
  ActivityLog,
  AppSettings,
  AppStats,
  GoogleFormHistoryItem,
  QuestionItem,
} from "../types/question";

const DB_NAME = "ai_question_generator_db";
const DB_VERSION = 1;
const STORE_NAME = "app_state";
const LS_FALLBACK_KEY = "ai_question_generator_state_v1";

const LEGACY_DEFAULT_SETTINGS = {
  schoolName: "SMA Negeri 1 Nusantara",
  teacherName: "Guru Mata Pelajaran",
  defaultSubject: "Matematika",
  defaultGrade: "Kelas X / Fase E",
  defaultLanguage: "Bahasa Indonesia",
  examTitle: "Penilaian Harian / Evaluasi Pembelajaran",
};

export const DEFAULT_SETTINGS: AppSettings = {
  schoolName: "",
  teacherName: "",
  defaultSubject: "",
  defaultGrade: "",
  defaultLanguage: "",
  examTitle: "",
  defaultInstructions:
    "1. Bacalah setiap butir soal dengan cermat sebelum menjawab.\n2. Kerjakan terlebih dahulu soal yang dianggap paling mudah.\n3. Periksa kembali seluruh jawaban Anda sebelum dikumpulkan.",
};

export interface PersistedAppState {
  bankQuestions: QuestionItem[];
  workingQuestions: QuestionItem[];
  importedQuestions: QuestionItem[];
  importSummary: {
    fileName: string;
    summary: string;
    detectedSubject: string;
    detectedGrade: string;
  } | null;
  formHistory: GoogleFormHistoryItem[];
  activities: ActivityLog[];
  settings: AppSettings;
  settingsMigratedEmptyV2?: boolean;
  stats: AppStats;
}

export const INITIAL_STATE: PersistedAppState = {
  bankQuestions: [],
  workingQuestions: [],
  importedQuestions: [],
  importSummary: null,
  formHistory: [],
  activities: [],
  settings: DEFAULT_SETTINGS,
  settingsMigratedEmptyV2: true,
  stats: {
    totalGenerated: 0,
    totalImportedDocs: 0,
    totalGoogleForms: 0,
  },
};

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB tidak tersedia"));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function loadAppState(): Promise<PersistedAppState> {
  try {
    const db = await openDatabase();
    const loaded = await new Promise<PersistedAppState | undefined>(
      (resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const store = tx.objectStore(STORE_NAME);
        const req = store.get("root");
        req.onsuccess = () =>
          resolve(req.result as PersistedAppState | undefined);
        req.onerror = () => reject(req.error);
      }
    );
    db.close();
    if (loaded) {
      return mergeWithDefaults(loaded);
    }
  } catch {
    // Fallback to localStorage
  }

  try {
    const raw = localStorage.getItem(LS_FALLBACK_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedAppState>;
      return mergeWithDefaults(parsed);
    }
  } catch {
    // Ignore storage parse failure
  }

  return INITIAL_STATE;
}

export async function saveAppState(state: PersistedAppState): Promise<void> {
  try {
    localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota errors on localStorage fallback
  }

  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(state, "root");
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    db.close();
  } catch {
    // Fallback already saved to localStorage
  }
}

export async function clearAllAppState(): Promise<void> {
  try {
    localStorage.removeItem(LS_FALLBACK_KEY);
  } catch {
    // Ignore
  }
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete("root");
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    db.close();
  } catch {
    // Ignore
  }
}

function mergeWithDefaults(
  partial: Partial<PersistedAppState>
): PersistedAppState {
  const mergedSettings: AppSettings = {
    ...DEFAULT_SETTINGS,
    ...(partial.settings ?? {}),
  };

  if (!partial.settingsMigratedEmptyV2) {
    if (mergedSettings.schoolName === LEGACY_DEFAULT_SETTINGS.schoolName) {
      mergedSettings.schoolName = "";
    }
    if (mergedSettings.teacherName === LEGACY_DEFAULT_SETTINGS.teacherName) {
      mergedSettings.teacherName = "";
    }
    if (
      mergedSettings.defaultSubject === LEGACY_DEFAULT_SETTINGS.defaultSubject
    ) {
      mergedSettings.defaultSubject = "";
    }
    if (mergedSettings.defaultGrade === LEGACY_DEFAULT_SETTINGS.defaultGrade) {
      mergedSettings.defaultGrade = "";
    }
    if (
      mergedSettings.defaultLanguage === LEGACY_DEFAULT_SETTINGS.defaultLanguage
    ) {
      mergedSettings.defaultLanguage = "";
    }
    if (mergedSettings.examTitle === LEGACY_DEFAULT_SETTINGS.examTitle) {
      mergedSettings.examTitle = "";
    }
  }

  return {
    bankQuestions: Array.isArray(partial.bankQuestions)
      ? partial.bankQuestions
      : [],
    workingQuestions: Array.isArray(partial.workingQuestions)
      ? partial.workingQuestions
      : [],
    importedQuestions: Array.isArray(partial.importedQuestions)
      ? partial.importedQuestions
      : [],
    importSummary: partial.importSummary ?? null,
    formHistory: Array.isArray(partial.formHistory) ? partial.formHistory : [],
    activities: Array.isArray(partial.activities) ? partial.activities : [],
    settings: mergedSettings,
    settingsMigratedEmptyV2: true,
    stats: {
      totalGenerated: partial.stats?.totalGenerated ?? 0,
      totalImportedDocs: partial.stats?.totalImportedDocs ?? 0,
      totalGoogleForms: partial.stats?.totalGoogleForms ?? 0,
    },
  };
}
