"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import type { schema } from "@/db";
import "./curriculum.css";

export type Course = typeof schema.courses.$inferSelect;
export type Lesson = typeof schema.lessons.$inferSelect;
export type Section = typeof schema.modules.$inferSelect & { lessons: Lesson[] };
export type Actions = { close: () => void; saved: (message: string) => void };

export async function save(path: string, body: unknown, method = "POST") {
  const response = await fetch(`/api/studio/${path}`, {
    method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  }).catch(() => { throw new Error("Connection lost. Check the saved list before trying again."); });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result || result.error) throw new Error(result?.error || "Could not save. Please try again.");
  return result;
}

export function Dialog({ title, submit, close, children, onSave, disabled, danger, wide }: {
  title: string; submit: string; close: () => void; children: ReactNode;
  onSave: (form: FormData) => Promise<void>; disabled?: boolean; danger?: boolean; wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const node = ref.current!;
    node.showModal();
    node.querySelector<HTMLElement>("input:not([type=file]),textarea")?.focus();
    return () => node.close();
  }, []);
  return <dialog className={`cr-dialog${wide ? " cr-wide" : ""}`} ref={ref} aria-labelledby={id}
    onCancel={e => { e.preventDefault(); if (!busy) close(); }}>
    <form onChange={() => setError("")} onSubmit={async e => {
      e.preventDefault();
      if (busy || disabled) return;
      setError(""); setBusy(true);
      try { await onSave(new FormData(e.currentTarget)); }
      catch (err) { setError((err as Error).message); setBusy(false); }
    }}>
      <header className="cr-split"><h2 id={id}>{title}</h2>
        <button type="button" className="cr-icon" onClick={close} disabled={busy} aria-label="Close"><X /></button>
      </header>
      <div className="cr-scroll"><fieldset className="cr-stack" disabled={busy}>{children}</fieldset></div>
      <footer>
        {error && <p role="alert" className="cr-error">{error}</p>}
        <div className="cr-actions">
          <button type="button" className="btn ghost" onClick={close} disabled={busy}>Cancel</button>
          <button type="submit" className={`btn${danger ? " cr-danger" : ""}`} disabled={busy || disabled}>
            {busy ? "Saving…" : submit}
          </button>
        </div>
      </footer>
    </form>
  </dialog>;
}
