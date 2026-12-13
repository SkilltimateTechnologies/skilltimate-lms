"use client";
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import "./author.css";

export async function post(path: string, body: unknown) {
  const res = await fetch(`/api/studio/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not save. Check the form and try again.");
  return data;
}

export default function Editor({
  title,
  action,
  close,
  save,
  children,
}: {
  title: string;
  action: string;
  close: () => void;
  save: (data: FormData) => Promise<void>;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      className="author-dialog"
      ref={ref}
      aria-labelledby="author-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          setBusy(true);
          setError("");
          try {
            await save(new FormData(e.currentTarget));
          } catch (e) {
            setError(
              e instanceof TypeError
                ? "Couldn’t save. Check your connection and try again."
                : (e as Error).message,
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="author-end">
          <h2 id="author-title">{title}</h2>
          <button
            type="button"
            className="btn ghost small"
            disabled={busy}
            aria-label="Close"
            onClick={close}
          >
            <X size={18} />
          </button>
        </div>
        <fieldset className="author-body" disabled={busy}>
          {children}
        </fieldset>
        <div className="author-bottom">
          {error && <p role="alert">{error}</p>}
          <div className="author-end">
            <button type="button" className="btn ghost" disabled={busy} onClick={close}>
              Cancel
            </button>
            <button className="btn" disabled={busy}>
              {busy ? "Saving…" : action}
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
