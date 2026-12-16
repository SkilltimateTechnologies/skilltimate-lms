import { pendingPersonalEmail } from "@/services/setup-email";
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
  const [profile, pending, query] = await Promise.all([
    readProfile(session.user),
    student ? pendingPersonalEmail(session.user.id) : null,
    searchParams,
  ]);
  const contact = student ? profile.email : undefined;
  return (
    <section className="auth-wrap">
      <div className="auth-card">
        <Profile
          profile={profile}
          contact={contact}
          pending={pending}
          prompt={query.setup === "personal" && contact === null && !pending}
        />
        <h2 className="account-security">Change password</h2>
        <AuthForm mode="change" />
      </div>
    </section>
  );
}
