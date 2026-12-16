import { verifiedPersonalEmail } from "@/services/setup-email";
import { isTestStudent } from "@/lib/test-student";
import { requireUser } from "@/lib/session";
import AuthForm from "@/components/AuthForm";
import { readProfile } from "@/services/profile";
import Profile from "./Profile";
import "./account.css";

export const metadata = { title: "Account" };

export default async function Account({
  searchParams,
}: {
  searchParams: Promise<{ setup?: string }>;
}) {
  const session = await requireUser();
  const student =
    session.user.role === "student" && !isTestStudent(session.user);
  const [profile, contact, query] = await Promise.all([
    readProfile(session.user),
    student ? verifiedPersonalEmail(session.user.id) : undefined,
    searchParams,
  ]);
  return (
    <section className="auth-wrap">
      <div className="auth-card">
        <Profile
          profile={profile}
          contact={contact}
          prompt={query.setup === "personal" && contact === null}
        />
        <h2 className="account-security">Change password</h2>
        <AuthForm mode="change" />
      </div>
    </section>
  );
}
