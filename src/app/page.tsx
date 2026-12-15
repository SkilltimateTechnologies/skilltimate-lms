import { cookies } from "next/headers";
import { bindingCookie, acceptsLease } from "@/lib/exam-client";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import SignIn from "@/components/SignIn";
export const dynamic = "force-dynamic";
export default async function Home() {
  const session = await getSession();
  const desktop = acceptsLease(
    (await cookies()).get(bindingCookie)?.value,
    session?.session.token ?? null,
  );
  if (desktop && session) redirect("/learn/exams");
  if (session)
    redirect(
      ["admin", "instructor"].includes(session.user.role ?? "")
        ? "/studio"
        : "/learn",
    );
  return <SignIn desktop={desktop} />;
}
