import { examMinutes } from "@/lib/exam-time";
import Link from "next/link";
import LiveStatus from "./LiveStatus";
import { Pencil, Plus } from "lucide-react";
import type { schema } from "@/db";
import "@/app/studio/bank/author.css";
type Exam = typeof schema.exams.$inferSelect;
type Props = {
  batches: Pick<
    typeof schema.batches.$inferSelect,
    "id" | "name" | "orgName"
  >[];
  savedId?: string;
  exams: Exam[];
  pools: (typeof schema.questionPools.$inferSelect & { live: number })[];
  courses: { id: string; title: string; certCode: string; status: string }[];
};

export default function ExamManager({
  pools,
  exams,
  courses,
  batches,
  savedId,
}: Props) {
  const names = new Map(
    batches.map((b) => [b.id, b.orgName ? `${b.name} · ${b.orgName}` : b.name]),
  );
  const ready = courses.some((c) =>
    pools.some((p) => p.certCode === c.certCode && p.live),
  );
  return (
    <div className="author-page">
      <div className="main-head">
        <h1>Exams</h1>
        <div className="author-select">
          <Link className="btn ghost" href="/studio/bank">
            Question bank
          </Link>
          <Link className="btn" href="/studio/exams/new" prefetch={false}>
            <Plus size={18} />
            New exam
          </Link>
        </div>
      </div>
      {savedId && exams.some((e) => e.id === savedId) && (
        <p role="status">Exam saved.</p>
      )}
      {!ready && (
        <p className="panel">
          Add live questions in the{" "}
          <Link href="/studio/bank">question bank</Link> before creating an
          exam.
        </p>
      )}
      {ready && !exams.length && (
        <p className="panel">
          Create a practice set or a timed mock from your live questions.
        </p>
      )}
      {exams.length > 0 && (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Exam</th>
                <th>Available to</th>
                <th>Mode</th>
                <th>Questions</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {exams.map((e) => (
                <tr key={e.id}>
                  <td>
                    <strong>{e.title}</strong>
                    <small>
                      {e.certCode} · Pass at {e.passScaled}/1000
                    </small>
                  </td>
                  <td>
                    <strong>
                      {e.audience === "everyone"
                        ? "Everyone"
                        : e.audience === "batch"
                          ? (names.get(e.batchId ?? "") ?? "Missing batch")
                          : "Course students"}
                    </strong>
                    <small>
                      {e.courseId
                        ? (courses.find((c) => c.id === e.courseId)?.title ??
                          "Missing course")
                        : "Choose a course"}
                    </small>
                  </td>
                  <td>
                    {e.mode === "practice" ? "Practice" : "Timed mock"} ·{" "}
                    {examMinutes(e.durationMinutes)} min
                  </td>
                  <td>
                    {e.blueprint.reduce((n, b) => n + b.count, 0)}{" "}
                    {e.blueprint.length === 1 && e.blueprint[0].count === 1
                      ? "question"
                      : "questions"}
                    {e.blueprint.some(
                      (b) =>
                        b.count >
                        (pools.find((p) => p.id === b.poolId)?.live ?? 0),
                    ) && <small>Not enough live questions</small>}
                  </td>
                  <td>
                    {e.status === "published" ? (
                      <LiveStatus label="Published" />
                    ) : (
                      <span className="tag warn">{e.status}</span>
                    )}
                  </td>
                  <td>
                    <Link
                      className="edit-symbol"
                      title="Edit"
                      aria-label={`Edit ${e.title}`}
                      href={`/studio/exams/${encodeURIComponent(e.id)}`}
                      prefetch={false}
                    >
                      <Pencil aria-hidden="true" size={18} />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
