import Link from "next/link";
import { Flame, Check, ChevronRight, Zap } from "lucide-react";
import type { playerStats } from "@/services/game";
export default function StudyWeek({
  stats,
  detail = false,
}: {
  stats: Awaited<ReturnType<typeof playerStats>>;
  detail?: boolean;
}) {
  return (
    <section className="week-box">
      <div className="shelf-title">
        <h2>Study streak</h2>
        <strong>
          <Flame size={19} fill="#ff8250" color="#dc521b" />
          {stats.streak} {stats.streak === 1 ? "day" : "days"}
        </strong>
      </div>
      <div className="week-days">
        {stats.week.map((d, i) => (
          <div
            key={i}
            className={(d.active ? "did " : "") + (d.today ? "today" : "")}
          >
            <span>{d.label}</span>
            <i aria-label={d.active ? "Studied" : "No activity"}>
              {d.active ? <Check size={17} /> : null}
            </i>
          </div>
        ))}
      </div>
      <p>
        {stats.week[6].active
          ? "You met today’s goal. Come back tomorrow to keep your streak."
          : "Finish a lesson or submit an exam to count today."}
      </p>
      <div className="week-score">
        <Zap size={18} fill="#ffca2d" />
        Level {stats.level} <span>{stats.xp} XP</span>
        {!detail && (
          <Link aria-label="See my progress" href="/learn/progress">
            <ChevronRight size={20} />
          </Link>
        )}
      </div>
    </section>
  );
}
