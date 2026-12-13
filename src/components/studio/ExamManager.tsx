import { examMinutes } from "@/lib/exam-time";
import Link from "next/link";
import LiveStatus from "./LiveStatus";
import { ClipboardList, Pencil, Plus } from "lucide-react";
import type { schema } from "@/db";
import { CourseCard } from "@/components/CourseCard";
import "./exam-library.css";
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
  const courseNames = new Map(courses.map((c) => [c.id, c.title]));
  const live = new Map(pools.map((p) => [p.id, p.live]));
  const ready = courses.some((c) =>
    pools.some((p) => p.certCode === c.certCode && p.live),
  );
  return (
    <div className="studio-library">
      <div className="shelf-title home-title">
        <h1>Exams</h1>
        <Link className="btn" href="/studio/exams/new" prefetch={false}>
          <Plus size={18} aria-hidden="true" /> New exam
        </Link>
      </div>
      {savedId && exams.some((e) => e.id === savedId) && (
        <p role="status">Exam saved.</p>
      )}
      {!exams.length ? (
        <div className="exam-empty tone-0">
          <ClipboardList aria-hidden="true" />
          <h2>Create your first exam</h2>
          {ready ? (
            <p>Choose live questions for a practice set or a timed mock.</p>
          ) : (
            <p>
              Add live questions to a{" "}
              <Link href="/studio/bank">question bank</Link> before creating an
              exam.
            </p>
          )}
          <img className="pal" alt="" src="/friends/pixel.webp" />
        </div>
      ) : (
        <div className="course-list-grid">
          {exams.map((e, index) => {
            const href = `/studio/exams/${encodeURIComponent(e.id)}`;
            const total = e.blueprint.reduce((n, b) => n + b.count, 0);
            const shortage = e.blueprint.some(
              (b) => b.count > (live.get(b.poolId) ?? 0),
            );
            const course = e.courseId
              ? (courseNames.get(e.courseId) ?? "Missing course")
              : "Choose a course";
            const audience =
              e.audience === "everyone"
                ? "Everyone"
                : e.audience === "batch"
                  ? (names.get(e.batchId ?? "") ?? "Missing batch")
                  : "Course students";
            return (
              <CourseCard
                key={e.id}
                index={index}
                title={e.title}
                href={href}
                description={`${e.mode === "practice" ? "Practice" : "Timed mock"} · ${total} ${total === 1 ? "question" : "questions"} · ${examMinutes(e.durationMinutes)} min`}
                detail={
                  <>
                    {e.certCode} · {course}
                    <span>For: {audience}</span>
                    {shortage && (
                      <strong className="exam-shortage">
                        Not enough live questions
                      </strong>
                    )}
                  </>
                }
                studio={{
                  kind: "exam",
                  controls: (
                    <div className="exam-card-actions">
                      <Link
                        className="edit-symbol shelf-edit"
                        title="Edit exam"
                        aria-label={`Edit ${e.title}`}
                        href={href}
                        prefetch={false}
                      >
                        <Pencil aria-hidden="true" size={18} />
                      </Link>
                      {e.status === "published" ? (
                        <LiveStatus label="Published" />
                      ) : (
                        <span className="tag warn">
                          {e.status.charAt(0).toUpperCase() + e.status.slice(1)}
                        </span>
                      )}
                      <span>Pass at {e.passScaled}/1000</span>
                    </div>
                  ),
                }}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
