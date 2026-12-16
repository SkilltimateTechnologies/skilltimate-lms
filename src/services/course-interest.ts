import { isTestStudent } from "@/lib/test-student";
import { randomUUID } from "node:crypto";
import { and, desc, eq, isNull, ne, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { AuthError } from "@/lib/session";
import { checkStaff, type Staff } from "./curriculum";
import { currentGrant } from "./courses";

const { courses: c, accessGrants: g, activityLog: log, user: users } = schema;
// Requests are inbox events. Store only the authenticated ID, never a copy of contact data.
const pending = and(
  eq(log.entity, "course_interest"),
  eq(log.action, "request_info"),
  sql`not exists (select 1 from activity_log reply where reply.entity='course_interest' and reply.action='contacted' and reply.entity_id=${log.id})`,
);
const locked = and(
  eq(c.status, "published"),
  ne(c.accessMode, "open"),
  isNull(g.id),
);
export async function discovery(user: Staff) {
  if (user.role !== "student" || isTestStudent(user)) return { courses: [], generalRequested: false };
  const [items, requests] = await Promise.all([
    db
      .select({
        id: c.id,
        title: c.title,
        certCode: c.certCode,
        level: c.level,
        language: c.language,
        subtitle: c.subtitle,
      })
      .from(c)
      .leftJoin(g, and(eq(g.courseId, c.id), currentGrant(user.id)))
      .where(locked)
      .orderBy(desc(c.createdAt), c.title),
    db
      .select({ courseId: log.entityId })
      .from(log)
      .where(and(pending, eq(log.userId, user.id))),
  ]);
  const sent = new Set(requests.map((row) => row.courseId));
  return {
    courses: items.map((item) => ({ ...item, requested: sent.has(item.id) })),
    generalRequested: sent.has(null),
  };
}
export async function requestInfo(user: Staff, courseId: unknown) {
  if (user.role !== "student")
    throw new AuthError("Only students can request course information.", 403);
  if (courseId !== null && (typeof courseId !== "string" || !courseId.trim()))
    throw new AuthError("Choose a course.", 422);
  return db.transaction(async (tx) => {
    if (courseId !== null) {
      const [match] = await tx
        .select({ id: c.id })
        .from(c)
        .leftJoin(g, and(eq(g.courseId, c.id), currentGrant(user.id)))
        .where(and(eq(c.id, courseId), locked));
      if (!match)
        throw new AuthError(
          "This course is no longer available to request. Refresh your dashboard.",
          409,
        );
    }
    const existing = await tx.query.activityLog.findFirst({
      columns: { id: true },
      where: and(
        pending,
        eq(log.userId, user.id),
        courseId === null ? isNull(log.entityId) : eq(log.entityId, courseId),
      ),
    });
    if (!existing)
      await tx.insert(log).values({
        id: randomUUID(),
        userId: user.id,
        entity: "course_interest",
        entityId: courseId,
        action: "request_info",
      });
    return { ok: true };
  });
}
export async function openRequests(user: Staff) {
  checkStaff(user);
  return db
    .select({
      id: log.id,
      userId: users.id,
      name: users.name,
      email: users.email,
      courseId: log.entityId,
      title: c.title,
      createdAt: log.createdAt,
    })
    .from(log)
    .innerJoin(users, eq(users.id, log.userId))
    .leftJoin(c, eq(c.id, log.entityId))
    .where(pending)
    .orderBy(desc(log.createdAt));
}
export type InfoRequest = Awaited<ReturnType<typeof openRequests>>[number];
export async function markContacted(user: Staff, id: unknown) {
  checkStaff(user);
  if (typeof id !== "string" || !id)
    throw new AuthError("Choose a request.", 422);
  return db.transaction(async (tx) => {
    const [request] = await tx
      .select({ id: log.id })
      .from(log)
      .where(and(pending, eq(log.id, id)));
    if (!request)
      throw new AuthError(
        "This request has already been handled or is unavailable.",
        404,
      );
    await tx.insert(log).values({
      id: randomUUID(),
      userId: user.id,
      entity: "course_interest",
      entityId: id,
      action: "contacted",
    });
    return { ok: true };
  });
}