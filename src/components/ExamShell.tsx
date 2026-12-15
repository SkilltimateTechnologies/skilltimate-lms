"use client";
import { useState } from "react";
import { LogOut, RefreshCw } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import "./exam-desktop.css";

export default function ExamShell({
  name,
  children,
}: {
  name: string;
  children: React.ReactNode;
}) {
  const [error, setError] = useState(false);
  async function signOut() {
    try {
      const res = await authClient.signOut();
      if (res.error) throw Error();
      window.SecureBrowser?.security?.close?.();
      window.location.replace("/assessment");
    } catch {
      setError(true);
    }
  }
  return (
    <div className="exam-window">
      <header>
        <img src="/brand/logo.png" width="135" height="31" alt="Skilltimate" />
        <span>{name}</span>
        <button className="btn ghost" onClick={() => window.location.reload()}>
          <RefreshCw size={16} /> Refresh
        </button>
        <button className="btn" onClick={signOut}>
          <LogOut size={16} /> Sign out
        </button>
      </header>
      {error && (
        <p role="alert">
          Could not sign out. Check your connection and retry, or close the app.
        </p>
      )}
      <main>{children}</main>
    </div>
  );
}
