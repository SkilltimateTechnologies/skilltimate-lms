"use client";
import { useEffect, useState, useRef } from "react";
import { checkStartup, checkWindows } from "@/lib/windows-assessment";
import "./exam-desktop.css";

function request(action: "enter" | "refresh" | "end", ticket?: string) {
  return fetch("/api/assessment/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ticket, secure: action !== "end" }),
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
            ? "Secure mode unavailable"
            : "Checking Windows secure mode…"}
      </h1>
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
        <h1>Waiting for Windows</h1>
        <p>
          Windows hasn’t confirmed secure mode yet. If you allowed it, check
          again. If you chose Normal, exit and reopen Skilltimate Exams.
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
          Close this window and choose <strong>Enter secure mode</strong> in the
          app. Allow Windows Take a Test to continue.
        </p>
      </main>
    );
  return <Screen error={error} signedOut={signedOut} />;
}

export function AssessmentGuard({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    let generation = 0;
    let checking: number | undefined;
    let focusTimer: number | undefined;
    const foreground = () => !document.hidden && document.hasFocus();
    let away = !foreground();
    const stop = (message: string) => {
      if (!active) return;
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
        const secure = await checkWindows(window.SecureBrowser?.security);
        if (!current()) return;
        if (!secure)
          return stop(
            "Windows could not confirm that other apps are restricted.",
          );
        const res = await request("refresh");
        if (!current()) return;
        if (!res.ok) return stop("Your secure session has expired.");
        setReady(true);
      } catch {
        if (current())
          stop(
            "The secure connection was interrupted. Only answers already saved are guaranteed.",
          );
      } finally {
        if (checking === turn) checking = undefined;
      }
    }
    function cover() {
      if (!active || away) return;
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
      window.clearTimeout(focusTimer);
      void verify();
    }
    function leave() {
      window.clearTimeout(focusTimer);
      generation++;
      away = true;
      setReady(false);
    }
    void verify();
    const timer = setInterval(verify, 15000);
    window.addEventListener("blur", cover);
    window.addEventListener("focus", sync);
    window.addEventListener("pagehide", leave);
    window.addEventListener("pageshow", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      active = false;
      window.clearTimeout(focusTimer);
      clearInterval(timer);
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
      {(!ready || error) && <Screen error={error} />}
    </>
  );
}
