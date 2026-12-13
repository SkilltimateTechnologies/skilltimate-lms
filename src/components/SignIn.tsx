import { Suspense } from "react";
import Link from "next/link";
import Brand from "./Brand";
import AuthForm from "./AuthForm";
import { BookOpen, NotebookPen, ListChecks, Play } from "lucide-react";
export default function SignIn({ register = false }: { register?: boolean }) {
  return (
    <div className="entry">
      <header>
        <Brand />
        <Link className="switcher" href="/courses">
          <BookOpen size={18} />
          Course catalog
        </Link>
      </header>
      <main className="entrybody">
        <section className="entryart aurora">
          <h1>
            Learn at
            <br />
            your pace.
          </h1>
          <p>
            Watch a lesson, take notes and test what you know. Pick up where you
            left off.
          </p>
          <div className="lessonart" aria-hidden="true">
            <div>
              <ListChecks />
            </div>
            <div>
              <NotebookPen />
            </div>
            <div>
              <Play fill="white" />
              <i />
            </div>
          </div>
        </section>
        <section className="auth-wrap">
          <div className="auth-card">
            <h2>{register ? "Create your account" : "Welcome back"}</h2>
            <p className="mut">
              {register
                ? "Use your own email. You can enter a course code after signing up."
                : "Sign in to Skilltimate Learn."}
            </p>
            <Suspense>
              <AuthForm mode={register ? "sign-up" : "sign-in"} />
            </Suspense>
            <p className="mut">
              {register ? "Already registered?" : "New to Skilltimate?"}{" "}
              <Link href={register ? "/" : "/auth/sign-up"}>
                {register ? "Sign in" : "Create an account"}
              </Link>
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
