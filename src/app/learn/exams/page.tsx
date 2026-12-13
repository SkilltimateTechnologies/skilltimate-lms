import { requireUser } from "@/lib/session";
import { listExamsForUser } from "@/services/exams";
import ExamCards from "@/components/ExamCards";
import Link from "next/link";
import "./exams.css";
export const metadata = { title: "Exams" };
export default async function ExamsPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string }>;
}) {
  const { user } = await requireUser();
  const { exams, attempts } = await listExamsForUser(user);
  const history = attempts.filter((a) => a.status !== "in_progress");
  const m = (await searchParams).mode;
  const mode = m === "practice" || m === "mock" ? m : "all";
  const list = exams.filter(
    (e) => mode === "all" || (mode === "mock") === (e.mode === "simulation"),
  );
  return (
    <div className="exam-shelf">
      <div className="shelf-title">
        <h1>Exams</h1>
        {history.length > 0 && <a href="#reports">Score reports</a>}
      </div>
      <nav className="exam-select" aria-label="Exam type">
        {[
          ["all", "All exams"],
          ["practice", "Practice"],
          ["mock", "Mock exams"],
        ].map(([id, label]) => (
          <Link
            href={id === "all" ? "/learn/exams" : "/learn/exams?mode=" + id}
            key={id}
            aria-current={mode === id ? "page" : undefined}
          >
            {label}
          </Link>
        ))}
      </nav>
      {list.length ? (
        <ExamCards data={{ exams: list, attempts }} />
      ) : (
        <p className="panel">
          No exams here yet. <Link href="/learn/courses">Go to courses</Link>
        </p>
      )}
      {history.length > 0 && (
        <section className="exam-group" id="reports">
          <h2>Score reports</h2>
          <div className="panel exam-rows">
            {history.map((a) => {
              const e = exams.find((row) => row.id === a.examId)!;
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
