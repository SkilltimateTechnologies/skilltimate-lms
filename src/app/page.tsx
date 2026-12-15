import { headers } from "next/headers";
import { proofHeader, verifyClientProof } from "@/lib/exam-client";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import SignIn from "@/components/SignIn";
export const dynamic = "force-dynamic";
export default async function Home() {
  const session = await getSession();
  const desktop = !!verifyClientProof(
    (await headers()).get(proofHeader),
    "GET",
    "/",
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
