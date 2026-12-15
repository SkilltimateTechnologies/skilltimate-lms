"use client";
import { useEffect, useState } from "react";
import type { examLobby } from "@/services/exams";
import { examDate } from "@/lib/exam-time";
import StartExam from "./StartExam";
type Lobby = Awaited<ReturnType<typeof examLobby>>;
function clock(ms: number) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return [
    Math.floor(seconds / 3600),
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}
export default function ExamLobby({ initial }: { initial: Lobby }) {
  const [snapshot, setSnapshot] = useState(initial),
    [now, setNow] = useState(initial.now),
    [error, setError] = useState(false);
  useEffect(() => {
    let active = true,
      checking = false;
    const controller = new AbortController();
    let base = initial.now,
      at = performance.now(),
      due = at,
      edge = Infinity;
    const setEdge = (d: Lobby) => {
      edge = Math.min(
        d.next?.startsAt ?? Infinity,
        ...d.open.map((e) => e.endsAt),
      );
    };
    setEdge(initial);
    async function sync() {
      if (checking || document.hidden) return;
      checking = true;
      const started = performance.now();
      try {
        const response = await fetch("/api/attempts/lobby", {
          cache: "no-store",
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(8000),
          ]),
        });
        if (!response.ok) throw Error();
        const data: Lobby = await response.json();
        if (!active) return;
        base = data.now;
        at = started + (performance.now() - started) / 2;
        setEdge(data);
        due = performance.now() + 45000 + Math.random() * 10000;
        setNow(base);
        setSnapshot(data);
        setError(false);
      } catch {
        if (active) {
          setError(true);
          due = performance.now() + 3000;
          edge = Infinity;
        }
      } finally {
        checking = false;
      }
    }
    function tick() {
      const t = performance.now(),
        current = base + t - at;
      setNow(current);
      if (t >= due || current >= edge) void sync();
    }
    tick();
    const timer = setInterval(tick, 250);
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("online", sync);
    return () => {
      active = false;
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("online", sync);
    };
  }, [initial]);
  const open = snapshot.open.filter((e) => e.endsAt > now),
    next = snapshot.next;
  return (
    <div className="exam-lobby">
      {error && (
        <p role="alert">
          Checking the schedule again. Please keep your connection open.
        </p>
      )}
      {open.map((e) => (
        <section className="lobby-slot" key={e.id}>
          <h1>{e.title}</h1>
          <StartExam examId={e.id} resume={false} />
        </section>
      ))}
      {!open.length &&
        (next ? (
          <section className="lobby-slot">
            <h1>{next.title}</h1>
            <p>Starts at {examDate(next.startsAt)} IST</p>
            {now < next.startsAt ? (
              <strong role="timer" aria-label="Time until the exam starts">
                {clock(next.startsAt - now)}
              </strong>
            ) : (
              <p role="status">Checking start time…</p>
            )}
          </section>
        ) : (
          <p className="exam-none">
            {snapshot.open.length
              ? "Checking the schedule…"
              : "No exams are scheduled."}
          </p>
        ))}
    </div>
  );
}
