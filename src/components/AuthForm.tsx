"use client";
import StudentRecovery from "./StudentRecovery";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Eye, EyeOff, ArrowRight } from "lucide-react";
import { authClient } from "@/lib/auth-client";
export default function AuthForm({ mode }: { mode: "sign-in" | "change" }) {
  const search = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [show, setShow] = useState(false);
  const [step, setStep] = useState<"first" | "recovery" | null>(null);
  const [address, setAddress] = useState("");
  const change = mode === "change";
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(e.currentTarget);
    const read = (key: string) => String(form.get(key) ?? "");
    const email = read("email").trim(),
      password = read("password");
    try {
      const r = change
        ? await authClient.changePassword({
            currentPassword: read("current"),
            newPassword: password,
            revokeOtherSessions: true,
          })
        : await authClient.signIn.email({ email, password });
      if (r.error) {
        if (!change && String(r.error.code) === "FIRST_LOGIN") {
          setAddress(email);
          setStep("first");
          setShow(false);
          setBusy(false);
          return;
        }
        setError(r.error.message || "Check the details and try again.");
        setBusy(false);
        return;
      }
      const next = search.get("next") || "/";
      window.location.assign(
        change
          ? "/account?saved=1"
          : /^\/(learn|exam|studio|courses|account)(\/[a-z0-9_-]+)*$/i.test(
                next,
              )
            ? next
            : "/",
      );
    } catch {
      setError("Could not connect. Check your connection and try again.");
      setBusy(false);
    }
  }
  if (step)
    return (
      <StudentRecovery
        purpose={step}
        initialEmail={address}
        back={() => {
          setStep(null);
          setError("");
          setShow(false);
        }}
      />
    );
  return (
    <form onSubmit={submit}>
      {!change && search.get("password") === "changed" && (
        <p className="success" role="status">
          Password saved. Sign in with your new password.
        </p>
      )}
      {change ? (
        <label className="field">
          Current password
          <input
            name="current"
            type="password"
            autoComplete="current-password"
            required
            className="input"
          />
        </label>
      ) : (
        <label className="field">
          Email
          <input
            name="email"
            id="email"
            defaultValue={address}
            className="input"
            type="email"
            required
            autoComplete="email"
            placeholder="you@example.com"
          />
        </label>
      )}
      <label className="field">
        {change ? "New password" : "Password"}
        <span className="password">
          <input
            type={show ? "text" : "password"}
            id="password"
            name="password"
            className="input"
            autoComplete={change ? "new-password" : "current-password"}
            required
            minLength={8}
            maxLength={128}
          />
          <button
            type="button"
            aria-label={show ? "Hide password" : "Show password"}
            onClick={() => setShow(!show)}
          >
            {show ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </span>
        {change && <small>At least 8 characters</small>}
      </label>
      {error && (
        <p className="btn-err" role="alert">
          {error}
        </p>
      )}
      <button className="btn" disabled={busy}>
        {busy ? "Please wait…" : change ? "Change password" : "Sign in"}
        <ArrowRight size={19} />
      </button>
      {!change && (
        <button
          type="button"
          className="recovery-link forgot"
          disabled={busy}
          onClick={(e) => {
            setAddress(
              String(new FormData(e.currentTarget.form!).get("email") ?? ""),
            );
            setStep("recovery");
          }}
        >
          Forgot password?
        </button>
      )}
    </form>
  );
}
