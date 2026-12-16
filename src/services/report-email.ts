import { isTestStudent } from "@/lib/test-student";
import { randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { AuthError } from "@/lib/session";
import { examDate, isPractice } from "@/lib/exam-time";
import { reportMailEnabled, reportJob } from "@/lib/report-delivery";
import { resultKey } from "@/lib/result-key";
import { listMyResults, visibleExam } from "./exams";
import { deliverEmail, mailReady } from "./zavu";

const {
  activityLog: log,
  examAttempts: a,
  exams: e,
  user: u,
  personalEmails: p,
} = schema;
const verified = and(
  eq(u.role, "student"),

  sql`coalesce(${u.banned},0) = 0`,
);

export async function requestPracticeReport(
  user: { id: string; role?: string | null },
  token: string,
  key: string,
) {
  if (user.role !== "student" || isTestStudent(user))
    throw new AuthError("Forbidden", 403);
  if (!reportMailEnabled() || !mailReady())
    throw new AuthError(
      "Email reports are unavailable. You can still download the PDF.",
      503,
    );
  const [student] = await db
    .select({ id: u.id })
    .from(u)
    .innerJoin(p, eq(p.userId, u.id))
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
 <img src="${site}/brand/logo.png" alt="Skilltimate" width="135" style="vertical-align:middle"> <b style="margin-left:9px;border-left:1px solid #ced4e0;padding-left:12px;font-size:15px">Learn</b>
 <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#e5dfff;border-radius:16px;margin-top:22px;table-layout:fixed"><tr>
 <td style="padding:22px 0 22px 6%;overflow-wrap:anywhere"><b style="color:#5034ad;font-size:11px;letter-spacing:.5px">YOUR EXAM REPORT</b><h1 style="font-size:26px;line-height:1.15;letter-spacing:-.8px;margin:7px 0 0">${escape(r.title)}</h1></td>
 <td width="32%" style="padding:12px 4% 12px 2%" align="center"><img src="${site}/brand/report-ace.png" alt="" width="118" style="max-width:100%;height:auto;display:block"></td></tr></table>
 <p style="margin:16px 0;color:#555364;font-size:14px">${kind} · ${time}</p>
 <table role="presentation" cellspacing="0" cellpadding="0" width="100%" style="background:${r.passed ? "#d6f9e5" : "#ffe1ef"};color:${r.passed ? "#075b41" : "#8c2049"};border-radius:14px"><tr><td style="padding:14px 4%;font-size:24px"><b>${score}</b></td><td align="right" style="padding:14px 4% 14px 0"><b>${outcome}</b></td></tr></table>
 ${topics.length ? `<h2 style="font-size:18px;margin:24px 0 6px">Results by topic</h2>${topics.map((t) => `<div style="padding:9px 0;border-bottom:1px solid #eceaf0">${escape(t)}</div>`).join("")}` : ""}
 <p>${note}</p><a href="${url}" style="background:#151519;color:white;text-decoration:none;display:inline-block;padding:12px 21px;border-radius:28px;font-weight:bold">Open my results</a>
 <p style="font-size:13px;color:#555364;margin:24px 0 0;border-top:1px solid #eceaf0;padding-top:14px"><b>This report is private.</b> If you didn’t take this exam, contact your course administrator.</p>
 </td></tr></table></body></html>`,
  };
}

// Recheck the recipient, assignment and release time at delivery. No keys or student answers are fetched.
async function sendReport(userId: string, attemptId: string) {
  const [row] = await db
    .select({
      email: p.email,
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
    .innerJoin(p, eq(p.userId, u.id))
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
