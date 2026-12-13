"use client";
import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, CircleCheck } from "lucide-react";
import type { VideoSource } from "@/lib/video";
import type { Classroom } from "@/services/learning";
import { playbackSeconds, videoSrc } from "./lesson";
import Outline from "./Outline";

type Props = {
  outline: Classroom["outline"]; base: string; index: number; preview: boolean;
  video: VideoSource | null; origin?: string; children: React.ReactNode; materials: React.ReactNode;
};

async function record(lessonId: string, status: "started" | "completed", position: number) {
  const res = await fetch("/api/progress", {
    method: "POST", headers: { "Content-Type": "application/json" }, keepalive: true,
    body: JSON.stringify({ lessonId, status, position }),
  });
  if (!res.ok) throw new Error("Progress not saved");
}

export default function CourseBar({ outline, base, index, preview, video, origin, children, materials }: Props) {
  const current = outline[index];
  const previous = outline[index - 1];
  const next = outline[index + 1];
  const [done, setDone] = useState(current.status === "completed");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const frame = useRef<HTMLIFrameElement>(null);
  const start = current.status === "completed" ? 0 : current.position ?? 0;
  const position = useRef(start);
  const finished = done && outline.every(l => l.id === current.id || l.status === "completed");
  const remaining = outline.find(l => l.id !== current.id && l.status !== "completed");
  const destination = next ?? (!preview && remaining);
  const href = destination ? base + encodeURIComponent(destination.id) : "/learn/exams";

  useEffect(() => {
    if (preview) return;
    // A server render can be prefetched; record only actual opens.
    record(current.id, "started", start).catch(() => setError("Progress not saved. Reload to try again."));
  }, [current.id, preview, start]);

  useEffect(() => {
    const iframe = frame.current;
    if (!video || !iframe || preview || done) return;
    const target = new URL(video.embedUrl).origin;
    // Best-effort iframe events only. No provider script runs in the notes page.
    const listen = () => {
      const message = video.provider === "YouTube" ? { event: "listening", id: 1 } :
        video.provider === "Vimeo" ? { method: "addEventListener", value: "timeupdate" } :
        { context: "player.js", version: "0.0.11", method: "addEventListener", value: "timeupdate", listener: "lesson" };
      iframe.contentWindow?.postMessage(JSON.stringify(message), target);
    };
    const receive = (event: MessageEvent) => {
      const seconds = playbackSeconds(video, iframe.contentWindow, event);
      if (seconds !== null) position.current = seconds;
    };
    let saved = start;
    const bookmark = () => {
      const seconds = position.current;
      if (seconds <= saved) return;
      saved = seconds;
      record(current.id, "started", seconds).catch(() => { saved = start; setError("Could not save your place. Check your connection."); });
    };
    window.addEventListener("message", receive);
    iframe.addEventListener("load", listen);
    window.addEventListener("pagehide", bookmark);
    const timer = window.setInterval(bookmark, 10000);
    if (iframe.contentWindow && iframe.src) listen();
    return () => {
      window.removeEventListener("message", receive);
      iframe.removeEventListener("load", listen);
      window.removeEventListener("pagehide", bookmark);
      window.clearInterval(timer);
    };
  }, [current.id, done, preview, start, video]);

  async function complete() {
    setBusy(true); setError("");
    try {
      await record(current.id, "completed", position.current);
      setDone(true);
      if (next) window.location.assign(href);
    } catch { setError("Could not complete this lesson. Check your connection and try again."); }
    finally { setBusy(false); }
  }

  return <div className="lc-grid">
    <Outline outline={done ? outline.map(l => l.id === current.id ? { ...l, status: "completed" } : l) : outline}
      active={current.id} base={base} />
    <div className="lc-stage">
      {video && <iframe className="lc-video" ref={frame} title={current.title} src={videoSrc(video, start, origin)}
        allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />}
      <div className="lc-info">
        <h1>{current.title}</h1>
        <div className="lc-meta">
          <span>Lesson {index + 1} of {outline.length}</span>
          <span>{current.moduleTitle}</span>
          {done && <span className="lc-ok" role="status"><CircleCheck size={16} />{finished ? "Course complete" : "Lesson complete"}</span>}
        </div>
        {children}
        <nav className="lc-actions" aria-label="Lesson navigation">
          {previous && <Link href={base + encodeURIComponent(previous.id)} prefetch={false} className="btn ghost" aria-label="Previous lesson">
            <ArrowLeft size={17} /><span>Previous</span>
          </Link>}
          {done || preview ? <Link href={href} className="btn" prefetch={false}>
            {next ? "Next lesson" : destination ? "Continue learning" : "View exams"} <ArrowRight size={17} />
          </Link> : <button className="btn" disabled={busy} onClick={complete}>
            <Check size={17} /> {busy ? "Saving…" : next ? "Complete and continue" : "Mark complete"}
          </button>}
        </nav>
        {error && <p role="alert">{error}</p>}
        {materials}
      </div>
    </div>
  </div>;
}
