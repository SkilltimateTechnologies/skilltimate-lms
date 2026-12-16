"use client";
import { useEffect, useState } from "react";
import { RefreshCw, Radio, Search } from "lucide-react";
import { examDate, scheduleLabel } from "@/lib/exam-time";
import AttemptLog from "@/components/studio/AttemptLog";
import { activityLabels } from "@/lib/exam-activity";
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
  Assigned: () => true,
  Alerts: (r) => !!r.alert,
  Online: (r) => r.connection !== "Offline",
  "Not started": (r) => r.startedAt === null,
  Started: (r) => r.startedAt !== null,
  Writing: (r) => r.state === "Writing",
  Disconnected: (r) => r.state === "Disconnected",
  Submitted: (r) => r.submittedAt !== null,
};
export default function LiveMonitor({ initial }: { initial: MonitorSnapshot }) {
  const [data, setData] = useState(initial),
    [selected, select] = useState(initial.exam?.id ?? "current"),
    [query, search] = useState(""),
    [filter, setFilter] = useState("Assigned"),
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
        if (!res.ok) throw Error();
        const snapshot: MonitorSnapshot = await res.json();
        if (active) {
          const next = snapshot.exam?.id ?? "current";
          if (selected !== next) {
            select(next);
            search("");
            setFilter("Assigned");
          }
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
  const waiting = selected !== (exam?.id ?? "current");
  useEffect(() => {
    if (!exam?.endsAt) return;
    const until = exam.endsAt - now;
    const timer = setTimeout(
      () => {
        setData({ now: now + until, exams: [], exam: null, rows: [] });
        select("current");
        search("");
        setFilter("Assigned");
        refresh((x) => x + 1);
      },
      Math.max(0, until),
    );
    return () => clearTimeout(timer);
  }, [exam, now]);
  const chips = [
    "Assigned",
    "Alerts",
    "Online",
    "Not started",
    "Started",
    "Writing",
    "Disconnected",
    "Submitted",
  ];
  const alerts = rows.filter(tests.Alerts);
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
      {error && <p role="alert">{error}</p>}
      {!exam ? (
        <section className="mon-head" role="status">
          <Radio aria-hidden="true" size={24} />
          <div>
            <b>No exams currently running</b>
            <span>This page updates automatically.</span>
          </div>
        </section>
      ) : (
        <>
          <section className="mon-head">
            <label>
              Exam
              <select
                className="input"
                value={selected}
                onChange={(e) => {
                  select(e.target.value);
                  setFilter("Assigned");
                  search("");
                }}
              >
                {exams.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.title} · {examDate(x.startsAt!)} IST
                  </option>
                ))}
              </select>
            </label>
            {!waiting && (
              <div>
                <b>In progress</b>
                <span>{scheduleLabel(exam.startsAt, exam.endsAt)}</span>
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
          {waiting ? (
            <p role="status">Loading roster…</p>
          ) : (
            <>
              <div role="status" aria-live="polite">
                {alerts.length > 0 && (
                  <div className="mon-warning">
                    <div>
                      <b>
                        {alerts.length}{" "}
                        {alerts.length === 1
                          ? "student needs"
                          : "students need"}{" "}
                        attention
                      </b>
                      <span>
                        {alerts
                          .slice(0, 3)
                          .map((r) => `${r.name}: ${activityLabels[r.alert!]}`)
                          .join(" · ")}
                        {alerts.length > 3 ? " …" : ""}
                      </span>
                    </div>
                    <button
                      className="btn ghost"
                      onClick={() => {
                        search("");
                        setFilter("Alerts");
                      }}
                    >
                      View alerts
                    </button>
                  </div>
                )}
              </div>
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

                      <th>Exam status</th>
                      <th>Activity</th>
                      <th>Answered</th>
                      <th>Started</th>
                      <th>Submitted</th>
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

                        <td data-label="Status">
                          <span className="mon-status" data-state={r.state}>
                            {r.alert ? activityLabels[r.alert] : r.state}
                          </span>
                        </td>
                        <td data-label="Activity">
                          {r.attemptId ? (
                            <AttemptLog
                              key={r.attemptId}
                              attemptId={r.attemptId}
                              name={r.name}
                              exam={exam.title}
                              events={r.events}
                            />
                          ) : (
                            "—"
                          )}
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
                        <td
                          data-label="Last seen"
                          title={
                            r.lastSeen
                              ? examDate(r.lastSeen) + " IST"
                              : undefined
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
                All times in IST. Online means Learn or the exam client checked
                in within the last minute. An alert means the exam window lost
                focus, the device reported an outage, or check-ins stopped for a
                minute. It does not establish why.
              </p>
            </>
          )}
        </>
      )}
    </div>
  );
}
