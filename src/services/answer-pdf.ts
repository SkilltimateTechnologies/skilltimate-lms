import PDFDocument from "pdfkit";
import { join } from "node:path";
import { decodeHTML } from "entities";
import { md } from "@/lib/md";
import { examDate } from "@/lib/exam-time";
import { questionLabels } from "@/lib/question-labels";
import { reviewNotes } from "@/lib/review-notes";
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
    margin: 0,
    autoFirstPage: false,
    info: {
      Title: `${exam.title} — Exam report`,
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
  const ink = "#151519",
    muted = "#51536a",
    lavender = "#e5dfff",
    purple = "#5034ad",
    sky = "#def3ff",
    blue = "#134f7b",
    white = "#ffffff",
    cloud = "#f6f6fa";
  const good = { bg: "#d6f9e5", fg: "#075b41", label: "Correct" },
    bad = { bg: "#ffe1ef", fg: "#8c2049", label: "Incorrect" },
    skip = { bg: "#fff7ba", fg: "#734500", label: "Skipped" };
  type Question = (typeof review)[number];
  const state = (q: Question) => (q.isCorrect ? good : q.response ? bad : skip);
  const left = 36,
    W = 523,
    right = left + W,
    top = 68,
    bottom = 790;
  let y = top,
    page = 0;
  const font = (size: number, bold = false) =>
    doc.font(bold ? "title" : "body").fontSize(size);
  function text(
    s: string,
    x: number,
    at: number,
    size = 11,
    color = ink,
    bold = false,
    align: "left" | "center" | "right" = "left",
  ) {
    font(size, bold);
    const shift =
      align === "left" ? 0 : doc.widthOfString(s) / (align === "right" ? 1 : 2);
    doc.fillColor(color).text(s, x - shift, at, { lineBreak: false });
  }
  function box(
    x: number,
    at: number,
    w: number,
    h: number,
    bg: string,
    r = 10,
  ) {
    doc.roundedRect(x, at, w, h, r).fill(bg);
  }
  function dot(x: number, at: number, r: number, color: string) {
    doc.circle(x, at, r).fill(color);
  }
  function line(x: number, at: number, w: number) {
    doc.rect(x, at, w, 0.75).fill("#e4e3ee");
  }
  function star(x: number, at: number, r: number, color: string) {
    doc
      .save()
      .translate(x, at)
      .scale(r)
      .path("M0,-1 Q.12,-.12 1,0 Q.12,.12 0,1 Q-.12,.12 -1,0 Q-.12,-.12 0,-1 Z")
      .fill(color)
      .restore();
  }
  // Wrap before drawing. Very long answers and code tokens must split without clipping.
  function wrap(value: string, w: number, size: number, bold = false) {
    font(size, bold);
    const rows: string[] = [];
    for (const para of value.split(/\r?\n/)) {
      let row = "";
      for (const token of para.match(/\S+\s*|\s+/gu) ?? []) {
        if (doc.widthOfString((row + token).trimEnd()) <= w) {
          row += token;
          continue;
        }
        if (row.trim()) rows.push(row.trimEnd());
        row = "";
        if (doc.widthOfString(token.trimEnd()) <= w) {
          row = token;
          continue;
        }
        for (const ch of token) {
          if (doc.widthOfString(row + ch) > w) {
            rows.push(row);
            row = "";
          }
          row += ch;
        }
      }
      rows.push(row.trimEnd());
    }
    return rows;
  }
  function sheet() {
    doc.addPage();
    page++;
    y = top;
    doc.image(join(root, "logo.png"), left, 24, { width: 104 });
    doc.rect(149, 26, 1, 16).fill("#d2d4e2");
    text("Learn", 159, 26, 11, ink, true);
    if (page === 1) {
      text("Score overview", right, 27, 10, muted, true, "right");
      doc.addNamedDestination("overview", "Fit");
    } else {
      text("Back to overview", right, 27, 10, purple, true, "right");
      doc.goTo(right - 94, 21, 94, 24, "overview");
    }
    line(left, 55, W);
    line(left, 805, W);
    text("learn.skilltimate.com", left, 814, 9, muted);
    text(`Page ${page}`, right, 814, 9, muted, true, "right");
  }
  function room(height: number) {
    if (y + height > bottom) sheet();
  }
  function lines(
    rows: string[],
    x: number,
    size: number,
    step: number,
    color = ink,
    bold = false,
  ) {
    for (const row of rows) {
      room(step);
      text(row, x, y, size, color, bold);
      y += step;
    }
  }
  sheet();
  const title = wrap(exam.title, 346, 26, true);
  const hero = Math.max(145, 79 + title.length * 34);
  const short = hero <= 310;
  box(left, y, W, short ? hero : 145, lavender, 18);
  const mid = y + (short ? hero : 145) / 2;
  doc.image(join(root, "report-ace.png"), right - 148, mid - 60, {
    width: 117,
  });
  star(right - 157, mid - 32, 10, "#7957ff");
  star(right - 31, mid + 35, 12, "#ff913b");
  star(right - 135, mid + 47, 6, "#151519");
  const heroY = y;
  y = mid - (short ? title.length : 1) * 17 - 13;
  text("YOUR EXAM REPORT", left + 22, y, 9, purple, true);
  y += 21;
  lines(short ? title : ["Your results"], left + 22, 26, 34, ink, true);
  y = heroY + (short ? hero : 145) + 15;
  if (!short) lines(wrap(exam.title, W, 18, true), left, 18, 25, ink, true);
  const date = examDate(attempt.submittedAt ?? attempt.startedAt) + " IST";
  const names = wrap(name, 335, 12, true);
  room(28);
  text(date, right, y + 2, 10, muted, false, "right");
  lines(names, left, 12, 17, ink, true);
  y += 17;
  const count = (kind: typeof good) =>
    review.filter((q) => state(q) === kind).length;
  const score = attempt.scaledScore ?? 0;
  room(188);
  box(left, y, W, 86, cloud, 14);
  text(String(score), left + 17, y + 11, 30, ink, true);
  const sw = font(30, true).widthOfString(String(score));
  text("/ 1000", left + 22 + sw, y + 26, 13, muted, true);
  text(`Pass mark: ${exam.passScaled}/1000`, left + 19, y + 55, 10, muted);
  text(
    attempt.passed ? "Passed" : "Below pass mark",
    right - 18,
    y + 18,
    15,
    attempt.passed ? good.fg : bad.fg,
    true,
    "right",
  );
  const bar = 262;
  box(right - 18 - bar, y + 51, bar, 10, "#dfdcea", 5);
  if (score > 0)
    box(
      right - 18 - bar,
      y + 51,
      Math.max(1, (bar * score) / 1000),
      10,
      "#7755ed",
      Math.min(5, (bar * score) / 2000),
    );
  doc
    .rect(right - 19 - bar + (bar * exam.passScaled) / 1000, y + 47, 2, 18)
    .fill(ink);
  y += 97;
  [good, bad, skip].forEach((kind, i) => {
    const x = left + (i * (W + 10)) / 3;
    box(x, y, (W - 20) / 3, 60, kind.bg, 12);
    text(String(count(kind)), x + 14, y + 12, 24, kind.fg, true);
    text(kind.label, x + (W - 20) / 3 - 13, y + 22, 11, kind.fg, true, "right");
  });
  y += 84;
  if (attempt.domainScores?.length) {
    room(83);
    text("Results by topic", left, y, 16, ink, true);
    y += 32;
    for (const topic of attempt.domainScores) {
      const labels = wrap(topic.title, 290, 11, true);
      room(Math.min(690, labels.length * 15 + 18));
      const ratio = topic.total ? topic.correct / topic.total : 0;
      box(right - 209, y + 5, 135, 7, cloud, 3.5);
      if (ratio)
        box(
          right - 209,
          y + 5,
          135 * ratio,
          7,
          ratio >= 0.8 ? "#29a979" : "#8962ef",
          Math.min(3.5, (135 * ratio) / 2),
        );
      text(
        `${topic.correct} / ${topic.total}`,
        right,
        y,
        11,
        muted,
        true,
        "right",
      );
      lines(labels, left, 11, 15, ink, true);
      y += 8;
      line(left, y, W);
      y += 10;
    }
    y += 9;
  }
  room(105);
  text("Jump to a question", left, y, 16, ink, true);
  y += 28;
  text(
    "Select a number to review your answer, the correct choice and the explanation.",
    left,
    y,
    10,
    muted,
  );
  y += 24;
  for (let i = 0; i < review.length; i += 10) {
    room(42);
    review.slice(i, i + 10).forEach((q, j) => {
      const x = left + j * 53,
        kind = state(q);
      box(x, y, 46, 33, kind.bg, 9);
      text(String(q.position + 1), x + 23, y + 8, 11, kind.fg, true, "center");
      doc.goTo(x, y, 46, 33, `q${q.position}`);
    });
    y += 41;
  }
  const missed = review.filter((q) => !q.isCorrect).map((q) => q.position + 1);
  if (y + 77 <= bottom) {
    y += 12;
    box(left, y, W, 61, sky, 12);
    star(left + 22, y + 30, 10, "#2282c1");
    text("Try this next", left + 43, y + 9, 11, blue, true);
    const tip = missed.length
      ? `Revisit question ${missed[0]}. Can you explain the answer in your own words?`
      : "Pick a question and teach the idea to a friend without looking at the answer.";
    text(tip, left + 43, y + 29, 10, blue);
  }

  type Block = {
    rows: string[];
    label: string;
    bg: string;
    fg: string;
    tag: string;
    letter: string;
    indent: number;
  };
  function reviewBlocks(q: Question) {
    const blocks: Block[] = [];
    const note = (label: string, value: string, bg: string, fg: string) => {
      if (!value) return;
      blocks.push({
        label,
        rows: wrap(value, W - 133, 11),
        bg,
        fg,
        indent: 116,
        letter: "",
        tag: "",
      });
    };
    type Option = { id: string; text: string };
    const items = (key: string) => (q.options[key] ?? []) as Option[];
    const choiceIds = (v: Record<string, unknown> | null) => {
      if (!v) return [];
      if (q.type === "true_false") return [String(v.value)];
      return Array.isArray(v.choices) ? v.choices : [v.choice];
    };
    const mine = choiceIds(q.response),
      key = choiceIds(q.answer);
    const options =
      q.type === "true_false"
        ? [
            { id: "true", text: "True" },
            { id: "false", text: "False" },
          ]
        : items("choices");
    if (options.length) {
      options.forEach((o, i) => {
        const chosen = mine.includes(o.id),
          correct = key.includes(o.id);
        const tag = chosen
          ? correct
            ? "Your choice  /  Correct"
            : "Your choice"
          : correct
            ? "Correct answer"
            : "";
        const { bg, fg } = correct
          ? good
          : chosen
            ? bad
            : { bg: cloud, fg: muted };
        const letter = i < 26 ? String.fromCharCode(65 + i) : String(i + 1);
        const tagWidth = tag ? font(9, true).widthOfString(tag) + 12 : 0;
        blocks.push({
          rows: wrap(o.text, W - 51 - tagWidth, 11),
          label: "",
          indent: 36,
          bg,
          fg,
          tag,
          letter,
        });
      });
    } else {
      if (q.type === "drag_order")
        note(
          "All steps",
          items("items")
            .map((x) => x.text)
            .join("  /  "),
          cloud,
          muted,
        );
      if (q.type === "drag_match") {
        note(
          "Items",
          items("left")
            .map((x) => x.text)
            .join("  /  "),
          cloud,
          muted,
        );
        note(
          "Options",
          items("right")
            .map((x) => x.text)
            .join("  /  "),
          cloud,
          muted,
        );
      }
      note(
        "Your answer",
        describe(q, q.response) ?? "Not answered",
        state(q).bg,
        state(q).fg,
      );
      note(
        q.type === "fill_blank" ? "Accepted answers" : "Correct answer",
        describe(q, q.answer) ?? "Not available",
        good.bg,
        good.fg,
      );
    }
    const notes = reviewNotes(q.explanationMd);
    const why = plain(notes.explanation);
    if (why) note("Explanation", why, sky, blue);
    if (notes.example)
      note("Simple example", plain(notes.example), skip.bg, skip.fg);
    if (!why && !notes.example)
      note(
        "Study tip",
        "Cover the correct answer and try the question again. Explain your reasoning in one sentence.",
        sky,
        blue,
      );
    return blocks;
  }
  const height = (b: Block, n = b.rows.length) => n * 15 + (b.letter ? 14 : 21);
  if (review.length) sheet();
  for (const q of review) {
    const kind = state(q),
      number = q.position + 1;
    const stem = wrap(plain(q.stemMd), W, 13, true),
      blocks = reviewBlocks(q);
    const total =
      38 + stem.length * 18 + blocks.reduce((s, b) => s + height(b) + 5, 0);
    if (y !== top && (y + total > bottom || y + 108 > bottom)) sheet();
    function heading(cont = false) {
      box(left, y, 86, 23, lavender, 11);
      text(`Question ${number}`, left + 43, y + 5, 9.5, purple, true, "center");
      text(
        cont ? "Continued" : (questionLabels[q.type] ?? "Answer review"),
        left + 96,
        y + 5,
        9.5,
        muted,
      );
      if (!cont) {
        const tag = kind === skip ? "Skipped  /  No answer" : kind.label;
        const tw = font(9.5, true).widthOfString(tag) + 24;
        box(right - tw, y, tw, 23, kind.bg, 11);
        text(tag, right - tw / 2, y + 5, 9.5, kind.fg, true, "center");
      }
      y += 30;
    }
    doc.addNamedDestination(
      `q${q.position}`,
      "XYZ",
      0,
      doc.page.height - y + 12,
      null,
    );
    heading();
    for (const row of stem) {
      if (y + 18 > bottom) {
        sheet();
        heading(true);
      }
      text(row, left, y, 13, ink, true);
      y += 18;
    }
    y += 8;
    for (const b of blocks) {
      const pad = b.letter ? 7 : 10.5;
      if (y + height(b) > bottom && height(b) <= bottom - top - 30) {
        sheet();
        heading(true);
      }
      for (let i = 0; i < b.rows.length;) {
        if (y + height(b, 1) > bottom) {
          sheet();
          heading(true);
        }
        const n = Math.min(
          b.rows.length - i,
          Math.floor((bottom - y - pad * 2) / 15),
        );
        const h = height(b, n);
        box(left, y, W, h, b.bg, 8);
        if (b.letter) {
          dot(left + 18, y + h / 2, 9, b.tag ? b.fg : white);
          text(
            b.letter,
            left + 18,
            y + h / 2 - 6,
            9,
            b.tag ? white : b.fg,
            true,
            "center",
          );
          if (b.tag)
            text(b.tag, right - 12, y + h / 2 - 6, 9, b.fg, true, "right");
        } else {
          text(b.label, left + 12, y + pad, 9.5, b.fg, true);
          doc.rect(left + 102, y + 8, 1, h - 16).fill(b.fg);
        }
        for (let k = 0; k < n; k++)
          text(b.rows[i + k], left + b.indent, y + pad + k * 15, 11);
        y += h + 5;
        i += n;
      }
    }
    y += 19;
  }
  doc.end();
  return output;
}
