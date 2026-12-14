"use client";
import { useState, useEffect } from "react";
import { Eye, EyeOff, ArrowRight } from "lucide-react";
import { authClient } from "@/lib/auth-client";
export default function FirstPassword({
  verifyEmail = false,
}: {
  verifyEmail?: boolean;
}) {
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [wait, setWait] = useState(0);
  useEffect(() => {
    if (wait < 1) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);
  async function send() {
    if (wait || sending || busy) return;
    setSending(true);
    warn("");
    try {
      const res = await fetch("/api/account/first-password/code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (res.status === 401) {
        window.location.replace("/");
        return;
      }
      if (!res.ok) {
        const data = await res.json();
        warn(data.error || "Please try again.");
        return;
      }
      setSent(true);
      setWait(60);
    } catch {
      warn("Could not connect. Try again.");
    } finally {
      setSending(false);
    }
  }
  const [busy, setBusy] = useState(false);
  const [error, warn] = useState("");
  const [show, reveal] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || sending) return;
    warn("");
    const form = new FormData(e.currentTarget);
    const currentPassword = form.get("current"),
      newPassword = form.get("password");
    if (newPassword !== form.get("confirm")) {
      warn("The new passwords don’t match.");
      return;
    }
    if (newPassword === currentPassword) {
      warn("Choose a password different from your temporary password.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/account/first-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword,
          newPassword,
          code: form.get("code"),
        }),
      });
      if (!res.ok) {
        if (res.status === 401) {
          window.location.replace("/");
          return;
        }
        const data = await res.json();
        warn(data.error || "Please try again.");
        setBusy(false);
        return;
      }
      // The server revoked all previous sessions. Remove the stale browser cookie too.
      await authClient.signOut().catch(() => {});
      window.location.replace("/?password=changed");
    } catch {
      warn("Check your connection and try again.");
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit}>
      <h2 style={{ margin: "0 0 8px" }}>Set your password</h2>
      <p className="mut" style={{ margin: "0 0 18px" }}>
        {verifyEmail
          ? "Verify your registered email and choose a new password."
          : "Replace your temporary password before you start learning."}
      </p>
      {verifyEmail && (
        <div className="setup-verification">
          <label className="field">
            Email code
            <input
              className="input"
              type="text"
              name="code"
              placeholder="6 digits"
              inputMode="numeric"
              maxLength={6}
              pattern="[0-9]{6}"
              autoComplete="one-time-code"
              required
            />
          </label>
          <button
            type="button"
            className="btn ghost"
            disabled={sending || !!wait || busy}
            onClick={send}
          >
            {sending
              ? "Sending…"
              : wait
                ? `Resend in ${wait}s`
                : sent
                  ? "Resend code"
                  : "Send code"}
          </button>
          {sent && (
            <small role="status">
              Check your inbox. Only the latest code works, for 10 minutes.
            </small>
          )}
        </div>
      )}
      <label className="field">
        Temporary password
        <input
          name="current"
          className="input"
          type="password"
          autoComplete="current-password"
          required
          maxLength={128}
        />
      </label>
      <label className="field">
        New password
        <span className="password">
          <input
            name="password"
            className="input"
            type={show ? "text" : "password"}
            autoComplete="new-password"
            minLength={15}
            maxLength={128}
            required
          />
          <button
            type="button"
            aria-label={show ? "Hide new password" : "Show new password"}
            onClick={() => reveal(!show)}
          >
            {show ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </span>
        <small>Use at least 15 characters. Try a phrase you’ll remember.</small>
      </label>
      <label className="field">
        Confirm new password
        <input
          name="confirm"
          className="input"
          type="password"
          autoComplete="new-password"
          required
          minLength={15}
          maxLength={128}
        />
      </label>
      {error && (
        <p className="btn-err" role="alert">
          {error}
        </p>
      )}
      <button className="btn" type="submit" disabled={busy || sending}>
        {busy ? "Saving…" : "Save password"}
        <ArrowRight size={18} />
      </button>
      <button
        type="button"
        className="btn ghost"
        disabled={busy}
        onClick={async () => {
          await authClient.signOut();
          window.location.replace("/");
        }}
      >
        Sign out
      </button>
    </form>
  );
}
