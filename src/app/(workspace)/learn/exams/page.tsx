import { examGate } from "@/lib/exam-gate";
import ExamDownload from "@/components/ExamDownload";
import { requireUser } from "@/lib/session";
import { listExamsForUser } from "@/services/exams";
import { groupExams } from "@/lib/exam-groups";
import ExamCards from "@/components/ExamCards";
import Link from "next/link";
import "./exams.css";
export const metadata = { title: "Exams" };
export default async function ExamsPage() {
  const session = await requireUser();
  const mode = await examGate(session, "/learn/exams");
  if (mode === "download") return <ExamDownload />;
  const { user } = session;
  const { exams, attempts } = await listExamsForUser(user);
  const byId = new Map(exams.map((e) => [e.id, e]));
  const history = attempts.filter((a) => a.status !== "in_progress");
  const { active, available, finished } = groupExams(exams, attempts);
  return (
    <div className="exam-shelf">
      <div className="shelf-title">
        <h1>Exams</h1>
        {history.length > 0 && <a href="#reports">Score reports</a>}
      </div>
      {mode === "preview" && (
        <nav className="exam-select" aria-label="Exam list">
          <Link href="/learn/exams" aria-current="page">
            All exams
          </Link>
        </nav>
      )}
      {active.length > 0 && (
        <section className="exam-section">
          <h2>In progress</h2>
          <ExamCards data={{ exams: active, attempts }} />
        </section>
      )}
      {available.length > 0 && (
        <section className="exam-section">
          <h2>Available</h2>
          <ExamCards data={{ exams: available, attempts }} />
        </section>
      )}
      {finished.length > 0 && (
        <section className="exam-section" id="finished">
          <h2>Finished</h2>
          <ExamCards data={{ exams: finished, attempts }} />
        </section>
      )}
      {!exams.length && (
        <p className="panel">
          No exams assigned yet.{" "}
          {mode === "desktop" ? (
            "Check with your instructor."
          ) : (
            <Link href="/learn/courses">Go to courses</Link>
          )}
        </p>
      )}
      {history.length > 0 && (
        <section className="exam-group" id="reports">
          <h2>Score reports</h2>
          <div className="panel exam-rows">
            {history.map((a) => {
              const e = byId.get(a.examId)!;
              return (
                <article className="exam-row" key={a.id}>
                  <div>
                    <h3>{e.title}</h3>
                    <div className="exam-facts">
                      <span>
                        {new Date(a.submittedAt ?? a.startedAt).toLocaleString(
                          "en-GB",
                          {
                            dateStyle: "medium",
                            timeStyle: "short",
                          },
                        )}
                      </span>
                      {a.status === "auto_submitted" && (
                        <span>Time expired</span>
                      )}
                      <strong data-pass={!!a.passed}>
                        {a.scaledScore}/1000 ·{" "}
                        {a.passed ? "Passed" : "Below pass mark"}
                      </strong>
                    </div>
                  </div>
                  <Link className="btn ghost" href={`/learn/results/${a.id}`}>
                    View report
                  </Link>
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
