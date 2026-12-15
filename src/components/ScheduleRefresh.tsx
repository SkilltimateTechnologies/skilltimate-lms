"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
// Only re-render at the next boundary. The server makes every access decision.
export default function ScheduleRefresh({ inMs }: { inMs: number }) {
  const router = useRouter();
  useEffect(() => {
    if (!Number.isFinite(inMs) || inMs <= 0) return;
    const started = Date.now();
    let done = false;
    function check() {
      if (!done && Date.now() - started >= inMs) {
        done = true;
        router.refresh();
      }
    }
    const timer = setTimeout(
      () => {
        if (!done) {
          done = true;
          router.refresh();
        }
      },
      Math.min(inMs + 80, 2_000_000_000),
    );
    document.addEventListener("visibilitychange", check);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [inMs, router]);
  return null;
}
