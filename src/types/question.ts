import type { EducationLevel } from "../lib/educationLevel";

export type { EducationLevel };

export type NavPage =
  | "dashboard"
  | "generate"
  | "import"
  | "bank"
  | "preview"
  | "google-form"
  | "google-form-personal"
  | "history"
  | "share"
  | "settings";

export type QuestionType =
  | "Pilihan Ganda"
  | "Pilihan Ganda Kompleks"
  | "Benar/Salah"
  | "Isian Singkat"
  | "Uraian";

export type DifficultyLevel = "Mudah" | "Sedang" | "Sulit";
export type GenerateDifficulty = DifficultyLevel | "Campuran";

export interface QuestionItem {
  id: string;
  stem: string;
  type: QuestionType;
  options: string[];
  answerKey: string;
  explanation: string;
  difficulty: DifficultyLevel;
  weight: number;
  subject: string;
  grade: string;
  topic: string;
  learningObjective?: string;
  source: "ai" | "import" | "manual";
  needsVerification?: boolean;
  verificationReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface GenerateFormValues {
  subject: string;
  grade: string;
  educationLevel?: EducationLevel;
  topic: string;
  learningObjective: string;
  count: number;
  questionType: QuestionType;
  difficulty: GenerateDifficulty;
  language: string;
  sourceMaterialText: string;
}

export interface AppSettings {
  schoolName: string;
  teacherName: string;
  defaultSubject: string;
  defaultGrade: string;
  defaultLanguage: string;
  defaultInstructions: string;
  examTitle: string;
}

export interface ExamDocumentMeta {
  schoolName: string;
  subject: string;
  grade: string;
  teacherName: string;
  examTitle: string;
  instructions: string;
}

export type EmailCollectionMode =
  | "DO_NOT_COLLECT"
  | "VERIFIED"
  | "RESPONDER_INPUT";

export interface DriveFolder {
  id: string;
  name: string;
  webViewLink: string;
  createdTime?: string;
  modifiedTime?: string;
  parents?: string[];
}

export type DriveBrowseMode = "my-drive" | "shared";

export interface DriveBreadcrumb {
  id: string;
  name: string;
}

export interface GoogleFormConfig {
  title: string;
  description: string;
  subject: string;
  grade: string;
  educationLevel?: EducationLevel;
  teacherName: string;
  instructions: string;
  isQuiz: boolean;
  emailCollection: EmailCollectionMode;
  shuffleOptions: boolean;
  autoNumberQuestions?: boolean;
  autoLabelOptions?: boolean;
  shuffleQuestionsOnCreate?: boolean;
  includeIdentitySection?: boolean;
  targetFolderId?: string;
  targetFolderName?: string;
  // Settings requested by teachers that Google Forms API v1 does not expose programmatically:
  wantLimitOneResponse: boolean;
  wantShuffleQuestions: boolean;
  wantReleaseScoreImmediately: boolean;
}

export interface GoogleFormHistoryItem {
  id: string;
  formId: string;
  title: string;
  subject: string;
  grade: string;
  teacherName: string;
  questionCount: number;
  totalPoints: number;
  editUrl: string;
  responderUrl: string;
  driveFolderId?: string;
  driveFolderName?: string;
  driveFolderUrl?: string;
  createdAt: string;
  appliedNotes: string[];
  manualSettingsNotes: string[];
}

export interface CreateGoogleFormResponse {
  formId: string;
  title: string;
  editUrl: string;
  responderUrl: string;
  driveFolderId?: string;
  driveFolderName?: string;
  driveFolderUrl?: string;
  questionCount: number;
  totalPoints: number;
  hasEssayQuestions: boolean;
  appliedNotes: string[];
  manualSettingsNotes: string[];
}

export interface GoogleUserProfile {
  uid: string;
  displayName: string;
  email: string;
  emailVerified?: boolean;
  photoURL: string | null;
}

export type InviteStatus = "active" | "revoked";
export type InviteDurationDays = 0 | 3 | 7 | 14 | 30;
export type ShareDriveMode = "terpilih" | "sendiri";
export type ShareBlockReason = "not-invited" | "revoked" | "expired" | null;

export interface ShareSettingsConfig {
  customBaseUrl: string;
  defaultSlug: string;
  welcomeMessage: string;
  requireInvite: boolean;
  updatedByUid?: string;
  updatedAt?: string | null;
}

export interface SharedInviteItem {
  id: string;
  recipientEmail: string;
  recipientName: string;
  schoolOrNote: string;
  customCode: string;
  customLink: string;
  status: InviteStatus;
  durationDays: number;
  expiresAt: string | null;
  invitedByUid: string;
  invitedByEmail: string;
  createdAt: string | null;
  updatedAt: string | null;
  acceptedAt?: string | null;
}

export interface UserShareAccessState {
  checking: boolean;
  isAdmin: boolean;
  hasAccess: boolean;
  requireInvite: boolean;
  invite: SharedInviteItem | null;
  settings: ShareSettingsConfig;
  matchedUrlCode: string;
  blockReason?: ShareBlockReason;
  error: string | null;
}

export interface ActivityLog {
  id: string;
  action:
    | "generate"
    | "import"
    | "save_bank"
    | "export"
    | "analyze"
    | "google_form";
  title: string;
  detail: string;
  count: number;
  timestamp: string;
}

export interface AppStats {
  totalGenerated: number;
  totalImportedDocs: number;
  totalGoogleForms: number;
}

export interface ImportedDocumentPayload {
  fileName: string;
  extractionMode: string;
  documentSummary: string;
  detectedSubject: string;
  detectedGrade: string;
  questions: QuestionItem[];
}

export interface QuestionAnalysisResult {
  feedback: string;
  issues: string[];
  improvedQuestion: {
    stem: string;
    options: string[];
    answerKey: string;
    explanation: string;
    difficulty: DifficultyLevel;
  };
}
