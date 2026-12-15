"use client";
import { useState } from "react";
import { LogOut } from "lucide-react";
import { authClient } from "@/lib/auth-client";

export default function ExitAssessment({
  completed = false,
}: {
  completed?: boolean;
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
    // Do not leave private result data visible if the Windows host cannot close.
    try {
      window.SecureBrowser?.security?.close?.(false);
    } catch {
      // The fallback below also covers hosts that ignore close().
    } finally {
      window.location.replace("/assessment?signedOut=1");
    }
  }
  return (
    <div className="exam-start">
      <button type="button" className="btn" disabled={busy} onClick={exit}>
        <LogOut size={16} aria-hidden="true" />
        {busy ? "Signing out…" : completed ? "Finish & exit" : "Sign out"}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
