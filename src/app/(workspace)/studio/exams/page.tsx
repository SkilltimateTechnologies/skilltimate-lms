import { examScheduleReady } from "@/services/exam-ready";
import ExamUnavailable from "@/components/ExamUnavailable";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/session";
import { db, schema } from "@/db";
import { asc, count, desc, eq } from "drizzle-orm";
import ExamManager from "@/components/studio/ExamManager";

export const dynamic = "force-dynamic";
export const metadata = { title: "Exams · Studio" };

export default async function ExamsAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ new?: string; saved?: string }>;
}) {
  const { user } = await requireRole("admin", "instructor");
  if (!(await examScheduleReady())) return <ExamUnavailable studio />;
  const query = await searchParams;
  if (query.new === "1") redirect("/studio/exams/new");
  const [pools, exams, courses, counts, batches] = await Promise.all([
    db.query.questionPools.findMany({
      orderBy: [
        asc(schema.questionPools.certCode),
        asc(schema.questionPools.domainCode),
      ],
    }),
    db.query.exams.findMany({ orderBy: [desc(schema.exams.createdAt)] }),
    db.query.courses.findMany({
      columns: { id: true, title: true, certCode: true, status: true },
      orderBy: [asc(schema.courses.title)],
    }),
    db
      .select({ poolId: schema.questions.poolId, n: count() })
      .from(schema.questions)
      .where(eq(schema.questions.status, "live"))
      .groupBy(schema.questions.poolId),
    db.query.batches.findMany({
      columns: { id: true, name: true, orgName: true },
      orderBy: [asc(schema.batches.name), asc(schema.batches.id)],
    }),
  ]);
  const live = new Map(counts.map((c) => [c.poolId, c.n]));
  return (
    <ExamManager
      admin={user.role === "admin"}
      savedId={query.saved}
      pools={pools.map((p) => ({ ...p, live: live.get(p.id) ?? 0 }))}
      exams={exams}
      courses={courses}
      batches={batches}
    />
  );
}
