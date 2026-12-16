import { examGate } from "@/lib/exam-gate";
import { redirect } from "next/navigation";
import { AuthError, getSession } from "@/lib/session";
import { getRunnerState } from "@/services/exams";
import { md } from "@/lib/md";
import ExamRunner from "@/components/ExamRunner";
import "./runner.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Exam in progress" };
export default async function ExamPage({
  params,
}: {
  params: Promise<{ attemptId: string }>;
}) {
  const { attemptId } = await params;
  const session = await getSession();
  if (!session)
    redirect(`/auth/sign-in?next=/exam/${encodeURIComponent(attemptId)}`);
  if ((await examGate(session)) === "download") redirect("/learn/exams");
  const state = await getRunnerState(session.user, attemptId).catch((error) => {
    if (error instanceof AuthError) return error;
    throw error;
  });
  if (state instanceof AuthError && state.status === 423) redirect("/learn/exams");
  if (state instanceof AuthError)
    return (
      <main className="paper-error panel">
        <img src="/brand/logo.png" width="164" height="38" alt="Skilltimate" />
        <h1>Can’t open this exam</h1>
        <p>{state.message}</p>
        <a className="btn" href="/learn/exams">
          Back to exams
        </a>
      </main>
    );
  if (state.attempt.status !== "in_progress")
    redirect(`/learn/results/${attemptId}`);
  return (
    <ExamRunner
      key={attemptId}
      {...state}
      questions={state.questions.map((q) => ({ ...q, stemHtml: md(q.stemMd) }))}
    />
  );
}