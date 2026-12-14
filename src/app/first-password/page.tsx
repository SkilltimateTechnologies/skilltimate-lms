import { redirect } from "next/navigation";
import { loginState } from "@/lib/session";
import SignIn from "@/components/SignIn";
export const metadata = { title: "Set your password" };
export default async function FirstSignIn() {
  const { session, pending } = await loginState();
  if (!session || !pending) redirect("/");
  return <SignIn setup />;
}
