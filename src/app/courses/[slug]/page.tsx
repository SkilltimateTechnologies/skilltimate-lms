import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
export default async function Detail({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  if (!(await getSession())) redirect("/");
  redirect("/learn/" + encodeURIComponent((await params).slug));
}
