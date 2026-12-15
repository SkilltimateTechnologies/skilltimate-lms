import { Download } from "lucide-react";
import "./exam-desktop.css";

export default function ExamDownload() {
  return (
    <section className="exam-download">
      <div>
        <h1>Skilltimate Exams</h1>
        <p>
          Open the portable app and sign in with your Learn account. Windows
          restricts other apps during the exam.
        </p>
        <a className="btn" download href="/api/exam-client">
          <Download size={19} aria-hidden="true" />
          Download for Windows
        </a>
        <small>Windows 10 or 11 · 64-bit (x64) · Take a Test required</small>
        <small>Run Skilltimate-Exams.exe. No installation needed.</small>
      </div>
      <img src="/friends/tempo.webp" alt="" />
    </section>
  );
}
