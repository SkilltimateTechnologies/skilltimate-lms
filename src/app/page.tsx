import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import SignIn from "@/components/SignIn";
export const dynamic = "force-dynamic";
export default async function Home() {
  const session = await getSession();
  if (session)
    redirect(
      ["admin", "instructor"].includes(session.user.role ?? "")
        ? "/studio"
        : "/learn",
    );
  return <SignIn />;
}
