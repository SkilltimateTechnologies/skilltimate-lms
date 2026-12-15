import { cookies } from "next/headers";
import { bindingCookie } from "@/lib/exam-client";
import { AssessmentGuard } from "@/components/AssessmentGuard";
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
export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  const assessment = (await cookies()).has(bindingCookie);
  return (
    <html lang="en">
      <body>
        {assessment ? <AssessmentGuard>{children}</AssessmentGuard> : children}
      </body>
    </html>
  );
}
