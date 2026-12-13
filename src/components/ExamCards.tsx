import { mockMinutes, MIN_EXAM_MINUTES } from "@/lib/exam-time";
import Link from "next/link";
import { Timer, PenLine, ClipboardList } from "lucide-react";
import StartExam from "./StartExam";
import type { listExamsForUser } from "@/services/exams";
type Data = Awaited<ReturnType<typeof listExamsForUser>>;
export default function ExamCards({
  data,
  preview = false,
}: {
  data: Data;
  preview?: boolean;
}) {
  const { exams, attempts } = data;
  const samples = Array.from(
    new Set([
      exams.find((e) => e.mode === "practice"),
      exams.find((e) => e.mode === "simulation"),
      ...exams,
    ]),
  )
    .filter((e) => !!e)
    .slice(0, 2);
  return (
    <div className="try-grid">
      {(preview ? samples : exams).map((e) => {
        const timed = e.mode === "simulation";
        const mine = attempts.filter((a) => a.examId === e.id);
        const open = mine.find((a) => a.status === "in_progress");
        const latest = mine.find((a) => a.status !== "in_progress");
        const scores = mine.flatMap((a) =>
          a.scaledScore === null ? [] : [a.scaledScore],
        );
        const count =
          open?.questionSet.length ??
          e.blueprint.reduce((sum, s) => sum + s.count, 0);
        return (
          <article
            key={e.id}
            className="try-card"
            data-finished={!!latest && !open}
          >
            <div
              className={`try-face ${latest && !open ? (timed ? "tone-0" : "tone-3") : timed ? "tone-2" : "tone-1"}`}
            >
              <span className="kind">
                {timed ? <Timer size={16} /> : <PenLine size={16} />}
                {timed ? "Mock exam" : "Practice"}
              </span>
              <h3>{e.title}</h3>
              <div className="tile-facts">
                <span>
                  <ClipboardList />
                  {count} {count === 1 ? "question" : "questions"}
                </span>
                <span>
                  {timed ? mockMinutes(e.durationMinutes) + " min" : "24 hours"}
                </span>
              </div>
              <p>
                {open
                  ? "In progress · " +
                    Math.max(
                      1,
                      Math.ceil((open.deadlineAt - Date.now()) / 60000),
                    ) +
                    " min left"
                  : latest
                    ? `Last score: ${latest.scaledScore}/1000 · ${mine.length} ${mine.length === 1 ? "attempt" : "attempts"}`
                    : timed &&
                        mockMinutes(e.durationMinutes) === MIN_EXAM_MINUTES
                      ? `Auto-submits after ${MIN_EXAM_MINUTES} minutes.`
                      : `Submit after ${MIN_EXAM_MINUTES} minutes.${timed ? "" : " Check answers as you go."}`}
              </p>
              <img
                className="pal"
                src={timed ? "/friends/tempo.webp" : "/friends/folio.webp"}
                alt=""
              />
            </div>
            <footer>
              <span>
                {scores.length
                  ? "Best: " + Math.max(...scores) + "/1000"
                  : "Pass: " + e.passScaled + "/1000"}
                <small>{e.certCode}</small>
              </span>
              {open ? (
                <a className="btn" href={"/exam/" + open.id}>
                  Resume attempt
                </a>
              ) : (
                <>
                  {latest && (
                    <Link
                      className="exam-latest"
                      href={`/learn/results/${latest.id}`}
                    >
                      View report
                    </Link>
                  )}
                  <StartExam
                    examId={e.id}
                    resume={false}
                    timed={timed}
                    label={latest ? "Retake" : undefined}
                  />
                </>
              )}
            </footer>
          </article>
        );
      })}
    </div>
  );
}
