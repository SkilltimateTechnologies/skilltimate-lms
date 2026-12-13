"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import DeleteEmpty, { removeEmpty } from "./DeleteEmpty";
import { Plus } from "lucide-react";
import { Dialog, save, type Course, type Actions } from "./CurriculumForm";

export default function NewCourse({
  initiallyOpen = false,
}: {
  initiallyOpen?: boolean;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  function dismiss() {
    setOpen(false);
    if (initiallyOpen) window.history.replaceState(null, "", "/studio/courses");
  }
  return (
    <>
      <button className="btn" onClick={() => setOpen(true)}>
        <Plus size={18} /> New course
      </button>
      {open && <CourseDetails close={dismiss} />}
    </>
  );
}

export function CourseDetails({
  course,
  close,
  blocked,
  saved,
}: { close: Actions["close"]; blocked?: string | null } & (
  | { course: Course; saved: Actions["saved"] }
  | { course?: undefined; saved?: undefined }
)) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [slug, setSlug] = useState(course?.slug ?? "");
  const [manual, setManual] = useState(!!course);
  if (confirm && course)
    return (
      <Dialog
        key="confirm"
        danger
        title="Delete course?"
        submit="Confirm deletion"
        close={() => setConfirm(false)}
        onSave={() => removeEmpty("course", course.id)}
      >
        <p>
          Permanently delete <strong>{course.title}</strong>? This cannot be
          undone.
        </p>
      </Dialog>
    );
  return (
    <Dialog
      title={course ? "Edit course details" : "New course"}
      close={close}
      submit={course ? "Save changes" : "Create course"}
      onSave={async (form) => {
        const result = await save("courses", {
          id: course?.id,
          ...Object.fromEntries(form),
          slug: slug || undefined,
        });
        if (!result.id)
          throw new Error("Missing course ID. Refresh the course list.");
        if (saved) saved("Course details saved");
        else {
          close();
          router.push(`/studio/courses/${result.id}`);
        }
      }}
    >
      <label>
        Course title
        <input
          name="title"
          className="input"
          required
          maxLength={180}
          defaultValue={course?.title}
          onChange={(e) => {
            if (!manual)
              setSlug(
                e.target.value
                  .toLowerCase()
                  .replace(/[^a-z0-9]+/g, "-")
                  .slice(0, 100)
                  .replace(/^-|-$/g, ""),
              );
          }}
        />
      </label>
      <div className="cr-pair">
        <label>
          Course code
          <input
            className="input"
            name="certCode"
            maxLength={40}
            required
            defaultValue={course?.certCode}
            placeholder="e.g. UX-101"
          />
        </label>
        <label>
          Course URL slug
          <input
            className="input"
            value={slug}
            name="slug"
            maxLength={100}
            required={!!course}
            placeholder="Generated automatically"
            onChange={(e) => {
              setSlug(e.target.value.toLowerCase());
              setManual(true);
            }}
          />
        </label>
      </div>
      {slug && (
        <small>
          /learn/{slug}
          {course && slug !== course.slug
            ? " · Changing this breaks links already shared."
            : ""}
        </small>
      )}
      {course ? (
        <>
          <label>
            Subtitle (optional)
            <input
              className="input"
              name="subtitle"
              maxLength={300}
              defaultValue={course.subtitle ?? ""}
            />
          </label>
          <div className="cr-pair">
            <label>
              Level
              <input
                className="input"
                name="level"
                maxLength={60}
                required
                defaultValue={course.level}
              />
            </label>
            <label>
              Language
              <input
                className="input"
                name="language"
                maxLength={60}
                required
                defaultValue={course.language}
              />
            </label>
          </div>
          <label>
            Description (Markdown)
            <textarea
              rows={5}
              className="input"
              name="descriptionMd"
              maxLength={30000}
              defaultValue={course.descriptionMd}
            />
          </label>
        </>
      ) : (
        <p className="mut">
          Your course starts as a draft. Add lessons and preview them before
          publishing.
        </p>
      )}
      {course && (
        <DeleteEmpty
          kind="course"
          id={course.id}
          blocked={blocked}
          confirm={() => setConfirm(true)}
        />
      )}
    </Dialog>
  );
}
