"use client";
import { useState } from "react";
import { Plus, X } from "lucide-react";
import { parseVideo } from "@/lib/video";
import { clock, duration, type Resource } from "@/lib/curriculum";
import {
  Dialog,
  save,
  type Actions,
  type Lesson,
  type Section,
} from "./CurriculumForm";

export default function CurriculumLesson({
  sections,
  section,
  lesson,
  close,
  saved,
}: Actions & {
  sections: Section[];
  section: Section;
  lesson?: Lesson;
}) {
  const c = lesson?.content ?? {};
  const [kind, setKind] = useState(lesson?.kind ?? "video");
  const [url, setUrl] = useState(String(c.url ?? ""));
  const [resources, setResources] = useState<Resource[]>(
    Array.isArray(c.resources) ? c.resources : [],
  );
  function update(index: number, changes: Partial<Resource>) {
    setResources((rows) =>
      rows.map((row, i) => (i === index ? { ...row, ...changes } : row)),
    );
  }
  const video = kind === "video" && parseVideo(url);
  return (
    <Dialog
      editing={!!lesson}
      title={lesson ? "Edit lesson" : "Add lesson"}
      submit="Save lesson"
      close={close}
      onSave={async (form) => {
        const get = (key: string) => String(form.get(key) ?? "").trim();
        const content =
          kind === "article"
            ? { bodyMd: get("bodyMd") }
            : {
                url: url.trim(),
                description: get("description"),
                ...(kind === "video" && {
                  transcript: get("transcript"),
                  resources,
                }),
              };
        await save("lessons", {
          id: lesson?.id,
          moduleId: get("moduleId"),
          title: get("title"),
          kind,
          content,
          durationSeconds: duration(get("duration")),
        });
        saved(lesson ? "Lesson updated" : "Lesson added");
      }}
      disabled={kind === "video" && !video}
    >
      <label>
        Lesson title
        <input
          className="input"
          name="title"
          maxLength={180}
          defaultValue={lesson?.title}
          required
        />
      </label>
      <div className="cr-pair">
        <label>
          Lesson type
          <select
            className="input"
            value={kind}
            onChange={(e) => setKind(e.target.value)}
          >
            <option value="video">Video</option>
            <option value="article">Article</option>
            <option value="resource">Resource link</option>
            <option value="pdf">PDF</option>
          </select>
        </label>
        <label>
          Module
          <select className="input" name="moduleId" defaultValue={section.id}>
            {sections.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div hidden={kind === "article"} className="cr-stack">
        <label>
          {kind === "video"
            ? "Video URL"
            : kind === "pdf"
              ? "PDF URL"
              : "Resource URL"}
          <input
            className="input"
            type="url"
            placeholder="https://"
            value={url}
            disabled={kind === "article"}
            required
            maxLength={2048}
            onChange={(e) => setUrl(e.target.value)}
          />
          {kind === "video" && (
            <small aria-live="polite" className={url && !video ? "cr-bad" : ""}>
              {video
                ? `${video.provider} link recognized`
                : "Use a Gumlet, YouTube or Vimeo video link, not embed code."}
            </small>
          )}
        </label>
        {video && (
          <details>
            <summary>Preview video</summary>
            <iframe
              title="Video preview"
              className="cr-video"
              loading="lazy"
              src={video.embedUrl}
              allowFullScreen
            />
          </details>
        )}
        <label>
          Description (optional)
          <textarea
            rows={3}
            className="input"
            name="description"
            maxLength={30000}
            defaultValue={String(c.description ?? "")}
          />
        </label>
      </div>
      <label hidden={kind !== "article"}>
        Article body (Markdown)
        <textarea
          rows={9}
          className="input"
          name="bodyMd"
          disabled={kind !== "article"}
          required
          maxLength={200000}
          defaultValue={String(c.bodyMd ?? "")}
        />
      </label>
      <label>
        Duration (optional)
        <input
          className="input"
          name="duration"
          placeholder="m:ss or seconds"
          defaultValue={clock(lesson?.durationSeconds ?? null)}
        />
      </label>
      <div hidden={kind !== "video"} className="cr-stack">
        <label>
          Transcript (optional)
          <textarea
            rows={4}
            className="input"
            name="transcript"
            maxLength={200000}
            defaultValue={String(c.transcript ?? "")}
          />
        </label>
        {resources.map((row, i) => (
          <div className="cr-resource" key={i}>
            <label>
              Resource title
              <input
                className="input"
                required
                disabled={kind !== "video"}
                maxLength={180}
                value={row.title}
                onChange={(e) => update(i, { title: e.target.value })}
              />
            </label>
            <label>
              Resource URL
              <input
                type="url"
                placeholder="https://"
                className="input"
                required
                disabled={kind !== "video"}
                maxLength={2048}
                value={row.url}
                onChange={(e) => update(i, { url: e.target.value })}
              />
            </label>
            <button
              className="cr-icon"
              type="button"
              aria-label={`Remove resource ${i + 1}`}
              onClick={() => setResources(resources.filter((_, n) => i !== n))}
            >
              <X />
            </button>
          </div>
        ))}
        {resources.length < 30 && (
          <button
            type="button"
            className="btn ghost small"
            onClick={() => setResources([...resources, { title: "", url: "" }])}
          >
            <Plus size={16} /> Add resource
          </button>
        )}
      </div>
    </Dialog>
  );
}
