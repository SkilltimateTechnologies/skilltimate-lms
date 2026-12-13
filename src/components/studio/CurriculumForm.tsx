"use client";
import type { ReactNode } from "react";
import StudioPanel from "./StudioPanel";
import type { schema } from "@/db";
import "./curriculum.css";

export type Course = typeof schema.courses.$inferSelect;
export type Lesson = typeof schema.lessons.$inferSelect;
export type Section = typeof schema.modules.$inferSelect & {
  lessons: Lesson[];
};
export type Actions = { close: () => void; saved: (message: string) => void };

export async function save(path: string, body: unknown, method = "POST") {
  const response = await fetch(`/api/studio/${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => {
    throw new Error(
      "Connection lost. Check the saved list before trying again.",
    );
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result || result.error)
    throw new Error(result?.error || "Could not save. Please try again.");
  return result;
}

export function Dialog({
  title,
  submit,
  close,
  children,
  onSave,
  disabled,
  danger,
  wide,
  editing,
}: {
  title: string;
  submit: string;
  close: () => void;
  children: ReactNode;
  onSave: (form: FormData) => Promise<void>;
  disabled?: boolean;
  danger?: boolean;
  wide?: boolean;
  editing?: boolean;
}) {
  return (
    <StudioPanel
      curriculum
      editing={editing}
      title={title}
      action={submit}
      close={close}
      save={onSave}
      disabled={disabled}
      danger={danger}
      wide={wide}
    >
      {children}
    </StudioPanel>
  );
}
