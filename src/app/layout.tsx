import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./workspace.css";
import "./learner-mobile.css";
export const metadata: Metadata = {
  title: { default: "Skilltimate Learn", template: "%s | Skilltimate Learn" },
  description:
    "Your course videos, lesson notes and practice exams in one place.",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
