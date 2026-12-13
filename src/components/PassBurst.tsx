"use client";
import { useEffect, useRef, useState } from "react";

export default function PassBurst({
  fromExam = false,
}: {
  fromExam?: boolean;
}) {
  // Consume the arrival marker once, not when revisiting reports or filters.
  const onArrival = useRef(false);
  const [pieces, setPieces] = useState<
    { left: number; delay: number; hue: number; drift: number; spin: number }[]
  >([]);

  useEffect(() => {
    if (fromExam && !onArrival.current) {
      if (window.location.hash !== "#completed") return;
      onArrival.current = true;
      window.history.replaceState(
        window.history.state,
        "",
        window.location.pathname + window.location.search,
      );
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setPieces(
      Array.from({ length: 62 }, () => ({
        left: 8 + Math.random() * 84,
        delay: Math.random() * 350,
        hue: [255, 330, 154, 44, 200][Math.floor(Math.random() * 5)],
        drift: (Math.random() - 0.5) * 120,
        spin: 360 + Math.random() * 540,
      })),
    );
    const t = setTimeout(() => setPieces([]), 3200);
    return () => clearTimeout(t);
  }, [fromExam]);

  return (
    <>
      {pieces.length > 0 && (
        <div className="exam-confetti" aria-hidden="true">
          {pieces.map((p, i) => (
            <i
              key={i}
              style={{
                left: `${p.left}%`,
                animationDelay: `${p.delay}ms`,
                ["--hue" as never]: p.hue,
                ["--drift" as never]: `${p.drift}px`,
                ["--spin" as never]: `${p.spin}deg`,
              }}
            />
          ))}
        </div>
      )}
    </>
  );
}
