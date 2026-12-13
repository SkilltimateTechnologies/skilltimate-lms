import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { before, test } from "node:test";

// Set the URL before importing any module that constructs a database client.
process.env.DATABASE_URL = "file::memory:";
delete process.env.TURSO_AUTH_TOKEN;
process.env.BETTER_AUTH_URL = "http://localhost:3000";
const learner = { id: "a", role: "student" };
const peer = { id: "b", role: "student" };
const instructor = { id: "staff", role: "instructor" };
let learning: typeof import("../src/services/learning");

before(async () => {
  const { db, schema } = await import("../src/db");
  assert.equal(db.$client.protocol, "file");
  await db.$client.executeMultiple(await readFile("drizzle/0000_peaceful_scarecrow.sql", "utf8"));
  await db.insert(schema.user).values([learner, peer, instructor].map(({id, role}) => ({
    id, role, name: id, email: `${id}@example.test`, createdAt: new Date(), updatedAt: new Date(),
  })));
  for (const status of ["published", "draft", "archived"]) {
    await db.insert(schema.courses).values({ id: status, slug: status, status, title: status, certCode: "TEST" });
    await db.insert(schema.modules).values({ id: status, courseId: status, title: status });
    await db.insert(schema.lessons).values([2, 1].map(position => ({
      id: status + position, moduleId: status, title: "Lesson " + position, position, kind: "article", content: { bodyMd: "Read" },
    })));
    await db.insert(schema.accessGrants).values({ id: status, courseId: status, userId: learner.id, source: "admin" });
  }
  learning = await import("../src/services/learning");
});

test("course and deep links require a grant and publication, except staff draft previews", async () => {
  assert.equal((await learning.classroom(learner, "published"))?.lesson?.id, "published1");
  assert.equal(await learning.classroom(peer, "published", "published2"), null);
  assert.equal(await learning.classroom(learner, "published", "draft1"), null);
  assert.equal(await learning.classroom(learner, "draft"), null);
  assert.equal(await learning.classroom(learner, "archived"), null);
  assert.equal((await learning.classroom(instructor, "draft"))?.lesson?.id, "draft1");
});

test("progress is validated, scoped to the session and resumes the most recently visited lesson", async () => {
  const input = { lessonId: "published2", status: "started", position: 42, userId: peer.id };
  for (const body of [null, {}, { ...input, position: -1 }, { ...input, position: "1" },
    { ...input, position: 2.5 }, { ...input, status: "passed" }, { ...input, lessonId: [] }]) {
    await assert.rejects(learning.saveProgress(learner, body), { status: 400 });
  }
  await assert.rejects(learning.saveProgress(peer, input), { status: 403 });
  await assert.rejects(learning.saveProgress(learner, { ...input, lessonId: "draft1" }), { status: 403 });
  await learning.saveProgress(learner, { lessonId: "published1", status: "completed" });
  await learning.saveProgress(learner, input);
  const view = await learning.classroom(learner, "published");
  assert.equal(view?.lesson?.id, "published2");
  assert.equal(view?.outline[1].position, 42);
  assert.equal(view?.outline[0].status, "completed");
  assert.equal((await learning.classroom(learner, "published", "published1"))?.lesson?.id, "published1");
  assert.equal((await learning.classroom(instructor, "published"))?.lesson?.id, "published1");
});

test("notes are private to one user and lesson, even from staff who can open the course", async () => {
  const input = { lessonId: "published1", userId: instructor.id, bodyMd: "  Check chapter 4  " };
  await assert.rejects(learning.addNote(learner, { ...input, bodyMd: " " }), { status: 400 });
  await assert.rejects(learning.addNote(learner, { ...input, bodyMd: "x".repeat(5001) }), { status: 400 });
  await assert.rejects(learning.addNote(peer, input), { status: 403 });
  await assert.rejects(learning.addNote(learner, { ...input, lessonId: "draft1" }), { status: 403 });
  const note = await learning.addNote(learner, input);
  assert.equal(note.bodyMd, "Check chapter 4");
  const load = async () => (await learning.classroom(learner, "published", input.lessonId))?.notes;
  assert.deepEqual(await load(), [note]);
  assert.deepEqual((await learning.classroom(instructor, "published", input.lessonId))?.notes, []);
  assert.deepEqual((await learning.classroom(learner, "published", "published2"))?.notes, []);
  const removal = { lessonId: input.lessonId, noteId: note.id };
  await assert.rejects(learning.deleteNote(instructor, removal), { status: 404 });
  await assert.rejects(learning.deleteNote(learner, { ...removal, lessonId: "published2" }), { status: 404 });
  assert.deepEqual(await load(), [note]);
  const edit = { ...removal, bodyMd: "Check chapter 5" };
  await assert.rejects(learning.editNote(instructor, edit), { status: 404 });
  await assert.rejects(learning.editNote(learner, { ...edit, lessonId: "published2" }), { status: 404 });
  await assert.rejects(learning.editNote(learner, { ...edit, bodyMd: "" }), { status: 400 });
  await learning.editNote(learner, edit);
  assert.deepEqual(await load(), [{ ...note, bodyMd: edit.bodyMd }]);
  await learning.deleteNote(learner, removal);
  assert.deepEqual(await load(), []);
});

test("signed-in users can learn in published open courses, including with an expired grant", async () => {
  const { db, schema } = await import("../src/db");
  await db.insert(schema.courses).values({ id: "open", slug: "open", title: "Open", certCode: "EX", status: "published", accessMode: "open" });
  await db.insert(schema.modules).values({ id: "m", courseId: "open", title: "Open" });
  await db.insert(schema.lessons).values({ id: "l", moduleId: "m", title: "Open", kind: "article", content: {} });
  await db.insert(schema.accessGrants).values({ id: "expired", courseId: "open", userId: learner.id, source: "admin", expiresAt: 1 });
  assert.equal((await learning.classroom(learner, "open"))?.lesson?.id, "l");
  const note = await learning.addNote(peer, { lessonId: "l", bodyMd: "private" });
  await learning.saveProgress(learner, { lessonId: "l", status: "started" });
  assert.deepEqual((await learning.classroom(peer, "open"))?.notes, [note]);
  const view = await learning.classroom(learner, "open");
  assert.equal(view?.outline[0].status, "started");
  assert.deepEqual(view?.notes, []);
});

test("expired grants on provisioned courses block lessons, notes and progress", async () => {
  const { db, schema } = await import("../src/db");
  await db.insert(schema.accessGrants).values({ id: "past", courseId: "published", userId: peer.id, source: "admin", expiresAt: 1 });
  assert.equal(await learning.classroom(peer, "published"), null);
  await assert.rejects(learning.addNote(peer, { lessonId: "published2", bodyMd: "private" }), { status: 403 });
  await assert.rejects(learning.saveProgress(peer, { lessonId: "published2", status: "started" }), { status: 403 });
});

test("completing the last unfinished lesson leaves a reviewable course", async () => {
  await learning.saveProgress(learner, { lessonId: "published2", status: "completed" });
  await learning.saveProgress(learner, { lessonId: "published2", status: "started" });
  const view = await learning.classroom(learner, "published");
  assert.equal(view?.lesson?.id, "published2");
  assert.equal(view?.outline[1].status, "completed");
});
