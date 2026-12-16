import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";

process.env.DATABASE_URL = "file::memory:?cache=shared";
process.env.BETTER_AUTH_SECRET = randomBytes(32).toString("hex");
process.env.BETTER_AUTH_URL = "http://localhost:3000";
delete process.env.TURSO_AUTH_TOKEN;
let api: typeof import("@/services/exams");
let db: typeof import("@/db").db;
let s: typeof import("@/db").schema;
function slot(minutes=45) {
 const startsAt=Math.floor(Date.now()/60000)*60000;
 return {startsAt, endsAt: startsAt + minutes*60000};
}
const firstSlot=slot();
const learner = { id: "student" },
  other = { id: "other" };
before(async () => {
  ({ db, schema: s } = await import("@/db"));
  await db.$client.executeMultiple(readFileSync("drizzle/0000_peaceful_scarecrow.sql", "utf8"));
  await db.$client.executeMultiple(readFileSync("drizzle/0002_exam_audience.sql", "utf8"));
  await db.$client.executeMultiple(readFileSync("drizzle/0005_exam_schedule.sql", "utf8"));
  api = await import("@/services/exams");
  await db.insert(s.user).values(
    [learner, other].map(({ id }) => ({
      id,
      name: id,
      email: `${id}@example.test`,
      createdAt: new Date(),
      updatedAt: new Date(),
    })),
  );
  await db
    .insert(s.courses)
    .values({ id: "c", slug: "course", certCode: "C", title: "Course", status: "published" });
  await db.insert(s.accessGrants).values({ id: "grant", courseId: "c", userId: learner.id, source: "admin" });
  await db.insert(s.questionPools).values({ id: "pool", title: "Topic", domainCode: "D", certCode: "C" });
  await db.insert(s.questions).values({
    id: "q",
    poolId: "pool",
    type: "true_false",
    stemMd: "True?",
    options: { answer: "hidden" },
    answer: { value: false },
    explanationMd: "hidden",
  });
  await db.insert(s.exams).values(
    ["practice", "simulation"].map((mode) => ({
      ...firstSlot, id: mode,
      mode,
      courseId: "c",
      title: mode,
      certCode: "C",
      blueprint: [{ poolId: "pool", count: 1 }],
      passScaled: 850,
    })),
  );
});
after(() => {
  db?.$client.close();
});

test("scoring covers all six formats and rejects partial, blank and extra answers", () => {
  const score = (type: string, answer: Record<string, unknown>, response = answer) =>
    api.scoreResponse({ type, answer }, response);
  assert.ok(score("single_choice", { choice: "a" }));
  assert.ok(score("true_false", { value: false }));
  assert.ok(score("multi_choice", { choices: ["a", "b"] }, { choices: ["b", "a"] }));
  assert.ok(score("drag_order", { order: ["b", "a"] }));
  assert.ok(score("drag_match", { pairs: { a: "b" } }));
  assert.ok(score("fill_blank", { accept: ["Azure"] }, { text: " azure " }));
  assert.ok(!score("drag_order", { order: ["a", "b"] }, { order: ["b", "a"] }));
  assert.ok(!score("multi_choice", { choices: ["a", "b"] }, { choices: ["b"] }));
  assert.ok(!score("multi_choice", { choices: [] }));
  assert.ok(!score("drag_match", { pairs: { a: "b" } }, { pairs: { a: "b", c: "b" } }));
});

test("an unassigned student cannot see or start a linked exam", async () => {
  assert.equal((await api.listExamsForUser(other)).exams.length, 0);
  await assert.rejects(api.startAttempt(other, "practice"), { status: 404 });
  assert.equal((await api.listExamsForUser(learner)).exams.length, 2);
});

test("legacy practice papers no longer offer feedback before the scheduled end", async () => {
  const { attemptId: id } = await api.startAttempt(learner, "practice");
  assert.equal((await api.startAttempt(learner, "practice")).attemptId, id);
  assert.equal(await api.activePaper(learner), id);
  assert.equal(await api.activePaper(other), undefined);
  assert.deepEqual(await api.startAttempt(learner, "simulation", true), {attemptId:id, resumed:true});
  await assert.rejects(api.getRunnerState(other, id), { status: 404 });
  await assert.rejects(api.getResult(learner, id), { status: 409 });
  assert.equal(await api.hasScheduledExam(learner), true);
  assert.equal(await api.hasScheduledExam(other), false);
  assert.deepEqual(await api.listMyResults(learner), []);
  assert.doesNotMatch(JSON.stringify(await api.getRunnerState(learner, id)), /hidden|"answer"|isCorrect/);
  await assert.rejects(api.saveResponse(learner, id, "q", { value: "false" }), { status: 422 });
  await api.saveResponse(learner, id, "q", { value: false });
  await api.toggleFlag(learner, id, "q", true);
  await assert.rejects(api.checkAnswer(learner,id,"q",{value:false}),{status:403});
  // Until the shared window ends the student learns nothing about the outcome.
  assert.deepEqual(await api.submitAttempt(learner, id), { attemptId: id, scaled: null, passed: null });
  assert.equal(await api.activePaper(learner),undefined);
  assert.deepEqual(await api.listMyResults(other), []);
  assert.deepEqual(await api.listMyResults(learner), [{
    id, practice:false, endsAt:firstSlot.endsAt, title: "practice", status: "submitted", scaledScore: null,
    passed: null, submittedAt: (await api.getResult(learner, id)).attempt.submittedAt,
  }]);
  assert.deepEqual(await api.submitAttempt(learner, id), { attemptId: id, alreadyScored: true, scaled: null, passed: null });
  const beforeClose = await api.getResult(learner,id);
  assert.equal(beforeClose.review.length,0);
  const stored = await db.query.examAttempts.findFirst({ where: eq(s.examAttempts.id, id) });
  assert.deepEqual([stored?.scaledScore, stored?.rawScore, stored?.passed], [1000, 1, true]);
  const { playerStats } = await import("@/services/game");
  const early = JSON.stringify([beforeClose, await api.listExamsForUser(learner), await api.listMyResults(learner), await playerStats(learner.id)]);
  assert.doesNotMatch(early, /"scaledScore":1000|"rawScore":1|"passed":true|"passes":1|"correct":1|hidden/, "no score, pass, topic result or key before the end");
  assert.equal(beforeClose.reviewAt, firstSlot.endsAt);
  // Staff are not embargoed.
  assert.equal((await api.listMyResults({ ...learner, role: "admin" }))[0].scaledScore, 1000);
  await db.update(s.exams).set({endsAt: Date.now()-1}).where(eq(s.exams.id,beforeClose.exam.id));
  const report = await api.getResult(learner, id);
  assert.deepEqual([report.attempt.scaledScore, report.attempt.passed, report.reviewAt], [1000, true, null]);
  assert.deepEqual((await api.listMyResults(learner)).map(r => [r.scaledScore, r.passed]), [[1000, true]]);
  assert.equal((await api.listExamsForUser(learner)).attempts.find(a => a.id === id)?.scaledScore, 1000);
  assert.equal((await playerStats(learner.id)).passes, 1);
  assert.deepEqual(await api.submitAttempt(learner, id), { attemptId: id, alreadyScored: true, scaled: 1000, passed: true });
  assert.equal(report.review[0].explanationMd, "hidden");
  assert.equal(report.attempt.domainScores?.[0].correct, 1);
  assert.deepEqual((await db.query.questions.findFirst())?.stats, { attempts: 1, correct: 1 });
  await assert.rejects(api.saveResponse(learner, id, "q", { value: true }), { status: 409 });
  await assert.rejects(api.getResult(other, id), { status: 404 });
});

test("mock checks denied, expired grant revokes access, deadline scores only saved responses", async () => {
  const { attemptId: id } = await api.startAttempt(learner, "simulation");
  await assert.rejects(api.checkAnswer(learner, id, "q", { value: true }), { status: 403 });
  await db.update(s.accessGrants).set({ expiresAt: 1 });
  await assert.rejects(api.getRunnerState(learner, id), { status: 404 });
  await assert.rejects(api.saveResponse(learner, id, "q", { value: false }));
  assert.equal((await api.listExamsForUser(learner)).attempts.length, 0);
  assert.deepEqual(await api.listMyResults(learner), []);
  await db.update(s.accessGrants).set({ expiresAt: null });
  await db
    .update(s.examAttempts)
    .set({ deadlineAt: Date.now() - 100 })
    .where(eq(s.examAttempts.id, id));
  await assert.rejects(api.saveResponse(learner, id, "q", { value: false }), { status: 409 });
  await assert.rejects(api.toggleFlag(learner, id, "q", true), { status: 409 });
  const closed = await api.getRunnerState(learner, id);
  assert.equal(closed.attempt.status, "auto_submitted");
  const timedOut = (await api.listMyResults(learner)).find((r) => r.status === "auto_submitted");
  assert.equal(timedOut?.scaledScore, null, "the window is still open for others");
  assert.equal(closed.questions.length, 0);
  const { attempt } = await api.getResult(learner, id);
  assert.equal(attempt.scaledScore, null);
  assert.equal(attempt.submittedAt, attempt.deadlineAt);
  assert.equal((await db.query.examAttempts.findFirst({ where: eq(s.examAttempts.id, id) }))?.scaledScore, 0);
});

test("open courses need no grant, unpublished courses hide exams even with a grant", async () => {
  await db.update(s.courses).set({ accessMode: "open" });
  assert.equal((await api.listExamsForUser(other)).exams.length, 2);
  await db.update(s.courses).set({ status: "draft" });
  assert.equal((await api.listExamsForUser(learner)).exams.length, 0);
  await assert.rejects(api.startAttempt(learner, "practice"), { status: 404 });
  await db.update(s.courses).set({ status: "published", accessMode: "provisioned" });
});

test("unlinked exams are not an access bypass", async () => {
  await db.update(s.exams).set({ courseId: null });
  await assert.rejects(api.startAttempt(other, "practice"), { status: 404 });
  assert.equal((await api.listExamsForUser(learner)).exams.length, 0);
  await db.update(s.exams).set({ courseId: "c" });
});

test("staff creates pool and CSV drafts, publishes, learner gets only assigned exam", async () => {
  const { upsertPool, upsertQuestion, upsertExam, importQuestionsCsv } = await import("@/services/studio");
  const staff = { id: "staff", role: "instructor" };
  const setup = { certCode: "C", domainCode: "B", title: "Basics" };
  await assert.rejects(upsertPool(learner, setup), { status: 403 });
  const { id: poolId } = await upsertPool(staff, setup);
  const input = {
    title: "Basics",
    courseId: "c",
    certCode: "C",
    mode: "exam",
    status: "published",
    blueprint: [{ poolId, count: 1 }],
    ...slot(), durationMinutes: 45,
    passScaled: 800,
  };
  await assert.rejects(upsertExam(staff, input), { status: 422 });
  const { questionRows } = await import("@/app/api/studio/questions/import/csv");
  const extra = questionRows('type,question,options,answer,explanation,example\ntrue_false,Is 3 odd?,,true,It cannot split into equal pairs.,One item remains when pairing three socks.');
  assert.match(extra,/One item remains/);
  const { reviewNotes, joinReviewNotes } = await import("@/lib/review-notes");
  assert.deepEqual(reviewNotes(joinReviewNotes("An odd number.","One sock left.")), {explanation:"An odd number.",example:"One sock left."});
  assert.equal(reviewNotes("Original notes.").example, "");
  const rows = questionRows(
    'type,question,options,answer,explanation\nsingle_choice,"One, two, then?",Three;Four,A,"One more, not two"\nmulti_choice,Vowels?,A;B;E,"a,c",Two vowels',
  );
  assert.throws(() => questionRows("true_false,Water is wet,,maybe,"), /true or false/);
  assert.throws(() => questionRows("single_choice|Test|One;Two|c|"), /choice/);
  const result = await importQuestionsCsv(staff, poolId, rows);
  assert.equal(result.imported, 2);
  const row = await db.query.questions.findFirst({ where: eq(s.questions.poolId, poolId) });
  assert.equal(row?.status, "draft");
  assert.equal(row?.stemMd, "One, two, then?");
  await upsertQuestion(staff, {
    id: row!.id,
    poolId,
    type: row!.type,
    stemMd: row!.stemMd,
    options: row!.options,
    answer: row!.answer,
    status: "live",
  });
  const exam = await upsertExam(staff, input);
  await assert.rejects(api.startAttempt(other, exam.id), { status: 404 });
  const { attemptId } = await api.startAttempt(learner, exam.id);
  const state = await api.getRunnerState(learner, attemptId);
  await api.saveResponse(learner, attemptId, state.questions[0].questionId, { choice: "a" });
  await api.submitAttempt(learner, attemptId);
  assert.equal((await db.query.examAttempts.findFirst({ where: eq(s.examAttempts.id, attemptId) }))?.scaledScore, 1000);
});

test("every question type renders, saves and resumes on the same mock; final score uses only persisted work", async () => {
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { default: ExamRunner } = await import("@/components/ExamRunner");
  const { md } = await import("@/lib/md");
  const poolId = "mixed";
  await db.insert(s.questionPools).values({ id: poolId, certCode: "C", domainCode: "M", title: "Mixed" });
  const choices = [
    { id: "a", text: "First" },
    { id: "b", text: "Second" },
    { id: "c", text: "Third" },
  ];
  const formats: [string, Record<string, unknown>, Record<string, unknown>, RegExp][] = [
    ["single_choice", { choices }, { choice: "a" }, /type="radio"/],
    ["true_false", {}, { value: false }, /False/],
    ["multi_choice", { choices, select: 2 }, { choices: ["a", "c"] }, /type="checkbox"/],
    ["drag_order", { items: choices }, { order: ["c", "b", "a"] }, /Keep this order/],
    [
      "drag_match",
      { left: choices, right: choices },
      { pairs: { a: "c", b: "a", c: "b" } },
      /Choose a match/,
    ],
    ["fill_blank", {}, { accept: ["secret answer"] }, /Your answer/],
  ];
  await db.insert(s.questions).values(
    formats.map(([type, options, answer]) => ({
      id: type,
      type,
      poolId,
      options,
      answer,
      stemMd: `Test **${type}**`,
      explanationMd: "secret explanation",
    })),
  );
  await db.insert(s.exams).values({
    ...slot(),id: "mix",
    title: "Mixed",
    certCode: "C",
    courseId: "c",
    mode: "simulation",
    blueprint: [{ poolId, count: 6 }],
    passScaled: 850,
  });
  const { attemptId: id } = await api.startAttempt(learner, "mix");
  const initial = await api.getRunnerState(learner, id);
  await assert.rejects(api.saveResponse(learner, id, "q", { value: false }), { status: 404 });
  await assert.rejects(api.saveResponse(other, id, "true_false", { value: false }), { status: 404 });
  await assert.rejects(api.saveResponse(learner, id, "drag_order", { order: ["a", "a", "b"] }), {
    status: 422,
  });
  for (const item of initial.questions) {
    const state = await api.getRunnerState(learner, id);
    const questions = state.questions.map((q) => ({ ...q, stemHtml: md(q.stemMd) }));
    const html = renderToStaticMarkup(createElement(ExamRunner, { ...state, questions }));
    const [, , answer, expected] = formats.find(([type]) => type === item.type)!;
    assert.match(html, expected);
    assert.doesNotMatch(html, /secret answer|secret explanation|Check answer/);
    assert.deepEqual(
      questions.map((q) => q.options),
      initial.questions.map((q) => q.options),
    );
    await api.saveResponse(
      learner,
      id,
      item.questionId,
      item.type === "fill_blank" ? { text: "not correct" } : answer,
    );
  }
  await api.submitAttempt(learner, id);
  const graded = await db.query.examAttempts.findFirst({ where: eq(s.examAttempts.id, id) });
  assert.deepEqual([graded?.scaledScore, graded?.passed], [833, false]);
  const beforeClose = await api.getResult(learner,id);
  assert.equal(beforeClose.review.length,0);
  await db.update(s.exams).set({endsAt: Date.now()-1}).where(eq(s.exams.id,beforeClose.exam.id));
  const report = await api.getResult(learner, id);
  assert.equal(report.review.filter((q) => q.isCorrect).length, 5);
  assert.equal(report.trend[0].scaled, 833);
  const { describe } = await import("@/lib/exam-answer");
  assert.deepEqual(JSON.parse(JSON.stringify(report.review.map(q=>q.options))), JSON.parse(JSON.stringify(initial.questions.map(q=>q.options))));
  const answers=Object.fromEntries(report.review.map(q=>[q.type,describe(q,q.answer)]));
  assert.deepEqual(answers, {single_choice:"First", multi_choice:"First; Third", true_false:"False",
    fill_blank:"secret answer", drag_order:"1. Third\n2. Second\n3. First", drag_match:"First: Third\nSecond: First\nThird: Second"});
  const { answerPdf } = await import("@/services/answer-pdf");
  const pdf = await answerPdf(report,"Sample student");
  assert.equal(pdf.subarray(0,5).toString(),"%PDF-");
});

test("question editor rejects invalid keys and broken pairs before publication", async () => {
  const { validateQuestion } = await import("@/app/api/studio/questions/validate");
  const options = {
    choices: [
      { id: "a", text: "A" },
      { id: "b", text: "B" },
    ],
  };
  assert.throws(() => validateQuestion("single_choice", options, { choice: "c" }), { status: 422 });
  assert.throws(() => validateQuestion("true_false", {}, { value: "false" }), { status: 422 });
  assert.throws(() => validateQuestion("drag_order", { items: options.choices }, { order: ["a", "a"] }), {
    status: 422,
  });
  assert.throws(
    () =>
      validateQuestion(
        "drag_match",
        { left: options.choices, right: options.choices },
        { pairs: { a: "a" } },
      ),
    { status: 422 },
  );
  assert.doesNotThrow(() =>
    validateQuestion(
      "drag_match",
      { left: options.choices, right: options.choices },
      { pairs: { a: "b", b: "a" } },
    ),
  );
});
for (const [mode, minutes] of [
  ["exam", 45],
  ["simulation", 17],
] as const) {
  test(`${mode}: students can submit immediately after starting or resuming`, async (t) => {
    const { upsertExam } = await import("@/services/studio");
    const staff = { id: "staff", role: "instructor" };
    const input = {
      title: mode,
      mode,
      courseId: "c",
      certCode: "C",
      status: "published",
      blueprint: [{ poolId: "pool", count: 1 }],
      passScaled: 850,
      ...slot(minutes),durationMinutes: minutes,
    };
    for (const durationMinutes of [0, -1, 1.5, 1441])
      await assert.rejects(upsertExam(staff, { ...input, durationMinutes }), {
        status: 422,
      });
    const { id } = await upsertExam(staff, input);
    const { attemptId } = await api.startAttempt(learner, id);
    const { attempt } = await api.getRunnerState(learner, attemptId);
    assert.equal(attempt.deadlineAt,input.endsAt);
    await assert.rejects(upsertExam(staff, { ...input, id, ...slot(1), durationMinutes: 1 }),{status:422});
    const at = attempt.startedAt;
    let now = at;
    t.mock.method(Date, "now", () => now);
    assert.equal((await api.startAttempt(learner, id)).attemptId, attemptId);
    await assert.rejects(api.getResult(learner, attemptId), { status: 409 });
    await api.submitAttempt(learner, attemptId);
    const result = await api.getResult(learner, attemptId);
    assert.equal(result.attempt.status, "submitted");
    assert.equal(result.attempt.submittedAt, at);
    await assert.rejects(api.startAttempt(learner,id),{status:409});
    now=input.endsAt;
    await assert.rejects(api.startAttempt(learner,id),{status:409});
  });
}

test("hand-picked exams persist exact IDs across banks, edits and fresh attempts", async () => {
  const {upsertExam} = await import("@/services/studio");
  const staff = {id:"staff",role:"instructor"};
  await db.insert(s.questionPools).values(["A","B","otherCourse"].map(id=>({id,domainCode:id,title:id,certCode:id==="otherCourse"?"X":"C"})));
  await db.insert(s.questions).values(["A1","A2","A3","B1","B2","X1","draft"].map(id=>({id,poolId:id==="X1"?"otherCourse":id.startsWith("B")?"B":"A",status:id==="draft"?"draft":"live",type:"true_false",stemMd:id,options:{},answer:{value:true}})));
  const pick=(poolId:string,...questionIds:string[])=>({poolId,count:questionIds.length,questionIds});
  const input={title:"Chosen",courseId:"c",certCode:"C",status:"published",mode:"exam",...slot(35),durationMinutes:35,blueprint:[pick("A","A2"),pick("B","B1")]};
  await assert.rejects(upsertExam(learner,input),{status:403});
  const {id}=await upsertExam(staff,input);
  const saved=await db.query.exams.findFirst({where:eq(s.exams.id,id)});
  assert.deepEqual(saved?.blueprint,input.blueprint);
  const first=await api.startAttempt(learner,id);
  const ids=async (attemptId:string)=>(await api.getRunnerState(learner,attemptId)).questions.map(q=>q.questionId).sort();
  assert.deepEqual(await ids(first.attemptId),["A2","B1"]);
  const edited=[pick("A","A3","A1")];
  await upsertExam(staff,{...input,id,blueprint:edited});
  assert.deepEqual(await ids((await api.startAttempt(learner,id)).attemptId),["A2","B1"]);
  await api.submitAttempt(learner,first.attemptId);
  await assert.rejects(api.startAttempt(learner,id),{status:409});
  const next=await upsertExam(staff,{...input,blueprint:edited});
  const second=await api.startAttempt(learner,next.id);assert.deepEqual(await ids(second.attemptId),["A1","A3"]);
  for(const blueprint of [[pick("A","A1","A1")],[pick("A","B1")],[pick("A","draft")],[pick("A","absent")],[pick("otherCourse","X1")],[{...pick("A","A1"),count:2}],[pick("A","A2"),{poolId:"B",count:1}],[]]){
    await assert.rejects(upsertExam(staff,{...input,id,blueprint}),{status:422});
  }
  assert.deepEqual((await db.query.exams.findFirst({where:eq(s.exams.id,id)}))?.blueprint,edited);
  await db.update(s.questions).set({status:"retired"}).where(eq(s.questions.id,"A3"));
  assert.deepEqual(await ids(second.attemptId),["A1","A3"]);
  await api.submitAttempt(learner,second.attemptId);
  const future=await upsertExam(staff,{...input,blueprint:[pick("A","A1")]});
  await db.update(s.questions).set({status:"retired"}).where(eq(s.questions.id,"A1"));
  await assert.rejects(api.startAttempt(learner,future.id),{status:422});
});
test('Exam audience controls listings, direct links, reassignment and attempts without granting lessons',async()=>{
 const {upsertExam}=await import('@/services/studio');
 const {hasAccess}=await import('@/services/courses');
 const staff={id:'staff',role:'instructor'};
 const input={title:'Batch assignment',courseId:'c',certCode:'C',status:'published',mode:'exam',...slot(35),durationMinutes:35,blueprint:[{poolId:'pool',count:1}]};
 await db.insert(s.batches).values([{id:'east',name:'East'},{id:'west',name:'West'}]);
 await db.insert(s.batchMembers).values([{id:'east-member',batchId:'east',userId:other.id},{id:'west-member',batchId:'west',userId:learner.id}]);
 const {id}=await upsertExam(staff,{...input,audience:'batch',batchId:'east'});
 const sees=async(user:typeof learner)=>(await api.listExamsForUser(user)).exams.some(e=>e.id===id);
 assert.equal(await sees(learner),false,'Course access must not override a batch restriction');
 assert.equal(await sees(other),true);assert.equal(await hasAccess(other.id,'c'),false);
 await assert.rejects(api.startAttempt(learner,id),{status:404});
 const {attemptId}=await api.startAttempt(other,id);
 await upsertExam(staff,{...input,id});assert.equal(await sees(learner),false);
 for(const bad of [{audience:'batch'},{audience:'batch',batchId:'bad'},{audience:'everyone',batchId:'east'},{audience:'oops'},{batchId:'east'}])await assert.rejects(upsertExam(staff,{...input,id,...bad}),{status:422});
 await upsertExam(staff,{...input,id,audience:'batch',batchId:'west'});
 assert.equal(await sees(learner),true);assert.equal(await sees(other),false);
 await assert.rejects(api.getRunnerState(other,attemptId),{status:404});
 await assert.rejects(api.saveResponse(other,attemptId,'q',{value:false}),{status:404});
 await assert.rejects(api.submitAttempt(other,attemptId),{status:404});
 await upsertExam(staff,{...input,id,audience:'everyone'});
 assert.equal(await sees(other),true);assert.equal(await sees(learner),true);
 assert.equal((await api.startAttempt(other,id)).attemptId,attemptId);
 assert.equal(await hasAccess(other.id,'c'),false);
 await upsertExam(staff,{...input,id,audience:'everyone',status:'draft'});assert.equal(await sees(other),false);
 await upsertExam(staff,{...input,id,audience:'course'});assert.equal(await sees(other),false);
});

test("500-question scoring writes in bulk, keeps prior stats and skips duplicate submissions", async (t) => {
  const ids = Array.from({ length: 500 }, (_, i) => `bulk-${i}`);
  await db.insert(s.questionPools).values({ id: "bulk", title: "Bulk", domainCode: "B", certCode: "C" });
  await db.insert(s.questions).values(ids.map((id) => ({
    id, poolId: "bulk", type: "true_false", stemMd: "True?", options: {}, answer: { value: true },
    stats: { attempts: 4, correct: 2 },
  })));
  await db.insert(s.exams).values({
    ...slot(),id: "bulk", title: "Large exam", certCode: "C", courseId: "c", audience: "everyone", mode: "practice",
    blueprint: [{ poolId: "bulk", count: ids.length, questionIds: ids }],
  });
  const { attemptId } = await api.startAttempt(learner, "bulk");
  const cards = await api.listExamsForUser(learner);
  const card = cards.exams.find(e => e.id === "bulk")!;
  const active = cards.attempts.find(a => a.id === attemptId)!;
  assert.ok(!("questionSet" in active) && !("blueprint" in card), "cards must not load entire papers");
  assert.equal(card.questionCount, 500);
  assert.equal(active.questionCount, 500);
  const execute = db.$client.execute.bind(db.$client);
  const calls:string[]=[];
  const spy=t.mock.method(db.$client,'execute',(stmt:{sql:string})=>{
    calls.push(stmt.sql);return execute(stmt);
  });
  await api.saveResponse(learner, attemptId, ids[0], { value: true });
  assert.ok(calls.length>0 && calls.length<=2,`Expected at most two statements per autosave, got ${calls.length}`);
  assert.ok(!calls.some(q=>/question_set|blueprint|explanation_md/.test(q)),"Autosave must not load paper or explanations");
  spy.mock.restore();
  await api.saveResponse(learner, attemptId, ids[1], { value: false });
  const begin = db.$client.transaction.bind(db.$client);
  let writes = 0;
  t.mock.method(db.$client, "transaction", async (...args: Parameters<typeof begin>) => {
    const tx = await begin(...args);
    const execute = tx.execute.bind(tx);
    t.mock.method(tx, "execute", (stmt: { sql: string }) => {
      if (/^update /i.test(stmt.sql)) writes++;
      return execute(stmt);
    });
    return tx;
  });
  await api.submitAttempt(learner, attemptId);
  assert.equal((await db.query.examAttempts.findFirst({ where: eq(s.examAttempts.id, attemptId) }))?.scaledScore, 2);
  assert.equal((await api.submitAttempt(learner, attemptId)).alreadyScored, true);
  const answers = await db.query.attemptResponses.findMany({ where: eq(s.attemptResponses.attemptId, attemptId) });
  assert.deepEqual(answers.filter(a => a.isCorrect).map(a => a.questionId), [ids[0]]);
  assert.equal(answers.filter(a => a.isCorrect === false).length, 499);
  for (const q of await db.query.questions.findMany({ where: eq(s.questions.poolId, "bulk") })) {
    assert.deepEqual(q.stats, { attempts: 5, correct: q.id === ids[0] ? 3 : 2 });
  }
  assert.equal(writes, 3, "one update each for answers, item statistics and the final score");
});