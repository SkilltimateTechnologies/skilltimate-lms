import { Suspense } from "react";
import Brand from "./Brand";
import AuthForm from "./AuthForm";
import { LockKeyhole, Sparkle, Orbit, Plus } from "lucide-react";
import ExitAssessment from "./ExitAssessment";
import FirstPassword from "./FirstPassword";
export default function SignIn({
  desktop = false,
  setup,
}: {
  desktop?: boolean;
  setup?: string;
}) {
  return (
    <main className="welcome">
      <div className="welcome-book">
        <div className="welcome-cover">
          {desktop && (
            <div className="welcome-copy">
              <h1>Skilltimate Exams</h1>
              <p>Windows secure mode is on. Sign in with your Learn account.</p>
            </div>
          )}
          {setup && (
            <div className="welcome-copy">
              <h1>Welcome to Skilltimate!</h1>
              <p>One last step before your first lesson.</p>
            </div>
          )}
          <div className="friends" aria-hidden="true">
            <Orbit />
            <Sparkle fill="currentColor" />
            <Plus />
            <Sparkle fill="currentColor" />
            <img src="/friends/pixel.webp" alt="" />
            <img src="/friends/ace.webp" alt="" />
            <img src="/friends/folio.webp" alt="" />
          </div>
        </div>
        <section className="sign-in">
          <div>
            <Brand />
            <Suspense>
              {setup ? (
                <FirstPassword email={setup} desktop={desktop} />
              ) : (
                <AuthForm mode="sign-in" />
              )}
            </Suspense>
            <div className="private-help">
              <LockKeyhole size={17} />
              Need help signing in? Contact your course administrator.
            </div>
            {desktop && !setup && <ExitAssessment label="Exit secure mode" />}
          </div>
        </section>
      </div>
    </main>
  );
}
