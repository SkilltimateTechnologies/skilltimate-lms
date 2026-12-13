import GiveAccess from "./studio/GiveAccess";
import type { ReactNode } from "react";
import Link from "next/link";
import ShelfEdit from "./studio/ShelfEdit";
import { CirclePlay, RotateCcw, LockKeyholeOpen } from "lucide-react";

const styles = [
  ["pixel", 0],
  ["tempo", 2],
  ["folio", 1],
  ["ace", 3],
] as const;
type Card = {
  index: number;
  title: string;
  href: string;
  description: string;
  detail: ReactNode;
  action?: string;
  linkLabel?: string;
  studio?:
    | { kind: "course" | "bank"; id: string }
    | { kind: "exam"; controls: ReactNode };
};
export function CourseCard({
  index,
  title,
  href,
  description,
  detail,
  action,
  linkLabel,
  studio,
}: Card) {
  const [friend, tone] = styles[index % styles.length];
  const Icon = action === "Review course" ? RotateCcw : CirclePlay;
  return (
    <article
      className={`studio-task course-list-card tone-${studio ? tone : 3}`}
    >
      {!studio && (
        <span className="course-access">
          <LockKeyholeOpen size={15} aria-hidden="true" />
          Unlocked
        </span>
      )}
      <h2>
        {studio ? (
          <Link href={href} prefetch={false} className="shelf-item-link">
            {title}
          </Link>
        ) : (
          title
        )}
      </h2>
      <p>
        {description}
        <span>{detail}</span>
      </p>
      {studio?.kind === "exam" ? (
        studio.controls
      ) : studio?.kind === "course" ? (
        <div className="course-grant-actions">
          <ShelfEdit {...studio} title={title} />
          <GiveAccess courseId={studio.id} courseTitle={title} />
        </div>
      ) : studio ? (
        <ShelfEdit {...studio} title={title} />
      ) : (
        <Link
          className="btn"
          href={href}
          prefetch={false}
          title={title}
          aria-label={linkLabel}
        >
          <Icon size={17} aria-hidden="true" />
          {action}
        </Link>
      )}
      <img
        alt=""
        className="pal"
        src={`/friends/${friend}.webp`}
        loading={index < 4 ? "eager" : "lazy"}
      />
    </article>
  );
}

type Summary = {
  id: string;
  code: string;
  title: string;
  status: string;
  sections: number;
  lessons: number;
  videos: number;
};
export function StudioCourseList({ courses }: { courses: Summary[] }) {
  return (
    <div className="course-list-grid">
      {courses.map((c, index) => (
        <CourseCard
          studio={{ kind: "course", id: c.id }}
          key={c.id}
          index={index}
          title={c.title}
          href={"/studio/courses/" + c.id}
          description={`${c.code} · ${c.status.charAt(0).toUpperCase() + c.status.slice(1)}`}
          detail={`${c.sections} ${c.sections === 1 ? "module" : "modules"} · ${c.lessons} ${c.lessons === 1 ? "lesson" : "lessons"} · ${c.videos} ${c.videos === 1 ? "video" : "videos"}`}
        />
      ))}
    </div>
  );
}
