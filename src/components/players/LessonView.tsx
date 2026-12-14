import React from "react";
import Link from "next/link";
import ProjectList from "../ProjectList";
import type { Project } from "@/services/projects";
import { FolderDown, ClipboardCheck, ExternalLink, Pencil } from "lucide-react";
import { parseVideo } from "@/lib/video";
import { md } from "@/lib/md";
import type { Classroom } from "@/services/learning";
import CourseBar from "./CourseBar";
import StudyPanel from "./StudyPanel";
import { resourceUrl } from "./lesson";

const text = (value: unknown) =>
  typeof value === "string" ? value.trim() : "";

function Resources({ items }: { items: unknown }) {
  if (!Array.isArray(items)) return null;
  return items.map((item, index) => {
    const href = resourceUrl(item?.url);
    return href ? (
      <a
        key={index}
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="lc-link"
      >
        <ExternalLink size={16} />
        {text(item.title) || text(item.name) || new URL(href).hostname}
      </a>
    ) : null;
  });
}

export default function LessonView({
  data,
  projects = [],
  trackDraft = false,
  origin,
}: {
  data: Classroom;
  projects?: Project[];
  trackDraft?: boolean;
  origin?: string;
}) {
  const { course, lesson, outline, notes } = data;
  const preview = course.status === "draft";
  const content = lesson?.content ?? {};
  const kind = lesson?.kind;
  const video = kind === "video" ? parseVideo(content.url) : null;
  const url = resourceUrl(content.url ?? content.file);
  const description = text(content.description);
  const article = text(content.bodyMd) || text(content.md);
  const base = `/learn/${encodeURIComponent(course.slug)}/`;
  const showProviderLink = video && video.provider !== "Gumlet" && url;
  const details =
    kind === "video" &&
    (showProviderLink ||
      description ||
      (Array.isArray(content.resources) && content.resources.length)) ? (
      <>
        {description && <p className="lc-text">{description}</p>}
        <Resources items={content.resources} />
        {showProviderLink && (
          <a
            href={url}
            className="lc-link"
            target="_blank"
            rel="noopener noreferrer"
          >
            <ExternalLink size={16} />
            Open on {video.provider}
          </a>
        )}
      </>
    ) : null;

  return (
    <div className="lc-room">
      <header className="lc-header">
        <strong>{course.title}</strong>
        {preview && (
          <Link
            aria-label="Edit course"
            title="Edit course"
            href={`/studio/courses/${encodeURIComponent(course.id)}?edit=1`}
          >
            <Pencil size={18} />
            Draft preview
          </Link>
        )}
        {projects.length > 0 && (
          <a href="#projects">
            <FolderDown size={17} aria-hidden="true" />
            Projects ({projects.length})
          </a>
        )}
        <Link href="/learn/exams">
          <ClipboardCheck size={17} />
          Exams
        </Link>
      </header>
      {!lesson ? (
        <section className="panel">
          <h1>No lessons yet</h1>
          <p>
            {preview
              ? "Add a lesson in Studio to preview it here."
              : "Your instructor hasn’t added any lessons yet."}
          </p>
        </section>
      ) : (
        <CourseBar
          key={lesson.id}
          base={base}
          outline={outline}
          index={outline.findIndex((l) => l.id === lesson.id)}
          preview={preview && !trackDraft}
          video={video}
          origin={origin}
          materials={
            <StudyPanel
              lessonId={lesson.id}
              initial={notes}
              transcript={text(content.transcript)}
            >
              {details}
            </StudyPanel>
          }
        >
          {kind === "video" && !video && (
            <p className="lc-unavailable">
              This video is unavailable. Ask your instructor for a new link.
            </p>
          )}
          {kind === "article" &&
            (article ? (
              <article
                className="lc-article"
                dangerouslySetInnerHTML={{ __html: md(article) }}
              />
            ) : (
              <p>This article is unavailable.</p>
            ))}
          {(kind === "resource" || kind === "pdf") && (
            <>
              {description && <p className="lc-text">{description}</p>}
              {url ? (
                <a
                  className="lc-link"
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ExternalLink size={17} />
                  {kind === "pdf" ? "Open PDF" : "Open resource"}
                </a>
              ) : Array.isArray(content.files) && content.files.length ? (
                <Resources items={content.files} />
              ) : (
                <p>This resource is unavailable.</p>
              )}
            </>
          )}
          {kind === "checkpoint" && (
            <p>
              {text(content.note) ||
                "Try a practice exam to check your understanding."}{" "}
              <Link href="/learn/exams">View exams</Link>
            </p>
          )}
          {kind === "presentation" && (
            <Resources
              items={
                Array.isArray(content.slides)
                  ? content.slides.map((url, i) => ({
                      url,
                      title: `Slide ${i + 1}`,
                    }))
                  : []
              }
            />
          )}
        </CourseBar>
      )}
      {projects.length > 0 && (
        <section
          className="lc-projects"
          id="projects"
          aria-label="Course projects"
        >
          <h2>Course projects</h2>
          <p>
            Download the ZIP, extract it on your computer, then follow the run
            instructions.
          </p>
          <ProjectList projects={projects} />
        </section>
      )}
    </div>
  );
}
