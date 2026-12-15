import { randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { AuthError } from "@/lib/session";
import { examDate, isPractice } from "@/lib/exam-time";
import { reportMailEnabled, reportJob } from "@/lib/report-delivery";
import { resultKey } from "@/lib/result-key";
import { listMyResults, visibleExam } from "./exams";
import { deliverEmail, mailReady } from "./zavu";

const { activityLog: log, examAttempts: a, exams: e, user: u } = schema;
const verified = and(
  eq(u.role, "student"),
  eq(u.emailVerified, true),
  sql`coalesce(${u.banned},0) = 0`,
);

export async function requestPracticeReport(
  user: { id: string; role?: string | null },
  token: string,
  key: string,
) {
  if (user.role !== "student") throw new AuthError("Forbidden", 403);
  if (!reportMailEnabled() || !mailReady())
    throw new AuthError(
      "Email reports are unavailable. You can still download the PDF.",
      503,
    );
  const [student] = await db
    .select({ id: u.id })
    .from(u)
    .where(and(eq(u.id, user.id), verified));
  if (!student)
    throw new AuthError("A verified student email is required.", 403);
  const match = (await listMyResults(user)).find(
    (r) => r.practice && resultKey(token, r.id) === key,
  );
  if (!match) throw new AuthError("Report not found. Refresh Results.", 404);
  const job = reportJob(user.id, match.id, Date.now());
  await db.insert(log).values(job).onConflictDoNothing();
  const [record] = await db
    .select({ action: log.action })
    .from(log)
    .where(eq(log.id, job.id));
  if (record?.action === "report_accepted") return { status: "accepted" };
  if (record?.action !== "report_pending")
    throw new AuthError("Email unavailable. Download the PDF instead.", 503);
  return { status: "queued" };
}

type Summary = {
  title: string;
  submittedAt: number;
  score: number;
  passed: boolean;
  practice: boolean;
  topics: { title: string; total: number; correct: number }[];
};
const escape = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
export function reportEmail(r: Summary) {
  const site = "https://learn.skilltimate.com",
    url = `${site}/learn/results`;
  const kind = r.practice ? "Practice" : "Fixed-time exam";
  const outcome = r.passed ? "Passed" : "Below pass mark";
  const time = examDate(r.submittedAt) + " IST";
  const topics = r.topics.map(
    (t) => `${t.title}: ${t.correct}/${t.total} correct`,
  );
  const note =
    "Sign in to Learn and open Results to download the PDF with your answers, the correct answers and explanations.";
  const score = `${r.score}/1000`;
  return {
    subject: "Your Skilltimate exam report",
    text: [
      r.title,
      `${kind} · ${time}`,
      `${score} · ${outcome}`,
      "",
      ...topics,
      "",
      note,
      url,
    ].join("\n"),
    htmlBody: `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#f7f7fa;color:#191820;font:16px/1.5 Arial,sans-serif">
 <table role="presentation" align="center" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:white"><tr><td style="padding:6%;overflow-wrap:anywhere">
 <img src="${site}/brand/logo.png" alt="Skilltimate" width="135" style="vertical-align:middle"> &nbsp; | &nbsp; <b>Learn</b>
 <p style="margin:26px 0 4px;color:#555364;font-size:14px">${kind} · ${time}</p>
 <h1 style="margin:0 0 18px;font-size:24px;line-height:1.25">${escape(r.title)}</h1>
 <div style="background:${r.passed ? "#d6f9e5" : "#eae3ff"};border-radius:16px;padding:18px"><strong style="font-size:30px">${score}</strong><br>${outcome}</div>
 ${topics.length ? `<h2 style="font-size:18px;margin:24px 0 8px">Results by topic</h2>${topics.map((t) => `<div style="padding:9px 0;border-bottom:1px solid #eceaf0">${escape(t)}</div>`).join("")}` : ""}
 <p>${note}</p><a href="${url}" style="background:#191820;color:white;text-decoration:none;display:inline-block;padding:13px 20px;border-radius:12px;font-weight:bold">Open my results</a>
 <p style="font-size:13px;color:#555364;margin:22px 0 0">This report is private. If you didn’t take this exam, contact your course administrator.</p>
 </td></tr></table></body></html>`,
  };
}

// Recheck the recipient, assignment and release time at delivery. No keys or student answers are fetched.
async function sendReport(userId: string, attemptId: string) {
  const [row] = await db
    .select({
      email: u.email,
      title: e.title,
      mode: e.mode,
      startsAt: e.startsAt,
      endsAt: e.endsAt,
      submittedAt: a.submittedAt,
      score: a.scaledScore,
      passed: a.passed,
      topics: a.domainScores,
    })
    .from(a)
    .innerJoin(u, eq(u.id, a.userId))
    .innerJoin(e, eq(e.id, a.examId))
    .where(
      and(
        eq(a.id, attemptId),
        eq(a.userId, userId),
        verified,
        visibleExam({ id: userId }),
        inArray(a.status, ["submitted", "auto_submitted"]),
        sql`coalesce(json_extract(${a.questionSet}, '$[0].adminPreview'),0)=0`,
      ),
    );
  if (
    !row ||
    row.submittedAt === null ||
    row.score === null ||
    row.passed === null ||
    (!isPractice(row) && (!row.endsAt || row.endsAt > Date.now()))
  )
    return "report_skipped";
  await deliverEmail(
    row.email,
    reportEmail({
      title: row.title,
      submittedAt: row.submittedAt,
      score: row.score,
      passed: row.passed,
      topics: row.topics ?? [],
      practice: isPractice(row),
    }),
  );
  return "report_accepted";
}

// Claim before I/O. Concurrent workers cannot send the same job; expired leases recover after a restart.
export async function dispatchReports() {
  if (!reportMailEnabled() || !mailReady()) return 0;
  const now = Date.now();
  const jobs = await db
    .select({
      id: log.id,
      userId: log.userId,
      attemptId: log.entityId,
      detail: log.detail,
    })
    .from(log)
    .where(
      and(
        eq(log.action, "report_pending"),
        eq(log.entity, "exam_report"),
        sql`CASE WHEN json_valid(${log.detail}) THEN json_extract(${log.detail}, '$.due') END <= ${now}`,
      ),
    )
    .orderBy(log.createdAt)
    .limit(8);
  await Promise.all(
    jobs.map(async (job) => {
      if (!job.detail || !job.attemptId) return;
      const tries = Number(JSON.parse(job.detail).tries) + 1;
      const lease = JSON.stringify({
        due: now + 120000,
        tries,
        claim: randomUUID(),
      });
      const claimed = await db
        .update(log)
        .set({ detail: lease })
        .where(
          and(
            eq(log.id, job.id),
            eq(log.action, "report_pending"),
            eq(log.detail, job.detail),
          ),
        )
        .returning({ id: log.id });
      if (!claimed.length) return;
      let action: string;
      try {
        action = await sendReport(job.userId, job.attemptId);
      } catch {
        action = tries >= 5 ? "report_failed" : "report_pending";
        console.error(
          action === "report_failed"
            ? "Exam report delivery failed after retries."
            : "Exam report delivery deferred.",
        );
      }
      await db
        .update(log)
        .set({
          action,
          detail: JSON.stringify({
            tries,
            due: Date.now() + 60000 * 2 ** (tries - 1),
          }),
        })
        .where(and(eq(log.id, job.id), eq(log.detail, lease)));
    }),
  );
  return jobs.length;
}
