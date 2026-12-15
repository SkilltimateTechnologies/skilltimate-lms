"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import ExitAssessment from "./ExitAssessment";
import { RefreshCw } from "lucide-react";
import "./exam-desktop.css";

export default function ExamShell({
  name,
  children,
}: {
  name: string;
  children: React.ReactNode;
}) {
  const path = usePathname();
  return (
    <div className="exam-window">
      <header>
        <img src="/brand/logo.png" width="135" height="31" alt="Skilltimate" />
        <nav aria-label="Exam navigation">
          <Link
            href="/learn/exams"
            aria-current={path === "/learn/exams" ? "page" : undefined}
          >
            Exams
          </Link>
          <Link
            href="/learn/results"
            aria-current={
              path.startsWith("/learn/results") ? "page" : undefined
            }
          >
            Results
          </Link>
        </nav>
        <span>{name}</span>
        <button className="btn ghost" onClick={() => window.location.reload()}>
          <RefreshCw size={16} /> Refresh
        </button>
        {!path.startsWith("/learn/results/") && <ExitAssessment />}
      </header>
      <main>{children}</main>
    </div>
  );
}
