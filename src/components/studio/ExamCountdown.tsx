"use client";
import { Clock3 } from "lucide-react";
import { useEffect, useState } from "react";
import { examCountdown } from "@/lib/exam-time";

export default function ExamCountdown({
  start,
  end,
  serverNow,
}: {
  start: number;
  end: number;
  serverNow: number;
}) {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    // Anchor to the server clock. Tick at the next text change, not on every render.
    const offset = serverNow - Date.now();
    let timer: ReturnType<typeof setTimeout>;
    function tick() {
      clearTimeout(timer);
      const current = Date.now() + offset;
      setNow(current);
      if (current >= end || document.hidden) return;
      const left = (current < start ? start : end) - current;
      const step = left <= 60_000 ? 1000 : 60_000;
      timer = setTimeout(tick, (left % step || step) + 10);
    }
    tick();
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [start, end, serverNow]);
  return (
    <strong
      role="timer"
      className="exam-countdown"
      data-phase={now < start ? "upcoming" : now < end ? "live" : "ended"}
    >
      <Clock3 size={16} aria-hidden="true" />
      {examCountdown(start, end, now)}
    </strong>
  );
}
