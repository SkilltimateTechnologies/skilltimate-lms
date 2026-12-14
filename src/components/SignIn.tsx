import { Suspense } from "react";
import Brand from "./Brand";
import AuthForm from "./AuthForm";
import { LockKeyhole, Sparkle, Orbit, Plus } from "lucide-react";
import FirstPassword from "./FirstPassword";
export default function SignIn({ setup = false }: { setup?: boolean }) {
  return (
    <main className="welcome">
      <div className="welcome-book">
        <div className="welcome-cover">
          <div className="welcome-copy">
            <h1>{setup ? "Welcome to Skilltimate!" : "Welcome back!"}</h1>
            <p>
              {setup
                ? "One last step before your first lesson."
                : "Sign in to Skilltimate Learn"}
            </p>
          </div>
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
              {setup ? <FirstPassword /> : <AuthForm mode="sign-in" />}
            </Suspense>
            <div className="private-help">
              <LockKeyhole size={17} />
              Need help signing in? Contact your course administrator.
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
