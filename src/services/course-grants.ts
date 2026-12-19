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
    coverage: await batchCoverage(),
  };
}
/** How many current members of each batch hold an active grant to each course. Rows with no grants are left out. */
export function batchCoverage() {
  return db.all<{ courseId: string; batchId: string; granted: number }>(
    sql`select g.course_id as courseId,m.batch_id as batchId,count(distinct g.user_id) as granted
 from access_grants g join batch_members m on m.user_id=g.user_id join user u on u.id=g.user_id
 where u.role='student' and (g.expires_at is null or g.expires_at>${Date.now()})
 group by g.course_id,m.batch_id`,
  );
}
/** Per course: the batches with at least one member holding access, with member and access counts. */
export async function courseBatchAccess() {
  const [rows, sizes] = await Promise.all([
    batchCoverage(),
    db.all<{ id: string; name: string; members: number }>(
      sql`select b.id,b.name,count(u.id) as members from batches b left join batch_members m on m.batch_id=b.id
 left join user u on u.id=m.user_id and u.role='student' group by b.id`,
    ),
  ]);
  const byId = new Map(sizes.map((b) => [b.id, b]));
  const out = new Map<string, { id: string; name: string; members: number; granted: number }[]>();
  for (const r of rows) {
    const b = byId.get(r.batchId);
    if (!b) continue;
    if (!out.has(r.courseId)) out.set(r.courseId, []);
    out.get(r.courseId)!.push({ ...b, granted: r.granted });
  }
  for (const list of out.values())
    list.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  return out;
}
export type GrantOptions = Awaited<ReturnType<typeof grantOptions>>;
type Input = {
  courseId: string;
  audience?: string;
  userId?: string;
  batchId?: string;
  batchIds?: string[];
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
    batchIds,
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
      ? (typeof batchId === "string" && batchId.trim() && batchIds === undefined) ||
          (batchId === undefined &&
            Array.isArray(batchIds) &&
            batchIds.length > 0 &&
            batchIds.length <= 200 &&
            batchIds.every((id) => typeof id === "string" && id.trim()) &&
            new Set(batchIds).size === batchIds.length)
      : batchId === undefined && batchIds === undefined,
    "Choose batches only for batch access.",
  );
  const chosen = group ? (batchIds ?? [batchId!]) : [];
  const inChosen = sql.join(chosen.map((id) => sql`${id}`), sql`,`);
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
    if (group) {
      const found = await tx.get<{ n: number }>(
        sql`select count(*) as n from batches where id in (${inChosen})`,
      );
      check(found?.n === chosen.length, "Batch not found.");
    }
    const audienceFilter = single
      ? sql`and u.id=${userId!}`
      : group
        ? sql`and exists(select 1 from batch_members m where m.user_id=u.id and m.batch_id in (${inChosen}))`
        : sql``;
    // A student in two chosen batches gets one grant, labelled with the first of them.
    const source = group
      ? sql`(select m.batch_id from batch_members m where m.user_id=u.id and m.batch_id in (${inChosen}) order by m.batch_id limit 1)`
      : sql`${null}`;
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
    select lower(hex(randomblob(16))),u.id,${courseId},${group ? "batch" : "admin"},${source},${staff.id},${now}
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
        JSON.stringify({ courseId, audience, batchIds: group ? chosen : undefined, userId, granted }),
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
