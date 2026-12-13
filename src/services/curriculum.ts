import { randomUUID } from "node:crypto";
import { asc, eq } from "drizzle-orm";
import { keyOf, lessonContent } from "@/lib/curriculum";
import { db, schema } from "@/db";
import { AuthError } from "@/lib/session";

const { courses, modules, lessons } = schema;
export type Staff = { id: string; role?: string | null };
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export function checkStaff(user: Staff) {
  if (user.role !== "instructor" && user.role !== "admin") throw new AuthError("Forbidden", 403);
}
export function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new AuthError(message, 422);
}
export function text(value: unknown, label: string, limit = 180, optional = false) {
  check(typeof value === "string" && (optional || value.trim()), `Enter ${label}.`);
  check(value.trim().length <= limit, `Use at most ${limit} characters for ${label}.`);
  return value.trim();
}
export function record(tx: Tx, user: Staff, action: string, entity: string, entityId: string, detail?: string) {
  return tx.insert(schema.activityLog).values({ id: randomUUID(), userId: user.id, action, entity, entityId, detail });
}
export async function getCourse(tx: Tx, id: string) {
  const row = await tx.query.courses.findFirst({ where: eq(courses.id, text(id, "a course ID")) });
  if (!row) throw new AuthError("Course not found. Refresh the page.", 404);
  return row;
}
function courseLessons(tx: Tx, courseId: string) {
  return tx.select({ id: lessons.id }).from(lessons).innerJoin(modules, eq(modules.id, lessons.moduleId))
    .where(eq(modules.courseId, courseId));
}

export async function upsertCourse(user: Staff, input: Partial<typeof courses.$inferInsert>) {
  checkStaff(user);
  check(input && typeof input === "object", "Enter course details.");
  return db.transaction(async tx => {
    const prior = input.id === undefined ? null : await getCourse(tx, input.id);
    const id = prior?.id ?? randomUUID();
    const title = text(input.title ?? prior?.title, "a course title");
    const certCode = text(input.certCode ?? prior?.certCode, "a course code", 40).toUpperCase();
    const slug = text(input.slug ?? prior?.slug ?? `course-${id.slice(0, 8)}`, "a course URL", 100).toLowerCase();
    check(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) && !["exams", "results", "notes", "courses", "progress"].includes(slug),
      "Use letters, numbers and single hyphens for the URL. Exams, results, courses, notes and progress are reserved.");
    if (prior?.slug !== slug && await tx.query.courses.findFirst({ where: eq(courses.slug, slug) })) {
      throw new AuthError("That course URL is taken. Choose a different one.", 409);
    }
    const status = input.status ?? prior?.status ?? "draft";
    check(status === "draft" || status === "published", "Choose draft or published.");
    if (status === "published") check((await courseLessons(tx, id).limit(1)).length, "Add a lesson before publishing.");
    const data = { title, slug, certCode, status,
      subtitle: text(input.subtitle ?? prior?.subtitle ?? "", "the subtitle", 300, true),
      level: text(input.level ?? prior?.level ?? "Fundamentals", "a level", 60),
      language: text(input.language ?? prior?.language ?? "English", "a language", 60),
      descriptionMd: text(input.descriptionMd ?? prior?.descriptionMd ?? "", "the description", 30000, true),
    };
    if (prior) await tx.update(courses).set(data).where(eq(courses.id, id));
    else await tx.insert(courses).values({ id, ...data });
    await record(tx, user, prior ? "update" : "create", "course", id, title);
    return { id, status };
  });
}

async function getModule(tx: Tx, id: string) {
  const row = await tx.query.modules.findFirst({ where: eq(modules.id, text(id, "a module ID")) });
  if (!row) throw new AuthError("Module not found. Refresh the page.", 404);
  return row;
}
async function getLesson(tx: Tx, id: string) {
  const row = await tx.query.lessons.findFirst({ where: eq(lessons.id, text(id, "a lesson ID")) });
  if (!row) throw new AuthError("Lesson not found. Refresh the page.", 404);
  return row;
}
function siblings(tx: Tx, entity: "module" | "lesson", parentId: string) {
  const table = entity === "module" ? modules : lessons;
  const parent = entity === "module" ? modules.courseId : lessons.moduleId;
  return tx.select({ id: table.id, title: table.title, position: table.position }).from(table)
    .where(eq(parent, parentId)).orderBy(asc(table.position), asc(table.createdAt), asc(table.id));
}
export async function upsertModule(user: Staff, input: { id?: string; courseId: string; title: string }) {
  checkStaff(user);
  const title = text(input?.title, "a module title");
  return db.transaction(async tx => {
    const { id: courseId } = await getCourse(tx, input.courseId);
    const list = await siblings(tx, "module", courseId);
    check(!list.some(m => m.id !== input.id && keyOf(m.title) === keyOf(title)), "That module already exists.");
    const id = input.id === undefined ? randomUUID() : text(input.id, "a module ID");
    if (input.id) {
      check(list.some(m => m.id === id), "Module not found in this course.");
      await tx.update(modules).set({ title }).where(eq(modules.id, id));
    } else {
      await tx.insert(modules).values({ id, courseId, title, position: (list.at(-1)?.position ?? -1) + 1 });
    }
    await record(tx, user, input.id ? "update" : "create", "module", id, title);
    return { id };
  });
}

type LessonInput = { id?: string; moduleId: string; title: string; kind: string; content: Record<string, unknown>; durationSeconds?: number | null };
export async function upsertLesson(user: Staff, input: LessonInput) {
  checkStaff(user);
  const title = text(input?.title, "a lesson title");
  const { kind, durationSeconds = null } = input;
  check(durationSeconds === null || (Number.isInteger(durationSeconds) && durationSeconds > 0 && durationSeconds <= 86400),
    "Enter a positive duration in seconds, up to 24 hours.");
  let content;
  try { content = lessonContent(kind, input.content); }
  catch (e) { throw new AuthError((e as Error).message, 422); }
  return db.transaction(async tx => {
    const target = await getModule(tx, input.moduleId);
    const prior = input.id === undefined ? null : await getLesson(tx, input.id);
    const id = prior?.id ?? randomUUID();
    if (prior && prior.moduleId !== target.id) {
      check((await getModule(tx, prior.moduleId)).courseId === target.courseId, "Choose a module in this course.");
    }
    const list = await siblings(tx, "lesson", target.id);
    check(!list.some(l => l.id !== id && keyOf(l.title) === keyOf(title)), "That title already exists in this module.");
    const position = prior?.moduleId === target.id ? prior.position : (list.at(-1)?.position ?? -1) + 1;
    const data = { title, kind, content, durationSeconds, moduleId: target.id, position };
    if (prior) await tx.update(lessons).set(data).where(eq(lessons.id, id));
    else await tx.insert(lessons).values({ id, ...data });
    await record(tx, user, prior ? "update" : "create", "lesson", id, title);
    return { id };
  });
}

export async function moveItem(user: Staff, entity: "module" | "lesson", input: { id: string; direction: string }) {
  checkStaff(user);
  check(input?.direction === "up" || input?.direction === "down", "Choose up or down.");
  return db.transaction(async tx => {
    const parentId = entity === "module" ? (await getModule(tx, input.id)).courseId : (await getLesson(tx, input.id)).moduleId;
    const list = await siblings(tx, entity, parentId);
    const index = list.findIndex(row => row.id === input.id);
    const target = index + (input.direction === "up" ? -1 : 1);
    check(index >= 0 && list[target], "Already at the edge of this list. Refresh to see the current order.");
    [list[index], list[target]] = [list[target], list[index]];
    const table = entity === "module" ? modules : lessons;
    for (const [position, row] of list.entries()) {
      if (row.position !== position) await tx.update(table).set({ position }).where(eq(table.id, row.id));
    }
    await record(tx, user, "reorder", entity, input.id, input.direction);
    return { ok: true };
  });
}
export async function deleteLesson(user: Staff, id: string) {
  checkStaff(user);
  return db.transaction(async tx => {
    const lesson = await getLesson(tx, id);
    const course = await getCourse(tx, (await getModule(tx, lesson.moduleId)).courseId);
    if (course.status === "published") {
      check((await courseLessons(tx, course.id).limit(2)).length > 1, "Unpublish the course before deleting its last lesson.");
    }
    await tx.delete(lessons).where(eq(lessons.id, lesson.id));
    await record(tx, user, "delete", "lesson", lesson.id, lesson.title);
    return { ok: true };
  });
}
export async function deleteModule(user: Staff, id: string) {
  checkStaff(user);
  return db.transaction(async tx => {
    const row = await getModule(tx, id);
    check(!(await siblings(tx, "lesson", row.id)).length, "Move or delete the lessons first.");
    await tx.delete(modules).where(eq(modules.id, row.id));
    await record(tx, user, "delete", "module", row.id, row.title);
    return { ok: true };
  });
}
