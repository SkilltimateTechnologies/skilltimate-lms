"use client";
import { MIN_PASSWORD_LENGTH } from "@/lib/password-policy";
import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Eye, EyeOff } from "lucide-react";
import "./student-recovery.css";
type Props = {
  initialEmail: string;
  back: () => void;
};
export default function StudentRecovery({ initialEmail, back }: Props) {
  const [email, setEmail] = useState(initialEmail);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, warn] = useState("");
  const [wait, setWait] = useState(0);
  const [visible, show] = useState(false);
  const purpose = "recovery";
  useEffect(() => {
    if (wait > 0) {
      const t = setTimeout(() => setWait(wait - 1), 1000);
      return () => clearTimeout(t);
    }
  }, [wait]);
  async function send(action: "request" | "finish", form?: FormData) {
    if (busy) return;
    warn("");
    if (form && form.get("password") !== form.get("confirm")) {
      warn("The new passwords don’t match.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/student-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          email,
          code: form?.get("code"),
          newPassword: form?.get("password"),
        }),
      });
      if (!response.ok) {
        warn((await response.json()).error || "Try again.");
        return;
      }
      if (action === "request") {
        setSent(true);
        setWait(60);
      } else window.location.replace("/?password=changed");
    } catch {
      warn("Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="student-recovery"
      onSubmit={(e) => {
        e.preventDefault();
        if (sent) void send("finish", new FormData(e.currentTarget));
        else void send("request");
      }}
    >
      <h1>{sent ? "Reset your password" : "Forgot password?"}</h1>
      {!sent ? (
        <>
          <p>
            Enter your full username. We’ll send the code to your
            verified personal email. If you haven’t added one, ask your
            administrator for a temporary password.
          </p>
          <label className="field">
            Username
            <input
              name="username"
              type="text"
              autoCapitalize="none"
              spellCheck={false}
              autoComplete="username"
              autoFocus
              className="input"
              required
              value={email}
              maxLength={254}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter your full username"
            />
          </label>
        </>
      ) : (
        <>
          <p role="status">
            If you have a verified personal email, check that inbox for your
            code. It expires in 10 minutes.
          </p>
          <div className="recovery-code">
            <label className="field">
              Email code
              <input
                className="input"
                name="code"
                autoComplete="one-time-code"
                inputMode="numeric"
                autoFocus
                pattern="[0-9]{6}"
                placeholder="6 digits"
                maxLength={6}
                required
              />
            </label>
            <button
              type="button"
              className="recovery-link"
              disabled={!!wait || busy}
              onClick={() => void send("request")}
            >
              {wait ? `Resend in ${wait}s` : "Resend code"}
            </button>
          </div>
          <label className="field">
            New password
            <span className="password">
              <input
                className="input"
                name="password"
                type={visible ? "text" : "password"}
                autoComplete="new-password"
                required
                minLength={MIN_PASSWORD_LENGTH}
                maxLength={128}
              />
              <button
                type="button"
                onClick={() => show(!visible)}
                aria-label={visible ? "Hide password" : "Show password"}
              >
                {visible ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </span>
            <small>Use at least {MIN_PASSWORD_LENGTH} characters.</small>
          </label>
          <label className="field">
            Confirm new password
            <input
              className="input"
              name="confirm"
              type="password"
              autoComplete="new-password"
              required
              minLength={MIN_PASSWORD_LENGTH}
              maxLength={128}
            />
          </label>
        </>
      )}
      {error && (
        <p className="btn-err" role="alert">
          {error}
        </p>
      )}
      <button className="btn" type="submit" disabled={busy}>
        {busy ? "Please wait…" : sent ? "Save password" : "Send code"}
        <ArrowRight size={18} />
      </button>
      <button
        className="recovery-link back"
        disabled={busy}
        type="button"
        onClick={back}
      >
        <ArrowLeft size={17} />
        Back to sign in
      </button>
    </form>
  );
}