"use client";
import { MIN_PASSWORD_LENGTH } from "@/lib/password-policy";
import { useState } from "react";
import { Eye, EyeOff, ArrowRight } from "lucide-react";
import ExitAssessment from "./ExitAssessment";
import { authClient } from "@/lib/auth-client";
export default function FirstPassword({
  email,
  desktop,
}: {
  email: string;
  desktop: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, warn] = useState("");
  const [show, reveal] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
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
      if (desktop) {
        const { ticket } = await res.json();
        window.location.replace(
          typeof ticket === "string" && /^[\w-]{43}$/.test(ticket)
            ? `/assessment?launch=${ticket}`
            : "/assessment",
        );
        return;
      }
      if (typeof newPassword === "string") {
        const result = await authClient.signIn
          .email({ email, password: newPassword })
          .catch(() => null);
        if (result && !result.error) {
          window.location.replace("/account?setup=personal");
          return;
        }
      }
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
        Replace your individual temporary password. No email code is needed.
      </p>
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
            minLength={MIN_PASSWORD_LENGTH}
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
        <small>
          Use at least {MIN_PASSWORD_LENGTH} characters. Try a phrase you’ll
          remember.
        </small>
      </label>
      <label className="field">
        Confirm new password
        <input
          name="confirm"
          className="input"
          type="password"
          autoComplete="new-password"
          required
          minLength={MIN_PASSWORD_LENGTH}
          maxLength={128}
        />
      </label>
      {error && (
        <p className="btn-err" role="alert">
          {error}
        </p>
      )}
      <button className="btn" type="submit" disabled={busy}>
        {busy ? "Saving…" : "Save password"}
        <ArrowRight size={18} />
      </button>
      {desktop ? (
        <ExitAssessment />
      ) : (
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
      )}
    </form>
  );
}
