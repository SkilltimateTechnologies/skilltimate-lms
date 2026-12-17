import { canPreviewContent } from "@/lib/test-student";
import { examScheduleReady } from "@/services/exam-ready";
import ExamUnavailable from "@/components/ExamUnavailable";
import { examGate } from "@/lib/exam-gate";
import ExamDownload from "@/components/ExamDownload";
import { requireUser } from "@/lib/session";
import {
  listExamsForUser,
  hasScheduledExam,
  examLobby,
  activePaper,
} from "@/services/exams";
import ExamLobby from "@/components/ExamLobby";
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
  if (!(await examScheduleReady()))
    return <ExamUnavailable download={mode !== "desktop"} />;
  if (mode === "download" || (mode === "preview" && view !== "preview")) {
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
  if (mode === "desktop" && !canPreviewContent(session.user))
    return <ExamLobby initial={await examLobby(session.user)} />;
  if (mode === "web" && !canPreviewContent(session.user)) {
    // A student who closed the tab mid-exam comes straight back to the paper.
    const active = await activePaper(session.user);
    if (active) redirect(`/exam/${active}`);
    return (
      <div className="exam-shelf">
        <ExamLobby initial={await examLobby(session.user)} />
        <ExamDownload />
      </div>
    );
  }
  const data = await listExamsForUser(session.user);
  return (
    <div className="exam-shelf">
      <div className="shelf-title">
        <h1>Exam preview</h1>
      </div>
      {data.exams.length ? (
        <ExamCards data={data} />
      ) : (
        <p className="panel">No exams are scheduled.</p>
      )}
    </div>
  );
}