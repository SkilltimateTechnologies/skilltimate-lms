"use client";
import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ChevronDown,
  CircleCheck,
  CirclePlay,
  FileText,
  ListVideo,
  Search,
} from "lucide-react";
import type { Classroom } from "@/services/learning";
import { matchingModules } from "./lesson";

type Props = { outline: Classroom["outline"]; active: string; base: string };

export default function Outline({ outline, active, base }: Props) {
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
  const groups = matchingModules(outline, query);
  const moduleIds = Array.from(new Set(outline.map((row) => row.moduleId)));
  // One count through the whole course, so a number means the same lesson when a search narrows the list.
  const numbers = new Map(outline.map((row, i) => [row.id, i + 1]));
  // Whole-module counts, so a search does not change them.
  const totals = new Map<string, { lessons: number; done: number }>();
  for (const row of outline) {
    const t = totals.get(row.moduleId) ?? { lessons: 0, done: 0 };
    t.lessons += 1;
    if (row.status === "completed") t.done += 1;
    totals.set(row.moduleId, t);
  }
  // One module is open at a time. It starts as, and follows, the module of the lesson being watched.
  const current = outline.find((row) => row.id === active)?.moduleId ?? null;
  const [opened, setOpened] = useState(current);
  const [followed, setFollowed] = useState(active);
  if (followed !== active) {
    setFollowed(active);
    setOpened(current);
  }
  // Closing a long module above the one just opened must not carry its heading out of view.
  const picked = useRef<HTMLElement | null>(null);
  useEffect(() => {
    picked.current?.scrollIntoView({ block: "nearest" });
    picked.current = null;
  }, [opened]);
  const done = outline.filter((l) => l.status === "completed").length;
  const pct = Math.floor((done * 100) / outline.length);

  useEffect(() => {
    const area = scroll.current;
    const current = area?.querySelector('[aria-current="step"]');
    if (!area || !current || query) return;
    const y =
      current.getBoundingClientRect().top - area.getBoundingClientRect().top;
    if (y < 0 || y > area.clientHeight - 56)
      area.scrollTop += y - area.clientHeight / 2;
  }, [active, query, expanded]);

  return (
    <aside className="lc-outline" aria-label="Course outline">
      <button
        className="lc-toggle"
        aria-controls="lc-list"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        <ListVideo size={19} /> Course outline{" "}
        <span>
          {done}/{outline.length} complete
        </span>
        <ChevronDown size={18} />
      </button>
      <div id="lc-list" className={expanded ? "lc-expanded" : ""}>
        <div className="lc-find">
          <h2>Course outline</h2>
          <div className="lc-count">
            <span>
              {done} of {outline.length} complete
            </span>
            <b>{pct}%</b>
          </div>
          <progress
            aria-label="Course progress"
            value={done}
            max={outline.length}
          />
          <label>
            <Search size={17} />
            <input
              className="input"
              type="search"
              aria-label="Search lessons"
              placeholder="Search lessons"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
        </div>
        <div ref={scroll} className="lc-modules">
          {!groups.length && (
            <p role="status">No lessons found. Try a different title.</p>
          )}
          {groups.map((group) => {
            const module = group[0];
            const { lessons, done: finished } = totals.get(module.moduleId)!;
            const isOpen = opened === module.moduleId;
            return (
              <details
                key={module.moduleId + (query ? "-results" : "")}
                // Search results stay visible in every matching module.
                open={!!query || isOpen}
              >
                <summary
                  onClick={(e) => {
                    // React decides which module is open, so opening one closes the other.
                    e.preventDefault();
                    if (query) return;
                    picked.current = e.currentTarget;
                    setOpened(isOpen ? null : module.moduleId);
                  }}
                >
                  <b>{1 + moduleIds.indexOf(module.moduleId)}</b>
                  <span>
                    {module.moduleTitle}
                    <small>
                      {lessons} {lessons === 1 ? "lesson" : "lessons"}
                      {finished > 0 &&
                        ` · ${finished === lessons ? "all" : finished} done`}
                    </small>
                  </span>
                  <ChevronDown size={16} />
                </summary>
                {group.map((l) => {
                  const complete = l.status === "completed";
                  const Icon = complete
                    ? CircleCheck
                    : l.kind === "video"
                      ? CirclePlay
                      : FileText;
                  return (
                    <Link
                      key={l.id}
                      href={base + encodeURIComponent(l.id)}
                      prefetch={false}
                      aria-current={l.id === active ? "step" : undefined}
                      onClick={() => setExpanded(false)}
                    >
                      <Icon
                        size={17}
                        className={complete ? "lc-ok" : ""}
                        aria-label={complete ? "Completed" : l.kind}
                      />
                      <span>
                        {numbers.get(l.id)}. {l.title}
                      </span>
                      {l.duration && l.duration > 0 ? (
                        <small>{Math.ceil(l.duration / 60)} min</small>
                      ) : null}
                    </Link>
                  );
                })}
              </details>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
