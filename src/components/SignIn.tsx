import { Suspense } from "react";
import Brand from "./Brand";
import AuthForm from "./AuthForm";
import { LockKeyhole, Sparkle, Orbit, Plus } from "lucide-react";
export default function SignIn() {
  return (
    <main className="welcome">
      <div className="welcome-book">
        <div className="welcome-cover">
          <Brand />
          <div className="friends" aria-hidden="true">
            <Orbit />
            <Sparkle fill="currentColor" />
            <Plus />
            <Sparkle fill="currentColor" />
            <img src="/friends/pixel.webp" alt="" />
            <img src="/friends/ace.webp" alt="" />
            <img src="/friends/folio.webp" alt="" />
          </div>
          <div className="cover-type">
            Learn a little.
            <br />
            Try it yourself.
          </div>
        </div>
        <section className="sign-in">
          <div>
            <Brand />
            <h1>Welcome back!</h1>
            <p>Sign in to Skilltimate Learn</p>
            <Suspense>
              <AuthForm mode="sign-in" />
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
