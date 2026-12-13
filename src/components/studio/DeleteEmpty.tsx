"use client";
import { Trash2 } from "lucide-react";
import { useEffect, useState, useId } from "react";
import { save } from "./CurriculumForm";

type Kind = "course" | "bank";
export function libraryPath(kind: Kind, id: string) {
  return `library/${kind}/${encodeURIComponent(id)}`;
}
export async function removeEmpty(kind: Kind, id: string) {
  await save(libraryPath(kind, id), {}, "DELETE");
  window.location.replace(kind === "bank" ? "/studio/bank" : "/studio/courses");
}
export default function DeleteEmpty({
  kind,
  id,
  blocked,
  confirm,
}: {
  kind: Kind;
  id: string;
  blocked?: string | null;
  confirm: () => void;
}) {
  const reason = useId();
  const [status, setStatus] = useState(blocked);
  useEffect(() => {
    if (blocked !== undefined) return;
    const ctrl = new AbortController();
    fetch("/api/studio/" + libraryPath(kind, id), {
      cache: "no-store",
      signal: ctrl.signal,
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok || data.kind !== kind) throw Error();
        setStatus(data.blocked);
      })
      .catch(() => {
        if (!ctrl.signal.aborted)
          setStatus(
            "Could not check contents. Reopen this editor to try again.",
          );
      });
    return () => ctrl.abort();
  }, [kind, id, blocked]);
  return (
    <div className="empty-delete">
      <button
        type="button"
        className="btn ghost"
        aria-describedby={reason}
        disabled={status !== null}
        onClick={confirm}
      >
        <Trash2 size={17} />
        Delete {kind === "bank" ? "question bank" : "course"}
      </button>
      <p id={reason}>
        {status === undefined
          ? "Checking contents…"
          : (status ?? "This item is empty. Deletion is permanent.")}
      </p>
    </div>
  );
}
