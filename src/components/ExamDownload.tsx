import { Download } from "lucide-react";
import "./exam-desktop.css";

export default function ExamDownload() {
  return (
    <section className="exam-download">
      <div>
        <h1>Skilltimate Exams</h1>
        <p>
          Take practice tests and mock exams in the desktop app. Sign in with
          your Learn account.
        </p>
        <a className="btn" download href="/api/exam-client">
          <Download size={19} aria-hidden="true" />
          Download for Windows
        </a>
        <small>Windows 10 or 11 · 64-bit (x64) · WebView2</small>
        <small>Extract the ZIP, then open Skilltimate Exams.exe.</small>
      </div>
      <img src="/friends/tempo.webp" alt="" />
    </section>
  );
}
