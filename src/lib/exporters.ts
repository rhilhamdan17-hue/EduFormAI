import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  PageBreak,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import { jsPDF } from "jspdf";
import type { ExamDocumentMeta, QuestionItem } from "../types/question";

const OPTION_LETTERS = ["A", "B", "C", "D", "E", "F"];

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function sanitizeFileName(raw: string): string {
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9]+/gi, "_")
      .replace(/^_+|_+$/g, "") || "paket_soal"
  );
}

export function exportExamToJson(
  questions: QuestionItem[],
  meta: ExamDocumentMeta,
  includeAnswerKey: boolean
) {
  const payload = {
    metadata: meta,
    exportedAt: new Date().toISOString(),
    totalQuestions: questions.length,
    questions: questions.map((q, index) => ({
      number: index + 1,
      id: q.id,
      type: q.type,
      difficulty: q.difficulty,
      weight: q.weight,
      subject: q.subject,
      grade: q.grade,
      topic: q.topic,
      stem: q.stem,
      options: q.options,
      ...(includeAnswerKey
        ? { answerKey: q.answerKey, explanation: q.explanation }
        : {}),
    })),
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json;charset=utf-8",
  });
  triggerBlobDownload(
    blob,
    `${sanitizeFileName(meta.subject || "soal")}_${sanitizeFileName(meta.grade || "kelas")}.json`
  );
}

export function exportExamToTxt(
  questions: QuestionItem[],
  meta: ExamDocumentMeta,
  includeAnswerKey: boolean
) {
  const lines: string[] = [];
  lines.push("=".repeat(68));
  lines.push((meta.schoolName || "SEKOLAH").toUpperCase());
  lines.push((meta.examTitle || "LEMBAR EVALUASI PEMBELAJARAN").toUpperCase());
  lines.push("=".repeat(68));
  lines.push(`Mata Pelajaran : ${meta.subject || "-"}`);
  lines.push(`Kelas / Fase   : ${meta.grade || "-"}`);
  lines.push(`Guru Pengampu  : ${meta.teacherName || "-"}`);
  lines.push(`Jumlah Soal    : ${questions.length} butir`);
  lines.push("-".repeat(68));
  if (meta.instructions.trim()) {
    lines.push("PETUNJUK PENGERJAAN:");
    lines.push(meta.instructions.trim());
    lines.push("-".repeat(68));
  }
  lines.push("");

  questions.forEach((q, idx) => {
    lines.push(`${idx + 1}. ${q.stem} [Bobot: ${q.weight}]`);
    if (q.options.length > 0) {
      q.options.forEach((opt, optIdx) => {
        const label =
          q.type === "Benar/Salah"
            ? "-"
            : `${OPTION_LETTERS[optIdx] || optIdx + 1}.`;
        lines.push(`   ${label} ${opt}`);
      });
    } else if (q.type === "Isian Singkat") {
      lines.push("   Jawaban: ________________________________________");
    } else {
      lines.push("   Uraian Jawaban:");
      lines.push("   ________________________________________________");
      lines.push("   ________________________________________________");
    }
    lines.push("");
  });

  if (includeAnswerKey) {
    lines.push("");
    lines.push("=".repeat(68));
    lines.push("LEMBAR KUNCI JAWABAN DAN PEMBAHASAN (TERPISAH)");
    lines.push("=".repeat(68));
    lines.push("");
    questions.forEach((q, idx) => {
      lines.push(
        `${idx + 1}. Kunci Jawaban: ${q.answerKey || "(Belum ditentukan)"} | Bobot: ${q.weight}`
      );
      if (q.explanation.trim()) {
        lines.push(`   Pembahasan: ${q.explanation.trim()}`);
      }
      lines.push("");
    });
  }

  const blob = new Blob([lines.join("\n")], {
    type: "text/plain;charset=utf-8",
  });
  triggerBlobDownload(
    blob,
    `${sanitizeFileName(meta.subject || "soal")}_${sanitizeFileName(meta.grade || "kelas")}.txt`
  );
}

export async function exportExamToDocx(
  questions: QuestionItem[],
  meta: ExamDocumentMeta,
  includeAnswerKey: boolean
) {
  const questionParagraphs: (Paragraph | Table)[] = [];

  // Header School & Title
  questionParagraphs.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60 },
      children: [
        new TextRun({
          text: (meta.schoolName || "NAMA SEKOLAH").toUpperCase(),
          bold: true,
          size: 28,
          font: "Calibri",
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 200 },
      children: [
        new TextRun({
          text: meta.examTitle || "LEMBAR UJIAN / EVALUASI PEMBELAJARAN",
          bold: true,
          size: 24,
          font: "Calibri",
        }),
      ],
    })
  );

  // Metadata Table
  const infoRows = [
    ["Mata Pelajaran", meta.subject || "-", "Nama Guru", meta.teacherName || "-"],
    ["Kelas / Fase", meta.grade || "-", "Jumlah Soal", `${questions.length} Butir`],
  ];

  questionParagraphs.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: {
        top: { style: BorderStyle.SINGLE, size: 6, color: "334155" },
        bottom: { style: BorderStyle.SINGLE, size: 6, color: "334155" },
        left: { style: BorderStyle.SINGLE, size: 6, color: "334155" },
        right: { style: BorderStyle.SINGLE, size: 6, color: "334155" },
        insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
        insideVertical: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
      },
      rows: infoRows.map(
        (row) =>
          new TableRow({
            children: row.map(
              (cellText, colIdx) =>
                new TableCell({
                  width: {
                    size: colIdx % 2 === 0 ? 20 : 30,
                    type: WidthType.PERCENTAGE,
                  },
                  margins: { top: 80, bottom: 80, left: 120, right: 120 },
                  children: [
                    new Paragraph({
                      children: [
                        new TextRun({
                          text: cellText,
                          bold: colIdx % 2 === 0,
                          size: 21,
                          font: "Calibri",
                        }),
                      ],
                    }),
                  ],
                })
            ),
          })
      ),
    }),
    new Paragraph({ text: "", spacing: { after: 120 } })
  );

  // Instructions
  if (meta.instructions.trim()) {
    questionParagraphs.push(
      new Paragraph({
        spacing: { after: 60 },
        children: [
          new TextRun({
            text: "Petunjuk Pengerjaan:",
            bold: true,
            size: 22,
            font: "Calibri",
          }),
        ],
      })
    );
    meta.instructions
      .trim()
      .split("\n")
      .forEach((line) => {
        questionParagraphs.push(
          new Paragraph({
            spacing: { after: 40 },
            children: [
              new TextRun({
                text: line.trim(),
                size: 21,
                font: "Calibri",
              }),
            ],
          })
        );
      });
    questionParagraphs.push(new Paragraph({ text: "", spacing: { after: 120 } }));
  }

  // Questions List
  questions.forEach((q, idx) => {
    questionParagraphs.push(
      new Paragraph({
        spacing: { before: 140, after: 60 },
        children: [
          new TextRun({
            text: `${idx + 1}. `,
            bold: true,
            size: 22,
            font: "Calibri",
          }),
          new TextRun({
            text: q.stem,
            size: 22,
            font: "Calibri",
          }),
        ],
      })
    );

    if (q.options.length > 0) {
      q.options.forEach((opt, optIdx) => {
        const prefix =
          q.type === "Benar/Salah"
            ? "[  ] "
            : `${OPTION_LETTERS[optIdx] || optIdx + 1}. `;
        questionParagraphs.push(
          new Paragraph({
            indent: { left: 420 },
            spacing: { after: 40 },
            children: [
              new TextRun({
                text: `${prefix}${opt}`,
                size: 21,
                font: "Calibri",
              }),
            ],
          })
        );
      });
    } else if (q.type === "Isian Singkat") {
      questionParagraphs.push(
        new Paragraph({
          indent: { left: 420 },
          spacing: { before: 60, after: 80 },
          children: [
            new TextRun({
              text: "Jawaban: ........................................................................",
              size: 21,
              font: "Calibri",
              color: "64748B",
            }),
          ],
        })
      );
    } else {
      questionParagraphs.push(
        new Paragraph({
          indent: { left: 420 },
          spacing: { before: 80, after: 160 },
          children: [
            new TextRun({
              text: "Ruang Jawaban Uraian:",
              italics: true,
              size: 20,
              font: "Calibri",
              color: "64748B",
            }),
          ],
        })
      );
    }
  });

  // Separate Answer Key Page
  if (includeAnswerKey) {
    questionParagraphs.push(
      new Paragraph({
        children: [new PageBreak()],
      }),
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        alignment: AlignmentType.CENTER,
        spacing: { after: 80 },
        children: [
          new TextRun({
            text: "LEMBAR KUNCI JAWABAN DAN PEMBAHASAN",
            bold: true,
            size: 26,
            font: "Calibri",
          }),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 200 },
        children: [
          new TextRun({
            text: `${meta.subject || "-"} · ${meta.grade || "-"} · ${meta.schoolName || "-"}`,
            size: 20,
            font: "Calibri",
            color: "475569",
          }),
        ],
      })
    );

    questions.forEach((q, idx) => {
      questionParagraphs.push(
        new Paragraph({
          spacing: { before: 100, after: 40 },
          children: [
            new TextRun({
              text: `${idx + 1}. Kunci Jawaban: `,
              bold: true,
              size: 21,
              font: "Calibri",
            }),
            new TextRun({
              text: q.answerKey || "(Belum ditentukan)",
              bold: true,
              size: 21,
              font: "Calibri",
              color: "1D4ED8",
            }),
            new TextRun({
              text: `   (Bobot: ${q.weight} | Tingkat: ${q.difficulty})`,
              size: 20,
              font: "Calibri",
              color: "64748B",
            }),
          ],
        })
      );

      if (q.explanation.trim()) {
        questionParagraphs.push(
          new Paragraph({
            indent: { left: 360 },
            spacing: { after: 80 },
            children: [
              new TextRun({
                text: `Pembahasan: ${q.explanation.trim()}`,
                size: 20,
                font: "Calibri",
              }),
            ],
          })
        );
      }
    });
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: { top: 1080, right: 1080, bottom: 1080, left: 1080 },
          },
        },
        children: questionParagraphs,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  triggerBlobDownload(
    blob,
    `${sanitizeFileName(meta.subject || "soal")}_${sanitizeFileName(meta.grade || "kelas")}.docx`
  );
}

export function exportExamToPdf(
  questions: QuestionItem[],
  meta: ExamDocumentMeta,
  includeAnswerKey: boolean
) {
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 18;
  const maxContentWidth = pageWidth - marginX * 2;
  let y = 18;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 18) {
      doc.addPage();
      y = 18;
    }
  };

  // School & Title
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text((meta.schoolName || "NAMA SEKOLAH").toUpperCase(), pageWidth / 2, y, {
    align: "center",
  });
  y += 6;

  doc.setFontSize(11);
  doc.text(meta.examTitle || "LEMBAR EVALUASI PEMBELAJARAN", pageWidth / 2, y, {
    align: "center",
  });
  y += 5;

  // Divider line
  doc.setDrawColor(15, 37, 68);
  doc.setLineWidth(0.6);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 6;

  // Metadata Grid
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(30, 41, 59);
  doc.text(`Mata Pelajaran : ${meta.subject || "-"}`, marginX, y);
  doc.text(`Guru Pengampu : ${meta.teacherName || "-"}`, pageWidth / 2 + 4, y);
  y += 5;
  doc.text(`Kelas / Fase   : ${meta.grade || "-"}`, marginX, y);
  doc.text(`Jumlah Soal   : ${questions.length} butir`, pageWidth / 2 + 4, y);
  y += 5;

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 5;

  // Instructions
  if (meta.instructions.trim()) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.text("Petunjuk Pengerjaan:", marginX, y);
    y += 4.5;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    const instrLines = doc.splitTextToSize(meta.instructions.trim(), maxContentWidth);
    ensureSpace(instrLines.length * 4.2 + 4);
    doc.text(instrLines, marginX, y);
    y += instrLines.length * 4.2 + 4;
  }

  // Questions
  questions.forEach((q, idx) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);

    const stemText = `${idx + 1}. ${q.stem}`;
    const stemLines = doc.splitTextToSize(stemText, maxContentWidth);
    ensureSpace(stemLines.length * 4.8 + 8);
    doc.text(stemLines, marginX, y);
    y += stemLines.length * 4.8 + 1.5;

    if (q.options.length > 0) {
      doc.setFontSize(9.5);
      q.options.forEach((opt, optIdx) => {
        const prefix =
          q.type === "Benar/Salah"
            ? "[ ] "
            : `${OPTION_LETTERS[optIdx] || optIdx + 1}. `;
        const optLines = doc.splitTextToSize(
          `${prefix}${opt}`,
          maxContentWidth - 8
        );
        ensureSpace(optLines.length * 4.4 + 2);
        doc.text(optLines, marginX + 6, y);
        y += optLines.length * 4.4 + 0.8;
      });
    } else if (q.type === "Isian Singkat") {
      ensureSpace(8);
      doc.setTextColor(100, 116, 139);
      doc.text("Jawaban: ............................................................", marginX + 6, y);
      y += 6;
    } else {
      ensureSpace(14);
      doc.setTextColor(100, 116, 139);
      doc.setFontSize(9);
      doc.text("Ruang Jawaban Uraian:", marginX + 6, y);
      y += 10;
    }

    y += 3.5;
  });

  // Separate Answer Key Page
  if (includeAnswerKey) {
    doc.addPage();
    y = 18;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.setTextColor(15, 37, 68);
    doc.text("LEMBAR KUNCI JAWABAN DAN PEMBAHASAN", pageWidth / 2, y, {
      align: "center",
    });
    y += 5;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `${meta.subject || "-"}  |  ${meta.grade || "-"}  |  ${meta.schoolName || "-"}`,
      pageWidth / 2,
      y,
      { align: "center" }
    );
    y += 5;

    doc.setDrawColor(15, 37, 68);
    doc.setLineWidth(0.5);
    doc.line(marginX, y, pageWidth - marginX, y);
    y += 7;

    questions.forEach((q, idx) => {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);
      const keyLine = `${idx + 1}. Kunci: ${q.answerKey || "(Belum ditentukan)"}  (Bobot: ${q.weight}, ${q.difficulty})`;
      const keySplit = doc.splitTextToSize(keyLine, maxContentWidth);
      ensureSpace(keySplit.length * 4.6 + 8);
      doc.text(keySplit, marginX, y);
      y += keySplit.length * 4.6 + 1;

      if (q.explanation.trim()) {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(9);
        doc.setTextColor(51, 65, 85);
        const expLines = doc.splitTextToSize(
          `Pembahasan: ${q.explanation.trim()}`,
          maxContentWidth - 5
        );
        ensureSpace(expLines.length * 4.2 + 3);
        doc.text(expLines, marginX + 5, y);
        y += expLines.length * 4.2 + 3;
      } else {
        y += 2;
      }
    });
  }

  doc.save(
    `${sanitizeFileName(meta.subject || "soal")}_${sanitizeFileName(meta.grade || "kelas")}.pdf`
  );
}
