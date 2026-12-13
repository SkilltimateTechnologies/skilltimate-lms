"use client";
import Editor from "@/app/studio/bank/Editor";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type U = { id: string; name: string; email: string; role: string };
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

type Invite = {
  id: string;
  code: string;
  courseIds: string[];
  usedCount: number;
  maxUses: number;
  expiresAt: number | null;
};
export default function PeopleManager({
  canCreate,
  users,
  batches,
  courses,
  grants,
  members,
  invites,
  requests,
}: {
  canCreate: boolean;
  users: U[];
  batches: Batch[];
  courses: Course[];
  grants: Enrollment[];
  members: Member[];
  invites: Invite[];
  requests: InfoRequest[];
}) {
  const router = useRouter();
  const [handling, setHandling] = useState("");
  const [adding, setAdding] = useState(false);
  const [tab, select] = useState("Students");
  const [q, query] = useState("");
  const [course, filter] = useState("");
  const [panel, open] = useState<
    "access" | "invite" | "batch" | "enroll" | null
  >(null);
  function dismiss() {
    open(null);
    choose([]);
  }
  const [msg, note] = useState("");
  const [error, warn] = useState("");
  const [chosen, choose] = useState<string[]>([]);
  const [batch, setBatch] = useState(batches[0]?.id || "");
  const students = users.filter((u) => u.role === "student");
  const shown = students.filter(
    (u) =>
      (u.name + " " + u.email).toLowerCase().includes(q.toLowerCase().trim()) &&
      (!course ||
        grants.some((g) => g.userId === u.id && g.courseId === course)),
  );
  const label = (id: string) =>
    courses.find((c) => c.id === id)?.title ?? "Unavailable course";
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
      case "access":
        await post("/api/studio/grants", data);
        note("Course access granted.");
        break;
      case "invite":
        await post("/api/studio/invites", {
          ...data,
          courseIds: chosen,
          maxUses: Number(data.maxUses),
        });
        note("Invite code created. Share it only with the intended students.");
        break;
      case "batch": {
        const result = await post("/api/studio/batches", data);
        setBatch(result.id);
        note("Batch created.");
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
              Initial password
              <input
                name="password"
                className="input"
                required
                minLength={15}
                maxLength={128}
                type="password"
                autoComplete="new-password"
              />
              <small>
                Use 15 or more characters. Share privately and ask the student
                to change it in Account.
              </small>
            </label>
          </Editor>
        )}
      </div>
      <div className="row" style={{ marginBottom: 24 }}>
        {["Students", "Info requests", "Invite codes", "Batches"].map((t) => (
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
        {tab === "Students" && (
          <button className="btn small" onClick={() => open("access")}>
            Give access
          </button>
        )}
        {tab === "Invite codes" && (
          <button className="btn small" onClick={() => open("invite")}>
            New invite
          </button>
        )}
        {tab === "Batches" && (
          <>
            <button className="btn small" onClick={() => open("batch")}>
              New batch
            </button>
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
          <div className="row" style={{ marginBottom: 18 }}>
            <Search size={19} />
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
          </div>
          {!shown.length ? (
            <p className="mut">
              {students.length
                ? "No matching students."
                : "An administrator can add a student login here."}
            </p>
          ) : (
            <div className="lined">
              {shown.map((u) => {
                const list = grants.filter(
                  (g) =>
                    g.userId === u.id && (!course || g.courseId === course),
                );
                return (
                  <article className="studentline" key={u.id}>
                    <div>
                      <strong>{u.name}</strong>
                      <small>{u.email}</small>
                    </div>
                    <div>
                      {!list.length && <small>No assigned courses</small>}
                      {list.map((g) => (
                        <div className="enrol" key={g.courseId}>
                          <span>
                            {label(g.courseId)}
                            <small>
                              {g.completed} of {g.total} lessons complete
                            </small>
                            <progress
                              value={g.completed}
                              max={g.total || 1}
                              aria-label="Lesson progress"
                            />
                          </span>
                          <small>
                            {g.best === null
                              ? "No exams submitted"
                              : `Best: ${g.best}/1000 · ${g.attempts} submitted`}
                          </small>
                        </div>
                      ))}
                    </div>
                  </article>
                );
              })}
            </div>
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
      {panel === "access" && (
        <Editor
          title="Give a student access"
          action="Grant access"
          close={dismiss}
          save={submit}
          disabled={!courses.length || !students.length}
        >
          <p>
            {!students.length
              ? "Add a student before assigning access."
              : !courses.length
                ? "Create a course first."
                : "Choose a student and the course they should be able to open."}
          </p>
          <label className="field">
            Student
            <select name="userId" defaultValue="" className="input" required>
              <option disabled value="">
                Select a student
              </option>
              {students.map((u) => (
                <option value={u.id} key={u.id}>
                  {u.name} ({u.email})
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Course
            <select name="courseId" className="input" required>
              {courses.map((c) => (
                <option value={c.id} key={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </label>
        </Editor>
      )}
      {panel === "invite" && (
        <Editor
          title="New invite"
          action="Create invite"
          close={dismiss}
          save={submit}
          disabled={!chosen.length}
        >
          <p>
            Students enter the code on their Courses page to join the selected
            courses.
          </p>
          <label className="field">
            Access code
            <input
              name="code"
              className="input"
              required
              minLength={4}
              maxLength={64}
              placeholder="e.g. AI-FOUNDATIONS-26"
            />
          </label>
          {choices}
          <label className="field">
            Number of places
            <input
              className="input"
              type="number"
              min={1}
              max={100000}
              defaultValue={50}
              name="maxUses"
              required
            />
          </label>
        </Editor>
      )}
      {tab === "Invite codes" && (
        <div>
          <h2>Issued codes</h2>
          {!invites.length && <p>No codes yet.</p>}
          {invites.map((i) => (
            <div className="itemline" key={i.id}>
              <span>
                <strong>{i.code}</strong>
                <small>{i.courseIds.map(label).join(", ")}</small>
              </span>
              <span className="tag">
                {i.usedCount}/{i.maxUses} used
              </span>
            </div>
          ))}
        </div>
      )}
      {panel === "batch" && (
        <Editor
          title="New batch"
          action="Create batch"
          close={dismiss}
          save={submit}
        >
          <label>
            Batch name
            <input name="name" className="input" required />
          </label>
          <label>
            College (optional)
            <input name="orgName" className="input" />
          </label>
        </Editor>
      )}
      {tab === "Batches" && (
        <div>
          <h2>Batches</h2>
          <p>Group students by college or training cohort.</p>
          {batches.map((b) => (
            <Link
              className="itemline"
              key={b.id}
              href={"/studio/people/" + b.id}
            >
              <span>
                <strong>{b.name}</strong>
                <small>
                  {b.orgName} ·{" "}
                  {members.filter((m) => m.batchId === b.id).length} members
                </small>
              </span>
              Gradebook
            </Link>
          ))}
        </div>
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
