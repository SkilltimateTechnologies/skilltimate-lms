"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type U = { id: string; name: string; email: string; role: string };
type Batch = { id: string; name: string; orgName: string | null };
type Course = { id: string; title: string; certCode: string };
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
  users,
  batches,
  courses,
  grants,
  members,
  invites,
}: {
  users: U[];
  batches: Batch[];
  courses: Course[];
  grants: Enrollment[];
  members: Member[];
  invites: Invite[];
}) {
  const router = useRouter();
  const [tab, select] = useState("Students");
  const [q, query] = useState("");
  const [course, filter] = useState("");
  const [busy, setBusy] = useState(false);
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
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    warn("");
    note("");
    setBusy(true);
    try {
      if (tab === "Give access") {
        await post("/api/studio/grants", data);
        note("Course access granted.");
      }
      if (tab === "Invite codes") {
        await post("/api/studio/invites", {
          ...data,
          courseIds: chosen,
          maxUses: Number(data.maxUses),
        });
        note("Invite code created. Share it only with the intended students.");
        choose([]);
      }
      if (tab === "Batches") {
        if (data.name) {
          const r = await post("/api/studio/batches", data);
          setBatch(r.id);
          note("Batch created.");
        } else {
          const r = await post("/api/studio/provision", {
            ...data,
            courseIds: chosen,
            batchId: batch,
          });
          note(`${r.enrolled} new course grants.`);
          if (r.errors.length) {
            warn(
              `${r.errors.length} skipped. ${r.errors.slice(0, 5).join(" ")}`,
            );
            router.refresh();
            return;
          }
        }
      }
      form.reset();
      router.refresh();
    } catch (e) {
      warn((e as Error).message);
    } finally {
      setBusy(false);
    }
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
      </div>
      <div className="row" style={{ marginBottom: 24 }}>
        {["Students", "Give access", "Invite codes", "Batches"].map((t) => (
          <button
            key={t}
            disabled={busy}
            className="btn small ghost"
            aria-pressed={t === tab}
            onClick={() => change(t)}
          >
            {t}
          </button>
        ))}
      </div>
      {msg && (
        <p role="status" className="tag ok">
          {msg}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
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
                : "Share an invite code with students after they create an account."}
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
      {tab === "Give access" && (
        <form className="panel" style={{ maxWidth: 690 }} onSubmit={submit}>
          <h2>Give a student access</h2>
          <p>
            Choose a registered student. For a whole class, create an invite
            code instead.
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
          <button
            className="btn"
            disabled={busy || !courses.length || !students.length}
          >
            Give access
          </button>
        </form>
      )}
      {tab === "Invite codes" && (
        <div className="split">
          <form className="panel" onSubmit={submit}>
            <h2>Create an invite</h2>
            <p>
              Students enter this code under My learning to join the courses you
              select.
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
            <button className="btn" disabled={!chosen.length || busy}>
              Create invite
            </button>
          </form>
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
        </div>
      )}
      {tab === "Batches" && (
        <div className="split">
          <div>
            <h2>Batches</h2>
            <p>Group students by college or training cohort.</p>
            <form className="row" onSubmit={submit}>
              <input
                name="name"
                placeholder="Batch name"
                aria-label="Batch name"
                required
                className="input"
              />
              <input
                name="orgName"
                aria-label="College"
                placeholder="College (optional)"
                className="input"
              />
              <button disabled={busy} className="btn">
                Create batch
              </button>
            </form>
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
          {batches.length > 0 && (
            <form className="panel" onSubmit={submit}>
              <h2>Enroll registered students</h2>
              <p>
                Paste names and emails from a spreadsheet. New students should
                create their own account first.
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
              <button className="btn" disabled={!chosen.length || busy}>
                Enroll students
              </button>
            </form>
          )}
        </div>
      )}
    </>
  );
}
