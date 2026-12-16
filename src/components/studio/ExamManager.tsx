import ExamCountdown from "./ExamCountdown";
import { examAudience } from "@/lib/exam-audience";
import { isPractice, scheduleLabel } from "@/lib/exam-time";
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
  admin: boolean;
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
  admin,
}: Props) {
  const serverNow = Date.now();
  const byBatchId = new Map(batches.map((batch) => [batch.id, batch]));
  const courseNames = new Map(courses.map((c) => [c.id, c.title]));
  const live = new Map(pools.map((p) => [p.id, p.live]));
  const ready = courses.some((c) =>
    pools.some((p) => p.certCode === c.certCode && p.live),
  );
  return (
    <div className="studio-library">
      <div className="shelf-title home-title">
        <h1>Exams</h1>
        <div className="exam-tools">
          {admin && (
            <Link className="btn ghost" href="/studio/monitor" prefetch={false}>
              Live monitor
            </Link>
          )}
          <Link className="btn" href="/studio/exams/new" prefetch={false}>
            <Plus size={18} aria-hidden="true" /> New exam
          </Link>
        </div>
      </div>
      {savedId && exams.some((e) => e.id === savedId) && (
        <p role="status">Exam saved.</p>
      )}
      {!exams.length ? (
        <div className="exam-empty tone-0">
          <ClipboardList aria-hidden="true" />
          <h2>Create your first exam</h2>
          {ready ? (
            <p>Choose questions and set the exam schedule.</p>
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
        <div className="course-list-grid exam-list">
          {exams.map((e, index) => {
            const href = `/studio/exams/${encodeURIComponent(e.id)}`;
            const shortage = e.blueprint.some(
              (b) => b.count > (live.get(b.poolId) ?? 0),
            );
            const course = e.courseId
              ? (courseNames.get(e.courseId) ?? "Missing course")
              : "Choose a course";
            const { mode, ids } = examAudience(e);
            const audience =
              mode === "everyone"
                ? "Everyone"
                : mode === "course"
                  ? "Course students"
                  : !ids.length
                    ? "No batches selected"
                    : null;
            return (
              <CourseCard
                key={e.id}
                index={index}
                title={e.title}
                href={href}
                description={
                  isPractice(e)
                    ? `Practice · ${e.durationMinutes} min per attempt`
                    : scheduleLabel(e.startsAt, e.endsAt)
                }
                detail={
                  <>
                    {e.status === "published" &&
                      e.startsAt != null &&
                      e.endsAt != null &&
                      e.startsAt < e.endsAt && (
                        <ExamCountdown
                          start={e.startsAt}
                          end={e.endsAt}
                          serverNow={serverNow}
                        />
                      )}
                    {e.certCode} · {course}
                    <span
                      className="exam-audience"
                      role="list"
                      aria-label="Assigned to"
                    >
                      {audience ? (
                        <span className="exam-pill" role="listitem">
                          {audience}
                        </span>
                      ) : (
                        ids.slice(0, 3).map((id) => {
                          const batch = byBatchId.get(id);
                          return (
                            <span
                              key={id}
                              className="exam-pill"
                              role="listitem"
                            >
                              {batch?.name ?? "Missing batch"}
                              {batch?.orgName && (
                                <span className="exam-pill-org">
                                  {" "}
                                  · {batch.orgName}
                                </span>
                              )}
                            </span>
                          );
                        })
                      )}
                      {ids.length > 3 && (
                        <span
                          className="exam-pill exam-pill-more"
                          role="listitem"
                        >
                          +{ids.length - 3} more
                        </span>
                      )}
                    </span>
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
                      {e.status === "published" &&
                      (isPractice(e) || (e.startsAt && e.endsAt)) ? (
                        <LiveStatus label="Published" />
                      ) : (
                        <span className="tag warn">
                          {e.status === "published"
                            ? "Needs schedule"
                            : e.status.charAt(0).toUpperCase() +
                              e.status.slice(1)}
                        </span>
                      )}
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
