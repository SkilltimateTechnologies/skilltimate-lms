import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRole } from "@/lib/session";
import { studentReport } from "@/services/reports";
import ReportBrand from "@/components/ReportBrand";
export const metadata = { title: "Reports · Studio" };
export default async function Reports({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { user } = await requireRole("admin", "instructor");
  const params = await searchParams;
  const view = params.view === "exams" ? "exams" : "courses";
  const exams = view === "exams";
  const pick = (key: string) =>
    typeof params[key] === "string" ? params[key] : "";
  const filters = {
    course: pick("course"),
    student: pick("student"),
    batch: pick("batch"),
    mode:
      exams && ["practice", "simulation"].includes(pick("mode"))
        ? pick("mode")
        : "",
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
        name: `${s.name} · ${s.email}`,
      })),
    },
    {
      id: "mode",
      label: "Type",
      all: "Both types",
      items: [
        { id: "practice", name: "Practice" },
        { id: "simulation", name: "Mock" },
      ],
    },
  ] as const;
  const visible = menus.filter((m) => exams || m.id !== "mode");
  const criteria = visible.flatMap((m) =>
    filters[m.id]
      ? [
          m.items.find((i) => i.id === filters[m.id])?.name ??
            "Unavailable selection",
        ]
      : [],
  );
  function link(to: string) {
    const q = new URLSearchParams();
    if (to === "exams") q.set("view", "exams");
    for (const key of ["course", "student", "batch"] as const)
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
  const columns = exams
    ? ["Student", "Exam", "Type", "Submitted", "Score", "Result"]
    : ["Student", "Course", "Lessons", "Progress", "Attempts", "Best score"];
  const count = new Set(rows.map((row) => row.userId)).size;
  const finished = rows.filter((row) =>
    "exam" in row ? row.passed : row.total > 0 && row.completed === row.total,
  ).length;
  return (
    <div className="report-work">
      <h1 className="screen-only">Reports</h1>
      <nav className="exam-select screen-only" aria-label="Report type">
        <Link aria-current={!exams ? "page" : undefined} href={link("courses")}>
          Course progress
        </Link>
        <Link aria-current={exams ? "page" : undefined} href={link("exams")}>
          Exam results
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
          href={exams ? "/studio/reports?view=exams" : "/studio/reports"}
        >
          Reset
        </Link>
      </form>
      <article className="report-page">
        <ReportBrand caption={"Student report · " + date(Date.now())} />
        <h2>{exams ? "Exam results" : "Course progress"}</h2>
        <p className="report-scope">
          {criteria.join(" / ") || "All students · All courses"}
        </p>
        <div className="report-counts">
          {[
            [count, "Students"],
            [rows.length, exams ? "Submissions" : "Course records"],
            [finished, exams ? "Passed" : "Completed"],
          ].map(([n, label]) => (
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
                    {"exam" in row ? (
                      <>
                        <td data-label={columns[1]}>
                          {row.exam}
                          <small>{row.code}</small>
                        </td>
                        <td data-label={columns[2]}>
                          {row.mode === "practice" ? "Practice" : "Mock"}
                        </td>
                        <td data-label={columns[3]}>{date(row.submitted)}</td>
                        <td data-label={columns[4]}>{row.score}/1000</td>
                        <td data-label={columns[5]}>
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
            {exams
              ? "No student exams submitted for this selection."
              : "No matching enrollments or course activity."}
          </p>
        )}
        <p className="report-foot">
          {exams
            ? "Only submitted practice and mock exams are included."
            : "Includes course assignments and recorded learning activity."}{" "}
          Staff activity is excluded.
        </p>
      </article>
    </div>
  );
}
