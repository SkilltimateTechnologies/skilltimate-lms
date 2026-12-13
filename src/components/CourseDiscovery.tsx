"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, LockKeyhole, Send } from "lucide-react";
import type { discovery } from "@/services/course-interest";
import StudioPanel from "./studio/StudioPanel";

type Props = Awaited<ReturnType<typeof discovery>>;
export type LockedCourse = Props["courses"][number];
function RequestInfo({
  id,
  title,
  requested,
}: {
  id: string | null;
  title: string;
  requested: boolean;
}) {
  const [selected, select] = useState(false);
  const [sent, setSent] = useState(false);
  const router = useRouter();
  if (requested || sent)
    return (
      <span className="info-sent" role="status">
        <Check size={17} />
        Request sent
      </span>
    );
  return (
    <>
      <button className="btn" onClick={() => select(true)}>
        <Send aria-hidden="true" size={16} />
        Request info
      </button>
      {selected && (
        <StudioPanel
          title="Request course info"
          action="Send request"
          close={() => select(false)}
          save={async () => {
            const res = await fetch("/api/course-interest", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ courseId: id }),
            });
            if (!res.ok)
              throw new Error(
                (await res.json().catch(() => null))?.error ??
                  "Could not send your request. Please try again.",
              );
            setSent(true);
            select(false);
            router.refresh();
          }}
        >
          <div className="info-confirm">
            <h3>{title}</h3>
            <p>
              The Skilltimate team will receive your name and account email so
              they can contact you about{" "}
              {id ? "this course" : "upcoming courses"}.
            </p>
            <p>This request does not enroll you or unlock lessons.</p>
          </div>
        </StudioPanel>
      )}
    </>
  );
}
export function LockedTile({
  course: c,
  index,
}: {
  course: LockedCourse;
  index: number;
}) {
  return (
    <article className="studio-task course-list-card discover-card tone-0">
      <span className="course-access">
        <LockKeyhole size={15} aria-hidden="true" />
        Locked
      </span>
      <h2>{c.title}</h2>
      <p>
        {c.certCode} · {c.level || c.language}
        {c.subtitle && <span>{c.subtitle}</span>}
      </p>
      <RequestInfo id={c.id} title={c.title} requested={c.requested} />
      <img
        className="pal"
        alt=""
        loading="lazy"
        src={`/friends/${["folio", "tempo", "ace", "pixel"][index % 4]}.webp`}
      />
    </article>
  );
}
export default function CourseDiscovery({ courses, generalRequested }: Props) {
  return (
    <section id="discover" aria-label="Explore more courses">
      {courses.length ? (
        <>
          <div className="shelf-title home-sub">
            <h2>Explore more courses</h2>
            {courses.length > 4 && <Link href="/learn/courses">View all</Link>}
          </div>
          <div className="course-list-grid">
            {courses.slice(0, 4).map((c, i) => (
              <LockedTile course={c} index={i} key={c.id} />
            ))}
          </div>
        </>
      ) : (
        <div className="discover-next">
          <div>
            <h2>What would you like to learn next?</h2>
            <p>Ask Skilltimate about upcoming courses.</p>
          </div>
          <RequestInfo
            id={null}
            title="Upcoming courses"
            requested={generalRequested}
          />
        </div>
      )}
    </section>
  );
}
