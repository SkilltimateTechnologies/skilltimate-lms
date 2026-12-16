"use client";
import { useEffect, useState } from "react";
import { History } from "lucide-react";
import { activityLabels, type ExamEvent } from "@/lib/exam-activity";
import StudioPanel from "./StudioPanel";
import "./attempt-log.css";
const stamp = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});
export default function AttemptLog({
  attemptId,
  name,
  exam,
  events,
}: {
  attemptId: string;
  name: string;
  exam: string;
  events?: number;
}) {
  const [open, setOpen] = useState(false);
  const [rows, show] = useState<ExamEvent[] | null>(null);
  const [error, fail] = useState(false);
  const [reload, refresh] = useState(0);
  useEffect(() => {
    if (!open) return;
    const abort = new AbortController();
    fail(false);
    void (async () => {
      try {
        const r = await fetch("/api/studio/monitor/activity", {
          method: "POST",
          body: JSON.stringify({ attemptId }),
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          signal: AbortSignal.any([abort.signal, AbortSignal.timeout(8000)]),
        });
        if (!r.ok) throw Error();
        const result = await r.json();
        if (!abort.signal.aborted) show(result.events);
      } catch {
        if (!abort.signal.aborted) fail(true);
      }
    })();
    return () => abort.abort();
  }, [open, attemptId, events, reload]);
  const close = () => {
    setOpen(false);
    show(null);
  };
  return (
    <>
      <button
        className="exam-history screen-only"
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Activity log for ${name}`}
      >
        <History size={16} /> Activity{events != null ? ` (${events})` : ""}
      </button>
      {open && (
        <StudioPanel
          title="Exam activity"
          close={close}
          action="Done"
          hideCancel
          save={async () => close()}
        >
          <section className="exam-history-body">
            <h2>{name}</h2>
            <p>{exam} · IST</p>
            {error ? (
              <button
                type="button"
                className="btn ghost"
                onClick={() => refresh((r) => r + 1)}
              >
                Retry activity log
              </button>
            ) : !rows ? (
              <p role="status">Loading activity…</p>
            ) : (
              <ol>
                {rows.map((r, i) => (
                  <li
                    key={i}
                    data-alert={[
                      "away",
                      "left",
                      "offline",
                      "missing",
                      "interrupted",
                    ].includes(r.kind)}
                  >
                    <b>{activityLabels[r.kind]}</b>
                    <time dateTime={new Date(r.at).toISOString()}>
                      {stamp.format(r.at)}
                    </time>
                  </li>
                ))}
              </ol>
            )}
            <p>
              Window changes and connection gaps are signals, not proof of
              misconduct. Offline times reported after reconnecting are
              approximate.
            </p>
          </section>
        </StudioPanel>
      )}
    </>
  );
}
