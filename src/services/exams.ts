import { examMinutes, submissionOpensAt, MIN_SUBMISSION_PERCENT } from "@/lib/exam-time";
import { db, schema } from "@/db";
import { and, eq, gt, inArray, desc, sql } from "drizzle-orm";
import { AuthError } from "@/lib/session";
import { randomUUID } from "crypto";

type SessionUser = { id: string; role?: string | null };

/* ─────────── scoring per question type ─────────── */
export function scoreResponse(
  q: { type: string; answer: Record<string, unknown> },
  response: Record<string, unknown> | null | undefined,
): boolean {
  if (!response) return false;
  const a = q.answer as any;
  const r = response as any;
  switch (q.type) {
    case "single_choice":
      return typeof r.choice === "string" && r.choice === a.choice;
    case "true_false":
      return typeof r.value === "boolean" && r.value === a.value;
    case "multi_choice": {
      const want = [...((a.choices as string[]) || [])].sort();
      const got = Array.isArray(r.choices) ? [...r.choices].sort() : [];
      return want.length > 0 && want.length === got.length && want.every((v, i) => v === got[i]);
    }
    case "drag_order": {
      const want = (a.order as string[]) || [];
      const got = Array.isArray(r.order) ? (r.order as string[]) : [];
      return want.length > 0 && want.length === got.length && want.every((v, i) => v === got[i]);
    }
    case "drag_match": {
      const want = (a.pairs as Record<string, string>) || {};
      const got = (r.pairs as Record<string, string>) || {};
      const keys = Object.keys(want);
      return (
        keys.length > 0 && Object.keys(got).length === keys.length && keys.every((k) => got[k] === want[k])
      );
    }
    case "fill_blank": {
      const accepted = ((a.accept as string[]) || []).map((s) => s.trim().toLowerCase());
      const got = typeof r.text === "string" ? r.text.trim().toLowerCase() : "";
      return got.length > 0 && accepted.includes(got);
    }
    default:
      return false;
  }
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Recheck the same audience on list, start, resume, answers, submission and report URLs.
// An exam assignment never creates a course grant. Legacy exams remain course-gated.
function visibleExam(user: SessionUser) {
  const e = schema.exams;
  if (user.role === "admin") {
    return and(
      inArray(e.status, ["published", "draft"]),
      sql`EXISTS (SELECT 1 FROM courses c WHERE c.id = ${e.courseId} AND c.status IN ('published','draft'))`,
    );
  }
  return and(
    eq(e.status, "published"),
    sql`EXISTS (
      SELECT 1 FROM courses c WHERE c.id = ${e.courseId} AND c.status = 'published'
      AND (
        ${user.role === "instructor" ? 1 : 0} OR ${e.audience} = 'everyone'
        OR (${e.audience} = 'batch' AND EXISTS (
          SELECT 1 FROM batch_members bm WHERE bm.batch_id = ${e.batchId} AND bm.user_id = ${user.id}
        ))
        OR (${e.audience} = 'course' AND (c.access_mode = 'open' OR EXISTS (
          SELECT 1 FROM access_grants g WHERE g.course_id = c.id AND g.user_id = ${user.id}
          AND (g.expires_at IS NULL OR g.expires_at > ${Date.now()})
        )))
      )
    )`,
  );
}

type Exam = typeof schema.exams.$inferSelect;
type Question = typeof schema.questions.$inferSelect;
type Slot = {
  qid: string;
  adminPreview?: boolean;
  optionOrder?: string[];
  rules?: Pick<Exam, "mode" | "durationMinutes" | "passScaled">;
};
type Item = { id: string; text: string };
function items(value: unknown): Item[] {
  return Array.isArray(value)
    ? value
        .filter((o) => typeof o?.id === "string" && typeof o.text === "string")
        .map(({ id, text }) => ({ id, text }))
    : [];
}

function publicOptions(q: Question, order?: string[]) {
  function sorted(value: unknown) {
    const list = items(value);
    if (!order) return list;
    const byId = new Map(list.map((o) => [o.id, o]));
    return order.flatMap((id) => byId.get(id) ?? []);
  }
  switch (q.type) {
    case "single_choice":
    case "multi_choice":
      return {
        choices: sorted(q.options.choices),
        select: typeof q.options.select === "number" ? q.options.select : undefined,
      };
    case "drag_order":
      return { items: sorted(q.options.items) };
    case "drag_match":
      return { left: items(q.options.left), right: sorted(q.options.right) };
    case "fill_blank":
      return { placeholder: typeof q.options.placeholder === "string" ? q.options.placeholder : "" };
    default:
      return {};
  }
}

function owner(user: SessionUser, id: string) {
  return and(eq(schema.examAttempts.id, id), eq(schema.examAttempts.userId, user.id));
}

async function loadAttempt(user: SessionUser, id: string) {
  const attempt = await db.query.examAttempts.findFirst({ where: owner(user, id) });
  const exam =
    attempt &&
    (await db.query.exams.findFirst({ where: and(eq(schema.exams.id, attempt.examId), visibleExam(user)) }));
  if (!attempt || !exam) throw new AuthError("Attempt not found or access has ended.", 404);
  return { attempt, exam: { ...exam, ...(attempt.questionSet[0] as Slot)?.rules } };
}

async function currentAttempt(user: SessionUser, id: string) {
  const state = await loadAttempt(user, id);
  if (state.attempt.status !== "in_progress" || state.attempt.deadlineAt > Date.now()) return state;
  await submitAttempt(user, id);
  return loadAttempt(user, id);
}

/* ─────────── start an attempt: freeze the paper ─────────── */
export async function startAttempt(user: SessionUser, examId: string) {
  if (typeof examId !== "string" || !examId) throw new AuthError("Choose an exam", 422);
  return db.transaction(async (tx) => {
    const exam = await tx.query.exams.findFirst({
      where: and(eq(schema.exams.id, examId), visibleExam(user)),
    });
    if (!exam) throw new AuthError("Exam not found", 404);

    // Resume an open attempt instead of forking a second paper
    const open = await tx.query.examAttempts.findFirst({
      where: and(
        eq(schema.examAttempts.examId, examId),
        eq(schema.examAttempts.userId, user.id),
        eq(schema.examAttempts.status, "in_progress"),
        gt(schema.examAttempts.deadlineAt, Date.now()),
      ),
    });
    if (open) return { attemptId: open.id, resumed: true };

    // Resolve fixed selections or legacy random draws once, before freezing the attempt.
    const frozen: Slot[] = [];
    const seen = new Set<string>();
    for (const slot of exam.blueprint) {
      if (seen.has(slot.poolId) || !Number.isInteger(slot.count) || slot.count < 1)
        throw new AuthError("This exam needs an updated question list. Contact your instructor.", 422);
      seen.add(slot.poolId);
      const selected = slot.questionIds;
      if (selected !== undefined && (!Array.isArray(selected) || selected.length !== slot.count))
        throw new AuthError("This exam needs an updated question list. Contact your instructor.", 422);
      const pool = await tx.query.questions.findMany({
        columns: { id: true, type: true, options: true },
        where: and(
          eq(schema.questions.poolId, slot.poolId),
          eq(schema.questions.status, "live"),
          selected ? inArray(schema.questions.id, selected) : undefined,
        ),
      });
      if (pool.length < slot.count)
        throw new AuthError("Not enough live questions. Ask your instructor to update this exam.", 422);
      const byId = new Map(pool.map(q => [q.id, q]));
      const picked = selected
        ? selected.map(id => byId.get(id)!)
        : (exam.shuffleQuestions ? shuffle(pool) : pool).slice(0, slot.count);
      for (const q of picked) {
        let optionOrder: string[] | undefined;
        if (exam.shuffleOptions && (q.type === "single_choice" || q.type === "multi_choice")) {
          const choices = items(q.options.choices);
          optionOrder = shuffle(choices.map((c) => c.id));
        }
        if (q.type === "drag_order") {
          optionOrder = shuffle(items(q.options.items).map((c) => c.id));
        }
        if (q.type === "drag_match") optionOrder = shuffle(items(q.options.right).map((o) => o.id));
        frozen.push({ qid: q.id, optionOrder });
      }
    }
    if (frozen.length === 0) throw new AuthError("Exam has no live questions", 409);
    const ordered = exam.shuffleQuestions ? shuffle(frozen) : frozen;

    const durationMinutes = examMinutes(exam.durationMinutes);
    // Freeze the preview flag on the paper so a later automatic submission also skips item stats.
    if (user.role === "admin") ordered[0].adminPreview = true;
    ordered[0].rules = {
      mode: exam.mode,
      passScaled: exam.passScaled,
      durationMinutes,
    };
    const attemptId = randomUUID();
    const startedAt = Date.now();
    await tx.insert(schema.examAttempts).values({
      id: attemptId,
      examId,
      userId: user.id,
      questionSet: ordered,
      startedAt,
      deadlineAt: startedAt + durationMinutes * 60_000,
    });
    await tx.insert(schema.attemptResponses).values(
      ordered.map((f, i) => ({
        id: randomUUID(),
        attemptId,
        questionId: f.qid,
        position: i,
      })),
    );
    return { attemptId, resumed: false };
  });
}

/* ─────────── attempt state for the runner (answers stripped) ─────────── */
export async function getRunnerState(user: SessionUser, attemptId: string) {
  const { attempt, exam } = await currentAttempt(user, attemptId);
  const paper = attempt.status === "in_progress" ? attempt.questionSet : [];
  const qids = paper.map((f) => f.qid);
  const qs = await db.query.questions.findMany({ where: inArray(schema.questions.id, qids) });
  const responses = await db.query.attemptResponses.findMany({
    where: eq(schema.attemptResponses.attemptId, attemptId),
  });
  const byId = new Map(qs.map((q) => [q.id, q]));
  const respByQ = new Map(responses.map((r) => [r.questionId, r]));

  const questions = paper.map((f, i) => {
    const q = byId.get(f.qid);
    if (!q) throw new AuthError("This question is no longer available. Contact your instructor.", 422);
    const opts = publicOptions(q, f.optionOrder);
    const r = respByQ.get(f.qid);
    return {
      position: i,
      questionId: q.id,
      type: q.type,
      stemMd: q.stemMd,
      options: opts,
      response: r?.response ?? null,
      isFlagged: r?.isFlagged ?? false,
      // answers & explanations NEVER ship in in-progress payloads
    };
  });

  return {
    attempt: {
      id: attempt.id,
      status: attempt.status,
      startedAt: attempt.startedAt,
      deadlineAt: attempt.deadlineAt,
      serverNow: Date.now(),
    },
    exam: {
      id: exam.id,
      title: exam.title,
      certCode: exam.certCode,
      mode: exam.mode,
      durationMinutes: exam.durationMinutes,
      passScaled: exam.passScaled,
      total: attempt.questionSet.length,
    },
    questions,
  };
}

function responseFor(q: Question, value: unknown) {
  if (value === null) return null;
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new AuthError("Choose a valid response.", 422);
  const r = value as Record<string, unknown>;
  const ids = (v: unknown) => items(v).map((o) => o.id);
  switch (q.type) {
    case "single_choice":
      if (typeof r.choice === "string" && ids(q.options.choices).includes(r.choice))
        return { choice: r.choice };
      break;
    case "true_false":
      if (typeof r.value === "boolean") return { value: r.value };
      break;
    case "multi_choice":
    case "drag_order": {
      const multi = q.type === "multi_choice";
      const values = multi ? r.choices : r.order;
      const valid = ids(multi ? q.options.choices : q.options.items);
      if (
        !Array.isArray(values) ||
        new Set(values).size !== values.length ||
        !values.every((v) => valid.includes(v))
      )
        break;
      if (multi) return values.length ? { choices: values } : null;
      if (values.length === valid.length) return { order: values };
      break;
    }
    case "drag_match": {
      if (!r.pairs || typeof r.pairs !== "object" || Array.isArray(r.pairs)) break;
      const left = ids(q.options.left),
        right = ids(q.options.right);
      const pairs = Object.entries(r.pairs);
      if (pairs.every(([k, v]) => left.includes(k) && right.includes(v)))
        return pairs.length ? { pairs: Object.fromEntries(pairs) } : null;
      break;
    }
    case "fill_blank":
      if (typeof r.text === "string" && r.text.length <= 2000) return r.text.trim() ? { text: r.text } : null;
  }
  throw new AuthError("This answer does not match the question. Check your choices.", 422);
}

async function editable(user: SessionUser, attemptId: string, questionId: string) {
  const { attempt, exam } = await loadAttempt(user, attemptId);
  if (attempt.status !== "in_progress" || attempt.deadlineAt <= Date.now())
    throw new AuthError("Attempt is closed", 409);
  if (!attempt.questionSet.some((item) => item.qid === questionId))
    throw new AuthError("Question not found", 404);
  return exam;
}

// Recheck ownership, open state and deadline on the write, not just on load.
async function save(
  user: SessionUser,
  attemptId: string,
  questionId: string,
  patch: Partial<typeof schema.attemptResponses.$inferInsert>,
) {
  const now = Date.now();
  const result = await db
    .update(schema.attemptResponses)
    .set(patch)
    .where(
      and(
        eq(schema.attemptResponses.attemptId, attemptId),
        eq(schema.attemptResponses.questionId, questionId),
        sql`EXISTS (SELECT 1 FROM exam_attempts ea JOIN exams ON exams.id = ea.exam_id WHERE ea.id = ${attemptId}
      AND ea.user_id = ${user.id} AND ea.status = 'in_progress' AND ea.deadline_at > ${now} AND ${visibleExam(user)})`,
      ),
    );
  if (!result.rowsAffected) throw new AuthError("Attempt is closed", 409);
  return now;
}

export async function saveResponse(user: SessionUser, attemptId: string, questionId: string, value: unknown) {
  await editable(user, attemptId, questionId);
  const q = await db.query.questions.findFirst({ where: eq(schema.questions.id, questionId) });
  if (!q) throw new AuthError("Question not found", 404);
  const response = responseFor(q, value);
  const at = await save(user, attemptId, questionId, { response, answeredAt: response ? Date.now() : null });
  return { saved: true, at };
}

export async function toggleFlag(user: SessionUser, attemptId: string, questionId: string, flagged: boolean) {
  await editable(user, attemptId, questionId);
  if (typeof flagged !== "boolean") throw new AuthError("Choose whether to flag this question.", 422);
  await save(user, attemptId, questionId, { isFlagged: flagged });
  return { flagged };
}

export async function checkAnswer(user: SessionUser, attemptId: string, questionId: string, value?: unknown) {
  const exam = await editable(user, attemptId, questionId);
  if (exam.mode !== "practice") throw new AuthError("Feedback only in practice mode", 403);
  if (value !== undefined) await saveResponse(user, attemptId, questionId, value);
  const [q, r] = await Promise.all([
    db.query.questions.findFirst({ where: eq(schema.questions.id, questionId) }),
    db.query.attemptResponses.findFirst({
      where: and(
        eq(schema.attemptResponses.attemptId, attemptId),
        eq(schema.attemptResponses.questionId, questionId),
      ),
    }),
  ]);
  if (!q || !r?.response) throw new AuthError("Answer the question first.", 422);
  return { correct: scoreResponse(q, r.response) };
}

/* ─────────── submit & score ─────────── */
export async function submitAttempt(user: SessionUser, attemptId: string) {
  await loadAttempt(user, attemptId);
  return scoreAttempt(user, attemptId);
}

async function scoreAttempt(user: SessionUser, attemptId: string) {
  return db.transaction(async (tx) => {
    const attempt = await tx.query.examAttempts.findFirst({
      where: and(eq(schema.examAttempts.id, attemptId), eq(schema.examAttempts.userId, user.id)),
    });
    if (!attempt) throw new AuthError("Attempt not found", 404);
    if (attempt.status !== "in_progress") return { attemptId, alreadyScored: true };

    // Enforce inside the scoring transaction, before writing results or question stats.
    const now = Date.now();
    const auto = now >= attempt.deadlineAt;
    if (!auto && now < submissionOpensAt(attempt)) {
      throw new AuthError(`You can submit after ${MIN_SUBMISSION_PERCENT}% of the exam time has elapsed.`, 422);
    }
    const exam = (await tx.query.exams.findFirst({ where: eq(schema.exams.id, attempt.examId) }))!;
    const rules = (attempt.questionSet[0] as Slot)?.rules ?? exam;
    const qids = attempt.questionSet.map((f) => f.qid);
    const qs = await tx.query.questions.findMany({
      columns: { id: true, poolId: true, type: true, answer: true },
      where: inArray(schema.questions.id, qids),
    });
    if (qs.length !== qids.length)
      throw new AuthError("A question is unavailable. Contact your instructor.", 422);
    const pools = await tx.query.questionPools.findMany({
      columns: { id: true, domainCode: true, title: true },
      where: inArray(schema.questionPools.id, [...new Set(qs.map((q) => q.poolId))]),
    });
    const poolById = new Map(pools.map((p) => [p.id, p]));
    const responses = await tx.query.attemptResponses.findMany({
      columns: { questionId: true, response: true },
      where: eq(schema.attemptResponses.attemptId, attemptId),
    });
    const respByQ = new Map(responses.map((r) => [r.questionId, r]));

    const correctIds: string[] = [];
    const domain: Record<string, { domainCode: string; title: string; correct: number; total: number }> =
      Object.create(null);
    for (const q of qs) {
      const r = respByQ.get(q.id);
      const ok = scoreResponse(q, r?.response);
      if (ok) correctIds.push(q.id);
      const pool = poolById.get(q.poolId);
      const key = q.poolId;
      domain[key] ??= {
        domainCode: pool?.domainCode ?? "?",
        title: pool?.title ?? "General",
        correct: 0,
        total: 0,
      };
      domain[key].total++;
      if (ok) domain[key].correct++;
    }

    // Keep the write transaction short even when a whole class submits together.
    const { attemptResponses: answers, questions } = schema;
    await tx.update(answers)
      .set({ isCorrect: inArray(answers.questionId, correctIds) })
      .where(eq(answers.attemptId, attemptId));
    if (!(attempt.questionSet[0] as Slot)?.adminPreview) {
      await tx.update(questions)
        .set({
          stats: sql`json_object(
            'attempts', coalesce(json_extract(${questions.stats}, '$.attempts'), 0) + 1,
            'correct', coalesce(json_extract(${questions.stats}, '$.correct'), 0) + (${inArray(questions.id, correctIds)})
          )`,
        })
        .where(inArray(questions.id, qids));
    }
    const correct = correctIds.length;
    const total = qs.length;
    const scaled = total > 0 ? Math.round((1000 * correct) / total) : 0;
    await tx
      .update(schema.examAttempts)
      .set({
        status: auto ? "auto_submitted" : "submitted",
        submittedAt: Math.min(now, attempt.deadlineAt),
        rawScore: correct,
        scaledScore: scaled,
        passed: scaled >= rules.passScaled,
        domainScores: Object.values(domain).sort((a, b) => a.domainCode.localeCompare(b.domainCode)),
      })
      .where(eq(schema.examAttempts.id, attemptId));
    return { attemptId, scaled, passed: scaled >= rules.passScaled };
  });
}

/* ─────────── deadline sweep (called opportunistically + by worker) ─────────── */
export async function sweepOverdue(userId?: string) {
  const overdue = await db.query.examAttempts.findMany({
    columns: { id: true, userId: true },
    where: and(
      userId ? eq(schema.examAttempts.userId, userId) : undefined,
      eq(schema.examAttempts.status, "in_progress"),
      sql`deadline_at <= ${Date.now()}`,
    ),
  });
  for (const a of overdue) await scoreAttempt({ id: a.userId }, a.id);
  return overdue.length;
}

/* ─────────── results (answers allowed post-submission) ─────────── */
export async function getResult(user: SessionUser, attemptId: string) {
  const { attempt, exam } = await currentAttempt(user, attemptId);
  if (attempt.status === "in_progress") throw new AuthError("Attempt still in progress", 409);
  const qids = attempt.questionSet.map((f) => f.qid);
  const qs = await db.query.questions.findMany({ where: inArray(schema.questions.id, qids) });
  const byId = new Map(qs.map((q) => [q.id, q]));
  const responses = await db.query.attemptResponses.findMany({
    where: eq(schema.attemptResponses.attemptId, attemptId),
  });
  const respByQ = new Map(responses.map((r) => [r.questionId, r]));
  const review = attempt.questionSet.map((f, i) => {
    const q = byId.get(f.qid);
    if (!q) throw new AuthError("This question is unavailable. Contact your instructor.", 422);
    const r = respByQ.get(f.qid);
    return {
      position: i,
      type: q.type,
      stemMd: q.stemMd,
      options: q.options,
      answer: q.answer,
      explanationMd: q.explanationMd,
      response: r?.response ?? null,
      isFlagged: r?.isFlagged ?? false,
      isCorrect: r?.isCorrect ?? false,
    };
  });
  // score trend across this user's attempts on the same exam
  const history = await db.query.examAttempts.findMany({
    columns: { id: true, status: true, startedAt: true, submittedAt: true, scaledScore: true, deadlineAt: true },
    where: and(eq(schema.examAttempts.examId, attempt.examId), eq(schema.examAttempts.userId, user.id)),
    orderBy: [desc(schema.examAttempts.startedAt)],
  });
  const trend = history
    .filter((h) => h.status !== "in_progress" && h.scaledScore != null)
    .map((h) => ({ at: h.submittedAt ?? h.startedAt, scaled: h.scaledScore!, id: h.id }))
    .reverse();
  const resumeId = history.find(h => h.status === "in_progress" && h.deadlineAt > Date.now())?.id;
  return { attempt, exam, review, trend, resumeId };
}

export async function listExamsForUser(user: SessionUser) {
  await sweepOverdue(user.id);
  const { exams: e, examAttempts: a } = schema;
  const [exams, attempts] = await Promise.all([
    db.select({
      id: e.id, title: e.title, certCode: e.certCode, mode: e.mode, status: e.status,
      durationMinutes: e.durationMinutes, passScaled: e.passScaled,
      questionCount: sql<number>`(select coalesce(sum(json_extract(value, '$.count')), 0) from json_each(${e.blueprint}))`,
    }).from(e).where(visibleExam(user)),
    db.select({
      id: a.id, examId: a.examId, status: a.status, startedAt: a.startedAt, deadlineAt: a.deadlineAt,
      submittedAt: a.submittedAt, scaledScore: a.scaledScore, passed: a.passed,
      questionCount: sql<number | null>`case when ${a.status} = 'in_progress' then json_array_length(${a.questionSet}) end`,
    }).from(a).where(eq(a.userId, user.id)).orderBy(desc(a.startedAt)),
  ]);
  const visible = new Set(exams.map((e) => e.id));
  return { exams, attempts: attempts.filter((a) => visible.has(a.examId)) };
}

export async function hasScheduledExam(user: SessionUser) {
  const found = await db.select({ id: schema.exams.id }).from(schema.exams).where(visibleExam(user)).limit(1);
  return found.length > 0;
}

// Do not serialize attempt IDs to the web UI. Bind downloads to the signed-in session.
export async function listMyResults(user: SessionUser) {
  await sweepOverdue(user.id);
  const { exams: e, examAttempts: a } = schema;
  return db.select({
    id: a.id, title: e.title, mode: e.mode, status: a.status, submittedAt: a.submittedAt,
    scaledScore: a.scaledScore, passed: a.passed,
  }).from(a).innerJoin(e, eq(e.id, a.examId))
    .where(and(eq(a.userId, user.id), inArray(a.status, ["submitted", "auto_submitted"]), visibleExam(user)))
    .orderBy(desc(a.submittedAt), desc(a.id));
}
