"use client";
import { useState } from "react";
import { LockedTile, type LockedCourse } from "./CourseDiscovery";
import { CourseCard } from "./CourseCard";
import Link from "next/link";
import {
  Search,
  SlidersHorizontal,
  Layers3,
  Video,
  ArrowRight,
  Check,
  BookOpen,
} from "lucide-react";
import type { myCourses } from "@/services/courses";
type Item = Awaited<ReturnType<typeof myCourses>>[number];
const filters = [
  "All courses",
  "Not started",
  "In progress",
  "Completed",
  "Locked",
  "Unlocked",
] as const;
function status(row: Item) {
  return row.totalLessons && row.completed === row.totalLessons
    ? 3
    : row.recent || row.completed
      ? 2
      : 1;
}
export function CourseTile({
  item,
  index = 0,
  feature = false,
}: {
  item: Item;
  index?: number;
  feature?: boolean;
}) {
  const { course: c, next, totalLessons, completed, modules, videos } = item;
  const progress = totalLessons
    ? Math.floor((100 * completed) / totalLessons)
    : 0;
  const state = status(item);
  const url =
    "/learn/" +
    encodeURIComponent(c.slug) +
    (next ? "/" + encodeURIComponent(next.id) : "");
  if (!feature)
    return (
      <CourseCard
        index={index}
        href={url}
        title={c.title}
        description={`${c.status === "draft" ? "Draft preview · " : ""}${c.certCode} · ${c.level || c.language}`}
        detail={`${completed} of ${totalLessons} lessons complete · ${progress}%`}
        action={
          state === 3
            ? "Review course"
            : state === 2
              ? "Continue learning"
              : "Start learning"
        }
      />
    );
  return (
    <article className="course-tile featured">
      <div className="course-face tone-3">
        <div className="tile-main">
          <span className="kind">
            {c.status === "draft" ? "Draft preview" : c.level || c.certCode}
          </span>
          <h2>
            <Link prefetch={false} href={url}>
              {c.title}
            </Link>
          </h2>
          <p>
            {next
              ? (state === 1 ? "First lesson: " : "Up next: ") + next.title
              : c.subtitle || c.certCode}
          </p>
          <div className="tile-facts">
            <span>
              <Layers3 />
              {modules} {modules === 1 ? "module" : "modules"}
            </span>
            <span>
              <Video />
              {videos} {videos === 1 ? "video" : "videos"}
            </span>
          </div>
        </div>
        <img
          alt=""
          className="pal"
          src={
            "/friends/" +
            ["pixel", "ace", "folio", "tempo"][index % 4] +
            ".webp"
          }
        />
        <div className="tile-track">
          <div>
            Progress <b>{progress}%</b>
          </div>
          <progress
            value={progress}
            max="100"
            aria-label={c.title + " progress"}
          />
        </div>
      </div>
      <footer>
        <span>
          <b>
            {completed} / {totalLessons}
          </b>{" "}
          lessons
        </span>
        <Link href={url} prefetch={false} className="btn">
          {state === 3
            ? "Review course"
            : state === 2
              ? "Continue learning"
              : "Start learning"}
          <ArrowRight size={17} />
        </Link>
      </footer>
    </article>
  );
}
export default function CourseShelf({
  courses,
  locked,
}: {
  courses: Item[];
  locked: LockedCourse[];
}) {
  const [search, find] = useState(""),
    [filter, set] = useState(0),
    [show, toggle] = useState(false),
    [level, choose] = useState(""),
    [language, speak] = useState("");
  const catalog = [...courses.map((item) => item.course), ...locked];
  const query = search.trim().toLowerCase();
  const matches = (
    c: Pick<
      LockedCourse,
      "title" | "certCode" | "subtitle" | "level" | "language"
    >,
  ) =>
    (!level || c.level === level) &&
    (!language || c.language === language) &&
    [c.title, c.certCode, c.subtitle].join(" ").toLowerCase().includes(query);
  const rows = courses.filter(
    (row) =>
      (!filter || filters[filter] === "Unlocked" || filter === status(row)) &&
      matches(row.course),
  );
  const restricted =
    !filter || filters[filter] === "Locked" ? locked.filter(matches) : [];
  const total = rows.length + restricted.length;
  const clear = () => {
    set(0);
    choose("");
    speak("");
    find("");
  };
  return (
    <>
      <div className="shelf-top">
        <h1>Courses</h1>
        <p>
          {courses.length} unlocked · {locked.length} locked
        </p>
        <div className="findrow">
          <label>
            <Search size={20} />
            <input
              aria-label="Search courses"
              placeholder="Search courses"
              type="search"
              value={search}
              onChange={(e) => find(e.target.value)}
            />
          </label>
          <button
            className="btn"
            aria-expanded={show}
            onClick={() => toggle(!show)}
          >
            <SlidersHorizontal size={17} />
            Filters
            {level || language || filter !== 0
              ? ` (${[level, language, filter].filter(Boolean).length})`
              : ""}
          </button>
        </div>
      </div>
      <div className={"shelf" + (show ? " filtering" : "")}>
        {show && (
          <aside className="shelf-filters">
            <div className="shelf-title">
              <h2>Filters</h2>
              <button onClick={clear}>Clear all</button>
            </div>
            <fieldset>
              <legend>Course status</legend>
              {filters.map((f, i) => (
                <label key={f}>
                  <input
                    type="radio"
                    name="stage"
                    checked={i === filter}
                    onChange={() => set(i)}
                  />
                  {f}
                </label>
              ))}
            </fieldset>
            <label>
              Level
              <select
                className="input"
                value={level}
                onChange={(e) => choose(e.target.value)}
              >
                <option value="">All levels</option>
                {Array.from(new Set(catalog.map((i) => i.level)))
                  .filter(Boolean)
                  .map((l) => (
                    <option key={l}>{l}</option>
                  ))}
              </select>
            </label>
            <label>
              Language
              <select
                className="input"
                value={language}
                onChange={(e) => speak(e.target.value)}
              >
                <option value="">All languages</option>
                {Array.from(new Set(catalog.map((i) => i.language)))
                  .filter(Boolean)
                  .map((l) => (
                    <option key={l}>{l}</option>
                  ))}
              </select>
            </label>
            <button className="btn" onClick={() => toggle(false)}>
              <Check size={17} />
              Show results ({total})
            </button>
          </aside>
        )}
        <div className="course-list-grid">
          {rows.map((item, index) => (
            <CourseTile key={item.course.id} item={item} index={index} />
          ))}
          {restricted.map((item, i) => (
            <LockedTile key={item.id} course={item} index={i} />
          ))}
          {!total && (
            <div className="empty-shelf" role="status">
              <BookOpen />
              <h2>
                {catalog.length ? "No matching courses" : "No courses yet"}
              </h2>
              {catalog.length ? (
                <button className="btn" onClick={clear}>
                  Clear search and filters
                </button>
              ) : (
                <p>Ask your instructor to enroll you in a course.</p>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
