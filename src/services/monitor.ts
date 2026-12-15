import { db, schema } from "@/db";
import { and, asc, desc, eq, gt, sql } from "drizzle-orm";
import { AuthError } from "@/lib/session";
import { visibleExam } from "./exams";

// Online means recent contact from a signed-in session, not proof of attention.
const freshness = 60_000;
export async function markPresence(sessionId: string, inClient: boolean) {
  const p = schema.studentPresence;
  const seenAt = Date.now();
  await db
    .insert(p)
    .values({ sessionId, seenAt, inClient })
    .onConflictDoUpdate({
      target: p.sessionId,
      set: { seenAt, inClient },
      setWhere: sql`${p.seenAt} <= ${seenAt - 10000} OR ${p.inClient} <> ${inClient}`,
    });
}

export async function monitor(
  user: { role?: string | null },
  requested?: string,
) {
  if (user.role !== "admin") throw new AuthError("Forbidden", 403);
  const {
    exams: e,
    user: u,
    examAttempts: a,
    session: s,
    studentPresence: p,
    courses: c,
    attemptResponses: r,
  } = schema;
  const now = Date.now();
  const exams = await db
    .select({
      id: e.id,
      title: e.title,
      startsAt: e.startsAt,
      endsAt: e.endsAt,
    })
    .from(e)
    .innerJoin(c, eq(c.id, e.courseId))
    .where(
      and(
        eq(e.status, "published"),
        eq(c.status, "published"),
        sql`${e.startsAt} IS NOT NULL AND ${e.endsAt} IS NOT NULL`,
      ),
    )
    .orderBy(
      sql`CASE WHEN ${e.endsAt} <= ${now} THEN 2 WHEN ${e.startsAt} <= ${now} THEN 0 ELSE 1 END`,
      sql`CASE WHEN ${e.endsAt} <= ${now} THEN -${e.startsAt} ELSE ${e.startsAt} END`,
      e.id,
    );
  const exam =
    requested === "all"
      ? null
      : requested
        ? exams.find((x) => x.id === requested)
        : exams[0];
  if (requested && requested !== "all" && !exam)
    throw new AuthError("This exam is no longer available.", 404);
  const fields = {
    id: u.id,
    name: u.name,
    batch: sql<
      string | null
    >`(select group_concat(b.name, ', ') from batch_members bm join batches b on b.id=bm.batch_id where bm.user_id="user"."id")`,
  };
  const students = eq(u.role, "student");
  const [people, signals, attempts] = await Promise.all([
    exam
      ? db
          .select(fields)
          .from(u)
          .innerJoin(e, eq(e.id, exam.id))
          .where(and(students, visibleExam({ id: u.id })))
          .orderBy(asc(u.name), u.id)
      : db.select(fields).from(u).where(students).orderBy(asc(u.name), u.id),
    db
      .select({
        id: s.userId,
        lastSeen: sql<number>`max(${p.seenAt})`,
        client: sql<
          number | null
        >`max(case when ${p.inClient} then ${p.seenAt} end)`,
      })
      .from(p)
      .innerJoin(s, eq(s.id, p.sessionId))
      .where(gt(s.expiresAt, new Date(now)))
      .groupBy(s.userId),
    exam
      ? db
          .select({
            userId: a.userId,
            startedAt: a.startedAt,
            deadlineAt: a.deadlineAt,
            submittedAt: a.submittedAt,
            status: a.status,
            total: sql<number>`count(${r.id})`,
            answered: sql<number>`count(${r.answeredAt})`,
            lastSave: sql<number | null>`max(${r.answeredAt})`,
          })
          .from(a)
          .leftJoin(r, eq(r.attemptId, a.id))
          .where(
            and(
              eq(a.examId, exam.id),
              sql`coalesce(json_extract(${a.questionSet}, '$[0].adminPreview'),0)=0`,
            ),
          )
          .groupBy(a.id)
          .orderBy(asc(a.startedAt))
      : [],
  ]);
  const presence = new Map(signals.map((x) => [x.id, x]));
  const started = new Map(attempts.map((x) => [x.userId, x]));
  const rows = people.map((person) => {
    const seen = presence.get(person.id),
      attempt = started.get(person.id);
    const connection =
      (seen?.client ?? 0) > now - freshness
        ? "Exam client"
        : (seen?.lastSeen ?? 0) > now - freshness
          ? "LMS"
          : "Offline";
    const state = !exam
      ? "—"
      : !attempt
        ? exam.endsAt! <= now
          ? "Absent"
          : "Not started"
        : attempt.status === "auto_submitted"
          ? "Auto-submitted"
          : attempt.status === "submitted"
            ? "Submitted"
            : attempt.deadlineAt <= now
              ? "Finalizing"
              : connection === "Exam client"
                ? "Writing"
                : "Disconnected";
    return {
      ...person,
      connection,
      state,
      lastSeen: seen?.lastSeen ?? null,
      startedAt: attempt?.startedAt ?? null,
      submittedAt: attempt?.submittedAt ?? null,
      answered: attempt?.answered ?? 0,
      total: attempt?.total ?? 0,
      lastSave: attempt?.lastSave ?? null,
    };
  });
  return { now, exams, exam: exam ?? null, rows };
}
export type MonitorSnapshot = Awaited<ReturnType<typeof monitor>>;
