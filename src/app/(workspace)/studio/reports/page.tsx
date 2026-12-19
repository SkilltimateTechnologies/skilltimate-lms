import AttemptLog from "@/components/studio/AttemptLog";
import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRole } from "@/lib/session";
import { studentReport, type ReportView } from "@/services/reports";
import ReportBrand from "@/components/ReportBrand";
export const metadata = { title: "Reports · Studio" };
export default async function Reports({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { user } = await requireRole("admin", "instructor");
  const params = await searchParams;
  const view: ReportView =
    params.view === "exams" || params.view === "practice" ? params.view : "courses";
  const exams = view === "exams";
  const practice = view === "practice";
  const title = { courses: "Course progress", exams: "Exam results", practice: "Practice" }[view];
  const pick = (key: string) =>
    typeof params[key] === "string" ? params[key] : "";
  const filters = {
    course: pick("course"),
    student: pick("student"),
    batch: pick("batch"),
    lms: ["on", "off"].includes(pick("lms")) ? pick("lms") : "",
  };
  const [courses, students, batches, rows] = await Promise.all([
    db
      .select({ id: schema.courses.id, name: schema.courses.title })
      .from(schema.courses)
      .orderBy(asc(schema.courses.title)),
    db
      .select({
        id: schema.user.id,
        name: schema.user.name,
        email: schema.user.email,
        banned: schema.user.banned,
      })
      .from(schema.user)
      .where(eq(schema.user.role, "student"))
      .orderBy(asc(schema.user.name)),
    db
      .select({ id: schema.batches.id, name: schema.batches.name })
      .from(schema.batches)
      .orderBy(asc(schema.batches.name)),
    studentReport(user, view, filters),
  ]);
  const menus = [
    { id: "course", label: "Course", all: "All courses", items: courses },
    { id: "batch", label: "Batch", all: "All batches", items: batches },
    {
      id: "student",
      label: "Student",
      all: "All students",
      items: students.map((s) => ({
        id: s.id,
        name: `${s.name} · ${s.email}${s.banned ? " · LMS off" : ""}`,
      })),
    },
    {
      id: "lms",
      label: "LMS access",
      all: "LMS on and off",
      items: [
        { id: "on", name: `LMS on (${students.filter((s) => !s.banned).length})` },
        { id: "off", name: `LMS off (${students.filter((s) => s.banned).length})` },
      ],
    },
  ] as const;
  const visible = menus;
  const criteria = visible.flatMap((m) =>
    filters[m.id]
      ? [
          m.items.find((i) => i.id === filters[m.id])?.name ??
            "Unavailable selection",
        ]
      : [],
  );
  function link(to: ReportView) {
    const q = new URLSearchParams();
    if (to !== "courses") q.set("view", to);
    for (const key of ["course", "student", "batch", "lms"] as const)
      if (filters[key]) q.set(key, filters[key]);
    return "/studio/reports" + (q.size ? "?" + q : "");
  }
  const date = (ms: number) =>
    new Date(ms).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Kolkata",
    });
  const columns = practice
    ? ["Student", "Practice test", "Attempts", "Best score", "Latest", "Result"]
    : exams
      ? ["Student", "Exam", "Submitted", "Score", "Result"]
      : ["Student", "Course", "Lessons", "Progress", "Attempts", "Best score"];
  const count = new Set(rows.map((row) => row.userId)).size;
  const finished = rows.filter((row) =>
    "latest" in row
      ? row.best >= row.pass
      : "attemptId" in row
        ? row.passed
        : row.total > 0 && row.completed === row.total,
  ).length;
  const counts = [
    [count, "Students"],
    practice
      ? [rows.reduce((n, row) => n + ("latest" in row ? row.attempts : 0), 0), "Attempts"]
      : [rows.length, exams ? "Submissions" : "Course records"],
    [finished, practice ? "Passed (best score)" : exams ? "Passed" : "Completed"],
  ] as const;
  return (
    <div className="report-work">
      <h1 className="screen-only">Reports</h1>
      <nav className="report-tabs screen-only" aria-label="Report type">
        <Link aria-current={view === "courses" ? "page" : undefined} href={link("courses")}>
          Course progress
        </Link>
        <Link aria-current={exams ? "page" : undefined} href={link("exams")}>
          Exam results
        </Link>
        <Link aria-current={practice ? "page" : undefined} href={link("practice")}>
          Practice
        </Link>
      </nav>
      <form
        className="report-filter screen-only"
        key={JSON.stringify(filters) + view}
        method="get"
        action="/studio/reports"
      >
        <input type="hidden" name="view" value={view} />
        {visible.map((m) => (
          <label key={m.id}>
            {m.label}
            <select className="input" name={m.id} defaultValue={filters[m.id]}>
              <option value="">{m.all}</option>
              {m.items.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </select>
          </label>
        ))}
        <button className="btn">Apply</button>
        <Link
          className="btn ghost"
          href={view === "courses" ? "/studio/reports" : `/studio/reports?view=${view}`}
        >
          Reset
        </Link>
      </form>
      <article className="report-page">
        <ReportBrand caption={"Student report · " + date(Date.now())} />
        <h2>{title}</h2>
        <p className="report-scope">
          {criteria.join(" / ") || "All students · All courses"}
        </p>
        <div className="report-counts">
          {counts.map(([n, label]) => (
            <div key={label}>
              <b>{n}</b>
              {label}
            </div>
          ))}
        </div>
        {rows.length ? (
          <div className="report-scroll">
            <table className="report-grid">
              <thead>
                <tr>
                  {columns.map((c) => (
                    <th key={c}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr key={i}>
                    <td>
                      <strong>{row.name}</strong>
                      <small>{row.email}</small>
                    </td>
                    {"latest" in row ? (
                      <>
                        <td data-label={columns[1]}>
                          {row.exam}
                          <small>{row.code}</small>
                        </td>
                        <td data-label={columns[2]}>{row.attempts}</td>
                        <td data-label={columns[3]}>{row.best}/1000</td>
                        <td data-label={columns[4]}>
                          {row.latest}/1000
                          <small>{date(row.last)}</small>
                        </td>
                        <td data-label={columns[5]}>
                          <span className={row.best >= row.pass ? "tag ok" : "tag warn"}>
                            {row.best >= row.pass ? "Passed" : "Below pass mark"}
                          </span>
                        </td>
                      </>
                    ) : "attemptId" in row ? (
                      <>
                        <td data-label={columns[1]}>
                          {row.exam}
                          <small>{row.code}</small>
                          {user.role === "admin" && (
                            <AttemptLog
                              key={row.attemptId}
                              attemptId={row.attemptId}
                              name={row.name}
                              exam={row.exam}
                            />
                          )}
                        </td>
                        <td data-label={columns[2]}>{date(row.submitted)}</td>
                        <td data-label={columns[3]}>{row.score}/1000</td>
                        <td data-label={columns[4]}>
                          <span className={row.passed ? "tag ok" : "tag warn"}>
                            {row.passed ? "Passed" : "Below pass mark"}
                          </span>
                        </td>
                      </>
                    ) : (
                      <>
                        <td data-label={columns[1]}>
                          {row.course}
                          <small>{row.code}</small>
                        </td>
                        <td data-label={columns[2]}>
                          {row.completed} / {row.total}
                        </td>
                        <td data-label={columns[3]}>
                          {!row.total
                            ? "No lessons"
                            : row.completed === row.total
                              ? "Complete"
                              : row.started
                                ? Math.floor(
                                    (100 * row.completed) / row.total,
                                  ) + "%"
                                : "Not started"}
                        </td>
                        <td data-label={columns[4]}>{row.attempts}</td>
                        <td data-label={columns[5]}>
                          {row.best === null ? "—" : row.best + "/1000"}
                        </td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="report-empty">
            {practice
              ? "No practice tests submitted for this selection."
              : exams
                ? "No student exams submitted for this selection."
                : "No matching enrollments or course activity."}
          </p>
        )}
        <p className="report-foot">
          {practice
            ? "One row per student and practice test. Best score decides the result; Latest is the most recent submission."
            : exams
              ? "Only submitted fixed exams are included. Practice tests are under Practice."
              : "Includes course assignments and recorded learning activity."}{" "}
          Staff activity is excluded.
        </p>
      </article>
    </div>
  );
}
