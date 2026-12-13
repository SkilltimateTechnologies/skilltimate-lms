import { notFound } from "next/navigation";
import { requireRole } from "@/lib/session";
import { readBank } from "@/services/studio";
import BankManager from "@/components/studio/BankManager";
import "@/components/studio/curriculum.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Manage questions · Studio" };
export default async function BankPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireRole("admin", "instructor");
  const { id } = await params;
  const bank = await readBank(session.user, id);
  if (!bank) notFound();
  return <BankManager key={id} {...bank} />;
}
