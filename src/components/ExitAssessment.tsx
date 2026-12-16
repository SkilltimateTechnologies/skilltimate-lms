"use client";
import { useState } from "react";
import { closeExamClient } from "@/lib/desktop-assessment";
import { LogOut } from "lucide-react";
import { authClient } from "@/lib/auth-client";

export default function ExitAssessment({
  completed = false,
  label,
}: {
  completed?: boolean;
  label?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function exit() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await authClient.signOut({
        fetchOptions: { signal: AbortSignal.timeout(10000) },
      });
      if (response.error) throw Error();
    } catch {
      setBusy(false);
      setError("Could not confirm sign-out. Check your connection and retry.");
      return;
    }
    // Only close this client, and only after Learn confirms the session ended.
    document.body.hidden = true;
    closeExamClient(window.examApp);
    window.setTimeout(
      () => window.location.replace("/assessment?signedOut=1"),
      500,
    );
  }
  return (
    <div className="exam-start">
      <button type="button" className="btn" disabled={busy} onClick={exit}>
        <LogOut size={16} aria-hidden="true" />
        {busy
          ? "Signing out…"
          : completed
            ? "Finish & exit"
            : (label ?? "Sign out")}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
