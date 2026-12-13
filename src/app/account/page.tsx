import { getSession } from "@/lib/session";
import { redirect } from "next/navigation";
import Link from "next/link";
import AuthForm from "@/components/AuthForm";
export default async function Account({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string }>;
}) {
  const s = await getSession();
  if (!s) redirect("/");
  return (
    <main className="auth-wrap">
      <div className="auth-card">
        <Link href="/">Back to dashboard</Link>
        <h1>Change password</h1>
        <p>{s.user.email}</p>
        {(await searchParams).saved && (
          <p role="status" className="tag ok">
            Password changed. Other sessions were signed out.
          </p>
        )}
        <AuthForm mode="change" />
      </div>
    </main>
  );
}
