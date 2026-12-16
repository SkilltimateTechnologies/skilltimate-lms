import { verifiedPersonalEmail } from "@/services/setup-email";
import { isTestStudent } from "@/lib/test-student";
import { examScheduleReady } from "@/services/exam-ready";
import ExamUnavailable from "@/components/ExamUnavailable";
import { examDate } from "@/lib/exam-time";
import ScheduleRefresh from "@/components/ScheduleRefresh";
import Link from "next/link";
import { requireUser } from "@/lib/session";
import { examGate } from "@/lib/exam-gate";
import { resultKey } from "@/lib/result-key";
import { listMyResults } from "@/services/exams";
import { reportMailEnabled } from "@/lib/report-delivery";
import { mailReady } from "@/services/zavu";
import ResultDownload from "@/components/ResultDownload";
import "../exams/exams.css";
export const metadata = { title: "Results" };
export default async function Results() {
  const session = await requireUser();
  const mode = await examGate(session);
  if (!(await examScheduleReady())) return <ExamUnavailable title="Results" />;
  const rows = await listMyResults(session.user);
  const emailReports =
    mode !== "desktop" &&
    session.user.role === "student" &&
    !isTestStudent(session.user) &&
    reportMailEnabled() &&
    mailReady() &&
    !!(await verifiedPersonalEmail(session.user.id));
  const now = Date.now();
  const releases = rows.map((r) => r.endsAt ?? 0).filter((t) => t > now);
  return (
    <div className="exam-shelf">
      {!!releases.length && (
        <ScheduleRefresh inMs={Math.min(...releases) - now} />
      )}
      <div className="shelf-title">
        <h1>Results</h1>
      </div>
      {!rows.length ? (
        <div className="panel result-empty">
          <h2>No results yet</h2>
          <p>Your scores will appear here after you submit an exam.</p>
        </div>
      ) : (
        <>
          <p className="pdf-note">
            {mode === "desktop"
              ? "Leave secure mode and open Results in Learn to download your answer PDFs."
              : "Each PDF includes your answers, the correct answers and explanations."}
            {emailReports &&
              " Fixed-time score reports are sent to your verified personal email after the exam ends. For practice, choose Email my report on the attempt you want."}
          </p>
          <section
            aria-label="My exam results"
            className="panel exam-rows result-history"
          >
            {rows.map((row) => {
              const key = resultKey(session.session.token, row.id);
              return (
                <article className="exam-row" key={key}>
                  <div>
                    <h2>{row.title}</h2>
                    <div className="exam-facts">
                      <span>{row.practice ? "Practice" : "Fixed time"}</span>
                      {row.submittedAt != null && (
                        <time
                          dateTime={new Date(row.submittedAt).toISOString()}
                        >
                          {new Date(row.submittedAt).toLocaleString("en-GB", {
                            dateStyle: "medium",
                            timeStyle: "short",
                            timeZone: "Asia/Kolkata",
                          })}{" "}
                          IST
                        </time>
                      )}
                      {row.status === "auto_submitted" && (
                        <span>Time expired</span>
                      )}
                    </div>
                  </div>
                  {row.scaledScore === null ? (
                    <div className="result-score">
                      <strong>Submitted</strong>
                      <span>Results at {examDate(row.endsAt ?? now)} IST</span>
                    </div>
                  ) : (
                    <div className="result-score">
                      <strong>{row.scaledScore}/1000</strong>
                      <span data-pass={!!row.passed}>
                        {row.passed ? "Passed" : "Below pass mark"}
                      </span>
                    </div>
                  )}

                  {mode === "desktop" ? (
                    <Link
                      className="btn ghost"
                      href={`/learn/results/${row.id}`}
                    >
                      View report
                    </Link>
                  ) : row.endsAt && row.endsAt > now ? (
                    <span className="mut">
                      Score and PDF available {examDate(row.endsAt)} IST
                    </span>
                  ) : (
                    <ResultDownload
                      reportKey={key}
                      allowEmail={emailReports && row.practice}
                    />
                  )}
                </article>
              );
            })}
          </section>
        </>
      )}
    </div>
  );
}
