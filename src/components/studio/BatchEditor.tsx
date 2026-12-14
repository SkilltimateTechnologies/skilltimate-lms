"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import Editor from "@/app/(workspace)/studio/bank/Editor";
import { save } from "./CurriculumForm";

type Batch = { id: string; name: string; orgName: string | null };
export default function BatchEditor({
  batch,
  onSaved,
}: {
  batch?: Batch;
  onSaved?: (id: string) => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  async function submit(form: FormData) {
    const result = await save(
      "batches",
      { id: batch?.id, name: form.get("name"), orgName: form.get("orgName") },
      batch ? "PATCH" : "POST",
    );
    setOpen(false);
    onSaved?.(result.id);
    router.refresh();
  }
  return (
    <>
      {batch ? (
        <button
          type="button"
          className="edit-symbol"
          title="Edit batch"
          aria-label={`Edit batch: ${batch.name}`}
          onClick={() => setOpen(true)}
        >
          <Pencil size={18} aria-hidden="true" />
        </button>
      ) : (
        <button
          type="button"
          className="btn small"
          onClick={() => setOpen(true)}
        >
          New batch
        </button>
      )}
      {open && (
        <Editor
          title={batch ? "Edit batch" : "New batch"}
          action={batch ? "Save changes" : "Create batch"}
          close={() => setOpen(false)}
          save={submit}
        >
          <label>
            Batch name
            <input
              name="name"
              className="input"
              defaultValue={batch?.name}
              required
              maxLength={160}
              placeholder="CSE - D (III-II)"
            />
          </label>
          <label>
            College (optional)
            <input
              name="orgName"
              className="input"
              defaultValue={batch?.orgName ?? ""}
              maxLength={160}
            />
          </label>
          {batch && (
            <p className="mut">
              Students and assigned exams stay with this batch.
            </p>
          )}
        </Editor>
      )}
    </>
  );
}
