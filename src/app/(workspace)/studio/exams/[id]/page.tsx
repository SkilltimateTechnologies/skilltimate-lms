import { examScheduleReady } from "@/services/exam-ready";
import ExamUnavailable from "@/components/ExamUnavailable";
import { asc, desc, eq, ne } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db, schema } from "@/db";
import { requireRole } from "@/lib/session";
import { hasGradedAudience } from "@/services/studio";
import ExamBuilder from "@/components/studio/ExamBuilder";
import "./builder.css";

export const dynamic = "force-dynamic";
type Params = Promise<{ id: string }>;
export async function generateMetadata({ params }: { params: Params }) {
  return {
    title:
      (await params).id === "new" ? "New exam · Studio" : "Edit exam · Studio",
  };
}
export default async function ExamPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: Promise<{ bank?: string }>;
}) {
  await requireRole("admin", "instructor");
  if (!(await examScheduleReady())) return <ExamUnavailable studio />;
  const { id } = await params;
  const current =
    id === "new"
      ? null
      : await db.query.exams.findFirst({ where: eq(schema.exams.id, id) });
  if (current === undefined) notFound();
  const [pools, courses, questions, attempt, batches] = await Promise.all([
    db.query.questionPools.findMany({
      columns: { id: true, title: true, domainCode: true, certCode: true },
      orderBy: [asc(schema.questionPools.title)],
    }),
    db.query.courses.findMany({
      columns: { id: true, title: true, certCode: true, status: true },
      orderBy: [asc(schema.courses.title)],
    }),
    db.query.questions.findMany({
      columns: {
        id: true,
        poolId: true,
        stemMd: true,
        type: true,
        status: true,
      },
      where: ne(schema.questions.status, "retired"),
      orderBy: [desc(schema.questions.createdAt), asc(schema.questions.id)],
    }),
    current ? hasGradedAudience(id) : false,
    db.query.batches.findMany({
      columns: { id: true, name: true, orgName: true },
      orderBy: [asc(schema.batches.name), asc(schema.batches.id)],
    }),
  ]);
  const initialBank = current
    ? current.blueprint[0]?.poolId
    : (await searchParams).bank;
  return (
    <ExamBuilder
      key={id}
      current={current}
      locked={!!attempt}
      courses={courses}
      batches={batches}
      pools={pools}
      questions={questions}
      initialBank={initialBank}
    />
  );
}
