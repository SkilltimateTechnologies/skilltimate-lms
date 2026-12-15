"use client";
import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CircleCheck,
  Sparkles,
} from "lucide-react";
import { XP_RULES } from "@/lib/xp";
import type { VideoSource } from "@/lib/video";
import type { Classroom } from "@/services/learning";
import { lessonCheer, playbackSeconds, subscription, videoSrc } from "./lesson";
import Outline from "./Outline";
import PassBurst from "../PassBurst";

type Props = {
  outline: Classroom["outline"];
  base: string;
  index: number;
  preview: boolean;
  video: VideoSource | null;
  origin?: string;
  children: React.ReactNode;
  materials: React.ReactNode;
};

async function record(
  lessonId: string,
  status: "started" | "completed",
  position: number,
) {
  const res = await fetch("/api/progress", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    keepalive: true,
    body: JSON.stringify({ lessonId, status, position }),
  });
  if (!res.ok) throw new Error("Progress not saved");
}

export default function CourseBar({
  outline,
  base,
  index,
  preview,
  video,
  origin,
  children,
  materials,
}: Props) {
  const current = outline[index];
  const previous = outline[index - 1];
  const next = outline[index + 1];
  const [done, setDone] = useState(current.status === "completed");
  const [reward, setReward] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const frame = useRef<HTMLIFrameElement>(null);
  const start = current.status === "completed" ? 0 : (current.position ?? 0);
  const position = useRef(start);
  const incomplete = outline.filter(
    (l) => l.id !== current.id && l.status !== "completed",
  );
  const remaining = incomplete[0];
  const lessonsLeft = incomplete.length + (done ? 0 : 1);
  const cheer = lessonCheer(outline.length - lessonsLeft, outline.length);
  const finished = !preview && done && !remaining;
  const justFinished = finished && current.status !== "completed";
  const destination = justFinished ? null : (next ?? (!preview && remaining));
  const href = destination
    ? base + encodeURIComponent(destination.id)
    : "/learn/exams";

  // Carry a saved completion across automatic navigation without holding up the next lesson.
  useEffect(() => {
    try {
      const target = sessionStorage.getItem("learn:lesson-complete");
      sessionStorage.removeItem("learn:lesson-complete");
      if (
        !preview &&
        target === window.location.pathname &&
        previous?.status === "completed"
      )
        setReward(true);
    } catch {
      /* Private browsing may disable storage. */
    }
  }, [preview, previous?.status]);

  useEffect(() => {
    if (!reward) return;
    const timer = window.setTimeout(() => setReward(false), 2400);
    return () => window.clearTimeout(timer);
  }, [reward]);

  useEffect(() => {
    if (preview) return;
    // A server render can be prefetched; record only actual opens.
    record(current.id, "started", start).catch(() =>
      setError("Progress not saved. Reload to try again."),
    );
  }, [current.id, preview, start]);

  useEffect(() => {
    const iframe = frame.current;
    if (!video || !iframe || preview || done) return;
    const target = new URL(video.embedUrl).origin;
    // Best-effort iframe events only. No provider script runs in the notes page.
    const message = JSON.stringify(subscription(video));
    const listen = () => {
      if (!iframe.contentDocument)
        iframe.contentWindow?.postMessage(message, target);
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
      record(current.id, "started", seconds).catch(() => {
        saved = start;
        setError("Could not save your place. Check your connection.");
      });
    };
    window.addEventListener("message", receive);
    iframe.addEventListener("load", listen);
    window.addEventListener("pagehide", bookmark);
    const timer = window.setInterval(bookmark, 10000);
    // The iframe may load before hydration, or finish initializing after its load event.
    listen();
    const retry = window.setTimeout(listen, 2500);
    return () => {
      window.removeEventListener("message", receive);
      iframe.removeEventListener("load", listen);
      window.removeEventListener("pagehide", bookmark);
      window.clearTimeout(retry);
      window.clearInterval(timer);
    };
  }, [current.id, done, preview, start, video]);

  async function complete() {
    setBusy(true);
    setError("");
    try {
      await record(current.id, "completed", position.current);
      setDone(true);
      if (next && remaining) {
        try {
          sessionStorage.setItem("learn:lesson-complete", href);
        } catch {
          /* Navigation still works. */
        }
        window.location.assign(href);
      } else if (remaining) setReward(true);
    } catch {
      setError(
        "Could not complete this lesson. Check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="lc-grid">
      {reward && !finished && (
        <div className="lc-reward" role="status">
          <Sparkles size={19} aria-hidden="true" />
          <span>{cheer}</span>
          <strong>+{XP_RULES.lesson} XP</strong>
        </div>
      )}
      <Outline
        outline={
          done
            ? outline.map((l) =>
                l.id === current.id ? { ...l, status: "completed" } : l,
              )
            : outline
        }
        active={current.id}
        base={base}
      />
      <div className="lc-stage">
        {video && (
          <iframe
            className="lc-video"
            ref={frame}
            title={current.title}
            src={videoSrc(video, start, origin)}
            allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        )}
        <div className="lc-info">
          <h1>{current.title}</h1>
          <div className="lc-meta">
            <span>
              Lesson {index + 1} of {outline.length}
            </span>
            <span>{current.moduleTitle}</span>
            {done && (
              <span className="lc-ok" role="status">
                <CircleCheck size={16} />
                {finished ? "Course complete" : "Lesson complete"}
              </span>
            )}
          </div>
          {children}
          {justFinished && <PassBurst />}
          {finished && (!next || justFinished) && (
            <div className="lc-celebration" data-new={justFinished}>
              <img src="/friends/ace.webp" width={64} height={64} alt="" />
              <div>
                <strong>{justFinished ? cheer : "You finished the course!"}</strong>
                <span>
                  {outline.length === 1
                    ? "Lesson complete."
                    : `All ${outline.length} lessons complete.`}{" "}
                  {justFinished && <b>+{XP_RULES.lesson} XP</b>}
                </span>
              </div>
            </div>
          )}
          <nav className="lc-actions" aria-label="Lesson navigation">
            {previous && (
              <Link
                href={base + encodeURIComponent(previous.id)}
                prefetch={false}
                className="btn ghost"
                aria-label="Previous lesson"
              >
                <ArrowLeft size={17} />
                <span>Previous</span>
              </Link>
            )}
            {done || preview ? (
              <Link href={href} className="btn" prefetch={false}>
                {!destination
                  ? "View exams"
                  : next
                    ? "Next lesson"
                    : "Continue learning"}{" "}
                <ArrowRight size={17} />
              </Link>
            ) : (
              <button className="btn" disabled={busy} onClick={complete}>
                <Check size={17} />{" "}
                {busy
                  ? "Saving…"
                  : next && remaining
                    ? "Complete and continue"
                    : "Mark complete"}
              </button>
            )}
          </nav>
          {error && <p role="alert">{error}</p>}
          {materials}
        </div>
      </div>
    </div>
  );
}
