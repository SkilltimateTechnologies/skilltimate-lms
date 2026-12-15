"use client";
import { useState } from "react";
import { Download } from "lucide-react";
export default function ResultDownload({ reportKey }: { reportKey: string }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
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
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
