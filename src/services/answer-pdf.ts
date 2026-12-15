import PDFDocument from "pdfkit";
import { join } from "node:path";
import { decodeHTML } from "entities";
import { md } from "@/lib/md";
import { describe } from "@/lib/exam-answer";
import type { getResult } from "./exams";

// Use the same sanitized Markdown as the review. Never fetch embedded URLs.
function plain(markdown: string) {
  return decodeHTML(
    md(markdown)
      .replace(/<li>/g, "• ")
      .replace(/<br\s*\/?>|<\/(?:p|li|tr|h[1-6]|pre)>/g, "\n")
      .replace(/<\/t[hd]>/g, "  ")
      .replace(/<[^>]*>/g, ""),
  )
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function answerPdf(
  { exam, attempt, review }: Awaited<ReturnType<typeof getResult>>,
  name: string,
) {
  const doc = new PDFDocument({
    size: "A4",
    margins: { left: 44, right: 44, top: 84, bottom: 56 },
    autoFirstPage: false,
    info: {
      Title: `${exam.title} — Answer review`,
      Author: "Skilltimate Learn",
    },
  });
  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));
  const output = new Promise<Buffer>((resolve, reject) => {
    doc.once("end", () => resolve(Buffer.concat(chunks)));
    doc.once("error", reject);
  });
  const root = join(process.cwd(), "public/brand");
  doc.registerFont("body", join(root, "DM.ttf"));
  doc.registerFont("title", join(root, "Jakarta-Bold.ttf"));
  const ink = "#19182a",
    muted = "#504d65",
    mint = "#075b41",
    berry = "#8c2549";
  let page = 0,
    currentFont = "body",
    currentSize = 11,
    currentColor = ink;
  doc.on("pageAdded", () => {
    const { width, height } = doc.page;

    doc.save();
    doc.image(join(root, "logo.png"), 44, 30, { width: 105 });
    doc
      .font("body")
      .fontSize(10)
      .fillColor(muted)
      .text("Answer review", width - 118, 36, { lineBreak: false });
    doc
      .moveTo(44, 66)
      .lineTo(width - 44, 66)
      .strokeColor("#dedde9")
      .stroke();
    doc
      .fontSize(9)
      .text("Skilltimate Learn", 44, height - 37, { lineBreak: false })
      .text(`Page ${++page}`, width - 88, height - 37, { lineBreak: false });
    doc.restore();
    doc.font(currentFont).fontSize(currentSize).fillColor(currentColor);
    doc.x = 44;
    doc.y = 84;
  });
  doc.addPage();
  const width = doc.page.width - 88,
    bottom = doc.page.height - 56;
  function space(points: number) {
    if (doc.y + points > bottom) doc.addPage();
  }
  function line(value: string, size = 11, color = ink, heading = false) {
    currentFont = heading ? "title" : "body";
    currentSize = size;
    currentColor = color;
    doc
      .font(currentFont)
      .fontSize(size)
      .fillColor(color)
      .text(value, 44, doc.y, { width, lineGap: 2 });
  }
  line(exam.title, 21, ink, true);
  doc.y += 5;
  const when = new Date(
    attempt.submittedAt ?? attempt.startedAt,
  ).toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  });
  line(
    `${name}    /    ${exam.mode === "simulation" ? "Mock" : "Practice"}    /    ${when} IST`,
    10,
    muted,
  );
  doc.y += 14;
  space(85);
  const y = doc.y;
  doc.roundedRect(44, y, width, 66, 11).fill("#ede9ff");
  doc
    .font("title")
    .fontSize(16)
    .fillColor(ink)
    .text(
      `${attempt.scaledScore}/1000    ${attempt.passed ? "Passed" : "Below pass mark"}`,
      60,
      y + 9,
    );
  const skipped = review.filter((q) => !q.response).length,
    correct = attempt.rawScore ?? 0;
  doc
    .font("body")
    .fontSize(10)
    .fillColor(muted)
    .text(
      `${correct} correct     ${review.length - correct - skipped} incorrect     ${skipped} skipped      /      Pass mark: ${exam.passScaled}/1000`,
      60,
      y + 39,
    );
  doc.y = y + 86;
  for (const q of review) {
    const stem = plain(q.stemMd),
      answer = describe(q, q.answer) ?? "Not available",
      mine = describe(q, q.response) ?? "Not answered";
    const why = plain(q.explanationMd || "");
    const height = (value: string, size = 11) =>
      doc
        .font("body")
        .fontSize(size)
        .heightOfString(value, { width, lineGap: 2 });
    const total =
      height(stem, 13) + height(mine) + height(answer) + height(why) + 121;
    space(total < bottom - 84 ? total : 116);
    const state = q.isCorrect
      ? "Correct"
      : q.response
        ? "Incorrect"
        : "Skipped";
    line(
      `Question ${q.position + 1}    /    ${state}`,
      10,
      q.isCorrect ? mint : berry,
    );
    doc.y += 4;
    line(stem, 13, ink, true);
    for (const [label, value, color] of [
      ["Your answer", mine, muted],
      [
        q.type === "fill_blank" ? "Accepted answers" : "Correct answer",
        answer,
        mint,
      ],
      [
        "Explanation",
        why || "No explanation was provided for this question.",
        muted,
      ],
    ]) {
      space(44);
      doc.y += 7;
      line(label, 9, color);
      line(value, 11, ink);
    }
    doc.y += 14;
    if (doc.y < bottom - 30) {
      doc
        .moveTo(44, doc.y)
        .lineTo(44 + width, doc.y)
        .strokeColor("#dedde9")
        .stroke();
      doc.y += 14;
    }
  }
  doc.end();
  return output;
}
