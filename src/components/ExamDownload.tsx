import { Download } from "lucide-react";
import "./exam-desktop.css";

const clients = [
  {
    id: "windows",
    href: "/api/exam-client",
    art: "/friends/tempo.webp",
    action: "Download Exam Client Setup",
    note: "Windows x64 · v5.3 · Install once, then open Skilltimate Exams. Your screen is locked to the exam until you exit.",
  },
  {
    id: "android",
    href: "/api/exam-client?platform=android",
    art: "/friends/pixel.webp",
    action: "Download Android App",
    note: "Android 8 or newer · v1.0 · Install, open Skilltimate Exams, tap Start and accept the pin message. Your phone stays on the exam until you exit.",
  },
];

export default function ExamDownload() {
  return clients.map((c) => (
    <a
      key={c.id}
      className="exam-download"
      download
      href={c.href}
      aria-labelledby={`client-action-${c.id}`}
      aria-describedby={`client-platform-${c.id}`}
    >
      <img src={c.art} alt="" />
      <span>
        <span className="client-action" id={`client-action-${c.id}`}>
          <Download aria-hidden="true" />
          {c.action}
        </span>
        <span className="client-platform" id={`client-platform-${c.id}`}>
          {c.note}
        </span>
      </span>
    </a>
  ));
}
