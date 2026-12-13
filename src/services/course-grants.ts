import { asc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { AuthError } from "@/lib/session";
import { check, checkStaff, record, type Staff } from "./curriculum";
const { user: users, batches, batchMembers, courses } = schema;

export async function grantOptions(staff: Staff) {
  checkStaff(staff);
  const [students, groups, links, catalog] = await Promise.all([
    db
      .select({ id: users.id, name: users.name, email: users.email })
      .from(users)
      .where(eq(users.role, "student"))
      .orderBy(asc(users.name), asc(users.email)),
    db
      .select({ id: batches.id, name: batches.name, orgName: batches.orgName })
      .from(batches)
      .orderBy(asc(batches.name)),
    db
      .select({ id: batchMembers.batchId, userId: batchMembers.userId })
      .from(batchMembers)
      .innerJoin(users, eq(users.id, batchMembers.userId))
      .where(eq(users.role, "student")),
    db
      .select({
        id: courses.id,
        title: courses.title,
        status: courses.status,
        accessMode: courses.accessMode,
        code: courses.certCode,
      })
      .from(courses)
      .orderBy(asc(courses.title)),
  ]);
  const byBatch = new Map(groups.map((g) => [g.id, [] as string[]]));
  for (const m of links) byBatch.get(m.id)?.push(m.userId);
  return {
    students,
    batches: groups.map((b) => ({ ...b, studentIds: byBatch.get(b.id)! })),
    courses: catalog,
  };
}
export type GrantOptions = Awaited<ReturnType<typeof grantOptions>>;
type Input = {
  courseId: string;
  audience?: string;
  userId?: string;
  batchId?: string;
  confirmedIds?: string[];
};
export async function grantAccess(staff: Staff, input: Input) {
  checkStaff(staff);
  check(
    typeof input?.courseId === "string" && input.courseId.trim(),
    "Choose a course.",
  );
  const {
    courseId,
    userId,
    batchId,
    confirmedIds,
    audience = "student",
  } = input;
  check(
    audience === "student" || audience === "batch" || audience === "all",
    "Choose who should have access.",
  );
  const single = audience === "student",
    group = audience === "batch";
  check(
    single ? typeof userId === "string" && userId.trim() : userId === undefined,
    "Choose one student only for individual access.",
  );
  check(
    group
      ? typeof batchId === "string" && batchId.trim()
      : batchId === undefined,
    "Choose a batch only for batch access.",
  );
  check(
    single
      ? confirmedIds === undefined
      : Array.isArray(confirmedIds) &&
          confirmedIds.length &&
          confirmedIds.every((id) => typeof id === "string"),
    "Confirm the selected students.",
  );
  return db.transaction(async (tx) => {
    const course = await tx.query.courses.findFirst({
      where: eq(courses.id, courseId),
      columns: { id: true, status: true },
    });
    check(
      course && course.status !== "archived",
      "Choose an available course.",
    );
    if (group)
      check(
        await tx.query.batches.findFirst({
          where: eq(batches.id, batchId!),
          columns: { id: true },
        }),
        "Batch not found.",
      );
    const audienceFilter = single
      ? sql`and u.id=${userId!}`
      : group
        ? sql`and exists(select 1 from batch_members m where m.user_id=u.id and m.batch_id=${batchId!})`
        : sql``;
    const targets = await tx.all<{ id: string }>(
      sql`select u.id from user u where u.role='student' ${audienceFilter}`,
    );
    check(
      targets.length,
      single ? "Student not found." : "No students in this group.",
    );
    // Confirm an exact snapshot, including moves that leave the head count unchanged.
    if (!single) {
      const requested = new Set(confirmedIds);
      if (
        targets.length !== confirmedIds!.length ||
        targets.some((t) => !requested.has(t.id))
      )
        throw new AuthError(
          "The roster changed. Reopen Give access to review the new list.",
          409,
        );
    }
    const now = Date.now();
    // One set-based write, even for large intakes. Leave active grants and their expiry dates alone.
    const added =
      await tx.run(sql`insert into access_grants (id,user_id,course_id,source,batch_id,granted_by,created_at)
    select lower(hex(randomblob(16))),u.id,${courseId},${group ? "batch" : "admin"},${batchId ?? null},${staff.id},${now}
    from user u where u.role='student' ${audienceFilter}
    on conflict(user_id,course_id) do update set expires_at=null,granted_by=excluded.granted_by,source=excluded.source,batch_id=excluded.batch_id
    where access_grants.expires_at is not null and access_grants.expires_at<=${now}`);
    const granted = added.rowsAffected;
    const grant = single
      ? await tx.get<{ id: string }>(
          sql`select id from access_grants where user_id=${userId!} and course_id=${courseId}`,
        )
      : undefined;
    if (granted)
      await record(
        tx,
        staff,
        "grant",
        "access",
        grant?.id ?? courseId,
        JSON.stringify({ courseId, audience, batchId, userId, granted }),
      );
    return {
      id: grant?.id,
      granted,
      existing: targets.length - granted,
      total: targets.length,
    };
  });
}
export function grantCourse(staff: Staff, userId: string, courseId: string) {
  return grantAccess(staff, { userId, courseId });
}
