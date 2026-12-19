"use client";
import { Power, PowerOff } from "lucide-react";
import StudioPanel from "./StudioPanel";
import "./reset-student.css";
import "./student-access.css";

export type AccessTarget =
  | { kind: "student"; id: string; name: string; email: string }
  | { kind: "batch"; id: string; name: string; count: number };

// Confirms turning the LMS off or on for one student, or for every student in a batch.
export default function StudentAccess({
  target,
  enable,
  close,
  done,
}: {
  target: AccessTarget;
  enable: boolean;
  close: () => void;
  done: (changed: number) => void;
}) {
  const batch = target.kind === "batch";
  const who = batch
    ? `${target.count} ${target.count === 1 ? "student" : "students"}`
    : "this student";
  async function save() {
    const res = await fetch("/api/studio/students/access", {
      method: "POST",
      cache: "no-store",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        [batch ? "batchId" : "userId"]: target.id,
        enabled: enable,
      }),
    });
    const result = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(result.error || "Could not save. Try again.");
    done(result.changed ?? 0);
  }
  return (
    <StudioPanel
      title={enable ? "Enable LMS?" : "Disable LMS?"}
      action={enable ? "Enable LMS" : "Disable LMS"}
      danger={!enable}
      close={close}
      save={save}
    >
      <div className="reset-student" data-access={enable ? "on" : "off"}>
        {enable ? (
          <Power size={23} aria-hidden="true" />
        ) : (
          <PowerOff size={23} aria-hidden="true" />
        )}
        <span>
          <strong>{target.name}</strong>
          <small>{batch ? `${who} to ${enable ? "enable" : "disable"}` : target.email}</small>
        </span>
      </div>
      {enable ? (
        <p>
          {batch ? "These students" : "This student"} can sign in again with
          the same password. Course access, progress, notes and scores are as
          they were.
        </p>
      ) : (
        <>
          <p>
            {batch
              ? `${who} in this batch will be signed out on all devices and can’t sign in to Skilltimate Learn or the exam apps.`
              : "This student will be signed out on all devices and can’t sign in to Skilltimate Learn or the exam apps."}{" "}
            At sign-in they’ll see “You are not eligible to access Skilltimate
            Learn.”
          </p>
          <p>
            Anyone in an exam right now is signed out of it. Course access,
            progress, notes and scores are kept, and you can enable the LMS
            again at any time.
          </p>
        </>
      )}
    </StudioPanel>
  );
}
