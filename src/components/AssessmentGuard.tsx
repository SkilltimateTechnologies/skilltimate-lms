"use client";
import { useEffect, useState, useRef } from "react";
import { checkStartup, checkWindows } from "@/lib/windows-assessment";
import { ExamVisible } from "./ExamVisibility";
import "./exam-desktop.css";

function request(
  action: "enter" | "refresh" | "end",
  ticket?: string,
  paper?: { id: string; opened: boolean; offlineMs: number },
) {
  return fetch("/api/assessment/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action,
      ticket,
      paper,
      client: "portable-4",
      secure: action !== "end",
    }),
    signal: AbortSignal.timeout(7000),
    cache: "no-store",
    keepalive: action === "end",
  });
}
// A renewal answered after a sign-in would replace the pass issued for the new session with
// one for "nobody signed in", and the next check would end secure mode. A session change
// waits for the renewal in flight and holds the next one until it has finished.
let renewal: Promise<unknown> | undefined;
let paused = 0;
let resume: (() => void) | undefined;
export async function withLeasePaused<T>(change: () => Promise<T>): Promise<T> {
  paused++;
  try {
    await renewal?.catch(() => {});
    return await change();
  } finally {
    if (!--paused) resume?.();
  }
}
function Screen({
  error,
  signedOut = false,
  waitingForFocus = false,
}: {
  error?: string;
  signedOut?: boolean;
  waitingForFocus?: boolean;
}) {
  return (
    <main className="assessment-check" role="status">
      <img src="/brand/logo.png" width="164" height="38" alt="Skilltimate" />
      <h1>
        {signedOut
          ? "You’re signed out"
          : error
            ? "Secure mode unavailable"
            : waitingForFocus
              ? "Return to the exam window"
              : "Checking secure mode…"}
      </h1>
      {waitingForFocus && !error && (
        <p>Click inside this window if it doesn’t continue automatically.</p>
      )}
      {error && <p>{error}</p>}
      {error && (
        <p>
          Reopen Skilltimate Exams to try again. An active timer keeps running.
        </p>
      )}
      {(error || signedOut) && (
        <button
          className="btn"
          onClick={() => window.SecureBrowser?.security?.close?.(false)}
        >
          Exit secure mode
        </button>
      )}
    </main>
  );
}
export function AssessmentEntry() {
  const [error, setError] = useState("");
  const [signedOut, setSignedOut] = useState(false);
  const [returnToApp, setReturnToApp] = useState(false);
  const started = useRef(false);
  const [retry, setRetry] = useState<(() => void) | null>(null);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const params = new URL(location.href).searchParams;
    if (params.get("signedOut") === "1") {
      setSignedOut(true);
      return;
    }
    const ticket = params.get("launch");
    history.replaceState(history.state, "", "/assessment");
    if (!ticket || !/^[\w-]{43}$/.test(ticket)) return setReturnToApp(true);
    let checking = false;
    async function begin() {
      if (checking) return;
      checking = true;
      setRetry(null);
      try {
        if (!(await checkStartup(() => window.SecureBrowser?.security))) {
          // A negative result can also mean Windows is still initializing.
          // Closing Take a Test here can expose the Windows lock screen.
          setRetry(() => begin);
          return;
        }
        const result = await request("enter", ticket!);
        if (!result.ok)
          return setError("This launch has expired or has already been used.");
        location.replace("/");
      } catch {
        setError("Check your internet connection.");
      } finally {
        checking = false;
      }
    }
    void begin();
  }, []);
  if (retry)
    return (
      <main className="assessment-check" role="status">
        <img src="/brand/logo.png" width="164" height="38" alt="Skilltimate" />
        <h1>Waiting for secure mode</h1>
        <p>
          Secure mode isn’t confirmed yet. Check again, or exit and reopen
          Skilltimate Exams.
        </p>
        <div className="exam-start">
          <button type="button" className="btn" onClick={retry}>
            Check again
          </button>
          <button
            type="button"
            className="btn ghost"
            onClick={() => {
              setRetry(null);
              setReturnToApp(true);
              window.SecureBrowser?.security?.close?.(false);
            }}
          >
            Exit secure mode
          </button>
        </div>
      </main>
    );
  if (returnToApp)
    return (
      <main className="assessment-check" role="status">
        <img src="/brand/logo.png" width="164" height="38" alt="Skilltimate" />
        <h1>Return to Skilltimate Exams</h1>
        <p>
          Close this window and open <strong>Skilltimate Exams</strong> again.
        </p>
      </main>
    );
  return <Screen error={error} signedOut={signedOut} />;
}

export function AssessmentGuard({ children }: { children: React.ReactNode }) {
  const [waitingForFocus, setWaitingForFocus] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [ready, setReady] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    let generation = 0;
    let checking: number | undefined;
    let focusTimer: number | undefined;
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
      if (!active || away || paused || checking === generation) return;
      const turn = generation;
      checking = turn;
      const current = () => {
        if (!active || turn !== generation) return false;
        if (foreground()) return true;
        cover();
        return false;
      };
      try {
        const secure = await checkWindows(window.SecureBrowser?.security);
        if (!current()) return;
        if (!secure)
          return stop("Secure mode could not be confirmed.");
        if (paused) return;
        const id = paper();
        const sent = request(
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
        renewal = sent;
        const res = await sent;
        if (!current()) return;
        if (res.status >= 500) return retryConnection();
        if (!res.ok) return stop("Your secure session has expired.");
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
    // Take a Test can restore foreground status without dispatching focus.
    // Poll only while covered; never request a lease until focus is genuine.
    let focusProbe: number | undefined;
    let hintTimer: number | undefined;
    function clearProbe() {
      window.clearInterval(focusProbe);
      window.clearTimeout(hintTimer);
      focusProbe = undefined;
    }
    function waitForFocus() {
      if (!active || document.hidden || focusProbe !== undefined) return;
      focusProbe = window.setInterval(sync, 200);
      hintTimer = window.setTimeout(() => {
        if (active && away) setWaitingForFocus(true);
      }, 1000);
    }
    function cover() {
      if (!active) return;
      if (document.hidden) clearProbe();
      else waitForFocus();
      if (away) return;
      signal("away");
      away = true;
      // Ignore any Windows or network result that predates this interruption.
      const turn = ++generation;
      setReady(false);
      document.querySelector<HTMLDialogElement>(".paper-dialog[open]")?.close();
      if (!document.querySelector(".paper-shell")) return;
      // A single hint to the existing secure host, never a relaunch or a focus loop.
      focusTimer = window.setTimeout(async () => {
        if (!active || turn !== generation || !away) return;
        const secure = await checkWindows(window.SecureBrowser?.security);
        if (secure && active && turn === generation && away && !foreground())
          window.focus();
      }, 650);
    }
    function sync() {
      if (!active) return;
      if (!foreground()) return cover();
      if (!away) return;
      away = false;
      clearProbe();
      setWaitingForFocus(false);
      window.clearTimeout(focusTimer);
      void verify();
    }
    function leave() {
      clearProbe();
      signal("left");
      window.clearTimeout(focusTimer);
      generation++;
      away = true;
      setReady(false);
    }
    resume = () => void verify();
    if (away) waitForFocus();
    else void verify();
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
      resume = undefined;
      clearProbe();
      window.clearTimeout(focusTimer);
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
        <ExamVisible.Provider value={ready && !error}>
          {children}
        </ExamVisible.Provider>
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
        (!ready || error) && (
          <Screen error={error} waitingForFocus={waitingForFocus} />
        )
      )}
    </>
  );
}