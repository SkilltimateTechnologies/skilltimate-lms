import { examDate, isPractice } from "@/lib/exam-time";
import { examGate } from "@/lib/exam-gate";
import ReportBrand from "@/components/ReportBrand";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckCircle2, ChevronLeft, Flag } from "lucide-react";
import { AuthError, requireUser } from "@/lib/session";
import { getResult, hasScheduledExam } from "@/services/exams";
import { describe } from "@/lib/exam-answer";
import { md } from "@/lib/md";
import PassBurst from "@/components/PassBurst";
import ExitAssessment from "@/components/ExitAssessment";
import StartExam from "@/components/StartExam";
import "../../exams/exams.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Score report" };

export default async function ResultPage({
  params,
  searchParams,
}: {
  params: Promise<{ attemptId: string }>;
  searchParams: Promise<{ show?: string }>;
}) {
  const { attemptId } = await params;
  const { show } = await searchParams;
  const session = await requireUser();
  const mode = await examGate(session);
  if (mode === "download") redirect("/learn/exams");
  const examList =
    mode === "preview" ? "/learn/exams?view=preview" : "/learn/exams";
  const data = await getResult(session.user, attemptId).catch((error) => {
    if (error instanceof AuthError && error.status === 409)
      redirect(`/exam/${attemptId}`);
    if (error instanceof AuthError) return null;
    throw error;
  });
  if (!data)
    return (
      <div className="panel">
        <h1>Report unavailable</h1>
        <p>
          Check that you’re signed in with the account you used for this exam.
        </p>
        <Link className="btn" href={examList}>
          Back to exams
        </Link>
      </div>
    );
  const { attempt, exam, review, trend, resumeId } = data;
  const { reviewAt } = data;
  const retryPractice =
    mode !== "preview" &&
    isPractice(exam) &&
    !(await hasScheduledExam(session.user));
  const correct = attempt.rawScore ?? 0;
  const skipped = review.filter((q) => !q.response).length;
  const topics = [...(attempt.domainScores ?? [])].sort(
    (a, b) => a.correct / a.total - b.correct / b.total,
  );
  const filter = show === "missed" || show === "flagged" ? show : "all";
  const questions = review.filter(
    (q) =>
      filter === "all" || (filter === "missed" ? !q.isCorrect : q.isFlagged),
  );
  const when = (ms: number) => examDate(ms) + " IST";
  return (
    <div className="exam-page">
      <Link className="exam-back" href={examList}>
        <ChevronLeft size={16} />
        All exams
      </Link>
      <ReportBrand
        caption={`${reviewAt ? "Exam" : "Score report"} · ${session.user.name} · ${exam.certCode}`}
      />
      <div className="main-head">
        <h1>{exam.title}</h1>
      </div>
      <section className="panel exam-outcome">
        <div>
          {reviewAt ? (
            <>
              <h2>
                <CheckCircle2 />
                Exam submitted
              </h2>
              <p>
                Your answers are saved. You can check your results at{" "}
                <strong>{examDate(reviewAt)} IST</strong>, or any time after
                that under <strong>Results</strong> in your Skilltimate Learn
                account.
              </p>
            </>
          ) : (
            <>
              <h2 data-pass={!!attempt.passed}>
                {attempt.passed ? (
                  <>
                    <CheckCircle2 />
                    Passed
                  </>
                ) : (
                  "Below pass mark"
                )}{" "}
                · {attempt.scaledScore}/1000
              </h2>
              <p>
                {correct} correct, {review.length - correct - skipped}{" "}
                incorrect, {skipped} skipped. Pass mark: {exam.passScaled}/1000.
              </p>
            </>
          )}
          <div className="exam-facts">
            <span>
              {attempt.status === "auto_submitted"
                ? "Time expired. Saved answers submitted"
                : "Submitted"}{" "}
              {when(attempt.submittedAt ?? attempt.startedAt)}
            </span>
          </div>
        </div>
        {mode === "desktop" ? (
          <div className="practice-actions">
            {retryPractice && (
              <StartExam
                examId={exam.id}
                resume={false}
                label="Retake practice"
              />
            )}
            <ExitAssessment completed />
          </div>
        ) : resumeId ? (
          <Link className="btn" href={`/exam/${resumeId}`}>
            Resume attempt
          </Link>
        ) : mode === "web" && !retryPractice ? (
          <Link className="btn" href="/learn/exams">
            Back to exams
          </Link>
        ) : (
          <StartExam examId={exam.id} resume={false} label="Retake" />
        )}
      </section>
      {!reviewAt && mode === "desktop" && (
        <p className="pdf-note">
          Your score is saved. To download your answers and explanations,
          choose <strong>Results → Download PDF</strong> in Learn.
        </p>
      )}
      {!show && <PassBurst fromExam />}
      {topics.length > 0 && (
        <section className="exam-group panel">
          <h2>Results by topic</h2>
          {topics[0].correct < topics[0].total && (
            <p className="mut">
              Start your review with <b>{topics[0].title}</b>. You missed{" "}
              {topics[0].total - topics[0].correct} of {topics[0].total}{" "}
              questions there.
            </p>
          )}
          {topics.map((d, i) => (
            <div className="exam-topic" key={i}>
              <span>{d.title}</span>
              <progress max={d.total} value={d.correct} aria-label={d.title} />
              <b>
                {d.correct}/{d.total}
              </b>
            </div>
          ))}
        </section>
      )}
      {trend.length > 1 && (
        <details className="exam-group panel">
          <summary>Compare attempts ({trend.length})</summary>
          {trend
            .slice()
            .reverse()
            .map((t) => (
              <Link
                key={t.id}
                className="exam-topic"
                aria-current={t.id === attemptId ? "page" : undefined}
                href={`/learn/results/${t.id}`}
              >
                <span>
                  {when(t.at)}
                  {t.id === attemptId && " (this report)"}
                </span>
                <progress max={1000} value={t.scaled} aria-label="Score" />
                <b>{t.scaled}</b>
              </Link>
            ))}
        </details>
      )}
      {!reviewAt && (
        <section className="exam-group" id="review">
          <h2>Answer review</h2>
          <nav aria-label="Review filters" className="exam-filters">
            {(
              [
                ["all", "All", review.length],
                ["missed", "Missed", review.length - correct],
                [
                  "flagged",
                  "Review later",
                  review.filter((q) => q.isFlagged).length,
                ],
              ] as const
            ).map(([key, label, n]) => (
              <Link
                key={key}
                className={`btn small ${filter === key ? "" : "ghost"}`}
                href={`?show=${key}#review`}
                data-filter={key}
                aria-current={filter === key ? "page" : undefined}
              >
                {label} ({n})
              </Link>
            ))}
          </nav>
          {!questions.length && (
            <p className="mut">
              {filter === "flagged"
                ? "You didn’t mark any questions for review."
                : "You got every question right."}
            </p>
          )}
          <div className="panel exam-rows">
            {questions.map((q) => (
              <article
                className="exam-answer"
                data-result={
                  q.isCorrect
                    ? "correct"
                    : !q.response
                      ? "skipped"
                      : "incorrect"
                }
                key={q.position}
              >
                <div className="exam-facts">
                  <strong>Question {q.position + 1}</strong>
                  <b data-pass={q.isCorrect}>
                    {q.isCorrect
                      ? "Correct"
                      : !q.response
                        ? "Skipped"
                        : "Incorrect"}
                  </b>
                  {q.isFlagged && <Flag aria-label="Review later" size={16} />}
                </div>
                <div
                  className="exam-prose"
                  dangerouslySetInnerHTML={{ __html: md(q.stemMd) }}
                />
                <dl>
                  <dt>Your answer</dt>
                  <dd>{describe(q, q.response)}</dd>
                  {(!q.isCorrect || q.type === "fill_blank") && (
                    <>
                      <dt>
                        {q.type === "fill_blank"
                          ? "Accepted answers"
                          : "Correct answer"}
                      </dt>
                      <dd>{describe(q, q.answer)}</dd>
                    </>
                  )}
                </dl>
                {q.explanationMd && (
                  <div className="exam-explain">
                    <strong>Explanation</strong>
                    <div
                      dangerouslySetInnerHTML={{ __html: md(q.explanationMd) }}
                    />
                  </div>
                )}
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
