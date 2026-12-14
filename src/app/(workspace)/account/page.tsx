import { requireUser } from "@/lib/session";
import AuthForm from "@/components/AuthForm";
import { readProfile } from "@/services/profile";
import Profile from "./Profile";
import "./account.css";

export const metadata = { title: "Account" };

export default async function Account() {
  const session = await requireUser();
  const profile = await readProfile(session.user);
  return (
    <section className="auth-wrap">
      <div className="auth-card">
        <Profile profile={profile} />
        <h2 className="account-security">Change password</h2>
        <AuthForm mode="change" />
      </div>
    </section>
  );
}
