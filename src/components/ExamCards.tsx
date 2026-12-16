import { isPractice, examMinutes, scheduleLabel } from "@/lib/exam-time";
import Link from "next/link";
import { Timer, ClipboardList } from "lucide-react";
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
  const byExam = Map.groupBy(attempts, (a) => a.examId);
  const samples = exams.slice(0, 2);
  return (
    <div className="try-grid">
      {(preview ? samples : exams).map((e) => {
        const mine = byExam.get(e.id) ?? [];
        const open = mine.find((a) => a.status === "in_progress");
        const minutes = open
          ? Math.ceil((open.deadlineAt - open.startedAt) / 60_000)
          : examMinutes(e.durationMinutes);
        const latest = mine.find((a) => a.status !== "in_progress");
        const scores = mine.flatMap((a) =>
          a.scaledScore === null ? [] : [a.scaledScore],
        );
        const count = open?.questionCount ?? e.questionCount;
        return (
          <article
            key={e.id}
            className="try-card"
            data-finished={!!latest && !open}
          >
            <div
              className={`try-face ${latest && !open ? "tone-0" : "tone-2"}`}
            >
              <span className="kind">
                <Timer size={16} /> {isPractice(e) ? "Practice" : "Fixed time"}
                {e.status === "draft" && " · Draft preview"}
              </span>
              <h3>{e.title}</h3>
              <div className="tile-facts">
                <span>
                  <ClipboardList />
                  {count} {count === 1 ? "question" : "questions"}
                </span>
                <span>{minutes} min</span>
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
                    ? latest.scaledScore === null
                      ? "Submitted · results after the exam ends"
                      : `Last score: ${latest.scaledScore}/1000 · ${mine.length} ${mine.length === 1 ? "attempt" : "attempts"}`
                    : isPractice(e)
                      ? "Unlimited attempts"
                      : scheduleLabel(e.startsAt, e.endsAt)}
              </p>
              <img className="pal" src="/friends/tempo.webp" alt="" />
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
                    label={latest ? "Retake" : "Start exam"}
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
