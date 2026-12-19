"use client";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import {
  UserRound,
  UsersRound,
  GraduationCap,
  UserRoundPlus,
  CheckCircle2,
} from "lucide-react";
import Editor from "@/app/(workspace)/studio/bank/Editor";
import { save } from "./CurriculumForm";
import type { GrantOptions } from "@/services/course-grants";
import "./give-access.css";

const audiences = [
  ["student", "One student", UserRound],
  ["batch", "Batches", UsersRound],
  ["all", "All students", GraduationCap],
] as const;
type Audience = (typeof audiences)[number][0];
type Props = {
  courseId?: string;
  courseTitle?: string;
  initialCourse?: string;
};
export default function GiveAccess({
  courseId,
  courseTitle,
  initialCourse,
}: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [message, notify] = useState("");
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => notify(""), 5500);
    return () => clearTimeout(timer);
  }, [message]);
  return (
    <>
      <button
        type="button"
        className="btn small give-access"
        aria-label={courseTitle ? `Give access: ${courseTitle}` : "Give access"}
        aria-haspopup="dialog"
        onClick={() => {
          notify("");
          setOpen(true);
        }}
      >
        <UserRoundPlus size={17} aria-hidden="true" />
        Give access
      </button>
      {open && (
        <AccessPanel
          courseId={courseId}
          initialCourse={initialCourse}
          close={() => setOpen(false)}
          done={(text) => {
            setOpen(false);
            notify(text);
            router.refresh();
          }}
        />
      )}
      {message &&
        createPortal(
          <div className="grant-notice" role="status">
            <CheckCircle2 size={20} aria-hidden="true" />
            {message}
          </div>,
          document.body,
        )}
    </>
  );
}
function AccessPanel({
  courseId,
  initialCourse,
  close,
  done,
}: Props & { close: () => void; done: (text: string) => void }) {
  const [data, setData] = useState<GrantOptions | null>(null);
  const [failed, fail] = useState(false);
  const [retry, load] = useState(0);
  const [course, selectCourse] = useState(courseId || initialCourse || "");
  const [mode, choose] = useState<Audience>("student");
  const [query, search] = useState("");
  const [student, pick] = useState("");
  const [picked, selectBatches] = useState<string[]>([]);
  const [confirmed, confirm] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    async function fetchOptions() {
      try {
        const res = await fetch("/api/studio/grants", {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!res.ok) throw Error();
        const options: GrantOptions = await res.json();
        if (controller.signal.aborted) return;
        setData(options);
        setCourseIfOnly(options);
      } catch {
        if (!controller.signal.aborted) fail(true);
      }
    }
    function setCourseIfOnly(options: GrantOptions) {
      const available = options.courses.filter((c) => c.status !== "archived");
      if (available.length === 1) selectCourse((old) => old || available[0].id);
    }
    void fetchOptions();
    return () => controller.abort();
  }, [retry]);
  const selected = data?.courses.find((c) => c.id === course);
  const chosenBatches = (data?.batches ?? []).filter((b) => picked.includes(b.id));
  const covered = new Map(
    (data?.coverage ?? [])
      .filter((c) => c.courseId === course)
      .map((c) => [c.batchId, c.granted]),
  );
  const group =
    mode === "batch"
      ? picked.length
        ? [...new Set(chosenBatches.flatMap((b) => b.studentIds))]
        : undefined
      : mode === "all"
        ? data?.students.map((s) => s.id)
        : undefined;
  const count = group?.length ?? 0;
  const bulk = mode !== "student";
  const term = query.trim().toLowerCase();
  const results =
    data?.students.filter((s) =>
      `${s.name} ${s.email}`.toLowerCase().includes(term),
    ) ?? [];
  const ready =
    selected &&
    selected.status !== "archived" &&
    (bulk ? count > 0 && confirmed : !!student);
  async function submit() {
    if (!ready) return;
    const payload = {
      courseId: course,
      audience: mode,
      userId: bulk ? undefined : student,
      batchIds: mode === "batch" ? picked : undefined,
      confirmedIds: group,
    };
    const { granted, existing } = await save("grants", payload);
    const summary = granted
      ? `Access granted to ${granted} ${granted === 1 ? "student" : "students"}.`
      : "No new grants needed.";
    done(existing ? `${summary} ${existing} already assigned.` : summary);
  }
  return (
    <Editor
      title="Give course access"
      close={close}
      action="Grant access"
      disabled={!ready}
      save={submit}
    >
      {failed ? (
        <>
          <p role="alert">Could not load the roster.</p>
          <button
            className="btn ghost"
            type="button"
            onClick={() => {
              fail(false);
              load((n) => n + 1);
            }}
          >
            Try again
          </button>
        </>
      ) : !data ? (
        <p role="status">Loading courses and students…</p>
      ) : !data.courses.length ? (
        <p>Create a course first.</p>
      ) : !data.students.length ? (
        <p>Add a student in People first.</p>
      ) : (
        <div className="grant-body">
          <label>
            Course
            <select
              className="input"
              name="courseId"
              value={course}
              disabled={!!courseId}
              required
              onChange={(e) => {
                selectCourse(e.target.value);
                confirm(false);
              }}
            >
              <option value="" disabled>
                Choose a course
              </option>
              {data.courses.map((c) => (
                <option
                  key={c.id}
                  value={c.id}
                  disabled={c.status === "archived"}
                >
                  {c.title} · {c.code}
                  {c.status === "published" ? "" : ` (${c.status})`}
                </option>
              ))}
            </select>
          </label>
          {courseId && !selected ? (
            <p role="alert">Course not found. Refresh the page.</p>
          ) : selected?.status === "archived" ? (
            <p>Restore this course before assigning it.</p>
          ) : selected?.accessMode === "open" ? (
            <p className="grant-tip">
              Open courses are available to everyone once published. This adds a
              roster entry.
            </p>
          ) : selected?.status === "draft" ? (
            <p className="grant-tip">
              Students can open this draft after you publish it.
            </p>
          ) : null}
          <fieldset>
            <legend>Who gets access?</legend>
            <div className="grant-modes">
              {audiences.map(([value, label, Icon]) => (
                <label key={value}>
                  <input
                    type="radio"
                    name="audience"
                    value={value}
                    checked={value === mode}
                    onChange={() => {
                      choose(value);
                      confirm(false);
                      pick("");
                      search("");
                      selectBatches([]);
                    }}
                  />
                  <Icon size={21} aria-hidden="true" />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          {!bulk ? (
            <>
              <label>
                Find a student
                <input
                  className="input"
                  type="search"
                  placeholder="Name, roll number or email"
                  value={query}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.preventDefault();
                  }}
                  onChange={(e) => {
                    search(e.target.value);
                    pick("");
                  }}
                />
              </label>
              <div
                className="grant-roster"
                role="radiogroup"
                aria-label="Students"
                key={query}
              >
                {results.length ? (
                  results.map((s) => (
                    <label key={s.id}>
                      <input
                        type="radio"
                        name="userId"
                        value={s.id}
                        onChange={() => pick(s.id)}
                        checked={student === s.id}
                      />
                      <span>
                        {s.name}
                        <small>{s.email}</small>
                      </span>
                    </label>
                  ))
                ) : (
                  <p role="status">
                    No matching students. Try another name or email.
                  </p>
                )}
              </div>
            </>
          ) : (
            <>
              {mode === "batch" &&
                (data.batches.length ? (
                  <fieldset className="grant-batches">
                    <legend>
                      Batches
                      <small>
                        {course
                          ? "Counts show how many students in each batch already have this course."
                          : "Choose a course to see who already has access."}
                      </small>
                    </legend>
                    {data.batches.map((b) => {
                      const has = covered.get(b.id) ?? 0;
                      const size = b.studentIds.length;
                      const state = !course ? "" : !has ? "none" : has >= size ? "full" : "part";
                      return (
                        <label key={b.id} data-access={state || undefined}>
                          <input
                            type="checkbox"
                            name="batchIds"
                            value={b.id}
                            checked={picked.includes(b.id)}
                            onChange={(e) => {
                              selectBatches((old) =>
                                e.target.checked ? [...old, b.id] : old.filter((x) => x !== b.id),
                              );
                              confirm(false);
                            }}
                          />
                          <span>
                            {b.name}
                            <small>
                              {b.orgName ? `${b.orgName} · ` : ""}
                              {size} {size === 1 ? "student" : "students"}
                            </small>
                          </span>
                          {state && (
                            <em>
                              {state === "full"
                                ? "All have access"
                                : state === "none"
                                  ? "No access"
                                  : `${has} of ${size} have access`}
                            </em>
                          )}
                        </label>
                      );
                    })}
                  </fieldset>
                ) : (
                  <p>Create a batch in People first.</p>
                ))}
              {group &&
                (count === 0 ? (
                  <p role="status">
                    {mode === "batch" && picked.length > 1
                      ? "These batches have no students yet."
                      : "This batch has no students yet."}
                  </p>
                ) : (
                  <div className="grant-review">
                    <strong>
                      {count} {count === 1 ? "student" : "students"} selected
                    </strong>
                    <p>
                      This applies to current{" "}
                      {mode === "all" ? "students" : "batch members"} only.
                      Existing active grants won’t change.
                    </p>
                    <label>
                      <input
                        type="checkbox"
                        checked={confirmed}
                        disabled={!selected}
                        onChange={(e) => confirm(e.target.checked)}
                      />
                      <span>
                        Confirm access for{" "}
                        {mode === "all"
                          ? "all current students"
                          : chosenBatches.length === 1
                            ? chosenBatches[0].name
                            : `${chosenBatches.length} batches (${chosenBatches.map((b) => b.name).join(", ")})`}
                        {selected ? ` to ${selected.title}` : ""}.
                      </span>
                    </label>
                  </div>
                ))}
            </>
          )}
        </div>
      )}
    </Editor>
  );
}
