"use client";
import { useState } from "react";
import { Copy, KeyRound, Check } from "lucide-react";
import StudioPanel from "./StudioPanel";
import "./reset-student.css";

type Student = { id: string; name: string; email: string };
export default function ResetStudentPassword({
  student,
  close,
}: {
  student: Student;
  close: () => void;
}) {
  const [temporary, setTemporary] = useState("");
  const [copied, copiedToClipboard] = useState(false);
  async function reset() {
    if (temporary) {
      close();
      return;
    }
    const res = await fetch("/api/studio/students/reset-password", {
      method: "POST",
      cache: "no-store",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ userId: student.id }),
    });
    const result = await res.json();
    if (!res.ok || !result.temporaryPassword)
      throw new Error(result.error || "Could not reset this password.");
    setTemporary(result.temporaryPassword);
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(temporary);
      copiedToClipboard(true);
    } catch {
      document.querySelector<HTMLInputElement>("#one-time-password")?.select();
    }
  }
  return (
    <StudioPanel
      title={temporary ? "Temporary password" : "Reset password?"}
      action={temporary ? "Done" : "Reset password"}
      danger={!temporary}
      close={close}
      save={reset}
      hideCancel={!!temporary}
    >
      <div className="reset-student">
        <KeyRound size={23} aria-hidden="true" />
        <span>
          <strong>{student.name}</strong>
          <small>{student.email}</small>
        </span>
      </div>
      {temporary ? (
        <>
          <p role="status">
            Password reset. Share this temporary password privately with this
            student. You won’t be able to view it again after closing this
            panel.
          </p>
          <label>
            Temporary password
            <input
              className="input"
              readOnly
              value={temporary}
              id="one-time-password"
              autoComplete="off"
              onFocus={(e) => e.currentTarget.select()}
            />
          </label>
          <button type="button" className="btn ghost" onClick={copy}>
            {copied ? <Check size={18} /> : <Copy size={18} />}
            {copied ? "Copied" : "Copy password"}
          </button>
        </>
      ) : (
        <>
          <p>
            This will sign the student out on all devices and replace their
            password. Course access, notes and scores won’t change.
          </p>
          <p>
            You’ll get a new temporary password to share with them. They’ll need
            to change it at the next sign-in.
          </p>
        </>
      )}
    </StudioPanel>
  );
}
