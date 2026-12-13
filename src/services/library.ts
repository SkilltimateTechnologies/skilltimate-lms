import { db, schema as s } from "@/db";
import { eq, sql } from "drizzle-orm";
import { AuthError } from "@/lib/session";
import { checkStaff, record, type Staff, type Tx } from "./curriculum";

// Use the same checks in the editor and inside the delete transaction. Never cascade children.
async function inspect(q: Tx | typeof db, kind: string, id: string) {
  if (typeof id !== "string" || !id.trim())
    throw new AuthError("Missing item ID.", 422);
  if (kind === "bank") {
    const item = await q.query.questionPools.findFirst({
      where: eq(s.questionPools.id, id),
    });
    if (!item) throw new AuthError("Question bank not found.", 404);
    const { blocked } = await q.get<{ blocked: string | null }>(sql`select case
    when exists(select 1 from questions where pool_id=${id}) then 'Only empty banks can be deleted. Draft, live, in-review and retired questions all count.'
    when exists(select 1 from exams e, json_each(e.blueprint) slot where json_extract(slot.value,'$.poolId')=${id}) then 'This bank is used by an exam.'
    end as blocked`);
    return { kind, item, blocked } as const;
  }
  if (kind !== "course") throw new AuthError("Unknown item.", 404);
  const item = await q.query.courses.findFirst({ where: eq(s.courses.id, id) });
  if (!item) throw new AuthError("Course not found.", 404);
  const { blocked } = await q.get<{ blocked: string | null }>(sql`select case
   when exists(select 1 from modules where course_id=${id}) then 'Remove all lessons and modules before deleting this course.'
   when exists(select 1 from course_projects where course_id=${id}) then 'Remove all projects before deleting this course.'
   when exists(select 1 from exams where course_id=${id}) then 'This course has linked exams.'
   when exists(select 1 from access_grants where course_id=${id}) then 'This course has student enrollments.'
   when exists(select 1 from invite_codes i, json_each(i.course_ids) ref where ref.value=${id}) then 'This course is linked to an invitation.'
   when exists(select 1 from question_pools where cert_code=${item.certCode}) and not exists(select 1 from courses where cert_code=${item.certCode} and id<>${id}) then 'This is the only course linked to a question bank with this course code.'
   end as blocked`);
  return { kind, item, blocked } as const;
}
export async function libraryDetails(user: Staff, kind: string, id: string) {
  checkStaff(user);
  return inspect(db, kind, id);
}
export async function deleteEmpty(user: Staff, kind: string, id: string) {
  checkStaff(user);
  return db.transaction(async (tx) => {
    const { item, blocked } = await inspect(tx, kind, id);
    if (blocked) throw new AuthError(blocked, 409);
    if (kind === "bank")
      await tx.delete(s.questionPools).where(eq(s.questionPools.id, item.id));
    else await tx.delete(s.courses).where(eq(s.courses.id, item.id));
    await record(tx, user, "delete", kind, item.id, item.title);
    return { ok: true };
  });
}