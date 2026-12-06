export type EducationLevel = "SD" | "SMP" | "SMA/SMK";

export const OPTION_LETTERS = ["A", "B", "C", "D", "E", "F"] as const;

export const OPTION_COUNT_BY_LEVEL: Record<EducationLevel, number> = {
  SD: 3,
  SMP: 4,
  "SMA/SMK": 5,
};

export const EDUCATION_LEVEL_OPTIONS: Array<{
  value: EducationLevel;
  label: string;
  shortLabel: string;
  optionCount: number;
  optionRange: string;
}> = [
  {
    value: "SD",
    label: "SD / MI — 3 Pilihan (A, B, C)",
    shortLabel: "SD (A–C)",
    optionCount: 3,
    optionRange: "A, B, C",
  },
  {
    value: "SMP",
    label: "SMP / MTs — 4 Pilihan (A, B, C, D)",
    shortLabel: "SMP (A–D)",
    optionCount: 4,
    optionRange: "A, B, C, D",
  },
  {
    value: "SMA/SMK",
    label: "SMA / SMK / MA — 5 Pilihan (A, B, C, D, E)",
    shortLabel: "SMA/SMK (A–E)",
    optionCount: 5,
    optionRange: "A, B, C, D, E",
  },
];

export function getOptionCountForLevel(level?: EducationLevel): number {
  if (!level) return 5;
  return OPTION_COUNT_BY_LEVEL[level] ?? 5;
}

export function getOptionRangeForLevel(level?: EducationLevel): string {
  const found = EDUCATION_LEVEL_OPTIONS.find((item) => item.value === level);
  return found ? found.optionRange : "A, B, C, D, E";
}

function matchEducationLevel(text: string): EducationLevel | null {
  const normalized = text.toLowerCase();
  if (!normalized.trim()) return null;
  if (
    /\bsmk\b|\bsma\b|\bmak\b|\bkejuruan\b|sekolah menengah atas|sekolah menengah kejuruan|fase\s*[ef]\b|kelas\s*(?:10|11|12|x|xi|xii)\b/.test(
      normalized
    )
  ) {
    return "SMA/SMK";
  }
  if (
    /\bsmp\b|\bmts\b|sekolah menengah pertama|fase\s*d\b|kelas\s*(?:7|8|9|vii|viii|ix)\b/.test(
      normalized
    )
  ) {
    return "SMP";
  }
  if (
    /\bsd\b|\bmi\b|sekolah dasar|madrasah ibtidaiyah|fase\s*[abc]\b|kelas\s*(?:1|2|3|4|5|6|i|ii|iii|iv|v|vi)\b/.test(
      normalized
    )
  ) {
    return "SD";
  }
  return null;
}

export function detectEducationLevel(
  grade?: string,
  schoolName?: string
): EducationLevel {
  return (
    matchEducationLevel(grade || "") ??
    matchEducationLevel(schoolName || "") ??
    "SMA/SMK"
  );
}

export function stripLeadingQuestionNumber(text: string): string {
  return text.replace(/^(?:no\.?\s*)?\d+\s*[.)]\s*/i, "").trim();
}

export function stripLeadingOptionLabel(text: string): string {
  return text.replace(/^[A-Fa-f]\s*[.)]\s+/, "").trim();
}
