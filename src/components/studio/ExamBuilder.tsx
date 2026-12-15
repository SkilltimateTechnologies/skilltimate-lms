"use client";
import {
  DEFAULT_EXAM_MINUTES,
  MAX_EXAM_MINUTES,
  isPractice,
  istField,
  fromIST,
  validDuration,
} from "@/lib/exam-time";
import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Search, Check } from "lucide-react";
import { post } from "@/app/(workspace)/studio/bank/Editor";
import { questionLabels } from "@/lib/question-labels";
import type { schema } from "@/db";

type Exam = typeof schema.exams.$inferSelect;
type Bank = Pick<
  typeof schema.questionPools.$inferSelect,
  "id" | "title" | "domainCode" | "certCode"
>;
type Question = Pick<
  typeof schema.questions.$inferSelect,
  "id" | "poolId" | "stemMd" | "type" | "status"
>;
type Props = {
  batches: Pick<
    typeof schema.batches.$inferSelect,
    "id" | "name" | "orgName"
  >[];
  current: Exam | null;
  locked: boolean;
  courses: Pick<
    typeof schema.courses.$inferSelect,
    "id" | "title" | "status" | "certCode"
  >[];
  pools: Bank[];
  questions: Question[];
  initialBank?: string;
};

export default function ExamBuilder({
  current,
  batches,
  locked,
  courses,
  pools,
  questions,
  initialBank,
}: Props) {
  const router = useRouter();
  const requested = pools.find((p) => p.id === initialBank);
  const liveBanks = useMemo(
    () =>
      new Set(
        questions.filter((q) => q.status === "live").map((q) => q.poolId),
      ),
    [questions],
  );
  const [courseId, setCourse] = useState(() => {
    if (current?.courseId) return current.courseId;
    const codes = new Set(
      pools.filter((p) => liveBanks.has(p.id)).map((p) => p.certCode),
    );
    return (
      courses.find((c) => c.certCode === requested?.certCode)?.id ??
      courses.find((c) => c.status === "published" && codes.has(c.certCode))
        ?.id ??
      courses.find((c) => codes.has(c.certCode))?.id ??
      courses[0]?.id ??
      ""
    );
  });
  const course = courses.find((c) => c.id === courseId);
  const banks = pools.filter((p) => p.certCode === course?.certCode);
  const [bankId, setBank] = useState(
    () =>
      banks.find((p) => p.id === requested?.id)?.id ??
      banks.find((p) => liveBanks.has(p.id))?.id ??
      banks[0]?.id ??
      "",
  );
  const bankHref = bankId
    ? `/studio/bank/${encodeURIComponent(bankId)}`
    : "/studio/bank";
  const [audience, setAudience] = useState(current?.audience ?? "everyone");
  const [batchId, setBatchId] = useState(current?.batchId ?? "");
  const [status, setStatus] = useState(current?.status ?? "published");
  const [practice, setPractice] = useState(
    current ? isPractice(current) : false,
  );
  const [minutes, setMinutes] = useState(
    String(current?.durationMinutes || DEFAULT_EXAM_MINUTES),
  );
  const [start, setStart] = useState(istField(current?.startsAt)),
    [end, setEnd] = useState(istField(current?.endsAt));
  const startsAt = practice ? null : fromIST(start),
    endsAt = practice ? null : fromIST(end);
  const duration = practice
    ? Number(minutes)
    : startsAt && endsAt
      ? (endsAt - startsAt) / 60000
      : current?.durationMinutes || DEFAULT_EXAM_MINUTES;
  const fixed = locked && !!current?.startsAt;
  const [search, setSearch] = useState("");
  const [review, setReview] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // A count-only exam has no preselected IDs. Preserve its draw unless the author replaces it.
  const legacy =
    current &&
    current.courseId === courseId &&
    current.blueprint.every((b) => !b.questionIds)
      ? current.blueprint
      : null;
  const [keepDraw, setKeepDraw] = useState(!!legacy);
  const [picked, setPicked] = useState(
    () => new Set(current?.blueprint.flatMap((b) => b.questionIds ?? []) ?? []),
  );
  const index = useMemo(
    () => new Map(questions.map((q) => [q.id, q])),
    [questions],
  );
  const bankNames = new Map(banks.map((b) => [b.id, b.title]));
  const unavailable = [...picked].filter((id) => {
    const q = index.get(id);
    return !q || q.status !== "live" || !bankNames.has(q.poolId);
  });
  const needle = search.trim().toLowerCase();
  const shown = questions.filter(
    (q) =>
      (review ? picked.has(q.id) : q.poolId === bankId) &&
      q.stemMd.toLowerCase().includes(needle),
  );
  const selectable = shown.filter((q) => q.status === "live");
  const all =
    selectable.length > 0 && selectable.every((q) => picked.has(q.id));
  const draw = keepDraw ? legacy : null;
  const total = draw ? draw.reduce((n, b) => n + b.count, 0) : picked.size;
  function changeCourse(id: string) {
    setCourse(id);
    setBank(
      pools.find(
        (p) => p.certCode === courses.find((c) => c.id === id)?.certCode,
      )?.id ?? "",
    );
    setPicked(new Set());
    setKeepDraw(false);
    setReview(false);
    setSearch("");
    setError("");
  }
  function choose(ids: string[], on: boolean) {
    const next = new Set(picked);
    for (const id of ids) {
      if (on) next.add(id);
      else next.delete(id);
    }
    if (next.size > 500) {
      setError(
        "Select up to 500 questions. Narrow the search to select a smaller group.",
      );
      return;
    }
    setPicked(next);
    setKeepDraw(false);
    setError("");
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    if (!course) return setError("Choose a course under Course and access.");
    if (status === "published" && course.status !== "published")
      return setError(
        "Choose a published course under Course and access, or save a draft.",
      );
    if (audience === "batch" && !batches.some((b) => b.id === batchId))
      return setError("Select a batch before saving.");
    if (!total)
      return setError("Select at least one live question before saving.");
    if (unavailable.length)
      return setError("Remove unavailable questions before saving.");
    if (practice && !validDuration(duration))
      return setError("Enter a practice duration of 1 to 1440 whole minutes.");
    if (
      !practice &&
      (status === "published" || start || end) &&
      (!startsAt || !endsAt || !validDuration(duration))
    )
      return setError(
        "Choose a start and a later end time, up to 24 hours apart.",
      );
    const data = new FormData(e.currentTarget);
    const title = String(data.get("title") ?? "").trim();
    if (!title) return setError("Enter an exam name.");
    const grouped = new Map<string, string[]>();
    for (const id of picked) {
      const poolId = index.get(id)!.poolId;
      const ids = grouped.get(poolId) ?? [];
      ids.push(id);
      grouped.set(poolId, ids);
    }
    const blueprint =
      draw ??
      Array.from(grouped, ([poolId, questionIds]) => ({
        poolId,
        questionIds,
        count: questionIds.length,
      }));
    setError("");
    setBusy(true);
    try {
      const result = await post("exams", {
        id: current?.id,
        title,
        mode: practice ? "practice" : "exam",
        courseId,
        audience,
        batchId: audience === "batch" ? batchId : null,
        certCode: course.certCode,
        status,
        blueprint,
        startsAt,
        endsAt,
        durationMinutes: duration,
        passScaled: current?.passScaled ?? 700,
      });
      window.location.replace(
        "/studio/exams?saved=" + encodeURIComponent(result.id),
      );
    } catch (err) {
      setBusy(false);
      setError(
        err instanceof TypeError
          ? "Could not save. Check your connection and try again."
          : (err as Error).message,
      );
    }
  }
  return (
    <form className="exam-builder" onSubmit={save} aria-busy={busy}>
      <div className="pick-top">
        <div className="pick-title">
          <Link
            href="/studio/exams"
            aria-label="Back to exams"
            className="edit-symbol"
          >
            <ArrowLeft size={20} />
          </Link>
          <h1>{current ? "Edit exam" : "New exam"}</h1>
        </div>
        <div className="pick-actions">
          <span aria-live="polite">
            {total} {total === 1 ? "question" : "questions"}
          </span>
          <button
            type="submit"
            className="btn"
            disabled={busy || !course || (audience === "batch" && !batchId)}
          >
            {busy
              ? "Saving…"
              : status === "published"
                ? practice
                  ? "Save practice exam"
                  : "Save schedule"
                : status === "draft"
                  ? "Save draft"
                  : "Save changes"}
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
      </div>
      <div className="pick-layout">
        <fieldset
          className="author-body pick-settings"
          aria-label="Exam settings"
          disabled={busy}
        >
          <label>
            Exam name
            <input
              name="title"
              required
              maxLength={200}
              className="input"
              defaultValue={current?.title}
            />
          </label>
          <label>
            Exam type
            <select
              className="input"
              name="mode"
              value={practice ? "practice" : "exam"}
              disabled={locked}
              onChange={(e) => {
                setPractice(e.target.value === "practice");
                setError("");
              }}
            >
              <option value="exam">Fixed time</option>
              <option value="practice">Practice</option>
            </select>
          </label>
          {practice ? (
            <label>
              Duration per attempt (minutes)
              <input
                className="input"
                type="number"
                name="durationMinutes"
                required
                min={1}
                max={MAX_EXAM_MINUTES}
                step={1}
                value={minutes}
                onChange={(e) => setMinutes(e.target.value)}
              />
              <small>
                Each attempt gets a fresh timer. Students can retake this exam
                whenever they have no upcoming or live fixed exam.
              </small>
            </label>
          ) : (
            <>
              <label>
                Starts at · IST
                <input
                  className="input"
                  type="datetime-local"
                  name="startsAt"
                  value={start}
                  disabled={fixed}
                  required={status === "published" || !!end}
                  onChange={(e) => {
                    const next = e.target.value;
                    setStart(next);
                    const at = fromIST(next);
                    if (at && !end) setEnd(istField(at + duration * 60000));
                  }}
                />
              </label>
              <label>
                Ends at · IST
                <input
                  className="input"
                  type="datetime-local"
                  name="endsAt"
                  value={end}
                  disabled={fixed}
                  required={status === "published" || !!start}
                  onChange={(e) => setEnd(e.target.value)}
                />
              </label>
              {fixed && (
                <small>Students have started. This schedule is locked.</small>
              )}
            </>
          )}
        </fieldset>
        <fieldset
          className="pick-library"
          aria-label="Question selection"
          disabled={busy}
        >
          <div className="pick-intro">
            <h2>Question bank</h2>
            <p>Choose the questions students will see.</p>
            <img src="/friends/folio.webp" width="80" height="80" alt="" />
          </div>
          <details className="author-body paper-audience">
            <summary>
              Course and access ·{" "}
              {audience === "batch"
                ? (batches.find((b) => b.id === batchId)?.name ??
                  "Select a batch")
                : audience === "everyone"
                  ? "Everyone"
                  : "Course students"}
            </summary>
            <label>
              Course
              <select
                required
                className="input"
                value={courseId}
                disabled={locked || picked.size > 0}
                onChange={(e) => changeCourse(e.target.value)}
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
                {locked
                  ? "Students have started this exam. The course is locked."
                  : picked.size
                    ? "Clear your selections to change course."
                    : "The course and exam must both be published."}
              </small>
            </label>
            <label>
              Assign to
              <select
                className="input"
                name="audience"
                value={audience}
                onChange={(e) => setAudience(e.target.value)}
                aria-describedby="audience-hint"
              >
                <option value="everyone">Everyone</option>
                <option value="batch">Specific batch</option>
                <option value="course">Students with course access</option>
              </select>
            </label>
            {audience === "batch" &&
              (batches.length ? (
                <label>
                  Batch
                  <select
                    className="input"
                    name="batchId"
                    value={batchId}
                    required
                    onChange={(e) => setBatchId(e.target.value)}
                  >
                    <option value="">Choose a batch</option>
                    {batches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                        {b.orgName ? ` · ${b.orgName}` : ""}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <p className="mut">
                  No batches yet.{" "}
                  <Link
                    href="/studio/people?tab=batches"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Create a batch in People
                  </Link>
                  , then{" "}
                  <button
                    className="refresh-batches"
                    type="button"
                    onClick={() => router.refresh()}
                  >
                    refresh batches
                  </button>
                  .
                </p>
              ))}
            <p className="mut" id="audience-hint">
              {audience === "course"
                ? "Only students who can open this course can take the exam."
                : audience === "everyone"
                  ? "All signed-in students can take this exam. The course stays locked for unenrolled students."
                  : "Only current members of this batch can take the exam. Course access is unchanged."}
              {(locked && audience !== current?.audience) ||
              (locked && audience === "batch" && batchId !== current?.batchId)
                ? " Students removed from the audience lose access to attempts and reports."
                : ""}
            </p>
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
          </details>
          <div className="pick-controls">
            <label>
              Question bank
              <select
                name="bank"
                className="input"
                value={bankId}
                onChange={(e) => {
                  setBank(e.target.value);
                  setSearch("");
                  setReview(false);
                }}
                disabled={!banks.length}
              >
                {!banks.length && (
                  <option value="">No banks for this course</option>
                )}
                {banks.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title} · {b.domainCode}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Find a question
              <span className="pick-search">
                <Search size={17} aria-hidden="true" />
                <input
                  className="input"
                  type="search"
                  value={search}
                  placeholder="Search question text"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.preventDefault();
                  }}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </span>
            </label>
          </div>
          {legacy && (
            <div className="pick-legacy">
              {draw ? (
                <>
                  <strong>Random draw:</strong>{" "}
                  {draw
                    .map(
                      (b) =>
                        `${b.count} from ${bankNames.get(b.poolId) ?? "a missing bank"}`,
                    )
                    .join(", ")}
                  . Select questions below to replace this draw.
                </>
              ) : (
                <>
                  Your selections will replace the random draw.{" "}
                  <button
                    type="button"
                    onClick={() => {
                      setPicked(new Set());
                      setKeepDraw(true);
                      setReview(false);
                      setError("");
                    }}
                  >
                    Restore draw
                  </button>
                </>
              )}
            </div>
          )}
          {!!unavailable.length && (
            <div className="pick-legacy" role="alert">
              {unavailable.length} selected question(s) no longer available.{" "}
              <button type="button" onClick={() => choose(unavailable, false)}>
                Remove unavailable
              </button>
            </div>
          )}
          <div className="pick-tools">
            <button
              type="button"
              aria-pressed={!review}
              onClick={() => {
                setReview(false);
                setSearch("");
              }}
            >
              All questions
            </button>
            <button
              type="button"
              aria-pressed={review}
              onClick={() => {
                setReview(true);
                setSearch("");
              }}
            >
              <Check size={16} />
              Selected ({picked.size})
            </button>
            {!!selectable.length && (
              <button
                type="button"
                className="pick-all"
                onClick={() =>
                  choose(
                    selectable.map((q) => q.id),
                    !all,
                  )
                }
              >
                {all ? "Deselect" : "Select"} {needle ? "matches" : "all"} (
                {selectable.length})
              </button>
            )}
          </div>
          {shown.length > 0 ? (
            <div className="pick-list">
              {shown.map((q) => (
                <label
                  key={q.id}
                  className="pick-row"
                  data-picked={picked.has(q.id)}
                >
                  <input
                    type="checkbox"
                    value={q.id}
                    checked={picked.has(q.id)}
                    disabled={q.status !== "live" && !picked.has(q.id)}
                    onChange={(e) => choose([q.id], e.target.checked)}
                  />
                  <span>
                    <span className="pick-stem">{q.stemMd}</span>
                    <small>
                      {questionLabels[q.type] ?? q.type}
                      {review && ` · ${bankNames.get(q.poolId)}`}
                      {q.status !== "live" &&
                        ` · ${q.status === "draft" ? "Draft" : "In review"} — not live`}
                    </small>
                  </span>
                </label>
              ))}
            </div>
          ) : (
            <div className="pick-empty">
              {needle ? (
                <>
                  No questions match your search.{" "}
                  <button type="button" onClick={() => setSearch("")}>
                    Clear search
                  </button>
                </>
              ) : review ? (
                <>
                  No questions selected.{" "}
                  <button type="button" onClick={() => setReview(false)}>
                    Browse questions
                  </button>
                </>
              ) : !course ? (
                <Link href="/studio/courses">
                  Choose or create a course first.
                </Link>
              ) : (
                <>
                  No questions here yet.{" "}
                  <Link href={bankHref}>Open question bank</Link>
                </>
              )}
            </div>
          )}
          {shown.length > 0 && !review && !selectable.length && !needle && (
            <div className="pick-empty">
              <Link href={bankHref}>Make questions live</Link> before selecting
              them.
            </div>
          )}
        </fieldset>
      </div>
    </form>
  );
}
