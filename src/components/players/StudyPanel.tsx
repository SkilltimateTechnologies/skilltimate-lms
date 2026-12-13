"use client";
import React, { useState } from "react";
import { LockKeyhole, Pencil, Trash2 } from "lucide-react";
import type { Classroom } from "@/services/learning";

type Props = {
  lessonId: string;
  initial: Classroom["notes"];
  transcript: string;
  children: React.ReactNode;
};

export default function StudyPanel({
  lessonId,
  initial,
  transcript,
  children,
}: Props) {
  const [notes, setNotes] = useState(initial);
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [section, setSection] = useState(children ? "Details" : "My notes");

  const [deleting, confirmDelete] = useState<string | null>(null);
  async function save(noteId?: string) {
    if (busy) return;
    confirmDelete(null);
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const res = await fetch("/api/notes", {
        method: noteId ? "DELETE" : editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          noteId
            ? { lessonId, noteId }
            : { lessonId, bodyMd: draft, noteId: editing },
        ),
      });
      const result = await res.json();
      if (!res.ok) {
        setError(result.error || "Could not update your notes. Try again.");
        return;
      }
      if (noteId)
        setNotes((previous) => previous.filter((n) => n.id !== noteId));
      else {
        setNotes((previous) =>
          editing
            ? previous.map((n) => (n.id === editing ? result : n))
            : [result, ...previous],
        );
        setDraft("");
        setEditing(null);
      }
      setMessage(noteId ? "Note deleted" : "Note saved");
    } catch {
      setError(
        "Could not update your notes. Check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="lc-study" aria-label="Lesson materials">
      <div className="lc-sections">
        {[children && "Details", "My notes", transcript && "Transcript"].map(
          (name) =>
            name && (
              <button
                key={name}
                aria-pressed={section === name}
                onClick={() => setSection(name)}
              >
                {name}
              </button>
            ),
        )}
      </div>
      <div hidden={section !== "Details"}>{children}</div>
      {transcript && (
        <div hidden={section !== "Transcript"} className="lc-text">
          {transcript}
        </div>
      )}
      <div hidden={section !== "My notes"}>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <label htmlFor="lc-note">
            <LockKeyhole size={15} /> Only you can see these notes
          </label>
          <textarea
            className="input"
            id="lc-note"
            aria-label={editing ? "Edit note" : "New note"}
            value={draft}
            maxLength={5000}
            rows={4}
            disabled={busy}
            placeholder="What do you want to remember?"
            onChange={(event) => {
              setDraft(event.target.value);
              setMessage("");
            }}
          />
          <div className="lc-note-actions">
            <span role="status">{message || `${draft.length} / 5000`}</span>
            {editing && (
              <button
                className="btn small ghost"
                type="button"
                disabled={busy}
                onClick={() => {
                  setDraft("");
                  setEditing(null);
                  setError("");
                }}
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              className="btn small"
              disabled={busy || !draft.trim()}
            >
              {busy ? "Saving…" : editing ? "Save changes" : "Save note"}
            </button>
          </div>
          {error && <p role="alert">{error}</p>}
        </form>
        {notes.map((note) => (
          <article key={note.id} className="lc-note">
            <p className="lc-text">{note.bodyMd}</p>
            <button
              aria-label="Edit note"
              title="Edit note"
              disabled={busy || !!draft || !!editing}
              onClick={() => {
                setDraft(note.bodyMd);
                setEditing(note.id);
                setMessage("");
                setError("");
                document.getElementById("lc-note")?.focus();
              }}
            >
              <Pencil size={17} />
            </button>
            <button
              aria-label="Delete note"
              title="Delete note"
              disabled={busy || !!editing}
              onClick={() => confirmDelete(note.id)}
            >
              <Trash2 size={17} />
            </button>
            {deleting === note.id && (
              <div className="note-confirm">
                Delete this note?
                <button onClick={() => confirmDelete(null)}>Cancel</button>
                <button onClick={() => save(note.id)}>Delete</button>
              </div>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
