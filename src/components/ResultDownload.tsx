"use client";
import { useState } from "react";
import { Download, Mail } from "lucide-react";
export default function ResultDownload({
  reportKey,
  allowEmail = false,
}: {
  reportKey: string;
  allowEmail?: boolean;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [mail, setMail] = useState<"idle" | "busy" | "queued" | "accepted">(
    "idle",
  );
  async function email() {
    setMail("busy");
    setError("");
    try {
      const res = await fetch("/api/results/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: reportKey }),
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      });
      const data = await res.json();
      if (!res.ok || !["queued", "accepted"].includes(data.status)) {
        setError(
          data.error || "Email unavailable. Try downloading the PDF instead.",
        );
        setMail("idle");
        return;
      }
      setMail(data.status);
    } catch {
      setError("Could not confirm email. Please try again.");
      setMail("idle");
    }
  }
  async function download() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/results/pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: reportKey }),
        cache: "no-store",
      });
      if (
        !response.ok ||
        response.headers.get("content-type") !== "application/pdf"
      )
        throw Error();
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = "Skilltimate-Answers.pdf";
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch {
      setError(
        "Could not download this report. Refresh Results and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="result-download">
      <button type="button" className="btn" onClick={download} disabled={busy}>
        <Download size={17} aria-hidden="true" />
        {busy ? "Preparing PDF…" : "Download PDF"}
      </button>
      {allowEmail && (
        <button
          type="button"
          className="btn ghost"
          onClick={email}
          disabled={mail !== "idle"}
          aria-live="polite"
        >
          <Mail size={17} aria-hidden="true" />
          {mail === "idle"
            ? "Email my report"
            : mail === "busy"
              ? "Requesting…"
              : mail === "accepted"
                ? "Email already sent"
                : "Email queued"}
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
