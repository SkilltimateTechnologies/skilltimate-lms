"use client";
import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Dialog, save } from "./CurriculumForm";
import { maxProjectBytes } from "@/lib/project";
import type { Project } from "@/services/projects";
import ProjectList from "../ProjectList";

type Mode =
  | { kind: "add"; project?: undefined }
  | { kind: "edit" | "remove"; project: Project };
async function upload(file: File) {
  if (
    !file.name.toLowerCase().endsWith(".zip") ||
    file.size === 0 ||
    file.size > maxProjectBytes
  )
    throw new Error("Choose a non-empty ZIP up to 2 MB.");
  const archive = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () =>
      reject(new Error("Cannot read this file. Choose it again."));
    reader.readAsDataURL(file);
  });
  return { fileName: file.name, archive };
}
export default function CourseProjects({
  courseId,
  projects,
  saved,
}: {
  courseId: string;
  projects: Project[];
  saved: (message: string) => void;
}) {
  const [mode, set] = useState<Mode | null>(null);
  const project = mode?.project;
  const close = () => set(null);
  async function submit(form: FormData) {
    const file = form.get("file");
    const remove = mode?.kind === "remove";
    const body = { courseId, id: project?.id };
    if (remove) await save("projects", body, "DELETE");
    else
      await save("projects", {
        ...body,
        title: form.get("title"),
        instructions: form.get("instructions"),
        ...(file instanceof File && file.name ? await upload(file) : {}),
      });
    close();
    saved(
      remove
        ? "Project removed"
        : project
          ? "Project updated"
          : "Project added",
    );
  }
  return (
    <section className="cr-projects" aria-label="Course projects">
      <div className="cr-split cr-bar">
        <div>
          <h2>Projects</h2>
          <small>Source files and run instructions for the whole course.</small>
        </div>
        <button
          className="btn ghost"
          type="button"
          onClick={() => set({ kind: "add" })}
        >
          <Plus size={18} />
          Add project
        </button>
      </div>
      <ProjectList
        projects={projects}
        controls={(project) => (
          <>
            <button
              type="button"
              className="edit-symbol"
              aria-label={`Edit project: ${project.title}`}
              title="Edit project"
              onClick={() => set({ kind: "edit", project })}
            >
              <Pencil size={17} />
            </button>
            <button
              type="button"
              className="edit-symbol"
              aria-label={`Remove project: ${project.title}`}
              title="Remove project"
              onClick={() => set({ kind: "remove", project })}
            >
              <Trash2 size={17} />
            </button>
          </>
        )}
      />
      {mode &&
        (mode.kind === "remove" ? (
          <Dialog
            title="Remove project?"
            submit="Remove project"
            close={close}
            danger
            onSave={submit}
          >
            <p>
              Remove <strong>{mode.project.title}</strong> and its ZIP from this
              course? Students will no longer be able to download it.
            </p>
          </Dialog>
        ) : (
          <Dialog
            title={project ? "Edit project" : "Add project"}
            submit={project ? "Save changes" : "Add project"}
            close={close}
            onSave={submit}
          >
            <label className="field">
              Project title
              <input
                className="input"
                name="title"
                required
                maxLength={140}
                defaultValue={project?.title}
                placeholder="Build a cloud storage dashboard"
              />
            </label>
            <label className="field">
              {project ? "Replace ZIP (optional)" : "Project ZIP"}
              <input
                className="input"
                name="file"
                type="file"
                accept=".zip,application/zip"
                required={!project}
              />
            </label>
            {project && <small>Current file: {project.fileName}</small>}
            <small>
              Up to 2 MB. Include source code and a README. Leave out passwords,
              API keys, installers and dependency folders.
            </small>
            <label className="field">
              How to run
              <textarea
                className="input"
                name="instructions"
                rows={7}
                maxLength={6000}
                required
                defaultValue={project?.instructions}
                placeholder="List prerequisites, setup commands and what students should see when it runs."
              />
            </label>
          </Dialog>
        ))}
    </section>
  );
}
