import { requireRole } from "@/lib/session";
import { db, schema } from "@/db";
import { asc } from "drizzle-orm";
import { listBank } from "@/services/studio";
import BankManager from "@/components/studio/BankManager";

export const dynamic = "force-dynamic";
export const metadata = { title: "Question bank · Studio" };

export default async function BankPage() {
  const session = await requireRole("admin", "instructor");
  const [{ pools, questions }, courses] = await Promise.all([
    listBank(session.user),
    db.query.courses.findMany({
      columns: { id: true, title: true, certCode: true },
      orderBy: [asc(schema.courses.title)],
    }),
  ]);
  return <BankManager courses={courses} pools={pools} questions={questions} />;
}
