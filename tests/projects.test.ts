import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { after } from "node:test";
process.env.DATABASE_URL = "file::memory:?cache=shared";
delete process.env.TURSO_AUTH_TOKEN;
process.env.BETTER_AUTH_URL = "http://localhost:3000";
after(async () => {
  const { db } = await import("../src/db");
  db.$client.close();
});
process.env.BETTER_AUTH_SECRET = randomBytes(32).toString("hex");
test("Only authorized course members may view or download projects. Staff can safely replace and remove ZIPs.", async () => {
  const { db, schema: s } = await import("@/db");
  const { saveProject, listProjects, downloadProject, deleteProject } =
    await import("@/services/projects");
  const { deleteEmpty } = await import("@/services/library");
  for (const name of [
    "0000_peaceful_scarecrow",
    "0001_account_phone",
    "0002_exam_audience",
    "0003_course_projects",
  ])
    await db.$client.executeMultiple(
      readFileSync(`drizzle/${name}.sql`, "utf8"),
    );
  const staff = { id: "a", role: "admin" },
    student = { id: "s", role: "student" };
  await db
    .insert(s.user)
    .values({
      id: student.id,
      role: "student",
      name: "Learner",
      email: "learner@example.invalid",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  await db
    .insert(s.courses)
    .values(
      ["c", "other"].map((id) => ({
        id,
        slug: id,
        certCode: id,
        title: id,
        status: "published",
        accessMode: "invite",
      })),
    );
  const archive =
    "UEsDBBQAAAAIAMC1jV0FZnsxCwAAAAkAAAAHAAAAbWFpbi5weSsoyswr0TAx0gQAUEsBAhQAFAAAAAgAwLWNXQVmezELAAAACQAAAAcAAAAAAAAAAAAAAIABAAAAAG1haW4ucHlQSwUGAAAAAAEAAQA1AAAAMAAAAAAA";
  const input = {
    courseId: "c",
    title: "Starter",
    instructions: "Run python main.py",
    fileName: "starter.zip",
    archive,
  };
  await assert.rejects(saveProject(student, input), { status: 403 });
  for (const bad of [
    "broken",
    "UEsDBA==",
    "UEsDBBQAAAAIAMC1jV0FZnsxCwAAAAkAAAAJAAAALi4vYmFkLnB5KyjKzCvRMDHSBABQSwECFAAUAAAACADAtY1dBWZ7MQsAAAAJAAAACQAAAAAAAAAAAAAAgAEAAAAALi4vYmFkLnB5UEsFBgAAAAABAAEANwAAADIAAAAAAA==",
    "UEsDBBQAAAAIAMC1jV0FZnsxCwAAAAkAAAALAAAAcGF5bG9hZC5leGUrKMrMK9EwMdIEAFBLAQIUABQAAAAIAMC1jV0FZnsxCwAAAAkAAAALAAAAAAAAAAAAAACAAQAAAABwYXlsb2FkLmV4ZVBLBQYAAAAAAQABADkAAAA0AAAAAAA=",
  ])
    await assert.rejects(saveProject(staff, { ...input, archive: bad }), {
      status: 422,
    });
  const { id } = await saveProject(staff, input);
  await assert.rejects(deleteEmpty(staff, "course", "c"), { status: 409 });
  await assert.rejects(listProjects(student, "c"), { status: 403 });
  await assert.rejects(downloadProject(student, id), { status: 403 });
  await db
    .insert(s.accessGrants)
    .values({ id: "g", courseId: "c", userId: "s", source: "manual" });
  const list = await listProjects(student, "c");
  assert.equal(list.length, 1);
  assert.ok(!("archive" in list[0]));
  assert.equal(
    (await downloadProject(student, id)).archive.toString("base64"),
    archive,
  );
  await assert.rejects(
    saveProject(staff, { ...input, id, courseId: "other" }),
    { status: 404 },
  );
  await assert.rejects(deleteProject(student, { courseId: "c", id }), {
    status: 403,
  });
  await saveProject(staff, {
    id,
    courseId: "c",
    title: "Updated",
    instructions: "Run it.",
  });
  assert.equal((await listProjects(student, "c"))[0].title, "Updated");
  assert.equal(
    (await downloadProject(student, id)).archive.toString("base64"),
    archive,
  );
  await db.update(s.accessGrants).set({ expiresAt: 1 });
  await assert.rejects(downloadProject(student, id), { status: 403 });
  await db.update(s.courses).set({ accessMode: "open", status: "draft" });
  await assert.rejects(downloadProject(student, id), { status: 403 });
  await deleteProject(staff, { courseId: "c", id });
  await assert.rejects(downloadProject(staff, id), { status: 404 });
  assert.equal((await listProjects(staff, "c")).length, 0);
});
