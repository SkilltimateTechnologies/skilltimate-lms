import { getSession } from "@/lib/session";
import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import AuthForm from "@/components/AuthForm";
import { readProfile } from "@/services/profile";
import Profile from "./Profile";
import "./account.css";
export default async function Account({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string }>;
}) {
  const s = await getSession();
  if (!s) redirect("/");
  const profile = await readProfile(s.user);
  return (
    <AppShell
      who={s.user.name}
      role={s.user.role ?? "student"}
      area={s.user.role === "student" ? "learn" : "studio"}
    >
      <section className="auth-wrap">
        <div className="auth-card">
          <Profile profile={profile} />
          <h2 className="account-security">Change password</h2>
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
