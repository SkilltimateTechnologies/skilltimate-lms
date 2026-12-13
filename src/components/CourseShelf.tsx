"use client";
import { useState } from "react";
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
const filters = ["All courses", "Not started", "In progress", "Completed"];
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
        description={`${c.certCode} · ${c.level || c.language}`}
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
      <div className={"course-face tone-" + (index % 4)}>
        <div className="tile-main">
          <span className="kind">{c.level || c.certCode}</span>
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
export default function CourseShelf({ courses }: { courses: Item[] }) {
  const [search, find] = useState(""),
    [filter, set] = useState(0),
    [show, toggle] = useState(false),
    [level, choose] = useState(""),
    [language, speak] = useState("");
  const rows = courses.filter(
    (row) =>
      (!filter || filter === status(row)) &&
      (!level || row.course.level === level) &&
      (!language || row.course.language === language) &&
      [row.course.title, row.course.certCode, row.course.subtitle]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const clear = () => {
    set(0);
    choose("");
    speak("");
    find("");
  };
  return (
    <>
      <div className="shelf-top">
        <h1>My courses</h1>
        <p>Find a course or pick up where you left off.</p>
        <div className="findrow">
          <label>
            <Search size={20} />
            <input
              aria-label="Search courses"
              placeholder="Search by title or course code"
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
            Filters{[level, language, filter].filter(Boolean).length || ""}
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
              <legend>Progress</legend>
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
                {Array.from(new Set(courses.map((i) => i.course.level)))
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
                {Array.from(new Set(courses.map((i) => i.course.language)))
                  .filter(Boolean)
                  .map((l) => (
                    <option key={l}>{l}</option>
                  ))}
              </select>
            </label>
            <button className="btn" onClick={() => toggle(false)}>
              <Check size={17} />
              Show results ({rows.length})
            </button>
          </aside>
        )}
        <div className="course-list-grid">
          {rows.map((item) => (
            <CourseTile
              key={item.course.id}
              item={item}
              index={courses.indexOf(item)}
            />
          ))}
          {!rows.length && (
            <div className="empty-shelf" role="status">
              <BookOpen />
              <h2>
                {courses.length ? "No matching courses" : "No courses yet"}
              </h2>
              {courses.length ? (
                <button className="btn" onClick={clear}>
                  Clear search and filters
                </button>
              ) : (
                <p>
                  Ask your instructor for access or enter your course code
                  below.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
