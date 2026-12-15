"use client";
import { useEffect, useState } from "react";
import { RefreshCw, Radio, Search } from "lucide-react";
import Link from "next/link";
import { examDate, scheduleLabel } from "@/lib/exam-time";
import type { MonitorSnapshot } from "@/services/monitor";
const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});
const time = (ms: number | null) => (ms ? clock.format(ms) : "—");
type Row = MonitorSnapshot["rows"][number];
const tests: Record<string, (r: Row) => boolean> = {
  "All students": () => true,
  Online: (r) => r.connection !== "Offline",
  "Exam client": (r) => r.connection === "Exam client",
  Offline: (r) => r.connection === "Offline",
  "Not started": (r) => r.startedAt === null,
  Started: (r) => r.startedAt !== null,
  Writing: (r) => r.state === "Writing",
  Disconnected: (r) => r.state === "Disconnected",
  Submitted: (r) => r.submittedAt !== null,
};
export default function LiveMonitor({ initial }: { initial: MonitorSnapshot }) {
  const [data, setData] = useState(initial),
    [selected, select] = useState(initial.exam?.id ?? "all"),
    [query, search] = useState(""),
    [filter, setFilter] = useState("All students"),
    [error, setError] = useState(""),
    [retry, refresh] = useState(0);
  useEffect(() => {
    let active = true,
      loading = false;
    const controller = new AbortController();
    async function load() {
      if (document.hidden || loading) return;
      loading = true;
      try {
        const res = await fetch("/api/studio/monitor", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ exam: selected }),
          cache: "no-store",
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(9000),
          ]),
        });
        if (!active) return;
        if (res.status === 401 || res.status === 403) {
          window.location.replace("/studio");
          return;
        }
        if (res.status === 404) {
          select("all");
          setFilter("All students");
          return;
        }
        if (!res.ok) throw Error();
        const snapshot = await res.json();
        if (active) {
          setData(snapshot);
          setError("");
        }
      } catch {
        if (active)
          setError(
            "Updates paused. Showing the last successful check. Retrying automatically.",
          );
      } finally {
        loading = false;
      }
    }
    void load();
    const tick = setInterval(load, 10000);
    document.addEventListener("visibilitychange", load);
    return () => {
      active = false;
      controller.abort();
      clearInterval(tick);
      document.removeEventListener("visibilitychange", load);
    };
  }, [selected, retry]);
  const { exam, exams, now, rows } = data;
  const waiting = selected !== (exam?.id ?? "all");
  const chips = exam
    ? [
        "All students",
        "Online",
        "Not started",
        "Started",
        "Writing",
        "Disconnected",
        "Submitted",
      ]
    : ["All students", "Online", "Exam client", "Offline"];
  const text = query.trim().toLowerCase();
  const matches = rows.filter(
    (row) =>
      tests[filter](row) &&
      `${row.name} ${row.batch ?? ""} ${row.connection} ${row.state}`
        .toLowerCase()
        .includes(text),
  );
  return (
    <div className="monitor">
      <header>
        <h1>Live monitor</h1>
        <button className="btn ghost" onClick={() => refresh((x) => x + 1)}>
          <RefreshCw size={16} />
          Refresh
        </button>
      </header>
      <section className="mon-head">
        <label>
          Exam
          <select
            className="input"
            value={selected}
            onChange={(e) => {
              select(e.target.value);
              setFilter("All students");
              search("");
            }}
          >
            <option value="all">All students · LMS activity</option>
            {exams.map((x) => (
              <option key={x.id} value={x.id}>
                {x.title} · {examDate(x.startsAt!)} IST
              </option>
            ))}
          </select>
        </label>
        {!waiting && (
          <div>
            <b>
              {exam
                ? now < exam.startsAt!
                  ? "Upcoming"
                  : now >= exam.endsAt!
                    ? "Ended"
                    : "In progress"
                : "Across Learn"}
            </b>
            <span>
              {exam
                ? scheduleLabel(exam.startsAt, exam.endsAt)
                : "Select an exam to see attendance and progress."}
            </span>
          </div>
        )}
        <div className="mon-sync">
          <b>
            <Radio size={17} />
            {error ? "Paused" : `Checked ${time(now)} IST`}
          </b>
          <span>Updates every 10 seconds</span>
        </div>
      </section>
      {error && <p role="alert">{error}</p>}
      {!exams.length && (
        <p>
          No published exams are scheduled.{" "}
          <Link href="/studio/exams">Schedule an exam</Link>
        </p>
      )}
      {waiting ? (
        <p role="status">Loading roster…</p>
      ) : (
        <>
          <div className="mon-tabs" role="group" aria-label="Filter roster">
            {chips.map((label) => (
              <button
                key={label}
                type="button"
                aria-pressed={filter === label}
                onClick={() => setFilter(label)}
              >
                {label} <b>{rows.filter(tests[label]).length}</b>
              </button>
            ))}
          </div>
          <div className="mon-find">
            <label>
              <Search size={18} />
              <input
                type="search"
                aria-label="Search students"
                placeholder="Search name, batch or status"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            </label>
            <span>
              {matches.length} of {rows.length} students
            </span>
          </div>
          <div className="mon-list">
            <table>
              <thead>
                <tr>
                  <th>Student</th>
                  <th>Connection</th>
                  {exam && (
                    <>
                      <th>Exam status</th>
                      <th>Answered</th>
                      <th>Started</th>
                      <th>Submitted</th>
                    </>
                  )}
                  <th>Last seen</th>
                </tr>
              </thead>
              <tbody>
                {matches.map((r) => (
                  <tr key={r.id}>
                    <th scope="row">
                      {r.name}
                      <small>{r.batch || "No batch"}</small>
                    </th>
                    <td data-label="Connection">
                      <span
                        className="mon-signal"
                        data-on={r.connection !== "Offline"}
                      >
                        {r.connection}
                      </span>
                    </td>
                    {exam && (
                      <>
                        <td data-label="Status">
                          <span className="mon-status" data-state={r.state}>
                            {r.state}
                          </span>
                        </td>
                        <td
                          data-label="Answered"
                          title={
                            r.lastSave
                              ? `Last answer at ${time(r.lastSave)} IST`
                              : undefined
                          }
                        >
                          {r.total ? `${r.answered} / ${r.total}` : "—"}
                        </td>
                        <td data-label="Started">{time(r.startedAt)}</td>
                        <td data-label="Submitted">{time(r.submittedAt)}</td>
                      </>
                    )}
                    <td
                      data-label="Last seen"
                      title={
                        r.lastSeen ? examDate(r.lastSeen) + " IST" : undefined
                      }
                    >
                      {time(r.lastSeen)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!matches.length && (
              <p>
                {rows.length
                  ? "No students match these filters."
                  : "No students in this audience."}
              </p>
            )}
          </div>
          <p className="mut">
            All times in IST. Online means Learn or the exam client checked in
            within the last minute. A missing client signal can mean a network
            interruption.
          </p>
        </>
      )}
    </div>
  );
}
