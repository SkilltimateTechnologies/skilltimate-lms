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
          Download Exam Client Now
        </span>
        <span id="client-platform">
          Windows 10 or 11 (x64) · Full screen · No installation needed
        </span>
      </span>
    </a>
  );
}
