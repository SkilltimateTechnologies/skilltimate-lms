"use client";
import { examAudience } from "@/lib/exam-audience";
import ExamBatches from "./ExamBatches";
import StudioPanel from "./StudioPanel";
import {
  DEFAULT_EXAM_MINUTES,
  MAX_EXAM_MINUTES,
  isPractice,
  istField,
  scheduleLabel,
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
  const initial = examAudience(current);
  const [audience, setAudience] = useState(initial.mode);
  const [batchIds, setBatchIds] = useState(initial.ids);
  const [status, setStatus] = useState(current?.status ?? "draft");
  const [confirm, setConfirm] = useState<{
    title: string;
    publish: () => Promise<void>;
  } | null>(null);
  const selectedSet = new Set(batchIds);
  const selectedNames = batches
    .filter((b) => selectedSet.has(b.id))
    .map((b) => (b.orgName ? `${b.name} · ${b.orgName}` : b.name));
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
    const publish =
      (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ===
      "publish";
    const nextStatus = publish ? "published" : status;
    if (nextStatus === "published" && course.status !== "published")
      return setError(
        "Publish the linked course in Studio → Courses first. You can still save this draft.",
      );
    if (
      audience === "batch" &&
      ((nextStatus === "published" && !batchIds.length) ||
        selectedNames.length !== batchIds.length)
    )
      return setError(
        "Select at least one available batch, or choose another audience.",
      );
    if (!total)
      return setError("Select at least one live question before saving.");
    if (unavailable.length)
      return setError("Remove unavailable questions before saving.");
    if (practice && !validDuration(duration))
      return setError("Enter a practice duration of 1 to 1440 whole minutes.");
    if (
      !practice &&
      (nextStatus === "published" || start || end || !!current?.startsAt) &&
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
    async function persist() {
      const result = await post("exams", {
        id: current?.id,
        title,
        mode: practice ? "practice" : "exam",
        courseId,
        audience,
        batchIds: audience === "batch" ? batchIds : undefined,
        certCode: course!.certCode,
        status: nextStatus,
        blueprint,
        startsAt,
        endsAt,
        durationMinutes: duration,
        passScaled: current?.passScaled ?? 700,
      });
      window.location.replace(
        "/studio/exams?saved=" + encodeURIComponent(result.id),
      );
    }
    if (publish) return setConfirm({ title, publish: persist });
    setBusy(true);
    try {
      await persist();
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
    <>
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
              value="save"
              className={status === "draft" ? "btn ghost" : "btn"}
              disabled={busy || !course}
            >
              {busy
                ? "Saving…"
                : status === "draft"
                  ? "Save draft"
                  : "Save changes"}
            </button>
            {status !== "published" && (
              <button
                type="submit"
                value="publish"
                className="btn"
                disabled={busy || !course}
              >
                Go live
              </button>
            )}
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
            {!practice && startsAt && endsAt && validDuration(duration) && (
              <p className="exam-note">
                {scheduleLabel(startsAt, endsAt)} · {duration} minutes
              </p>
            )}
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
            {course && course.status !== "published" && (
              <p className="exam-note warn">
                This course is{" "}
                {course.status === "draft" ? "a draft" : "not published"}.
                Publish it in{" "}
                <Link
                  href="/studio/courses"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Studio → Courses
                </Link>{" "}
                and refresh before going live.
              </p>
            )}
            {current && current.status !== "draft" && (
              <>
                {" "}
                <label>
                  Status
                  <select
                    name="status"
                    className="input"
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                  >
                    <option value="draft">Draft</option>
                    {current?.status === "published" && (
                      <option value="published">Published</option>
                    )}
                    <option value="archived">Archived</option>
                  </select>
                </label>
              </>
            )}
            <small>
              Questions are shuffled for each student. Reopening the exam keeps
              their order.
            </small>
          </fieldset>
          <fieldset
            className="pick-library"
            aria-label="Question selection"
            disabled={busy}
          >
            <section className="author-body paper-audience">
              <h2 id="exam-access">Assign to</h2>
              <div
                className="eb-scope"
                role="radiogroup"
                aria-labelledby="exam-access"
              >
                {[
                  ["batch", "Specific batches"],
                  ["course", "Course students"],
                  ["everyone", "Everyone"],
                ].map(([id, name]) => (
                  <label key={id}>
                    <input
                      type="radio"
                      name="audience"
                      value={id}
                      checked={audience === id}
                      onChange={() => {
                        setAudience(id);
                        setError("");
                      }}
                    />
                    {name}
                  </label>
                ))}
              </div>
              {audience === "batch" &&
                (batches.length ? (
                  <ExamBatches
                    batches={batches}
                    selected={batchIds}
                    onChange={(ids) => {
                      setBatchIds(ids);
                      setError("");
                    }}
                  />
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
              <p className="mut">
                {audience === "everyone"
                  ? "All signed-in students, including those outside these batches."
                  : audience === "course"
                    ? "Only students who can open the course."
                    : "Only members of the checked batches. Course access stays unchanged."}{" "}
                {locked &&
                  "Removing students also removes access to their attempts and reports."}
              </p>
            </section>
            <div className="pick-intro">
              <h2>Question bank</h2>
              <p>Choose the questions students will see.</p>
              <img src="/friends/folio.webp" width="80" height="80" alt="" />
            </div>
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
                <button
                  type="button"
                  onClick={() => choose(unavailable, false)}
                >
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
                <Link href={bankHref}>Make questions live</Link> before
                selecting them.
              </div>
            )}
          </fieldset>
        </div>
      </form>
      {confirm && (
        <StudioPanel
          title="Publish exam?"
          action="Confirm publication"
          save={confirm.publish}
          close={() => setConfirm(null)}
        >
          <h2>{confirm.title}</h2>
          <p>
            {practice
              ? `Practice · ${duration} minutes per attempt`
              : scheduleLabel(startsAt, endsAt)}
          </p>
          <p>
            {total} questions ·{" "}
            {audience === "batch"
              ? `${batchIds.length} selected ${batchIds.length === 1 ? "batch" : "batches"}`
              : audience === "everyone"
                ? "Everyone — all signed-in students"
                : "Students with course access"}
          </p>
          {audience === "batch" && (
            <ul>
              {selectedNames.map((name, i) => (
                <li key={i}>{name}</li>
              ))}
            </ul>
          )}
          <p>
            {practice
              ? "Students can start immediately."
              : "Students can see the schedule now and start only during the exam window."}{" "}
            Course access will not change.
          </p>
        </StudioPanel>
      )}
    </>
  );
}
