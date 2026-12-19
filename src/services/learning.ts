import { canPreviewContent } from "@/lib/test-student";
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { nextLesson } from "@/lib/path";
import { AuthError } from "@/lib/session";
import { requireAccess, markProgress } from "@/services/courses";

type User = { id: string; role?: string | null };
const { courses, modules, lessons, lessonProgress, notes } = schema;
const noteFields = { id: notes.id, bodyMd: notes.bodyMd, createdAt: notes.createdAt };

async function checkCourse(user: User, course: { id: string; status: string }) {
  const preview = course.status === "draft" && (canPreviewContent(user) || user.role === "instructor");
  if (course.status !== "published" && !preview) throw new AuthError("Course not available", 403);
  await requireAccess(user, course.id);
}

export async function classroom(user: User, slug: string, lessonId?: string) {
  const course = await db.query.courses.findFirst({ where: eq(courses.slug, slug) });
  if (!course) return null;
  try {
    await checkCourse(user, course);
  } catch (error) {
    if (error instanceof AuthError) return null;
    throw error;
  }

  // Never load every transcript and article to populate the sidebar.
  const outline = await db.select({
    id: lessons.id, title: lessons.title, kind: lessons.kind, duration: lessons.durationSeconds,
    moduleId: modules.id, moduleTitle: modules.title,
    status: lessonProgress.status, position: lessonProgress.position, seen: sql<number>`coalesce(${lessonProgress.createdAt}, 0)`,
    finished: lessonProgress.completedAt,
  }).from(modules).innerJoin(lessons, eq(lessons.moduleId, modules.id))
    .leftJoin(lessonProgress, and(eq(lessonProgress.lessonId, lessons.id), eq(lessonProgress.userId, user.id)))
    .where(eq(modules.courseId, course.id))
    .orderBy(asc(modules.position), asc(modules.id), asc(lessons.position), asc(lessons.id));
  const selected = lessonId ? outline.find(l => l.id === lessonId) :
    nextLesson(outline) ?? outline.reduce((last, item) => item.seen >= last.seen ? item : last, outline[0]);
  if (lessonId && !selected) return null;
  const lesson = selected && await db.query.lessons.findFirst({
    where: and(eq(lessons.id, selected.id), eq(lessons.moduleId, selected.moduleId)),
  });
  const privateNotes = lesson ? await db.select(noteFields).from(notes)
    .where(and(eq(notes.lessonId, lesson.id), eq(notes.userId, user.id)))
    .orderBy(desc(notes.createdAt)) : [];
  return { course, outline, lesson, notes: privateNotes };
}

function validatedBody(input: unknown): Record<string, unknown> & { lessonId: string } {
  if (!input || typeof input !== "object") throw new AuthError("Invalid request", 400);
  const body = input as Record<string, unknown>;
  const lessonId = body.lessonId;
  if (typeof lessonId !== "string" || !lessonId.trim() || lessonId.length > 128) {
    throw new AuthError("Choose a lesson", 400);
  }
  return { ...body, lessonId };
}

async function checkLesson(user: User, lessonId: string) {
  const [course] = await db.select({ id: courses.id, status: courses.status }).from(lessons)
    .innerJoin(modules, eq(modules.id, lessons.moduleId))
    .innerJoin(courses, eq(courses.id, modules.courseId))
    .where(eq(lessons.id, lessonId));
  if (!course) throw new AuthError("Lesson not found", 404);
  await checkCourse(user, course);
}

export async function saveProgress(user: User, input: unknown) {
  const { lessonId, status, position = 0 } = validatedBody(input);
  if (status !== "started" && status !== "completed") throw new AuthError("Invalid lesson status", 400);
  if (typeof position !== "number" || !Number.isInteger(position) || position < 0 || position > 86400) {
    throw new AuthError("Invalid playback position", 400);
  }
  await checkLesson(user, lessonId);
  return markProgress(user, lessonId, status, position);
}

function noteText(value: unknown) {
  if (typeof value !== "string" || !value.trim() || value.length > 5000) {
    throw new AuthError("Write a note of up to 5,000 characters", 400);
  }
  return value.trim();
}

function ownNote(user: User, lessonId: string, noteId: unknown) {
  if (typeof noteId !== "string" || !noteId || noteId.length > 128) throw new AuthError("Choose a note", 400);
  return and(eq(notes.id, noteId), eq(notes.lessonId, lessonId), eq(notes.userId, user.id));
}

export async function addNote(user: User, input: unknown) {
  const { lessonId, bodyMd } = validatedBody(input);
  await checkLesson(user, lessonId);
  const [note] = await db.insert(notes).values({
    id: randomUUID(), userId: user.id, lessonId, bodyMd: noteText(bodyMd),
  }).returning(noteFields);
  return note;
}

export async function editNote(user: User, input: unknown) {
  const { lessonId, noteId, bodyMd } = validatedBody(input);
  await checkLesson(user, lessonId);
  const [note] = await db.update(notes).set({ bodyMd: noteText(bodyMd) })
    .where(ownNote(user, lessonId, noteId)).returning(noteFields);
  if (!note) throw new AuthError("Note not found", 404);
  return note;
}

export async function deleteNote(user: User, input: unknown) {
  const { lessonId, noteId } = validatedBody(input);
  await checkLesson(user, lessonId);
  const [deleted] = await db.delete(notes).where(ownNote(user, lessonId, noteId)).returning({ id: notes.id });
  if (!deleted) throw new AuthError("Note not found", 404);
  return { ok: true };
}

export type Classroom = NonNullable<Awaited<ReturnType<typeof classroom>>>;