"use client";
import {
  DEFAULT_EXAM_MINUTES,
  MAX_EXAM_MINUTES,
  MIN_SUBMISSION_PERCENT,
  examMinutes,
  validDuration,
  submissionDelayLabel,
} from "@/lib/exam-time";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import LiveStatus from "./LiveStatus";
import { Pencil, Plus } from "lucide-react";
import Editor, { post } from "@/app/studio/bank/Editor";
import type { schema } from "@/db";

type Exam = typeof schema.exams.$inferSelect;
type Props = {
  initiallyOpen: boolean;
  exams: Exam[];
  pools: (typeof schema.questionPools.$inferSelect & { live: number })[];
  courses: { id: string; title: string; certCode: string; status: string }[];
};

export default function ExamManager({
  pools,
  exams,
  courses,
  initiallyOpen,
}: Props) {
  const router = useRouter();
  const [editor, setEditor] = useState<Exam | "new" | null>(
    initiallyOpen &&
      courses.some((c) =>
        pools.some((p) => p.certCode === c.certCode && p.live),
      )
      ? "new"
      : null,
  );
  const [message, setMessage] = useState("");
  const [minutes, setMinutes] = useState(String(DEFAULT_EXAM_MINUTES));
  const duration = Number(minutes);
  const [mode, setMode] = useState("practice");
  const [courseId, setCourse] = useState(
    () =>
      courses.find((c) =>
        pools.some((p) => p.certCode === c.certCode && p.live),
      )?.id ?? "",
  );
  const [status, setStatus] = useState("draft");
  const [counts, setCounts] = useState<Record<string, string>>({});
  const current = editor === "new" ? null : editor;
  const course = courses.find((c) => c.id === courseId);
  const usable = pools.filter((p) => p.certCode === course?.certCode);
  const blueprint = usable
    .map((p) => ({ poolId: p.id, count: Number(counts[p.id] || 0) }))
    .filter((r) => r.count > 0);
  const total = blueprint.reduce((n, b) => n + b.count, 0);
  function open(exam?: Exam) {
    setMinutes(
      String(exam ? examMinutes(exam.durationMinutes) : DEFAULT_EXAM_MINUTES),
    );
    setMode(exam?.mode ?? "practice");
    setMessage("");
    setCourse(
      exam?.courseId ??
        (exam
          ? ""
          : (courses.find((c) =>
              pools.some((p) => p.certCode === c.certCode && p.live),
            )?.id ?? "")),
    );
    setStatus(exam?.status ?? "draft");
    setCounts(
      Object.fromEntries(
        exam?.blueprint.map((b) => [b.poolId, String(b.count)]) ?? [],
      ),
    );
    setEditor(exam ?? "new");
  }
  function dismiss() {
    setEditor(null);
    if (initiallyOpen) window.history.replaceState(null, "", "/studio/exams");
  }
  async function save(data: FormData) {
    if (total > 500) throw new Error("Choose up to 500 questions per exam.");
    if (!total) throw new Error("Choose at least one question from a pool.");
    if (!course) throw new Error("Choose a course for this exam.");
    const title = String(data.get("title")).trim();
    await post("exams", {
      id: current?.id,
      title,
      mode,
      courseId,
      certCode: course.certCode,
      status,
      blueprint,
      durationMinutes: duration,
      passScaled: Number(data.get("pass")),
    });
    dismiss();
    setMessage(`${title} saved (${status}).`);
    router.refresh();
  }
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
          <button className="btn" onClick={() => open()} disabled={!ready}>
            <Plus size={18} />
            New exam
          </button>
        </div>
      </div>
      {message && <p role="status">{message}</p>}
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
                    {e.courseId
                      ? (courses.find((c) => c.id === e.courseId)?.title ??
                        "Missing course")
                      : "Choose a course"}
                  </td>
                  <td>
                    {e.mode === "practice" ? "Practice" : "Timed mock"} ·{" "}
                    {examMinutes(e.durationMinutes)} min
                  </td>
                  <td>
                    {e.blueprint.reduce((n, b) => n + b.count, 0)} questions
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
                    <button
                      className="edit-symbol"
                      title="Edit"
                      aria-label={`Edit ${e.title}`}
                      onClick={() => open(e)}
                    >
                      <Pencil aria-hidden="true" size={18} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editor && (
        <Editor
          title={current ? "Edit exam" : "New exam"}
          action="Save exam"
          close={dismiss}
          save={save}
        >
          <label>
            Exam title
            <input
              name="title"
              required
              maxLength={200}
              className="input"
              defaultValue={current?.title}
            />
          </label>
          <label>
            Course
            <select
              required
              className="input"
              value={courseId}
              onChange={(e) => {
                setCourse(e.target.value);
              }}
            >
              <option value="">Choose a course</option>
              {courseId && !course && (
                <option disabled value={courseId}>
                  Choose another course
                </option>
              )}
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} ({c.certCode})
                  {c.status !== "published" ? ` (${c.status})` : ""}
                </option>
              ))}
            </select>
            <small>
              Students need access to the published course to take this exam.
            </small>
          </label>
          <label className="mock-choice">
            <input
              type="checkbox"
              role="switch"
              checked={mode === "simulation"}
              onChange={(e) =>
                setMode(e.target.checked ? "simulation" : "practice")
              }
            />
            <span>Mark as mock exam</span>
          </label>
          <p className="mut">
            {mode === "practice"
              ? "Practice: students can check answers as they go."
              : "Mock exam: students see feedback only after submission."}
          </p>
          <div className="author-fields">
            <label>
              Duration (minutes)
              <input
                className="input"
                type="number"
                name="minutes"
                min={1}
                max={MAX_EXAM_MINUTES}
                step={1}
                value={minutes}
                onChange={(e) => setMinutes(e.target.value)}
                aria-describedby="exam-time-hint"
                required
              />
            </label>
            <label>
              Pass mark out of 1000
              <input
                type="number"
                className="input"
                name="pass"
                min={1}
                max={1000}
                defaultValue={current?.passScaled ?? 700}
                required
              />
            </label>
          </div>
          <p className="mut" id="exam-time-hint" aria-live="polite">
            {validDuration(duration) ? (
              <>
                Students can submit after{" "}
                <strong>{submissionDelayLabel(duration)}</strong> (
                {MIN_SUBMISSION_PERCENT}% of the duration). Saved answers submit
                automatically when time runs out.
              </>
            ) : (
              `Enter 1 to ${MAX_EXAM_MINUTES} whole minutes.`
            )}
          </p>
          <fieldset>
            <legend>Questions to draw ({total} of 500)</legend>
            <p className="mut">
              Enter how many live questions to use from each pool. Leave unused
              pools blank.
            </p>
            {course && !usable.length && (
              <p>
                No pools for {course.certCode}. Create one in the{" "}
                <Link href="/studio/bank">question bank</Link>.
              </p>
            )}
            {usable.map((p) => (
              <label className="author-pool" key={p.id}>
                <span>
                  {p.title}
                  <small>
                    {p.certCode} · {p.domainCode} · {p.live} live
                  </small>
                </span>
                <input
                  className="input"
                  type="number"
                  min={0}
                  max={status === "published" ? p.live : undefined}
                  placeholder="0"
                  value={counts[p.id] ?? ""}
                  onChange={(e) =>
                    setCounts({ ...counts, [p.id]: e.target.value })
                  }
                />
              </label>
            ))}
          </fieldset>
          <label>
            Status
            <select
              name="status"
              className="input"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="draft">Draft</option>
              <option value="published">Published</option>
              <option value="archived">Archived</option>
            </select>
          </label>
        </Editor>
      )}
    </div>
  );
}
