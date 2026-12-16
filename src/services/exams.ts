import { canPreviewContent } from "@/lib/test-student";
import { isPractice, examMinutes, resultsHidden } from "@/lib/exam-time";
import { db, schema } from "@/db";
import { and, eq, gt, inArray, desc, sql } from "drizzle-orm";
import { AuthError } from "@/lib/session";
import { reportJob, reportMailEnabled } from "@/lib/report-delivery";
import { createHash, randomUUID } from "crypto";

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

// A shuffled Latin square per block of N starts: all N students get a
// different question in every position, without keeping a shared cursor.
function rotatePaper(paper: Slot[], examId: string, seat: number) {
  const n = paper.length;
  const seed = `${examId}:${Math.floor(seat / n)}:`;
  const order = paper.map((_, i) => ({ i, key: createHash("sha256").update(seed + i).digest("hex") }))
    .sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  return order.map(({ i }) => paper[order[(i + seat) % n].i]);
}

// A fixed seat per student, so a class starting together needs no shared counter
// and two students still get different question orders.
function seatOf(examId: string, userId: string) {
  return parseInt(createHash("sha256").update(`${examId}:${userId}`).digest("hex").slice(0, 8), 16);
}

// Recheck the same audience on list, start, resume, answers, submission and report URLs.
// An exam assignment never creates a course grant. Legacy exams remain course-gated.
export function visibleExam(user: {id: string | typeof schema.user.id; role?: string | null}) {
  const e = schema.exams;
  if (canPreviewContent(user)) {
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
        OR (substr(${e.audience},1,1) = '[' AND EXISTS (
          SELECT 1 FROM json_each(CASE WHEN json_valid(${e.audience}) THEN ${e.audience} ELSE '[]' END) picked
          JOIN batch_members bm ON bm.batch_id = picked.value AND bm.user_id = ${user.id}
          WHERE picked.type = 'text'
        ))
        OR (${e.audience} = 'course' AND (c.access_mode = 'open' OR EXISTS (
          SELECT 1 FROM access_grants g WHERE g.course_id = c.id AND g.user_id = ${user.id}
          AND (g.expires_at IS NULL OR g.expires_at > ${Date.now()})
        )))
      )
    )`,
  );
}

const practicePaper = sql`(${schema.exams.mode} = 'practice' AND ${schema.exams.startsAt} IS NULL AND ${schema.exams.endsAt} IS NULL)`;

function scheduledFor(user: SessionUser, now: number) {
  const e = schema.exams;
  return and(visibleExam(user), eq(e.status, "published"), sql`${e.startsAt} IS NOT NULL`, gt(e.endsAt, now));
}

// A new assignment takes priority even over an already open practice attempt.
// Keep its original deadline; never pause the clock or discard saved work.
function mayWork(user: SessionUser) {
  if (canPreviewContent(user)) return sql`1`;
  return sql`(NOT ${practicePaper} OR NOT EXISTS (SELECT 1 FROM exams WHERE ${scheduledFor(user, Date.now())}))`;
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

function publicOptions(q: Pick<Question, "type" | "options">, order?: string[]) {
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
  const {examAttempts:a,exams:e}=schema;
  const [state]=await db.select({attempt:a,exam:{id:e.id,title:e.title,courseId:e.courseId,certCode:e.certCode,
    mode:e.mode,startsAt:e.startsAt,endsAt:e.endsAt,durationMinutes:e.durationMinutes,passScaled:e.passScaled}})
    .from(a).innerJoin(e,eq(a.examId,e.id)).where(and(owner(user,id),visibleExam(user))).limit(1);
  if(!state) throw new AuthError("Attempt not found or access has ended.", 404);
  const {attempt,exam}=state;
  return { attempt, exam: { ...exam, ...(attempt.questionSet[0] as Slot)?.rules } };
}

async function currentAttempt(user: SessionUser, id: string) {
  const state = await loadAttempt(user, id);
  if (state.attempt.status !== "in_progress" || state.attempt.deadlineAt > Date.now()) return state;
  await submitAttempt(user, id);
  return loadAttempt(user, id);
}

// SQLite has one writer. Queue local writes instead of blocking the JS thread
// on a lock held by another async transaction. Remote contention is retried
// only for explicit busy errors, never for an ambiguous commit.
let writer = Promise.resolve();
let writes = 0;
async function writeExam<T>(work: () => Promise<T>): Promise<T> {
  if (db.$client.protocol === "file") {
    // Give the event loop a turn during bursts; the native file driver runs synchronously.
    const result = writer.then(async () => {
      if (++writes % 32 === 0) await new Promise<void>(resolve => setImmediate(resolve));
      return work();
    });
    writer = result.then(() => {}, () => {});
    return result;
  }
  for (let retry = 0; ; retry++) {
    try { return await work(); }
    catch (error) {
      const e = error as { code?: string; cause?: { code?: string } };
      if (retry >= 3 || (e.code !== "SQLITE_BUSY" && e.cause?.code !== "SQLITE_BUSY")) throw error;
      await new Promise(resolve => setTimeout(resolve, (40 + Math.random() * 100) * 2 ** retry));
    }
  }
}

export async function activePaper(user: SessionUser, source: Pick<typeof db, "select"> = db, examId?: string) {
  const { examAttempts: a, exams: e } = schema;
  const [active] = await source.select({ id: a.id }).from(a).innerJoin(e, eq(a.examId, e.id))
    .where(and(eq(a.userId, user.id), eq(a.status, "in_progress"), gt(a.deadlineAt, Date.now()),
      examId ? eq(a.examId, examId) : undefined, visibleExam(user), mayWork(user)))
    .orderBy(desc(a.startedAt)).limit(1);
  return active?.id;
}

/* ─────────── start an attempt: freeze the paper ─────────── */
export async function startAttempt(user: SessionUser, examId: string, exclusive = false) {
  if (typeof examId !== "string" || !examId) throw new AuthError("Choose an exam", 422);
  // Reconnects are reads.
  const existing = await activePaper(user, db, exclusive ? undefined : examId);
  if (existing) return { attemptId: existing, resumed: true };
  // Read first, then write once. A transaction kept open across several round trips
  // to the database makes a whole class that starts together wait in line.
  {
    const exam = await db.query.exams.findFirst({
      where: and(eq(schema.exams.id, examId), visibleExam(user)),
    });
    if (!exam) throw new AuthError("Exam not found", 404);

    const practice = isPractice(exam);
    if (practice && !canPreviewContent(user) && await hasScheduledExam(user))
      throw new AuthError("Practice is unavailable until your scheduled exam ends.", 409);
    const fixed = !practice && !canPreviewContent(user);
    const taken = sql`EXISTS(SELECT 1 FROM exam_attempts WHERE exam_id=${examId} AND user_id=${user.id}
      AND coalesce(json_extract(question_set, '$[0].adminPreview'), 0) = 0)`;
    let seat: number | undefined;
    if (fixed) {
      const now = Date.now();
      if (!exam.startsAt || !exam.endsAt || now < exam.startsAt || now >= exam.endsAt)
        throw new AuthError("This exam is outside its scheduled time.",409);
      const prior = await db.get<{taken:number}>(sql`SELECT ${taken} AS taken`);
      if (prior.taken) throw new AuthError("You already took this exam. Check Results.",409);
      if (exam.shuffleQuestions && exam.blueprint.every(b => b.questionIds)) seat = seatOf(examId, user.id);
    }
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
      const pool = await db.query.questions.findMany({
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
    const ordered = seat !== undefined ? rotatePaper(frozen, examId, seat) : exam.shuffleQuestions ? shuffle(frozen) : frozen;

    const durationMinutes = examMinutes(exam.durationMinutes);
    // Freeze the preview flag on the paper so a later automatic submission also skips item stats.
    if (canPreviewContent(user)) ordered[0].adminPreview = true;
    ordered[0].rules = {
      mode: exam.mode,
      passScaled: exam.passScaled,
      durationMinutes,
    };
    const attemptId = randomUUID();
    const startedAt = Date.now();
    const deadlineAt = practice || canPreviewContent(user) ? startedAt + durationMinutes * 60_000 : exam.endsAt!;
    if (startedAt >= deadlineAt) throw new AuthError("This exam has ended.",409);
    // The write repeats the check inside the database, so a double click, a retry or
    // two devices cannot create a second paper. Both rows commit together in one round trip.
    const free = fixed ? sql`NOT ${taken}` : sql`NOT EXISTS (SELECT 1 FROM exam_attempts ea JOIN exams ON exams.id = ea.exam_id
      WHERE ea.user_id=${user.id} AND ea.status='in_progress' AND ea.deadline_at > ${startedAt}
      AND ${exclusive ? sql`1` : sql`ea.exam_id=${examId}`} AND ${visibleExam(user)} AND ${mayWork(user)})`;
    const [created] = await writeExam(() => db.batch([
      db.run(sql`INSERT INTO exam_attempts (id,exam_id,user_id,question_set,started_at,deadline_at,created_at)
        SELECT ${attemptId},${examId},${user.id},${JSON.stringify(ordered)},${startedAt},${deadlineAt},${startedAt} WHERE ${free}`),
      // Expand the already-saved paper in SQLite, not hundreds of bound values and UUIDs per launch.
      db.run(sql`INSERT INTO attempt_responses (id,attempt_id,question_id,position)
        SELECT a.id || ':' || slot.key, a.id, json_extract(slot.value,'$.qid'), slot.key
        FROM exam_attempts a, json_each(a.question_set) slot WHERE a.id=${attemptId}`),
    ]));
    if (created.rowsAffected) return { attemptId, resumed: false };
    const open = await activePaper(user, db, exclusive ? undefined : examId);
    if (open) return { attemptId: open, resumed: true };
    throw new AuthError(fixed ? "You already took this exam. Check Results." : "Could not start the exam. Try again.", 409);
  }
}

/* ─────────── attempt state for the runner (answers stripped) ─────────── */
export async function getRunnerState(user: SessionUser, attemptId: string) {
  const { attempt, exam } = await currentAttempt(user, attemptId);
  if (attempt.status === "in_progress" && isPractice(exam) && !canPreviewContent(user) && await hasScheduledExam(user))
    throw new AuthError("A scheduled exam takes priority. Return to Exams.", 423);
  const paper = attempt.status === "in_progress" ? attempt.questionSet : [];
  const {questions:q,attemptResponses:r}=schema;
  // One indexed read; don't fetch keys, explanations or stats while writing.
  const rows = paper.length ? await db.select({id:q.id,type:q.type,stemMd:q.stemMd,options:q.options,
    response:r.response,isFlagged:r.isFlagged}).from(r).innerJoin(q,eq(q.id,r.questionId))
    .where(eq(r.attemptId,attemptId)) : [];
  const byId = new Map(rows.map(row => [row.id,row]));

  const questions = paper.map((f, i) => {
    const q = byId.get(f.qid);
    if (!q) throw new AuthError("This question is no longer available. Contact your instructor.", 422);
    const opts = publicOptions(q, f.optionOrder);
    return {
      position: i,
      questionId: q.id,
      type: q.type,
      stemMd: q.stemMd,
      options: opts,
      response: q.response,
      isFlagged: q.isFlagged,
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
      durationMinutes: exam.durationMinutes,
      passScaled: exam.passScaled,
      total: attempt.questionSet.length,
    },
    questions,
  };
}

function responseFor(q: Pick<Question, "type" | "options">, value: unknown) {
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

// The indexed response row is created with the frozen paper. Fetch only validation
// fields, never a whole paper, answer key, explanation or blueprint on autosave.
async function editable(user: SessionUser, attemptId: string, questionId: string) {
  if (typeof questionId !== "string" || !questionId) throw new AuthError("Question not found", 404);
  const { examAttempts: a, exams: e, questions: q, attemptResponses: r } = schema;
  const [row] = await db.select({ status: a.status, deadline: a.deadlineAt, type: q.type, options: q.options,
    available: sql<number>`${mayWork(user)}`,
  }).from(a).innerJoin(e, eq(e.id, a.examId))
    .innerJoin(r, and(eq(r.attemptId, a.id), eq(r.questionId, questionId)))
    .innerJoin(q, eq(q.id, r.questionId))
    .where(and(owner(user, attemptId), visibleExam(user))).limit(1);
  if (!row) throw new AuthError("Question not found or access has ended.", 404);
  if (!row.available) throw new AuthError("A scheduled exam takes priority. Return to Exams.", 423);
  if (row.status !== "in_progress" || row.deadline <= Date.now()) throw new AuthError("Attempt is closed", 409);
  return row;
}

// Recheck ownership, open state and deadline on the write, not just on load.
async function save(
  user: SessionUser,
  attemptId: string,
  questionId: string,
  patch: Partial<typeof schema.attemptResponses.$inferInsert>,
) {
  const now = Date.now();
  const result = await writeExam(async () => db
    .update(schema.attemptResponses)
    .set(patch)
    .where(
      and(
        eq(schema.attemptResponses.attemptId, attemptId),
        eq(schema.attemptResponses.questionId, questionId),
        sql`EXISTS (SELECT 1 FROM exam_attempts ea JOIN exams ON exams.id = ea.exam_id WHERE ea.id = ${attemptId}
      AND ea.user_id = ${user.id} AND ea.status = 'in_progress' AND ea.deadline_at > max(${now}, coalesce(cast(unixepoch('subsec') * 1000 as integer), ${now})) AND ${visibleExam(user)} AND ${mayWork(user)})`,
      ),
    ));
  if (!result.rowsAffected) throw new AuthError("Attempt is closed", 409);
  return now;
}

export async function saveResponse(user: SessionUser, attemptId: string, questionId: string, value: unknown) {
  const q = await editable(user, attemptId, questionId);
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
  // Older clients must not get an answer oracle, including on legacy papers.
  throw new AuthError("Answers unlock after the exam ends.",403);
}

/* ─────────── submit & score ─────────── */
type Graded = { attemptId: string; alreadyScored?: boolean; scaled: number | null; passed: boolean | null };
export async function submitAttempt(user: SessionUser, attemptId: string): Promise<Graded> {
  // A lost HTTP acknowledgement should not acquire another write transaction.
  const { examAttempts: a, exams: e } = schema;
  const [saved] = await db.select({ status: a.status, scaled: a.scaledScore, passed: a.passed, endsAt: e.endsAt }).from(a).innerJoin(e, eq(a.examId, e.id))
    .where(and(owner(user, attemptId), visibleExam(user))).limit(1);
  if (!saved) throw new AuthError("Attempt not found", 404);
  const result: Graded = saved.status !== "in_progress"
    ? { attemptId, alreadyScored: true, scaled: saved.scaled, passed: saved.passed }
    : await scoreAttempt(user, attemptId);
  // A fixed paper's score never reaches the student before its shared window ends.
  return resultsHidden(user.role, saved.endsAt) ? { ...result, scaled: null, passed: null } : result;
}

// After the deadline no answer can change (every save rechecks it in the database), so the
// grade is worked out from plain reads and written in one round trip: a whole class timing
// out together never waits in line. An earlier submission keeps its transaction, because an
// answer could still arrive while it is being graded.
const SETTLE_MS = 1500;
type Source = Pick<typeof db, "select" | "update" | "insert">;
async function scoreAttempt(user: SessionUser, attemptId: string, sweep = false) {
  const a = schema.examAttempts;
  const [head] = await db.select({ status: a.status, deadlineAt: a.deadlineAt, scaled: a.scaledScore, passed: a.passed })
    .from(a).where(owner(user, attemptId)).limit(1);
  if (!head) throw new AuthError("Attempt not found", 404);
  if (head.status !== "in_progress") return { attemptId, alreadyScored: true, scaled: head.scaled, passed: head.passed };
  if (Date.now() >= head.deadlineAt) {
    // Let a save that was accepted in the last instant finish before reading the answers.
    const settle = head.deadlineAt + SETTLE_MS - Date.now();
    if (settle > 0) await new Promise(resolve => setTimeout(resolve, settle));
    return writeExam(() => grade(db, user, attemptId, sweep, true));
  }
  return writeExam(() => db.transaction((tx) => grade(tx, user, attemptId, sweep, false)));
}

async function grade(src: Source, user: SessionUser, attemptId: string, sweep: boolean, once: boolean) {
  const { examAttempts: a, exams: e } = schema;
  const [attempt] = await src.select({ status: a.status, questionSet: a.questionSet,
    deadlineAt: a.deadlineAt, endsAt: e.endsAt, passScaled: e.passScaled, scaled: a.scaledScore, passed: a.passed }).from(a).innerJoin(e, eq(e.id, a.examId))
    .where(and(owner(user, attemptId), sweep ? undefined : visibleExam(user))).limit(1);
  if (!attempt) throw new AuthError("Attempt not found", 404);
  if (attempt.status !== "in_progress") return { attemptId, alreadyScored: true, scaled: attempt.scaled, passed: attempt.passed };

  const now = Date.now();
  const auto = now >= attempt.deadlineAt;
  if (sweep && !auto) throw new AuthError("Attempt is still active", 409);
  const rules = (attempt.questionSet[0] as Slot)?.rules ?? attempt;
  const qids = attempt.questionSet.map((f) => f.qid);
  const { attemptResponses: answers, questions, questionPools: pools } = schema;
  const qs = await src.select({ id: questions.id, poolId: questions.poolId, type: questions.type,
    answer: questions.answer, response: answers.response, domainCode: pools.domainCode, title: pools.title,
  }).from(answers).innerJoin(questions, eq(questions.id, answers.questionId))
    .leftJoin(pools, eq(pools.id, questions.poolId))
    .where(and(eq(answers.attemptId, attemptId), inArray(answers.questionId, qids)));
  if (qs.length !== qids.length)
    throw new AuthError("A question is unavailable. Contact your instructor.", 422);

  const correctIds: string[] = [];
  const domain: Record<string, { domainCode: string; title: string; correct: number; total: number }> =
    Object.create(null);
  for (const q of qs) {
    const ok = scoreResponse(q, q.response);
    if (ok) correctIds.push(q.id);
    const key = q.poolId;
    domain[key] ??= {
      domainCode: q.domainCode ?? "?",
      title: q.title ?? "General",
      correct: 0,
      total: 0,
    };
    domain[key].total++;
    if (ok) domain[key].correct++;
  }

  const correct = correctIds.length;
  const total = qs.length;
  const scaled = total > 0 ? Math.round((1000 * correct) / total) : 0;
  const preview = !!(attempt.questionSet[0] as Slot)?.adminPreview;
  // Every write applies only while the paper is still open, so two graders cannot both count.
  const open = sql`EXISTS (SELECT 1 FROM exam_attempts WHERE id = ${attemptId} AND status = 'in_progress')`;
  const writes = [
    // Keep the write short even when a whole class submits together.
    src.update(answers)
      .set({ isCorrect: inArray(answers.questionId, correctIds) })
      .where(and(eq(answers.attemptId, attemptId), open)),
    ...(preview ? [] : [src.update(questions)
      .set({
        stats: sql`json_object(
          'attempts', coalesce(json_extract(${questions.stats}, '$.attempts'), 0) + 1,
          'correct', coalesce(json_extract(${questions.stats}, '$.correct'), 0) + (${inArray(questions.id, correctIds)})
        )`,
      })
      .where(and(inArray(questions.id, qids), open))]),
    // Commit the notification with the grade; provider calls belong to the worker.
    ...(reportMailEnabled() && attempt.endsAt && !preview ? [src.insert(schema.activityLog)
      .values(reportJob(user.id, attemptId, Math.max(attempt.endsAt, attempt.deadlineAt)))
      .onConflictDoNothing()] : []),
    // Last: the statements above depend on the paper still being open.
    src.update(a)
      .set({
        status: auto ? "auto_submitted" : "submitted",
        submittedAt: Math.min(now, attempt.deadlineAt),
        rawScore: correct,
        scaledScore: scaled,
        passed: scaled >= rules.passScaled,
        domainScores: Object.values(domain).sort((x, y) => x.domainCode.localeCompare(y.domainCode)),
      })
      .where(and(eq(a.id, attemptId), eq(a.status, "in_progress"))),
  ];
  if (once) {
    const done = (await db.batch(writes as unknown as Parameters<typeof db.batch>[0])) as unknown as { rowsAffected: number }[];
    if (!done[done.length - 1].rowsAffected) {
      // Another request graded it between the read and the write; nothing was counted twice.
      const [graded] = await db.select({ scaled: a.scaledScore, passed: a.passed }).from(a).where(eq(a.id, attemptId)).limit(1);
      return { attemptId, alreadyScored: true, scaled: graded?.scaled ?? null, passed: graded?.passed ?? null };
    }
  } else for (const write of writes) await write;
  return { attemptId, scaled, passed: scaled >= rules.passScaled };
}

/* ─────────── deadline sweep (called opportunistically + by worker) ─────────── */
export async function sweepOverdue(userId?: string, limit?: number) {
  const overdue = await db.query.examAttempts.findMany({
    columns: { id: true, userId: true },
    limit,
    orderBy: schema.examAttempts.deadlineAt,
    where: and(
      userId ? eq(schema.examAttempts.userId, userId) : undefined,
      eq(schema.examAttempts.status, "in_progress"),
      sql`deadline_at <= ${Date.now()}`,
    ),
  });
  let scored = 0;
  for (const a of overdue) {
    try {
      await scoreAttempt({ id: a.userId }, a.id, true);
      scored++;
    } catch (error) {
      if (userId) throw error;
      // One unavailable question must not prevent the rest of a cohort scoring.
      console.error("Exam deadline scoring failed for an attempt; will retry.");
    }
  }
  return scored;
}

/* ─────────── results (answers allowed post-submission) ─────────── */
export async function getResult(user: SessionUser, attemptId: string) {
  const { attempt, exam } = await currentAttempt(user, attemptId);
  if (attempt.status === "in_progress") throw new AuthError("Attempt still in progress", 409);
  // Until a fixed paper's window ends the student gets neither score nor answers.
  if (resultsHidden(user.role, exam.endsAt))
    return {attempt: {...attempt, rawScore: null, scaledScore: null, passed: null, domainScores: null},
      exam, review:[], trend:[], resumeId:undefined, reviewAt:exam.endsAt};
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
      options: publicOptions(q, f.optionOrder) as Record<string, unknown>,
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
  return { attempt, exam, review, trend, resumeId, reviewAt:null };
}

export async function listExamsForUser(user: SessionUser) {
  await sweepOverdue(user.id);
  const { exams: e, examAttempts: a } = schema;
  const [exams, attempts] = await Promise.all([
    db.select({
      id: e.id, title: e.title, mode:e.mode, certCode: e.certCode, status: e.status,
      durationMinutes: e.durationMinutes, passScaled: e.passScaled, startsAt:e.startsAt,endsAt:e.endsAt,
      questionCount: sql<number>`(select coalesce(sum(json_extract(value, '$.count')), 0) from json_each(${e.blueprint}))`,
    }).from(e).where(and(visibleExam(user),canPreviewContent(user) ? undefined : sql`((${e.startsAt} IS NOT NULL AND ${e.endsAt} IS NOT NULL) OR ${practicePaper})`)).orderBy(e.startsAt),
    db.select({
      id: a.id, examId: a.examId, status: a.status, startedAt: a.startedAt, deadlineAt: a.deadlineAt,
      submittedAt: a.submittedAt, scaledScore: a.scaledScore, passed: a.passed,
      questionCount: sql<number | null>`case when ${a.status} = 'in_progress' then json_array_length(${a.questionSet}) end`,
    }).from(a).where(eq(a.userId, user.id)).orderBy(desc(a.startedAt)),
  ]);
  const ends = new Map(exams.map((e) => [e.id, e.endsAt]));
  const now = Date.now();
  return { exams, attempts: attempts.filter((a) => ends.has(a.examId)).map((a) =>
    resultsHidden(user.role, ends.get(a.examId) ?? null, now) ? { ...a, scaledScore: null, passed: null } : a) };
}


// Submitted fixed papers still reserve their window. Never send practice IDs
// while a fixed paper is upcoming or live, even after an early submission.
export async function examLobby(user: SessionUser) {
  const e = schema.exams, a = schema.examAttempts, now = Date.now();
  const rows = await db.select({
    id: e.id, title: e.title, startsAt: e.startsAt, endsAt: e.endsAt, durationMinutes: e.durationMinutes,
    // Drizzle strips qualifiers from single-table projections; keep the outer id explicit.
    taken: sql<number>`EXISTS (SELECT 1 FROM exam_attempts a WHERE a.exam_id = exams.id AND a.user_id = ${user.id})`,
  }).from(e).where(and(visibleExam(user), eq(e.status, "published"),
    sql`(${practicePaper} OR (${e.startsAt} IS NOT NULL AND ${e.endsAt} > ${now}))`,
  )).orderBy(e.startsAt, e.title, e.id);
  const fixed = rows.filter(x => x.startsAt !== null);
  const next = fixed.find(x => x.startsAt! > now);
  const open = fixed.flatMap(x => x.startsAt! <= now && !x.taken ? [{id:x.id, title:x.title, endsAt:x.endsAt!}] : []);
  const practice = fixed.length ? [] : rows.map(x => ({id:x.id, title:x.title, durationMinutes:examMinutes(x.durationMinutes)}));
  const blockedUntil = fixed.length && !next && !open.length ? Math.max(...fixed.map(x => x.endsAt!)) : null;
  return {now, next:next ? {title:next.title, startsAt:next.startsAt!} : null, open, practice, blockedUntil};
}

export async function hasScheduledExam(user: SessionUser, source: Pick<typeof db, "select"> = db) {
  const e = schema.exams;
  const found = await source.select({id:e.id}).from(e).where(scheduledFor(user, Date.now())).limit(1);
  return found.length > 0;
}

// Do not serialize attempt IDs to the web UI. Bind downloads to the signed-in session.
export async function listMyResults(user: SessionUser) {
  await sweepOverdue(user.id);
  const { exams: e, examAttempts: a } = schema;
  const rows = await db.select({
    id: a.id, title: e.title, status: a.status, submittedAt: a.submittedAt,
    scaledScore: a.scaledScore, passed: a.passed, endsAt:e.endsAt,
    practice: sql<boolean>`${practicePaper}`.mapWith(Boolean),
  }).from(a).innerJoin(e, eq(e.id, a.examId))
    .where(and(eq(a.userId, user.id), inArray(a.status, ["submitted", "auto_submitted"]), visibleExam(user)))
    .orderBy(desc(a.submittedAt), desc(a.id));
  const now = Date.now();
  return rows.map((row) => resultsHidden(user.role, row.endsAt, now) ? { ...row, scaledScore: null, passed: null } : row);
}