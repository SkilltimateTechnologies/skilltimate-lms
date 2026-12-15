"use client";
import { useEffect, useState, useRef } from "react";
import { checkWindows } from "@/lib/windows-assessment";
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
function Screen({ error }: { error: string }) {
  return (
    <main className="assessment-check" role="status">
      <img src="/brand/logo.png" width="135" height="31" alt="Skilltimate" />
      <h1>
        {error ? "Secure mode unavailable" : "Checking Windows secure mode…"}
      </h1>
      {error && (
        <>
          <p>{error}</p>
          <p>
            Exit with Ctrl + Alt + Delete, then reopen Skilltimate Exams. An
            active timer keeps running.
          </p>
          <button
            className="btn"
            onClick={() => {
              window.SecureBrowser?.security?.close?.(false);
            }}
          >
            Exit secure mode
          </button>
        </>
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
    const params = new URL(location.href).searchParams;
    if (params.get("signedOut") === "1") {
      setSignedOut(true);
      return;
    }
    const ticket = params.get("launch");
    history.replaceState(history.state, "", "/assessment");
    async function begin() {
      if (!ticket || !(await checkWindows(window.SecureBrowser?.security)))
        return setError(
          "Open the portable app and allow Windows Take a Test. A regular browser cannot start an exam.",
        );
      const result = await request("enter", ticket);
      if (!result.ok)
        return setError("This launch has expired or has already been used.");
      location.replace("/");
    }
    void begin().catch(() => setError("Check your internet connection."));
  }, []);
  if (signedOut)
    return (
      <main className="assessment-check" role="status">
        <h1>You’re signed out</h1>
        <p>
          If this window stays open, press Ctrl + Alt + Delete to leave Windows
          Take a Test.
        </p>
      </main>
    );
  return <Screen error={error} />;
}

export function AssessmentGuard({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true,
      checking = false;
    const stop = (message: string) => {
      if (!active) return;
      active = false;
      setError(message);
      setReady(false);
      void request("end").catch(() => {});
    };
    async function verify() {
      if (!active || checking) return;
      checking = true;
      try {
        if (!(await checkWindows(window.SecureBrowser?.security)))
          return stop(
            "Windows could not confirm that other apps are restricted.",
          );
        if (!active) return;
        const res = await request("refresh");
        if (!res.ok) return stop("Your secure session has expired.");
        if (active) setReady(true);
      } catch {
        stop(
          "The secure connection was interrupted. Only answers already saved are guaranteed.",
        );
      } finally {
        checking = false;
      }
    }
    const visibility = () => {
      if (document.hidden) setReady(false);
      else void verify();
    };
    void verify();
    const timer = setInterval(verify, 15000);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", visibility);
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
