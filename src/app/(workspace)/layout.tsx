import AppShell from "@/components/AppShell";
import { requireUser } from "@/lib/session";

export default async function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireUser();
  return (
    <AppShell name={session.user.name} role={session.user.role ?? "student"}>
      {children}
    </AppShell>
  );
}
