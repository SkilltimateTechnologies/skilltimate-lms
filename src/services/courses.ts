import { db, schema } from "@/db";
import { and, asc, eq, inArray, sql, or, gt, isNull } from "drizzle-orm";
import { AuthError } from "@/lib/session";
import { nextLesson } from "@/lib/path";
import { randomUUID } from "crypto";

type SessionUser = { id: string; role?: string | null };

export async function publicCatalog() {
  const list = await db.query.courses.findMany({
    where: eq(schema.courses.status, "published"),
    orderBy: [asc(schema.courses.position)],
  });
  return list;
}

export async function courseBySlug(slug: string) {
  const course = await db.query.courses.findFirst({
    where: eq(schema.courses.slug, slug),
  });
  if (!course) return null;
  const mods = await db.query.modules.findMany({
    where: eq(schema.modules.courseId, course.id),
    orderBy: [asc(schema.modules.position)],
  });
  const modIds = mods.map((m) => m.id);
  const ls = modIds.length
    ? await db.query.lessons.findMany({
        columns: { id: true, moduleId: true, title: true },
        where: inArray(schema.lessons.moduleId, modIds),
        orderBy: [asc(schema.lessons.position)],
      })
    : [];
  return {
    course,
    modules: mods.map((m) => ({
      ...m,
      lessons: ls.filter((l) => l.moduleId === m.id),
    })),
  };
}

const {
  accessGrants: grants,
  courses,
  modules,
  lessons,
  lessonProgress: progress,
} = schema;
const staff = (u: SessionUser) => u.role === "admin" || u.role === "instructor";
export const currentGrant = (userId: string) =>
  and(
    eq(grants.userId, userId),
    or(isNull(grants.expiresAt), gt(grants.expiresAt, Date.now())),
  );

export async function hasAccess(userId: string, courseId: string) {
  const [row] = await db
    .select({ id: courses.id })
    .from(courses)
    .leftJoin(
      grants,
      and(eq(grants.courseId, courses.id), currentGrant(userId)),
    )
    .where(
      and(
        eq(courses.id, courseId),
        eq(courses.status, "published"),
        or(eq(courses.accessMode, "open"), sql`${grants.id} is not null`),
      ),
    );
  return !!row;
}
export async function requireAccess(user: SessionUser, courseId: string) {
  if (!staff(user) && !(await hasAccess(user.id, courseId)))
    throw new AuthError("You do not have access to this course", 403);
}

// Two queries regardless of course count. Do not fetch video URLs or lesson bodies here.
export async function myCourses(user: SessionUser) {
  const visible = await db
    .select({ course: courses })
    .from(courses)
    .leftJoin(
      grants,
      and(eq(grants.courseId, courses.id), currentGrant(user.id)),
    )
    .where(
      and(
        user.role === "admin"
          ? inArray(courses.status, ["published", "draft"])
          : eq(courses.status, "published"),
        staff(user)
          ? undefined
          : or(eq(courses.accessMode, "open"), sql`${grants.id} is not null`),
      ),
    )
    .orderBy(courses.position, courses.title);
  if (!visible.length) return [];
  const steps = await db
    .select({
      courseId: modules.courseId,
      moduleId: modules.id,
      id: lessons.id,
      title: lessons.title,
      kind: lessons.kind,
      status: progress.status,
      seen: sql<number>`coalesce(${progress.createdAt},0)`,
    })
    .from(modules)
    .innerJoin(lessons, eq(lessons.moduleId, modules.id))
    .leftJoin(
      progress,
      and(eq(progress.lessonId, lessons.id), eq(progress.userId, user.id)),
    )
    .where(
      inArray(
        modules.courseId,
        visible.map((v) => v.course.id),
      ),
    )
    .orderBy(modules.position, lessons.position);
  const byCourse = new Map<string, typeof steps>();
  for (const step of steps) {
    if (!byCourse.has(step.courseId)) byCourse.set(step.courseId, []);
    byCourse.get(step.courseId)!.push(step);
  }
  return visible
    .map(({ course }) => {
      const rows = byCourse.get(course.id) ?? [];
      return {
        course,
        totalLessons: rows.length,
        modules: new Set(rows.map((row) => row.moduleId)).size,
        videos: rows.filter((row) => row.kind === "video").length,
        completed: rows.filter((s) => s.status === "completed").length,
        next: nextLesson(rows),
        recent: rows.reduce((at, s) => Math.max(at, s.seen), 0),
      };
    })
    .sort((a, b) => b.recent - a.recent);
}

export async function markProgress(
  user: SessionUser,
  lessonId: string,
  status: "started" | "completed",
  position = 0,
) {
  if (
    typeof lessonId !== "string" ||
    !["started", "completed"].includes(status) ||
    !Number.isSafeInteger(position) ||
    position < 0
  )
    throw new AuthError("Invalid lesson progress", 422);
  const [row] = await db
    .select({ courseId: modules.courseId })
    .from(lessons)
    .innerJoin(modules, eq(modules.id, lessons.moduleId))
    .where(eq(lessons.id, lessonId));
  if (!row) throw new AuthError("Lesson not found", 404);
  await requireAccess(user, row.courseId);
  const now = Date.now();
  await db
    .insert(progress)
    .values({
      id: randomUUID(),
      userId: user.id,
      lessonId,
      status,
      position,
      createdAt: now,
      completedAt: status === "completed" ? now : null,
    })
    .onConflictDoUpdate({
      target: [progress.userId, progress.lessonId],
      set: {
        createdAt: now,
        position: sql`max(${progress.position},${position})`,
        ...(status === "completed"
          ? {
              status,
              completedAt: sql`coalesce(${progress.completedAt},${now})`,
            }
          : {}),
      },
    });
  return { ok: true };
}

export async function progressMap(userId: string, lessonIds: string[]) {
  if (!lessonIds.length)
    return new Map<string, { status: string; position: number }>();
  const rows = await db.query.lessonProgress.findMany({
    where: and(
      eq(schema.lessonProgress.userId, userId),
      inArray(schema.lessonProgress.lessonId, lessonIds),
    ),
  });
  return new Map(
    rows.map((r) => [r.lessonId, { status: r.status, position: r.position }]),
  );
}

export async function redeemInvite(user: SessionUser, code: string) {
  if (typeof code !== "string" || !code.trim() || code.length > 100)
    throw new AuthError("Enter your course code.", 422);
  const invites = schema.inviteCodes;
  return db.transaction(
    async (tx) => {
      const [invite] = await tx
        .select()
        .from(invites)
        .where(eq(invites.code, code.trim().toUpperCase()));
      if (!invite) throw new AuthError("Check the code and try again.", 404);
      if (invite.expiresAt && invite.expiresAt <= Date.now())
        throw new AuthError("This code has expired.", 410);
      if (invite.usedCount >= invite.maxUses)
        throw new AuthError("All places for this code have been taken.", 410);
      const existing = await tx
        .select({ courseId: grants.courseId })
        .from(grants)
        .where(currentGrant(user.id));
      const ids = [...new Set(invite.courseIds)].filter(
        (id) => !existing.some((g) => g.courseId === id),
      );
      if (!ids.length) return { granted: 0 };
      await tx
        .insert(grants)
        .values(
          ids.map((courseId) => ({
            id: randomUUID(),
            userId: user.id,
            courseId,
            source: "invite_code",
          })),
        )
        .onConflictDoUpdate({
          target: [grants.userId, grants.courseId],
          set: { expiresAt: null, source: "invite_code" },
        });
      await tx
        .update(invites)
        .set({ usedCount: sql`${invites.usedCount}+1` })
        .where(eq(invites.id, invite.id));
      return { granted: ids.length };
    },
    { behavior: "immediate" },
  );
}
