import { Download } from "lucide-react";
import "./exam-desktop.css";

export default function ExamDownload() {
  return (
    <a
      className="exam-download"
      download
      href="/api/exam-client"
      aria-labelledby="client-action"
      aria-describedby="client-platform"
    >
      <img src="/friends/tempo.webp" alt="" />
      <span>
        <span id="client-action">
          <Download aria-hidden="true" />
          Download Exam Client Setup
        </span>
        <span id="client-platform">
          Windows x64 · v4.1 · Install once, then open Skilltimate Exams.
          Requires Windows Take a Test.
        </span>
      </span>
    </a>
  );
}
