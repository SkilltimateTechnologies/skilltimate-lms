"use client";
import { Printer } from "lucide-react";
import "./report.css";
export default function ReportBrand({ caption }: { caption: string }) {
  return (
    <div className="report-head">
      <div className="report-brand">
        <img src="/brand/logo.png" width="144" height="34" alt="Skilltimate" />
      </div>
      <button
        type="button"
        className="btn ghost report-print"
        onClick={() => window.print()}
      >
        <Printer size={17} />
        Print / Save PDF
      </button>
      <div className="report-caption">{caption}</div>
    </div>
  );
}
