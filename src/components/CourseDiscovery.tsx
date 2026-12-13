"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, LockKeyhole, Send } from "lucide-react";
import type { discovery } from "@/services/course-interest";
import StudioPanel from "./studio/StudioPanel";

type Props = Awaited<ReturnType<typeof discovery>>;
export default function CourseDiscovery({ courses, generalRequested }: Props) {
  const [selected, select] = useState<{
    id: string | null;
    title: string;
  } | null>(null);
  const [limit, setLimit] = useState(4);
  const [sent, setSent] = useState<Set<string | null>>(new Set());
  const router = useRouter();
  function request(id: string | null, title: string, requested: boolean) {
    if (requested || sent.has(id))
      return (
        <span className="info-sent" role="status">
          <Check size={17} />
          Request sent
        </span>
      );
    return (
      <button className="btn" onClick={() => select({ id, title })}>
        <Send aria-hidden="true" size={16} />
        Request info
      </button>
    );
  }
  return (
    <section id="discover" aria-label="Explore more courses">
      {courses.length ? (
        <>
          <div className="shelf-title home-sub">
            <h2>Explore more courses</h2>
          </div>
          <div className="discovery-grid">
            {courses.slice(0, limit).map((c, i) => (
              <article className="discover-card" key={c.id}>
                <div>
                  <span className="lock-label">
                    <LockKeyhole size={14} />
                    Access required
                  </span>
                  <h3>{c.title}</h3>
                  <p>
                    {c.level} · {c.language}
                  </p>
                  {c.subtitle && <p>{c.subtitle}</p>}
                </div>
                {request(c.id, c.title, c.requested)}
                <img
                  className="pal"
                  alt=""
                  loading="lazy"
                  src={`/friends/${["folio", "tempo", "ace", "pixel"][i % 4]}.webp`}
                />
              </article>
            ))}
          </div>
          {limit < courses.length && (
            <button
              className="btn ghost more-courses"
              onClick={() => setLimit(limit + 4)}
            >
              Show more courses
            </button>
          )}
        </>
      ) : (
        <div className="discover-next">
          <div>
            <h2>What would you like to learn next?</h2>
            <p>Ask Skilltimate about upcoming courses.</p>
          </div>
          {request(null, "Upcoming courses", generalRequested)}
        </div>
      )}
      {selected && (
        <StudioPanel
          title="Request course info"
          action="Send request"
          close={() => select(null)}
          save={async () => {
            const res = await fetch("/api/course-interest", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ courseId: selected.id }),
            });
            if (!res.ok)
              throw new Error(
                (await res.json().catch(() => null))?.error ??
                  "Could not send your request. Please try again.",
              );
            setSent((old) => new Set(old).add(selected.id));
            select(null);
            router.refresh();
          }}
        >
          <div className="info-confirm">
            <h3>{selected.title}</h3>
            <p>
              The Skilltimate team will receive your name and account email so
              they can contact you about{" "}
              {selected.id ? "this course" : "upcoming courses"}.
            </p>
            <p>This request does not enroll you or unlock lessons.</p>
          </div>
        </StudioPanel>
      )}
    </section>
  );
}
