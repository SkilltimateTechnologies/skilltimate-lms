"use client";
import { useState } from "react";

export default function StartExam({
  examId,
  resume,
  timed = false,
  label,
}: {
  examId: string;
  resume: boolean;
  timed?: boolean;
  label?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function start() {
    setBusy(true);
    setErr("");
    try {
      const res = await fetch("/api/attempts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ examId }),
      });
      const data = await res.json();
      if (!res.ok || !data.attemptId) {
        setErr(data.error || "Could not start. Try again.");
        setBusy(false);
        return;
      }
      window.location.assign(`/exam/${data.attemptId}`);
    } catch {
      setErr("Check your connection and try again.");
      setBusy(false);
    }
  }
  return (
    <div className="exam-start">
      <button className="btn" disabled={busy} onClick={start}>
        {busy
          ? "Opening…"
          : label || (resume ? "Resume attempt" : timed ? "Start timed mock" : "Start practice")}
      </button>
      {err && <p role="alert">{err}</p>}
    </div>
  );
}
