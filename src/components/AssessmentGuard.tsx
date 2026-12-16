"use client";
import { useEffect, useState, useRef } from "react";
import { checkDesktop, closeExamClient } from "@/lib/desktop-assessment";
import "./exam-desktop.css";

function request(
  action: "enter" | "refresh" | "end",
  ticket?: string,
  paper?: { id: string; opened: boolean; offlineMs: number },
) {
  return fetch("/api/assessment/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ticket, paper, client: "portable-3" }),
    signal: AbortSignal.timeout(7000),
    cache: "no-store",
    keepalive: action === "end",
  });
}
function Screen({
  error,
  signedOut = false,
}: {
  error?: string;
  signedOut?: boolean;
}) {
  return (
    <main className="assessment-check" role="status">
      <img src="/brand/logo.png" width="164" height="38" alt="Skilltimate" />
      <h1>
        {signedOut
          ? "You’re signed out"
          : error
            ? "Exam client unavailable"
            : "Connecting to Skilltimate Exams…"}
      </h1>
      {error && <p>{error}</p>}
      {error && (
        <p>
          Reopen Skilltimate Exams to try again. An active timer keeps running.
        </p>
      )}
      {(error || signedOut) && (
        <button className="btn" onClick={() => closeExamClient(window.examApp)}>
          Close exam client
        </button>
      )}
    </main>
  );
}
export function AssessmentEntry() {
  const [error, setError] = useState("");
  const [signedOut, setSignedOut] = useState(false);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (new URL(location.href).searchParams.get("signedOut") === "1") {
      setSignedOut(true);
      return;
    }
    async function begin() {
      try {
        if (!(await checkDesktop(window.examApp)))
          return setError(
            "Download the latest exam client from Learn → Exams.",
          );
        const ticket = await window.examApp?.ticket();
        if (!ticket || !/^[-\w]{43}$/.test(ticket))
          return setError("Could not start a full-screen session.");
        const result = await request("enter", ticket);
        if (!result.ok) return setError("This launch expired.");
        location.replace("/");
      } catch {
        setError("Check your internet connection.");
      }
    }
    void begin();
  }, []);
  return <Screen error={error} signedOut={signedOut} />;
}

export function AssessmentGuard({ children }: { children: React.ReactNode }) {
  const [reconnecting, setReconnecting] = useState(false);
  const [ready, setReady] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    let generation = 0;
    let checking: number | undefined;
    const foreground = () => !document.hidden && document.hasFocus();
    let away = !foreground();
    const paper = () =>
      document.querySelector<HTMLElement>(".paper-shell[data-attempt]")?.dataset
        .attempt;
    let opened = true;
    let lostAt = 0;
    let retryTimer: number | undefined;
    function signal(kind: "away" | "left" | "offline" | "interrupted") {
      const id = paper();
      if (!active || !id) return;
      // Best effort only. Missing check-ins are tracked independently on the server.
      void fetch(`/api/attempts/${encodeURIComponent(id)}/activity`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind }),
        keepalive: true,
        cache: "no-store",
      }).catch(() => {});
    }
    function offline() {
      if (!lostAt) {
        lostAt = Date.now();
        signal("offline");
      }
    }
    function online() {
      if (active && !away) void verify();
    }
    function retryConnection() {
      offline();
      setReconnecting(true);
      setReady(false);
      window.clearTimeout(retryTimer);
      retryTimer = window.setTimeout(online, 4000);
    }
    const stop = (message: string) => {
      if (!active) return;
      signal("interrupted");
      active = false;
      setError(message);
      setReady(false);
      void request("end").catch(() => {});
    };
    async function verify() {
      if (!active || away || checking === generation) return;
      const turn = generation;
      checking = turn;
      const current = () => active && turn === generation && foreground();
      try {
        const fullScreen = await checkDesktop(window.examApp);
        if (!current()) return;
        if (!fullScreen)
          return stop("Reopen the app in full screen to continue.");
        const id = paper();
        const res = await request(
          "refresh",
          undefined,
          id
            ? {
                id,
                opened,
                offlineMs: lostAt ? Math.max(1, Date.now() - lostAt) : 0,
              }
            : undefined,
        );
        if (!current()) return;
        if (res.status >= 500) return retryConnection();
        if (!res.ok) return stop("Your exam session has expired.");
        if (id) opened = false;
        lostAt = 0;
        setReconnecting(false);
        window.clearTimeout(retryTimer);
        setReady(true);
      } catch {
        if (current()) retryConnection();
      } finally {
        if (checking === turn) checking = undefined;
      }
    }
    function cover() {
      if (!active || away) return;
      signal("away");
      away = true;
      // Ignore any client or network result that predates this interruption.
      generation++;
      setReady(false);
      document.querySelector<HTMLDialogElement>(".paper-dialog[open]")?.close();
    }
    function sync() {
      if (!active) return;
      if (!foreground()) return cover();
      if (!away) return;
      away = false;
      void verify();
    }
    function leave() {
      signal("left");
      generation++;
      away = true;
      setReady(false);
    }
    void verify();
    const timer = setInterval(verify, 15000);
    window.addEventListener("offline", offline);
    window.addEventListener("online", online);
    window.addEventListener("blur", cover);
    window.addEventListener("focus", sync);
    window.addEventListener("pagehide", leave);
    window.addEventListener("pageshow", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      active = false;
      clearInterval(timer);
      window.clearTimeout(retryTimer);
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", online);
      window.removeEventListener("blur", cover);
      window.removeEventListener("focus", sync);
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("pageshow", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  return (
    <>
      <div hidden={!ready || !!error} inert={!ready || !!error}>
        {children}
      </div>
      {reconnecting && !error ? (
        <main className="assessment-check" role="status">
          <img
            src="/brand/logo.png"
            width="164"
            height="38"
            alt="Skilltimate"
          />
          <h1>Connection interrupted</h1>
          <p>
            Reconnecting automatically. Your timer keeps running. Only saved
            answers are confirmed.
          </p>
        </main>
      ) : (
        (!ready || error) && <Screen error={error} />
      )}
    </>
  );
}
