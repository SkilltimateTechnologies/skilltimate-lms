import { getSession } from "@/lib/session";
import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import AuthForm from "@/components/AuthForm";
export default async function Account({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string }>;
}) {
  const s = await getSession();
  if (!s) redirect("/");
  return (
    <AppShell
      who={s.user.name}
      role={s.user.role ?? "student"}
      area={s.user.role === "student" ? "learn" : "studio"}
    >
      <section className="auth-wrap">
        <div className="auth-card">
          <h1>Change password</h1>
          <p>{s.user.email}</p>
          {(await searchParams).saved && (
            <p role="status" className="tag ok">
              Password changed. Other sessions were signed out.
            </p>
          )}
          <AuthForm mode="change" />
        </div>
      </section>
    </AppShell>
  );
}
