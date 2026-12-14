"use client";
import "./author.css";
export { default } from "@/components/studio/StudioPanel";
export async function post(path: string, body: unknown) {
  const res = await fetch(`/api/studio/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok)
    throw new Error(
      data.error || "Could not save. Check the form and try again.",
    );
  return data;
}
