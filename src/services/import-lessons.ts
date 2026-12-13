import { randomUUID } from "node:crypto";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { keyOf, previewSheet } from "@/lib/curriculum";
import { checkStaff, check, getCourse, record, type Staff, type Tx } from "./curriculum";

const { modules, lessons } = schema;

export async function curriculumOutline(tx: Tx | typeof db, courseId: string) {
  const sections = await tx.select().from(modules).where(eq(modules.courseId, courseId))
    .orderBy(asc(modules.position), asc(modules.createdAt), asc(modules.id));
  const items = await tx.select({ lesson: lessons }).from(lessons).innerJoin(modules, eq(lessons.moduleId, modules.id))
    .where(eq(modules.courseId, courseId)).orderBy(asc(lessons.position), asc(lessons.createdAt), asc(lessons.id));
  const byId = new Map(sections.map(m => [m.id, { ...m, lessons: [] as (typeof lessons.$inferSelect)[] }]));
  for (const { lesson } of items) byId.get(lesson.moduleId)?.lessons.push(lesson);
  return [...byId.values()];
}

export async function importLessons(user: Staff, input: { courseId: string; csv: string }) {
  checkStaff(user);
  check(typeof input?.csv === "string", "Choose a CSV or paste rows.");
  return db.transaction(async tx => {
    const { id: courseId } = await getCourse(tx, input.courseId);
    const existing = await curriculumOutline(tx, courseId);
    const { rows, errors } = previewSheet(input.csv, existing);
    check(!errors.length, errors.slice(0, 5).join(" "));
    let position = (existing.at(-1)?.position ?? -1) + 1;
    const slots = new Map(existing.map(m => [keyOf(m.title), { id: m.id, next: (m.lessons.at(-1)?.position ?? -1) + 1 }]));
    check(slots.size === existing.length, "Rename duplicate modules before importing.");
    const fresh: (typeof modules.$inferInsert)[] = [];
    const videos = rows.map(row => {
      const key = keyOf(row.module);
      let slot = slots.get(key);
      if (!slot) {
        slot = { id: randomUUID(), next: 0 };
        fresh.push({ id: slot.id, courseId, title: row.module, position: position++ });
        slots.set(key, slot);
      }
      return { id: randomUUID(), moduleId: slot.id, position: slot.next++, title: row.title,
        kind: "video", content: row.content, durationSeconds: row.durationSeconds };
    });
    // Keep each SQLite statement below the parameter limit, without splitting the transaction.
    for (let i = 0; i < fresh.length; i += 100) await tx.insert(modules).values(fresh.slice(i, i + 100));
    for (let i = 0; i < videos.length; i += 100) await tx.insert(lessons).values(videos.slice(i, i + 100));
    await record(tx, user, "import", "course", courseId, `${videos.length} videos`);
    return { imported: videos.length, createdModules: fresh.length };
  });
}
