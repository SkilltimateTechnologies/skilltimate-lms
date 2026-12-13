import { requireUser } from "@/lib/session";
import { listExamsForUser } from "@/services/exams";
import { BookOpenCheck, Timer } from "lucide-react";
import Link from "next/link";
import StartExam from "@/components/StartExam";
import "./exams.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Exams" };

export default async function ExamsPage() {
  const session = await requireUser();
  const { exams, attempts } = await listExamsForUser(session.user);
  const history = attempts.filter((a) => a.status !== "in_progress");
  return (
    <div className="exam-page">
      <div className="main-head">
        <h1>Exams</h1>
        {history.length > 0 && <a href="#reports">View score reports</a>}
      </div>
      {!exams.length && (
        <section className="panel">
          <h2>No exams available yet</h2>
          <p className="mut">Check your course access or ask your instructor when exams will be published.</p>
          <Link className="btn ghost" href="/learn">
            My courses
          </Link>
        </section>
      )}
      {([false, true] as const).map((timed) => {
        const list = exams.filter((e) => (e.mode === "simulation") === timed);
        if (!list.length) return null;
        return (
          <section className="exam-group" key={String(timed)}>
            <h2>
              {timed ? (
                <>
                  <Timer />
                  Timed mocks
                </>
              ) : (
                <>
                  <BookOpenCheck />
                  Practice
                </>
              )}
            </h2>
            <p className="mut">
              {timed
                ? "The timer starts when you open the mock and keeps running if you leave. You’ll see feedback after submission."
                : "Check each answer as you go. You have 24 hours to finish a practice set and can try again as often as you like."}
            </p>
            <div className="panel exam-rows">
              {list.map((e) => {
                const mine = attempts.filter((a) => a.examId === e.id);
                const open = mine.find((a) => a.status === "in_progress");
                const scores = mine.flatMap((a) => (a.scaledScore === null ? [] : [a.scaledScore]));
                const count = open?.questionSet.length ?? e.blueprint.reduce((sum, s) => sum + s.count, 0);
                return (
                  <article className="exam-row" key={e.id} id={e.id}>
                    <div>
                      <h3>{e.title}</h3>
                      <div className="exam-facts">
                        <span>{e.certCode}</span>
                        <span>
                          {count} question{count === 1 ? "" : "s"}
                        </span>
                        {timed && <span>{e.durationMinutes} min</span>}
                        <span>Pass at {e.passScaled}/1000</span>
                        {scores.length > 0 && <span>Best: {Math.max(...scores)}/1000</span>}
                      </div>
                      {open && (
                        <strong className="exam-resume">
                          In progress · {Math.max(1, Math.ceil((open.deadlineAt - Date.now()) / 60000))} min
                          left
                        </strong>
                      )}
                    </div>
                    {open ? (
                      <a className="btn" href={`/exam/${open.id}`}>
                        Resume attempt
                      </a>
                    ) : (
                      <StartExam examId={e.id} resume={false} timed={timed} />
                    )}
                  </article>
                );
              })}
            </div>
          </section>
        );
      })}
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
                        {new Date(a.submittedAt ?? a.startedAt).toLocaleString("en-GB", {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </span>
                      {a.status === "auto_submitted" && <span>Time expired</span>}
                      <strong data-pass={!!a.passed}>
                        {a.scaledScore}/1000 · {a.passed ? "Passed" : "Below pass mark"}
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
