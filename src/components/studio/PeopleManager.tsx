"use client";
import { MIN_PASSWORD_LENGTH } from "@/lib/password-policy";
import ResetStudentPassword from "./ResetStudentPassword";
import StudentAccess, { type AccessTarget } from "./StudentAccess";
import { KeyRound, Power, PowerOff } from "lucide-react";
import BatchEditor from "./BatchEditor";
import "./batches.css";
import GiveAccess from "./GiveAccess";
import Editor from "@/app/(workspace)/studio/bank/Editor";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type U = {
  id: string;
  name: string;
  email: string;
  role: string;
  banned: boolean | null;
};
type Batch = { id: string; name: string; orgName: string | null };
type Course = { id: string; title: string; certCode: string };
import type { InfoRequest } from "@/services/course-interest";
import type { Enrollment } from "@/services/roster";
import { Search, Users, Check } from "lucide-react";
type Member = { batchId: string; userId: string };

async function post(url: string, body: unknown) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Request failed");
  return data;
}

export default function PeopleManager({
  startOnBatches,
  canCreate,
  defaultPassword,
  users,
  batches,
  courses,
  grants,
  members,
  requests,
}: {
  startOnBatches: boolean;
  canCreate: boolean;
  defaultPassword?: string;
  users: U[];
  batches: Batch[];
  courses: Course[];
  grants: Enrollment[];
  members: Member[];
  requests: InfoRequest[];
}) {
  const router = useRouter();
  const [handling, setHandling] = useState("");
  const [adding, setAdding] = useState(false);
  const [tab, select] = useState(startOnBatches ? "Batches" : "Students");
  const [q, query] = useState("");
  const [course, filter] = useState("");
  const [resetTarget, reset] = useState<U | null>(null);
  const [access, setAccess] = useState<{
    target: AccessTarget;
    enable: boolean;
  } | null>(null);
  const [lms, filterLms] = useState<"" | "on" | "off">("");
  const [panel, open] = useState<"assign" | "enroll" | null>(null);
  const [placing, place] = useState<U | null>(null);
  function dismiss() {
    place(null);
    open(null);
    choose([]);
  }
  const [msg, note] = useState("");
  const [error, warn] = useState("");
  const [chosen, choose] = useState<string[]>([]);
  const [batch, setBatch] = useState(batches[0]?.id || "");
  const students = users.filter((u) => u.role === "student");
  const offIds = new Set(students.filter((u) => u.banned).map((u) => u.id));
  const assigned = new Set(members.map((m) => m.userId));
  const unassigned = students.filter((s) => !assigned.has(s.id));
  const sortedBatches = [...batches].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true }),
  );
  const byStudent = new Map<string, Enrollment[]>();
  for (const grant of grants) {
    if (course && grant.courseId !== course) continue;
    if (!byStudent.has(grant.userId)) byStudent.set(grant.userId, []);
    byStudent.get(grant.userId)!.push(grant);
  }
  const search = q.trim().toLowerCase();
  const shown = students.filter(
    (u) =>
      (!course || byStudent.has(u.id)) &&
      (!lms || (lms === "off") === !!u.banned) &&
      (u.name + " " + u.email).toLowerCase().includes(search),
  );
  const titles = new Map(courses.map((c) => [c.id, c.title]));
  function change(next: string) {
    select(next);
    choose([]);
    note("");
    warn("");
  }
  async function submit(form: FormData) {
    const data = Object.fromEntries(form);
    warn("");
    note("");
    switch (panel) {
      case "assign": {
        if (!placing) throw new Error("Choose a student.");
        await post("/api/studio/batches/assign", {
          id: data.id,
          userId: placing.id,
        });
        note("Student assigned.");
        break;
      }
      case "enroll": {
        const result = await post("/api/studio/provision", {
          ...data,
          courseIds: chosen,
          batchId: batch,
        });
        note(`${result.enrolled} new course grants.`);
        if (result.errors.length)
          warn(
            `${result.errors.length} skipped. ${result.errors.slice(0, 5).join(" ")}`,
          );
        break;
      }
    }
    dismiss();
    router.refresh();
  }
  const choices = (
    <fieldset
      className="field"
      style={{ border: 0, padding: 0, marginInline: 0 }}
    >
      <legend>Courses</legend>
      <div className="row">
        {courses.map((c) => (
          <button
            type="button"
            key={c.id}
            className="btn ghost small"
            aria-pressed={chosen.includes(c.id)}
            onClick={() =>
              choose(
                chosen.includes(c.id)
                  ? chosen.filter((x) => x !== c.id)
                  : [...chosen, c.id],
              )
            }
          >
            {chosen.includes(c.id) && <Check size={16} />}
            {c.title}
          </button>
        ))}
        {!courses.length && (
          <Link href="/studio/courses?new=1">Create your first course</Link>
        )}
      </div>
    </fieldset>
  );
  return (
    <>
      <div className="main-head">
        <h1>People</h1>
        {canCreate && (
          <button className="btn" onClick={() => setAdding(true)}>
            Add student
          </button>
        )}
        {canCreate && adding && (
          <Editor
            title="Add student"
            action="Create student login"
            close={() => setAdding(false)}
            save={async (data) => {
              await post("/api/studio/students", Object.fromEntries(data));
              setAdding(false);
              change("Students");
              query("");
              filter("");
              note("Student login created. Use Give access to assign courses.");
              router.refresh();
            }}
          >
            <label>
              Full name
              <input
                name="name"
                className="input"
                required
                maxLength={96}
                autoComplete="off"
              />
            </label>
            <label>
              Student email
              <input
                name="email"
                className="input"
                type="email"
                required
                autoComplete="off"
              />
            </label>
            <label>
              Temporary password
              <input
                name="password"
                className="input"
                required
                minLength={MIN_PASSWORD_LENGTH}
                maxLength={128}
                defaultValue={defaultPassword}
                autoComplete="off"
              />
              <small>
                The default password is filled in. Students must change it at
                first sign-in.
              </small>
            </label>
          </Editor>
        )}
      </div>
      <div className="row" style={{ marginBottom: 24 }}>
        {["Students", "Info requests", "Batches"].map((t) => (
          <button
            key={t}
            className="btn small ghost"
            aria-pressed={t === tab}
            onClick={() => change(t)}
          >
            {t}
            {t === "Info requests" ? ` (${requests.length})` : ""}
          </button>
        ))}
        {tab === "Students" && <GiveAccess initialCourse={course} />}
        {tab === "Batches" && (
          <>
            <BatchEditor
              onSaved={(id) => {
                setBatch(id);
                warn("");
                note("Batch created.");
              }}
            />
            {batches.length > 0 && (
              <button className="btn small" onClick={() => open("enroll")}>
                Enroll students
              </button>
            )}
          </>
        )}
      </div>
      {msg && (
        <p role="status" className="tag ok">
          {msg}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {tab === "Info requests" && (
        <section className="panel">
          <h2>Course inquiries</h2>
          {!requests.length ? (
            <p>No pending requests.</p>
          ) : (
            <>
              <p className="mut">
                Email the student, then mark the request as contacted. Course
                access is managed separately.
              </p>
              {requests.map((req) => (
                <div key={req.id} className="itemline inquiry-row">
                  <span>
                    <strong>{req.name}</strong>
                    <a
                      href={`mailto:${encodeURIComponent(req.email).replace("%40", "@")}?subject=${encodeURIComponent("Skilltimate: " + (req.title ?? "Course information"))}`}
                    >
                      {req.email}
                    </a>
                  </span>
                  <span>
                    <strong>
                      {req.title ??
                        (req.courseId
                          ? "Unavailable course"
                          : "Upcoming courses")}
                    </strong>
                    <small>
                      {new Date(req.createdAt).toLocaleDateString("en-GB", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                        timeZone: "Asia/Kolkata",
                      })}
                    </small>
                  </span>
                  <button
                    className="btn ghost"
                    disabled={!!handling}
                    onClick={async () => {
                      setHandling(req.id);
                      warn("");
                      note("");
                      try {
                        await post("/api/studio/course-interest", {
                          id: req.id,
                        });
                        note("Marked as contacted.");
                        router.refresh();
                      } catch (e) {
                        warn((e as Error).message);
                      } finally {
                        setHandling("");
                      }
                    }}
                  >
                    {handling === req.id ? "Saving…" : "Mark contacted"}
                  </button>
                </div>
              ))}
            </>
          )}
        </section>
      )}
      {tab === "Students" && (
        <>
          <div className="student-filters">
            <Search size={18} aria-hidden="true" />
            <input
              className="input"
              type="search"
              value={q}
              aria-label="Search students"
              placeholder="Find by name or email"
              onChange={(e) => query(e.target.value)}
            />
            <select
              aria-label="Filter by course"
              className="input"
              value={course}
              onChange={(e) => filter(e.target.value)}
            >
              <option value="">All courses</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by LMS access"
              className="input"
              value={lms}
              onChange={(e) => filterLms(e.target.value as "" | "on" | "off")}
            >
              <option value="">LMS on and off</option>
              <option value="on">LMS on ({students.length - offIds.size})</option>
              <option value="off">LMS off ({offIds.size})</option>
            </select>
          </div>
          {!shown.length ? (
            <p className="mut">
              {students.length
                ? "No matching students."
                : "An administrator can add a student login here."}
            </p>
          ) : (
            <div className="student-cards">
              {shown.map((u) => {
                const list = byStudent.get(u.id) ?? [];
                const parts = u.name.trim().split(/\s+/);
                const initials =
                  parts[0].slice(0, 1) +
                  (parts.length > 1 ? parts[parts.length - 1][0] : "");
                return (
                  <article
                    className="studentline"
                    key={u.id}
                    aria-label={u.name}
                    data-off={u.banned ? "" : undefined}
                  >
                    <div className="student-identity">
                      <span
                        className="student-initials"
                        aria-hidden="true"
                        data-tone={u.name.length % 5}
                      >
                        {initials.toUpperCase()}
                      </span>
                      <span>
                        <strong>{u.name}</strong>
                        <small>{u.email}</small>
                        {u.banned && <span className="lms-off">LMS off</span>}
                      </span>
                    </div>
                    <div className="student-courses">
                      {!list.length && <small>No assigned courses</small>}
                      {list.map((g) => {
                        const title =
                          titles.get(g.courseId) ?? "Unavailable course";
                        return (
                          <div className="enrol" key={g.courseId}>
                            <div>
                              <strong>{title}</strong>
                              {g.total ? (
                                <>
                                  <small>
                                    {g.completed} of {g.total} lessons complete
                                  </small>
                                  <progress
                                    value={g.completed}
                                    max={g.total}
                                    aria-label={`Lesson progress for ${title}`}
                                  />
                                </>
                              ) : (
                                <small>No lessons yet</small>
                              )}
                            </div>
                            {g.best === null ? (
                              <small>No exams submitted</small>
                            ) : (
                              <div>
                                <strong className="student-best">
                                  Best: {g.best}/1000
                                </strong>
                                <small>
                                  {g.attempts}{" "}
                                  {g.attempts === 1 ? "exam" : "exams"}{" "}
                                  submitted
                                </small>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    {canCreate && (
                      <div className="student-actions">
                        <button
                          type="button"
                          className="edit-symbol reset-key"
                          aria-label={`Reset password for ${u.name}`}
                          title="Reset password"
                          onClick={() => reset(u)}
                        >
                          <KeyRound size={18} />
                        </button>
                        <button
                          type="button"
                          className="edit-symbol access-key"
                          data-enable={u.banned ? "" : undefined}
                          aria-label={`${u.banned ? "Enable" : "Disable"} LMS for ${u.name}`}
                          title={u.banned ? "Enable LMS" : "Disable LMS"}
                          onClick={() =>
                            setAccess({
                              target: { kind: "student", ...u },
                              enable: !!u.banned,
                            })
                          }
                        >
                          {u.banned ? <Power size={18} /> : <PowerOff size={18} />}
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
          {canCreate && resetTarget && (
            <ResetStudentPassword
              student={resetTarget}
              close={() => reset(null)}
            />
          )}
          <h2 className="subhead">Staff</h2>
          {users
            .filter((u) => u.role !== "student")
            .map((u) => (
              <div key={u.id} className="itemline">
                <Users size={20} />
                <span>
                  <strong>{u.name}</strong>
                  <small>{u.email}</small>
                </span>
                <span className="tag">{u.role}</span>
              </div>
            ))}
        </>
      )}
      {canCreate && access && (
        <StudentAccess
          target={access.target}
          enable={access.enable}
          close={() => setAccess(null)}
          done={(changed) => {
            const { target, enable } = access;
            setAccess(null);
            warn("");
            note(
              target.kind === "student"
                ? `LMS ${enable ? "enabled" : "disabled"} for ${target.name}.`
                : `LMS ${enable ? "enabled" : "disabled"} for ${changed} ${changed === 1 ? "student" : "students"} in ${target.name}.`,
            );
            router.refresh();
          }}
        />
      )}
      {panel === "assign" && placing && (
        <Editor
          title="Assign batch"
          action="Assign batch"
          close={dismiss}
          save={submit}
        >
          <p>
            <strong>{placing.name}</strong>
            <br />
            {placing.email}
          </p>
          <label>
            Batch
            <select className="input" name="id" required defaultValue="">
              <option disabled value="">
                Choose a batch
              </option>
              {sortedBatches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                  {b.orgName ? ` · ${b.orgName}` : ""}
                </option>
              ))}
            </select>
          </label>
          <p className="mut">
            The student can take exams assigned to this batch. Course access
            won’t change.
          </p>
        </Editor>
      )}
      {tab === "Batches" && (
        <section className="batch-directory">
          <h2>Batches</h2>
          <p className="mut">
            {students.length} {students.length === 1 ? "student" : "students"} ·{" "}
            {students.length - unassigned.length} assigned · {unassigned.length}{" "}
            unassigned
          </p>
          {unassigned.length > 0 && (
            <details className="batch-pending" open={unassigned.length <= 5}>
              <summary>Unassigned students ({unassigned.length})</summary>
              {!batches.length && <p>Create a batch to assign students.</p>}
              {unassigned.map((u) => (
                <div key={u.id} className="itemline">
                  <span>
                    <strong>{u.name}</strong>
                    <small>{u.email}</small>
                  </span>
                  {batches.length > 0 && (
                    <button
                      className="btn small"
                      onClick={() => {
                        place(u);
                        open("assign");
                      }}
                    >
                      Assign batch
                    </button>
                  )}
                </div>
              ))}
            </details>
          )}
          {sortedBatches.map((b) => {
            const inBatch = members.filter((m) => m.batchId === b.id);
            const count = inBatch.length;
            const enrolled = inBatch.filter((m) =>
              students.some((s) => s.id === m.userId),
            );
            const off = enrolled.filter((m) => offIds.has(m.userId)).length;
            const on = enrolled.length - off;
            return (
              <div key={b.id} className="itemline batch-row">
                <Link
                  href={"/studio/people/" + encodeURIComponent(b.id)}
                  className="batch-link"
                >
                  <span>
                    <strong>{b.name}</strong>
                    <small>
                      {b.orgName ? `${b.orgName} · ` : ""}
                      {count} {count === 1 ? "member" : "members"}
                      {off > 0 && ` · LMS off for ${off === enrolled.length ? "all" : off}`}
                    </small>
                  </span>
                  <span>Gradebook</span>
                </Link>
                {canCreate && on + off > 0 && (
                  <div className="student-actions">
                    {off > 0 && (
                      <button
                        type="button"
                        className="edit-symbol access-key"
                        data-enable=""
                        aria-label={`Enable LMS for batch: ${b.name}`}
                        title="Enable LMS for this batch"
                        onClick={() =>
                          setAccess({
                            target: { kind: "batch", id: b.id, name: b.name, count: off },
                            enable: true,
                          })
                        }
                      >
                        <Power size={18} />
                      </button>
                    )}
                    {on > 0 && (
                      <button
                        type="button"
                        className="edit-symbol access-key"
                        aria-label={`Disable LMS for batch: ${b.name}`}
                        title="Disable LMS for this batch"
                        onClick={() =>
                          setAccess({
                            target: { kind: "batch", id: b.id, name: b.name, count: on },
                            enable: false,
                          })
                        }
                      >
                        <PowerOff size={18} />
                      </button>
                    )}
                  </div>
                )}
                <BatchEditor
                  batch={b}
                  onSaved={() => {
                    warn("");
                    note("Batch updated.");
                  }}
                />
              </div>
            );
          })}
        </section>
      )}
      {panel === "enroll" && (
        <Editor
          title="Enroll students"
          action="Enroll students"
          close={dismiss}
          save={submit}
          disabled={!chosen.length || !batch}
        >
          <p>
            Paste names and emails from a spreadsheet. Ask an administrator to
            add any missing logins first.
          </p>
          <label className="field">
            Batch
            <select
              className="input"
              value={batch}
              onChange={(e) => setBatch(e.target.value)}
            >
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          {choices}
          <label className="field">
            One student per row
            <textarea
              name="csv"
              placeholder="Name,email"
              className="input"
              required
            />
          </label>
        </Editor>
      )}
    </>
  );
}
