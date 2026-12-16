import { testStudentId } from "@/lib/test-student";
import { db, schema } from "@/db";
import { and, asc, eq, gt, lte, sql } from "drizzle-orm";
import { AuthError } from "@/lib/session";
import { currentAlert, signalWrite } from "./exam-activity";
import { visibleExam } from "./exams";

// Online means recent contact from a signed-in session, not proof of attention.
const freshness = 60_000;
export async function markExamPresence(
  sessionId: string,
  user: { id: string; role?: string | null },
  paper?: { id?: string; opened?: boolean; offlineMs?: number },
) {
  if (typeof paper?.id !== "string" || !paper.id || paper.id.length > 128)
    return markPresence(sessionId, true);
  // A single network request and commit for the two check-in records.
  await db.batch([
    presenceWrite(sessionId, true),
    signalWrite(
      user,
      paper.id,
      paper.opened === true ? "open" : "here",
      paper.offlineMs,
    ),
  ]);
}
export async function markPresence(sessionId: string, inClient: boolean) {
  await presenceWrite(sessionId, inClient);
}
function presenceWrite(sessionId: string, inClient: boolean) {
  const p = schema.studentPresence;
  const seenAt = Date.now();
  return db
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
    activityLog: l,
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
        lte(e.startsAt, now),
        gt(e.endsAt, now),
      ),
    )
    .orderBy(e.startsAt, e.id);
  // A poll may name an exam that just closed. Only another live exam can replace it.
  const exam = exams.find((x) => x.id === requested) ?? exams[0];
  if (!exam) return { now, exams, exam: null, rows: [] };
  // Aggregate memberships once, rather than scanning all batches for each student.
  const bm = schema.batchMembers,
    b = schema.batches;
  const memberships = db
    .select({
      userId: bm.userId,
      names: sql<string>`group_concat(${b.name}, ', ')`.as("batch_names"),
    })
    .from(bm)
    .innerJoin(b, eq(b.id, bm.batchId))
    .groupBy(bm.userId)
    .as("memberships");
  const fields = { id: u.id, name: u.name, batch: memberships.names };
  const students = and(eq(u.role, "student"), sql`${u.id} <> ${testStudentId()}`);
  const [people, signals, attempts] = await Promise.all([
    db
      .select(fields)
      .from(u)
      .innerJoin(e, eq(e.id, exam.id))
      .leftJoin(memberships, eq(memberships.userId, u.id))
      .where(and(students, visibleExam({ id: u.id })))
      .orderBy(asc(u.name), u.id),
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
    db
      .select({
        userId: a.userId,
        attemptId: a.id,
        signal: l.action,
        checked: l.createdAt,
        events: sql<number>`coalesce(json_array_length(${l.detail}),0)`,
        startedAt: a.startedAt,
        deadlineAt: a.deadlineAt,
        submittedAt: a.submittedAt,
        status: a.status,
        total: sql<number>`count(${r.id})`,
        answered: sql<number>`count(${r.answeredAt})`,
        lastSave: sql<number | null>`max(${r.answeredAt})`,
      })
      .from(a)
      .leftJoin(
        l,
        sql`${l.id}='paper:'||${a.id} and ${l.entity}='paper_activity' and ${l.userId}=${a.userId}`,
      )
      .leftJoin(r, eq(r.attemptId, a.id))
      .where(
        and(
          eq(a.examId, exam.id),
          sql`coalesce(json_extract(${a.questionSet}, '$[0].adminPreview'),0)=0`,
        ),
      )
      .groupBy(a.id)
      .orderBy(asc(a.startedAt)),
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
    const alert =
      attempt?.status === "in_progress" && attempt.deadlineAt > now
        ? currentAlert(
            attempt.signal,
            attempt.checked ?? attempt.startedAt,
            now,
          )
        : null;
    const state = !attempt
      ? "Not started"
      : attempt.status === "auto_submitted"
        ? "Auto-submitted"
        : attempt.status === "submitted"
          ? "Submitted"
          : attempt.deadlineAt <= now
            ? "Finalizing"
            : alert === "away" || alert === "left"
              ? "Away"
              : alert
                ? "Disconnected"
                : connection === "Exam client"
                  ? "Writing"
                  : "Disconnected";
    return {
      ...person,
      alert,
      attemptId: attempt?.attemptId ?? null,
      events:
        (attempt?.events ?? 0) +
        (attempt ? 1 : 0) +
        (attempt?.submittedAt ? 1 : 0) +
        (alert === "missing" ? 1 : 0),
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
  return { now, exams, exam, rows };
}
export type MonitorSnapshot = Awaited<ReturnType<typeof monitor>>;