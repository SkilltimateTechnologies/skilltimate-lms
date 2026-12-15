import { examGate } from "@/lib/exam-gate";
import ExamDownload from "@/components/ExamDownload";
import { requireUser } from "@/lib/session";
import { listExamsForUser, hasScheduledExam } from "@/services/exams";
import { groupExams } from "@/lib/exam-groups";
import ExamCards from "@/components/ExamCards";
import { redirect } from "next/navigation";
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
  if (view === "results") redirect("/learn/results");
  if (mode !== "desktop" && !(mode === "preview" && view === "preview")) {
    const scheduled = await hasScheduledExam(session.user);
    return (
      <div className="exam-shelf">
        <div className="shelf-title">
          <h1>Exams</h1>
        </div>
        {!scheduled && <p className="exam-none">No exams are scheduled.</p>}
        <ExamDownload />
      </div>
    );
  }
  const { user } = session;
  const { exams, attempts } = await listExamsForUser(user);
  const { active, available, finished } = groupExams(exams, attempts);
  return (
    <div className="exam-shelf">
      <div className="shelf-title">
        <h1>{mode === "preview" ? "Exam preview" : "Exams"}</h1>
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
      {!exams.length && <p className="panel">No exams are scheduled.</p>}
    </div>
  );
}
