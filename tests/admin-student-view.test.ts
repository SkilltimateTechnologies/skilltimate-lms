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
test("Admin Student view previews draft and restricted work without enrollment, student statistics or exam locks", async () => {
  const { db, schema: s } = await import("@/db");
  for (const file of [
    "0000_peaceful_scarecrow",
    "0001_account_phone",
    "0002_exam_audience",
    "0005_exam_schedule",
    "0003_course_projects",
  ])
    await db.$client.executeMultiple(
      readFileSync(`drizzle/${file}.sql`, "utf8"),
    );
  const { myCourses } = await import("@/services/courses");
  const { classroom, saveProgress } = await import("@/services/learning");
  const { listProjects, downloadProject } = await import("@/services/projects");
  const api = await import("@/services/exams");
  const { upsertExam } = await import("@/services/studio");
  const admin = { id: "a", role: "admin" },
    student = { id: "s", role: "student" },
    teacher = { id: "t", role: "instructor" },
    team={id:randomBytes(16).toString("hex"),role:"student"};
  process.env.LMS_TEST_STUDENT_ID=team.id;
  await db
    .insert(s.user)
    .values(
      [admin, student, teacher,team].map((u) => ({
        ...u,
        email: `${u.id}@example.invalid`,
        name: u.id,
        createdAt: new Date(),
        updatedAt: new Date(),
      })),
    );
  await db
    .insert(s.courses)
    .values(
      ["draft", "published", "archived"].map((id) => ({
        id,
        slug: id,
        title: id,
        certCode: "C",
        status: id,
        accessMode: "provisioned",
      })),
    );
  await db
    .insert(s.modules)
    .values({ id: "m", courseId: "draft", title: "Module" });
  await db
    .insert(s.lessons)
    .values({
      id: "l",
      moduleId: "m",
      kind: "article",
      title: "Test",
      content: { bodyMd: "Test" },
    });
  await db
    .insert(s.courseProjects)
    .values({
      id: "project",
      courseId: "draft",
      title: "Kit",
      instructions: "Read",
      fileName: "kit.zip",
      size: 3,
      archive: Buffer.from("abc"),
    });
  const catalog = async (u: typeof admin) =>
    (await myCourses(u)).map((x) => x.course.id).sort();
  assert.deepEqual(await catalog(admin), ["draft", "published"]);
  assert.deepEqual(await catalog(student), []);
  assert.deepEqual(await catalog(team),["draft","published"]);
  assert.equal((await classroom(team,"draft"))?.lesson?.id,"l");
  assert.equal((await listProjects(team,"draft")).length,1);
  const {discovery}=await import("@/services/course-interest");
  assert.deepEqual((await discovery(team)).courses,[]);
  await assert.rejects(upsertExam(team,{} as never),{status:403});
  assert.deepEqual(await catalog(teacher), ["published"]);
  assert.equal((await classroom(admin, "draft"))?.lesson?.id, "l");
  assert.equal(await classroom(student, "draft"), null);
  await saveProgress(admin, { lessonId: "l", status: "completed" });
  assert.equal(
    (await myCourses(admin)).find((x) => x.course.id === "draft")?.completed,
    1,
  );
  assert.equal((await listProjects(admin, "draft")).length, 1);
  assert.equal(
    (await downloadProject(admin, "project")).archive.toString(),
    "abc",
  );
  await assert.rejects(downloadProject(student, "project"), { status: 403 });
  await db.insert(s.batches).values({ id: "empty", name: "Unrelated" });
  await db
    .insert(s.questionPools)
    .values({ id: "pool", title: "Topic", domainCode: "D", certCode: "C" });
  await db
    .insert(s.questions)
    .values({
      id: "q",
      poolId: "pool",
      type: "true_false",
      stemMd: "Test?",
      options: {},
      answer: { value: true },
      status: "live",
    });
  const paper = {
    mode: "practice",
    title: "Check",
    courseId: "draft",
    certCode: "C",
    blueprint: [{ poolId: "pool", count: 1 }],
    durationMinutes: 10,
    audience: "batch",
    batchId: "empty",
    status: "draft",
  };
  await db.insert(s.exams).values([
    { ...paper, id: "draft" },
    {
      ...paper,
      id: "pub", startsAt:Date.now()-1000,endsAt:Date.now()+599000,
      status: "published",
      courseId: "published",
      mode: "simulation",
    },
    { ...paper, id: "old", status: "archived" },
  ]);
  const exams = async (u: typeof admin) =>
    (await api.listExamsForUser(u)).exams.map((e) => e.id).sort();
  assert.deepEqual(await exams(admin), ["draft", "pub"]);
  assert.deepEqual(await exams(student), []);
  assert.deepEqual(await exams(teacher), ["pub"]);
  await assert.rejects(api.startAttempt(student, "draft"), { status: 404 });
  await assert.rejects(api.startAttempt(student, "pub"), { status: 404 });
  const { attemptId } = await api.startAttempt(admin, "draft");
  await api.saveResponse(admin, attemptId, "q", { value: true });
  assert.equal((await api.startAttempt(admin, "draft")).attemptId, attemptId);
  await assert.rejects(api.getRunnerState(student, attemptId), { status: 404 });
  const initial = (await db.query.questions.findFirst())?.stats;
  assert.deepEqual(await exams(team),["draft","pub"]);
  await assert.rejects(api.getRunnerState(team,attemptId),{status:404});
  const demo=await api.startAttempt(team,"pub",true);
  await api.saveResponse(team,demo.attemptId,"q",{value:true});
  assert.equal((await api.startAttempt(team,"pub",true)).attemptId,demo.attemptId);
  await assert.rejects(api.getRunnerState(student,demo.attemptId),{status:404});
  await db.update(s.examAttempts).set({ deadlineAt: Date.now() - 1 });
  await api.listExamsForUser(admin);
  assert.equal(
    (await api.getResult(admin, attemptId)).attempt.scaledScore,
    1000,
  );
  assert.deepEqual((await db.query.questions.findFirst())?.stats, initial);
  const result=await api.getResult(team,demo.attemptId);
  assert.equal(result.review.length,0);
  assert.ok(result.reviewAt);
  const {hasGradedAudience}=await import("@/services/studio");
  assert.equal(await hasGradedAudience("pub"),false);
  const {studentReport}=await import("@/services/reports");
  assert.equal((await studentReport(admin,"exams",{course:"",student:team.id,batch:""})).length,0);
  assert.equal((await api.startAttempt(team,"pub",true)).resumed,false);
  delete process.env.LMS_TEST_STUDENT_ID;
  assert.deepEqual(await catalog(team),[]);
  assert.deepEqual(await exams(team),[]);
  await upsertExam(admin, {
    ...paper,
    id: "draft",
    mode: "simulation",
    passScaled: 800,
  });
  assert.equal((await api.getResult(admin, attemptId)).exam.mode, "practice");
  assert.ok((await api.startAttempt(admin, "pub")).attemptId);
  assert.equal((await db.query.accessGrants.findMany()).length, 0);
  assert.equal((await db.query.batchMembers.findMany()).length, 0);
});