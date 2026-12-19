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
  access?: ReactNode;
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
  access,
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
      {access}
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
export type BatchAccess = { id: string; name: string; members: number; granted: number };
function AccessPills({ list }: { list: BatchAccess[] }) {
  return (
    <ul className="course-batch-access" aria-label="Batches with access">
      {list.length ? (
        list.map((b) => (
          <li key={b.id} data-access={b.granted >= b.members ? "full" : "part"}>
            {b.name} <b>{b.granted >= b.members ? `all ${b.members}` : `${b.granted} of ${b.members}`}</b>
          </li>
        ))
      ) : (
        <li className="none">No batch has access yet</li>
      )}
    </ul>
  );
}
export function StudioCourseList({
  courses,
  access,
}: {
  courses: Summary[];
  access?: Map<string, BatchAccess[]>;
}) {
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
          access={access && <AccessPills list={access.get(c.id) ?? []} />}
        />
      ))}
    </div>
  );
}
