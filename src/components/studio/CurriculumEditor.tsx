"use client";
import GiveAccess from "./GiveAccess";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  ChevronDown,
  CirclePlay,
  Eye,
  FileText,
  FileUp,
  Link2,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { clock } from "@/lib/curriculum";
import { parseVideo } from "@/lib/video";
import {
  Dialog,
  save,
  type Course,
  type Section,
  type Lesson,
} from "./CurriculumForm";
import { CourseDetails } from "./NewCourse";
import ImportLessons from "./ImportLessons";
import CourseProjects from "./CourseProjects";
import type { Project } from "@/services/projects";
import CurriculumLesson from "./CurriculumLesson";

type Panel =
  | { type: "module"; section?: Section }
  | { type: "lesson"; section: Section; lesson?: Lesson }
  | { type: "details" | "import" | "unpublish" }
  | { type: "delete"; path: "modules" | "lessons"; item: Section | Lesson };

function Tools({
  items,
  index,
  onMove,
  edit,
  remove,
  preview,
}: {
  items: (Section | Lesson)[];
  index: number;
  onMove: (direction: string) => void;
  edit: () => void;
  remove?: () => void;
  preview?: string;
}) {
  const title = items[index].title;
  return (
    <div className="cr-tools">
      {preview && (
        <a
          className="cr-icon"
          target="_blank"
          href={preview}
          rel="noopener noreferrer"
          title={`Preview ${title}`}
          aria-label={`Preview ${title}`}
        >
          <Eye />
        </a>
      )}
      {items.length > 1 && (
        <>
          <button
            className="cr-icon"
            title="Move up"
            aria-label={`Move ${title} up`}
            disabled={index === 0}
            onClick={() => onMove("up")}
          >
            <ArrowUp />
          </button>
          <button
            className="cr-icon"
            title="Move down"
            aria-label={`Move ${title} down`}
            disabled={index === items.length - 1}
            onClick={() => onMove("down")}
          >
            <ArrowDown />
          </button>
        </>
      )}
      <button
        className="cr-icon"
        title="Edit"
        aria-label={`Edit ${title}`}
        onClick={edit}
      >
        <Pencil />
      </button>
      {remove && (
        <button
          className="cr-icon cr-remove"
          title="Delete"
          aria-label={`Delete ${title}`}
          onClick={remove}
        >
          <Trash2 />
        </button>
      )}
    </div>
  );
}

export default function CurriculumEditor({
  course,
  modules,
  projects,
  editDetails,
}: {
  editDetails?: boolean;
  course: Course;
  modules: Section[];
  projects: Project[];
}) {
  const router = useRouter();
  const [panel, open] = useState<Panel | null>(
    editDetails ? { type: "details" } : null,
  );
  const [notice, setNotice] = useState<{
    message: string;
    error?: boolean;
  } | null>(null);
  const [pending, start] = useTransition();
  useEffect(() => {
    if (!notice || notice.error) return;
    const timer = setTimeout(() => setNotice(null), 4500);
    return () => clearTimeout(timer);
  }, [notice]);
  // One module is open at a time, so a long course stays a short list.
  const [openId, setOpenId] = useState<string | null>(
    modules.length === 1 ? modules[0].id : null,
  );
  // Closing a long module above the one just opened must not carry its heading out of view.
  const picked = useRef<HTMLElement | null>(null);
  useEffect(() => {
    picked.current?.scrollIntoView({ block: "nearest" });
    picked.current = null;
  }, [openId]);
  const live = course.status === "published";
  const count = modules.reduce((n, m) => n + m.lessons.length, 0);
  const url = `/learn/${course.slug}`;
  const close = () => {
    open(null);
    if (editDetails)
      window.history.replaceState(null, "", window.location.pathname);
  };
  function saved(message: string) {
    close();
    setNotice({ message });
    start(() => router.refresh());
  }
  function change(
    path: string,
    body: unknown,
    message: string,
    method = "POST",
  ) {
    start(async () => {
      try {
        await save(path, body, method);
        saved(message);
      } catch (e) {
        setNotice({ message: (e as Error).message, error: true });
      }
    });
  }
  const actions = { close, saved };
  return (
    <div className="cr-root">
      <Link className="cr-link" href="/studio/courses">
        <ArrowLeft size={16} /> All courses
      </Link>
      <fieldset className="cr-editor" disabled={pending} aria-busy={pending}>
        <div className="cr-split cr-heading">
          <div>
            <h1>{course.title}</h1>
            <div className="cr-actions">
              <span className={live ? "cr-status cr-live" : "cr-status"}>
                {live ? "Published" : "Draft"}
              </span>
              <small>
                {course.certCode} · {course.level} · {course.language}
              </small>
            </div>
          </div>
          <div className="cr-actions">
            <button
              className="edit-symbol"
              title="Edit details"
              aria-label="Edit details"
              onClick={() => open({ type: "details" })}
            >
              <Pencil size={18} />
            </button>
            <GiveAccess courseId={course.id} courseTitle={course.title} />
            <a
              className="btn ghost small"
              href={url}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Eye size={17} /> Preview
            </a>
            {live ? (
              <button
                className="btn ghost small"
                onClick={() => open({ type: "unpublish" })}
              >
                Unpublish
              </button>
            ) : (
              <button
                className="btn small"
                disabled={!count}
                title={count ? undefined : "Add a lesson before publishing"}
                onClick={() =>
                  change(
                    "courses",
                    { id: course.id, status: "published" },
                    "Course published",
                  )
                }
              >
                Publish course
              </button>
            )}
          </div>
        </div>
        {live && (
          <div className="cr-published">
            Changes are visible to students with access.{" "}
            <Link className="cr-link" href="/studio/people">
              Manage access
            </Link>
          </div>
        )}
        <CourseProjects
          courseId={course.id}
          projects={projects}
          saved={saved}
        />
        <div className="cr-split cr-bar">
          <div>
            <h2>Curriculum</h2>
            <small>
              {modules.length} {modules.length === 1 ? "module" : "modules"} ·{" "}
              {count} {count === 1 ? "lesson" : "lessons"}
            </small>
          </div>
          <div className="cr-actions">
            <button
              className="btn ghost"
              onClick={() => open({ type: "module" })}
            >
              <Plus size={18} /> Add module
            </button>
            <button className="btn" onClick={() => open({ type: "import" })}>
              <FileUp size={18} /> Import videos
            </button>
          </div>
        </div>
        {modules.length > 0 && (
          <p className="cr-hint">
            To import videos, paste spreadsheet rows or choose a CSV with
            module, title and URL.
          </p>
        )}
        {!modules.length && (
          <div className="cr-empty">
            <CirclePlay size={32} />
            <h3>Start with your video links</h3>
            <p>
              Choose Import videos and paste spreadsheet rows or upload a CSV
              with module, title and URL. Modules are created automatically.
            </p>
          </div>
        )}
        {modules.map((m, i) => {
          const expanded = openId === m.id;
          // Lessons are numbered through the whole course, the same as students see them.
          const lessonsBefore = modules
            .slice(0, i)
            .reduce((n, earlier) => n + earlier.lessons.length, 0);
          return (
            <section className="cr-outline" key={m.id}>
              <div className="cr-module">
                <h3>
                  <button
                    className="cr-name"
                    aria-expanded={expanded}
                    onClick={(e) => {
                      picked.current = e.currentTarget.closest(".cr-module");
                      setOpenId(expanded ? null : m.id);
                    }}
                  >
                    <ChevronDown size={18} />
                    <span>
                      <small style={{ textTransform: "none" }}>
                        Module {i + 1} · {m.lessons.length}{" "}
                        {m.lessons.length === 1 ? "lesson" : "lessons"}
                      </small>
                      {m.title}
                    </span>
                  </button>
                </h3>
                <Tools
                  items={modules}
                  index={i}
                  onMove={(direction) =>
                    change(
                      "modules",
                      { id: m.id, direction },
                      "Module moved",
                      "PATCH",
                    )
                  }
                  edit={() => open({ type: "module", section: m })}
                  remove={
                    m.lessons.length
                      ? undefined
                      : () => open({ type: "delete", item: m, path: "modules" })
                  }
                />
                <button
                  className="btn ghost small"
                  onClick={() => {
                    setOpenId(m.id);
                    open({ type: "lesson", section: m });
                  }}
                >
                  <Plus size={16} /> Add lesson
                </button>
              </div>
              {expanded && !m.lessons.length && (
                <p className="cr-none">
                  Add a video, article, resource link or PDF.
                </p>
              )}
              {expanded &&
                m.lessons.map((l, j) => {
                  const Icon =
                    l.kind === "video"
                      ? CirclePlay
                      : l.kind === "resource"
                        ? Link2
                        : FileText;
                  const edit = () =>
                    open({ type: "lesson", section: m, lesson: l });
                  const kind =
                    l.kind === "video"
                      ? (parseVideo(l.content.url)?.provider ?? "Video")
                      : l.kind === "pdf"
                        ? "PDF"
                        : l.kind;
                  const meta = [kind === "Gumlet" ? "" : kind, clock(l.durationSeconds)]
                    .filter(Boolean)
                    .join(" · ");
                  return (
                    <div className="cr-lesson" key={l.id}>
                      <button className="cr-name" onClick={edit}>
                        <Icon size={19} />
                        <span>
                          {lessonsBefore + j + 1}. {l.title}
                          {meta && <small>{meta}</small>}
                        </span>
                      </button>
                      <Tools
                        items={m.lessons}
                        index={j}
                        edit={edit}
                        preview={`${url}/${l.id}`}
                        onMove={(direction) =>
                          change(
                            "lessons",
                            { id: l.id, direction },
                            "Lesson moved",
                            "PATCH",
                          )
                        }
                        remove={() =>
                          open({ type: "delete", item: l, path: "lessons" })
                        }
                      />
                    </div>
                  );
                })}
            </section>
          );
        })}
      </fieldset>
      {notice && (
        <div
          className={`cr-notice${notice.error ? " cr-error" : ""}`}
          role={notice.error ? "alert" : "status"}
        >
          {!notice.error && <Check size={17} />} {notice.message}
          <button
            className="cr-icon"
            aria-label="Dismiss message"
            onClick={() => setNotice(null)}
          >
            <X />
          </button>
        </div>
      )}
      {panel?.type === "details" && (
        <CourseDetails course={course} {...actions} />
      )}
      {panel?.type === "lesson" && (
        <CurriculumLesson
          section={panel.section}
          sections={modules}
          lesson={panel.lesson}
          {...actions}
        />
      )}
      {panel?.type === "import" && (
        <ImportLessons
          courseId={course.id}
          modules={modules}
          live={live}
          {...actions}
        />
      )}
      {panel?.type === "module" && (
        <Dialog
          title={panel.section ? "Edit module" : "Add module"}
          submit="Save module"
          close={close}
          onSave={async (form) => {
            await save("modules", {
              courseId: course.id,
              id: panel.section?.id,
              title: form.get("title"),
            });
            saved(panel.section ? "Module updated" : "Module added");
          }}
        >
          <label>
            Module title
            <input
              className="input"
              name="title"
              maxLength={180}
              defaultValue={panel.section?.title}
              required
            />
          </label>
        </Dialog>
      )}
      {panel?.type === "unpublish" && (
        <Dialog
          title="Unpublish course?"
          submit="Unpublish"
          close={close}
          onSave={async () => {
            await save("courses", { id: course.id, status: "draft" });
            saved("Course moved to drafts");
          }}
        >
          <p>
            Students will lose access until you publish again. Their notes and
            progress will be kept.
          </p>
        </Dialog>
      )}
      {panel?.type === "delete" && (
        <Dialog
          title={
            panel.path === "modules" ? "Delete empty module?" : "Delete lesson?"
          }
          close={close}
          danger
          submit="Delete"
          onSave={async () => {
            await save(panel.path, { id: panel.item.id }, "DELETE");
            saved(
              panel.path === "modules" ? "Module deleted" : "Lesson deleted",
            );
          }}
        >
          <p>
            This permanently deletes <strong>{panel.item.title}</strong>
            {panel.path === "lessons"
              ? " and its student notes and progress"
              : ""}
            .
          </p>
        </Dialog>
      )}
    </div>
  );
}
