import { examGate } from "@/lib/exam-gate";
import ExamDownload from "@/components/ExamDownload";
import { requireUser } from "@/lib/session";
import { listExamsForUser, listMyResults } from "@/services/exams";
import { groupExams } from "@/lib/exam-groups";
import ExamCards from "@/components/ExamCards";
import Link from "next/link";
import "./exams.css";
export const metadata = { title: "Exams" };
export default async function ExamsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const session = await requireUser();
  const mode = await examGate(session);
  const { view } = await searchParams;
  if (mode !== "desktop" && !(mode === "preview" && view === "preview")) {
    const results = view === "results";
    return (
      <div className="exam-shelf">
        <div className="shelf-title">
          <h1>Exams</h1>
        </div>
        <nav className="exam-select" aria-label="Exams">
          <Link
            href="/learn/exams"
            aria-current={!results ? "page" : undefined}
          >
            Exam client
          </Link>
          <Link
            href="/learn/exams?view=results"
            aria-current={results ? "page" : undefined}
          >
            Results
          </Link>
        </nav>
        {results ? (
          <ExamResults rows={await listMyResults(session.user)} />
        ) : (
          <ExamDownload />
        )}
      </div>
    );
  }
  const { user } = session;
  const { exams, attempts } = await listExamsForUser(user);
  const byId = new Map(exams.map((e) => [e.id, e]));
  const history = attempts.filter((a) => a.status !== "in_progress");
  const { active, available, finished } = groupExams(exams, attempts);
  return (
    <div className="exam-shelf">
      <div className="shelf-title">
        <h1>{mode === "preview" ? "Exam preview" : "Exams"}</h1>
        {history.length > 0 && <a href="#reports">Score reports</a>}
      </div>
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

function ExamResults({
  rows,
}: {
  rows: Awaited<ReturnType<typeof listMyResults>>;
}) {
  if (!rows.length)
    return (
      <div className="panel result-empty">
        <h2>No results yet</h2>
        <p>Your scores will appear here after you submit an exam.</p>
      </div>
    );
  return (
    <section
      aria-label="My exam results"
      className="panel exam-rows result-history"
    >
      {rows.map((row, index) => (
        <article className="exam-row" key={index}>
          <div>
            <h2>{row.title}</h2>
            <div className="exam-facts">
              <span>{row.mode === "simulation" ? "Mock" : "Practice"}</span>
              {row.submittedAt != null && (
                <time dateTime={new Date(row.submittedAt).toISOString()}>
                  {new Date(row.submittedAt).toLocaleString("en-GB", {
                    dateStyle: "medium",
                    timeStyle: "short",
                    timeZone: "Asia/Kolkata",
                  })}{" "}
                  IST
                </time>
              )}
              {row.status === "auto_submitted" && <span>Time expired</span>}
            </div>
          </div>
          <div className="result-score">
            <strong>{row.scaledScore}/1000</strong>
            <span data-pass={!!row.passed}>
              {row.passed ? "Passed" : "Below pass mark"}
            </span>
          </div>
        </article>
      ))}
    </section>
  );
}
