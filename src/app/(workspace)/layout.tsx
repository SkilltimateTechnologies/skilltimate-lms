import { examGate } from "@/lib/exam-gate";
import { activePaper } from "@/services/exams";
import { redirect } from "next/navigation";
import ExamShell from "@/components/ExamShell";
import AppShell from "@/components/AppShell";
import { requireUser } from "@/lib/session";

export default async function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireUser();
  // Presentation only: each page and API separately verifies the signed request.
  if ((await examGate(session)) === "desktop") {
    const active = await activePaper(session.user);
    if (active) redirect(`/exam/${active}`);
    return <ExamShell name={session.user.name}>{children}</ExamShell>;
  }
  return (
    <AppShell name={session.user.name} role={session.user.role ?? "student"}>
      {children}
    </AppShell>
  );
}
