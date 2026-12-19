import { joinReviewNotes } from "@/lib/review-notes";
import { MAX_EXAM_MINUTES, validDuration, isPractice } from "@/lib/exam-time";
import { db, schema } from "@/db";
import { and, asc, desc, eq, inArray, count, sql } from "drizzle-orm";
import { AuthError } from "@/lib/session";

import { randomUUID } from "crypto";

type SessionUser = { id: string; role?: string | null };

function need(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new AuthError(msg, 422);
}

function assertStaff(user: SessionUser) {
  if (user.role !== "admin" && user.role !== "instructor")
    throw new AuthError("Forbidden", 403);
}

async function log(
  userId: string,
  action: string,
  entity: string,
  entityId?: string,
  detail?: string,
) {
  await db
    .insert(schema.activityLog)
    .values({ id: randomUUID(), userId, action, entity, entityId, detail });
}

/* ─── Courses ─── */
export {
  upsertCourse,
  upsertModule,
  upsertLesson,
  deleteLesson,
  deleteModule,
  moveItem,
} from "./curriculum";

/* ─── Question bank ─── */
export async function listBanks(user: SessionUser) {
  assertStaff(user);
  const { questionPools: p, questions: q } = schema;
  return db
    .select({
      id: p.id,
      title: p.title,
      certCode: p.certCode,
      domainCode: p.domainCode,
      total: count(q.id),
      live: count(sql`case when ${q.status} = 'live' then 1 end`),
    })
    .from(p)
    .leftJoin(q, eq(q.poolId, p.id))
    .groupBy(p.id)
    .orderBy(asc(p.title), asc(p.id));
}

export async function readBank(user: SessionUser, id: string) {
  assertStaff(user);
  const pool = await db.query.questionPools.findFirst({
    where: eq(schema.questionPools.id, id),
  });
  if (!pool) return null;
  const questions = await db.query.questions.findMany({
    where: eq(schema.questions.poolId, pool.id),
    orderBy: [desc(schema.questions.createdAt), asc(schema.questions.id)],
  });
  return { pool, questions };
}

export async function upsertPool(
  user: SessionUser,
  input: { id?: string; certCode: string; domainCode: string; title: string },
) {
  assertStaff(user);
  need(
    input.certCode && input.domainCode && input.title,
    "certCode, domainCode and title are required",
  );
  if (input.id) {
    await db
      .update(schema.questionPools)
      .set(input)
      .where(eq(schema.questionPools.id, input.id));
    return { id: input.id };
  }
  const id = randomUUID();
  await db.insert(schema.questionPools).values({ id, ...input });
  return { id };
}

export async function upsertQuestion(
  user: SessionUser,
  input: {
    id?: string;
    poolId: string;
    type: string;
    stemMd: string;
    options: Record<string, unknown>;
    answer: Record<string, unknown>;
    explanationMd?: string;
    difficulty?: string;
    status?: string;
  },
) {
  assertStaff(user);
  need(
    input.poolId && input.type && input.stemMd,
    "poolId, type and stemMd are required",
  );
  if (input.id) {
    const existing = await db.query.questions.findFirst({
      where: eq(schema.questions.id, input.id),
    });
    if (existing?.status === "live" && (input.status ?? "live") === "live") {
      // live questions are immutable: retire the old, version in the new
      await db
        .update(schema.questions)
        .set({ status: "retired" })
        .where(eq(schema.questions.id, input.id));
      const id = randomUUID();
      await db.insert(schema.questions).values({
        ...input,
        id,
        status: "live",
      } as typeof schema.questions.$inferInsert);
      await log(user.id, "version", "question", id);
      return { id, versioned: true };
    }
    const { id, ...rest } = input;
    await db
      .update(schema.questions)
      .set(rest as never)
      .where(eq(schema.questions.id, id));
    return { id };
  }
  const id = randomUUID();
  await db.insert(schema.questions).values({
    id,
    explanationMd: "",
    ...input,
  } as typeof schema.questions.$inferInsert);
  await log(user.id, "create", "question", id);
  return { id };
}

export async function importQuestionsCsv(
  user: SessionUser,
  poolId: string,
  csv: string,
) {
  assertStaff(user);
  // Format: type|stem|choiceA;choiceB;...|answerIds(comma)|explanation|example
  const lines = csv
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  let imported = 0;
  const errors: string[] = [];
  for (const [i, line] of lines.entries()) {
    const parts = line.split("|");
    if (parts.length < 4) {
      errors.push(`Line ${i + 1}: expected at least 4 pipe-separated fields`);
      continue;
    }
    const [type, stem, choicesRaw, answerRaw, explanation = "", example = ""] = parts;
    try {
      let options: Record<string, unknown> = {};
      let answer: Record<string, unknown> = {};
      if (type === "single_choice" || type === "multi_choice") {
        const choices = choicesRaw.split(";").map((c, idx) => ({
          id: String.fromCharCode(97 + idx),
          text: c.trim(),
        }));
        options = {
          choices,
          ...(type === "multi_choice"
            ? { select: answerRaw.split(",").length }
            : {}),
        };
        answer =
          type === "single_choice"
            ? { choice: answerRaw.trim() }
            : { choices: answerRaw.split(",").map((s) => s.trim()) };
      } else if (type === "true_false") {
        options = {};
        answer = { value: answerRaw.trim().toLowerCase() === "true" };
      } else if (type === "fill_blank") {
        options = { placeholder: choicesRaw.trim() };
        answer = { accept: answerRaw.split(",").map((s) => s.trim()) };
      } else {
        errors.push(
          `Line ${i + 1}: CSV import supports single_choice, multi_choice, true_false, fill_blank`,
        );
        continue;
      }
      await db.insert(schema.questions).values({
        id: randomUUID(),
        poolId,
        type,
        stemMd: stem.trim(),
        options,
        answer,
        explanationMd: joinReviewNotes(explanation, example),
        status: "draft",
      });
      imported++;
    } catch (e) {
      errors.push(`Line ${i + 1}: ${(e as Error).message}`);
    }
  }
  await log(user.id, "import", "questions", poolId, `${imported} imported`);
  return { imported, errors };
}

/* ─── Exams ─── */
// Admin test papers must not lock course or scoring rules in the authoring UI.
export async function hasGradedAudience(examId: string) {
  const a = schema.examAttempts;
  const [attempt] = await db
    .select({ id: a.id })
    .from(a)
    .where(
      and(
        eq(a.examId, examId),
        sql`coalesce(json_extract(${a.questionSet}, '$[0].adminPreview'), 0) = 0`,
      ),
    )
    .limit(1);
  return !!attempt;
}

export async function upsertExam(
  user: SessionUser,
  input: {
    id?: string;
    title: string;
    certCode: string;
    mode?: string;
    courseId?: string | null;
    audience?: string;
    batchId?: string | null;
    batchIds?: string[];
    blueprint: typeof schema.exams.$inferSelect.blueprint;
    startsAt?: number | null;
    endsAt?: number | null;
    durationMinutes: number;
    passScaled?: number;
    status?: string;
  },
) {
  assertStaff(user);
  need(
    typeof input.title === "string" &&
      input.title.trim() &&
      input.title.length <= 200,
    "Enter the exam title.",
  );
  need(
    input.courseId && typeof input.courseId === "string",
    "Select the course.",
  );
  const course = await db.query.courses.findFirst({
    where: eq(schema.courses.id, input.courseId!),
  });
  need(
    course && course.certCode === input.certCode,
    "Select a course with this course code.",
  );
  need(
    ["draft", "published", "archived"].includes(input.status ?? "draft"),
    "Choose a valid status.",
  );
  need(
    validDuration(input.durationMinutes),
    `Enter an exam duration of 1 to ${MAX_EXAM_MINUTES} whole minutes.`,
  );
  const existing = input.id ? await db.query.exams.findFirst({
    where: eq(schema.exams.id, input.id),
  }) : undefined;
  if (input.id) need(existing, "Exam not found.");
  const retain = input.startsAt === undefined && input.endsAt === undefined && input.mode !== "practice";
  const startsAt = (retain ? existing?.startsAt : input.startsAt) ?? null;
  const endsAt = (retain ? existing?.endsAt : input.endsAt) ?? null;
  need(["exam", "simulation", "practice"].includes(input.mode ?? "exam"), "Choose a valid exam type.");
  const practice = input.mode === "practice";
  if (practice) {
    need(startsAt === null && endsAt === null, "Practice exams use a duration, not a fixed schedule.");
  } else if (startsAt !== null || endsAt !== null || input.status === "published") {
    need(startsAt !== null && endsAt !== null && Number.isSafeInteger(startsAt) && Number.isSafeInteger(endsAt)
      && startsAt > 0 && endsAt <= 253402300799999 && startsAt % 60000 === 0 && endsAt - startsAt === input.durationMinutes * 60000,
      "Choose a start and end time 1 to 1440 minutes apart. Both are required to publish.");
    if (input.status === "published" && !input.id) need(endsAt > Date.now(), "Choose an end time in the future.");
  }
  // An older editor omitting both fields must not widen a saved audience.
  const { audience, batchId } = input;
  need(
    audience === undefined ||
      ["course", "everyone", "batch"].includes(audience),
    "Choose who can take the exam.",
  );
  let assignment: { audience: string; batchId: string | null } | undefined;
  if (audience === "batch") {
    need(batchId == null || input.batchIds === undefined, "Use one batch selection.");
    const selected = input.batchIds === undefined ? (batchId ? [batchId] : []) : input.batchIds;
    need(Array.isArray(selected) && (selected.length > 0 || input.status === "draft") && selected.length <= 10000 &&
      selected.every(id => typeof id === "string" && id.trim() && id.length <= 128) &&
      new Set(selected).size === selected.length, "Select one or more distinct batches.");
    const [valid] = await db.select({n:count()}).from(schema.batches)
      .where(sql`${schema.batches.id} IN (SELECT value FROM json_each(${JSON.stringify(selected)}))`);
    need(valid.n === selected.length, "A batch is missing. Refresh and select current batches.");
    assignment = selected.length === 1 ? { audience, batchId: selected[0] }
      : { audience: JSON.stringify([...selected].sort()), batchId: null };
  } else {
    need(batchId == null && input.batchIds === undefined, "Select a batch audience before assigning batches.");
    if (audience !== undefined) assignment = { audience, batchId: null };
  }
  if (input.status === "published") {
    need(course.status === "published", "Publish the linked course before going live.");
    need(assignment || existing?.audience !== "[]", "Select at least one batch before going live.");
  }
  const pass = input.passScaled ?? 700;
  need(
    Number.isInteger(pass) && pass >= 1 && pass <= 1000,
    "Pass score must be 1–1000.",
  );
  need(
    Array.isArray(input.blueprint) &&
      input.blueprint.length &&
      input.blueprint.every(
        (b) =>
          typeof b?.poolId === "string" &&
          Number.isInteger(b.count) &&
          b.count > 0,
      ),
    "Select at least one question for the exam.",
  );
  const ids = input.blueprint.map((b) => b.poolId);
  need(
    new Set(ids).size === ids.length &&
      input.blueprint.reduce((n, b) => n + b.count, 0) <= 500,
    "Use each pool once and up to 500 questions.",
  );
  const fixed = input.blueprint.some((b) => b.questionIds !== undefined);
  if (fixed) {
    need(
      input.blueprint.every(
        (b) =>
          Array.isArray(b.questionIds) &&
          b.questionIds.length === b.count &&
          b.questionIds.every((id) => typeof id === "string" && id.length > 0),
      ),
      "Check the selected questions and their counts.",
    );
    const selected = input.blueprint.flatMap((b) => b.questionIds ?? []);
    need(
      new Set(selected).size === selected.length,
      "Select each question only once.",
    );
    const live = await db.query.questions.findMany({
      columns: { id: true, poolId: true },
      where: and(
        inArray(schema.questions.id, selected),
        eq(schema.questions.status, "live"),
      ),
    });
    const membership = new Map(live.map((q) => [q.id, q.poolId]));
    need(
      input.blueprint.every((b) =>
        b.questionIds?.every((id) => membership.get(id) === b.poolId),
      ),
      "A selected question is unavailable or belongs to another bank. Refresh and check the selection.",
    );
  }
  const { questionPools: p, questions: q } = schema;
  const pools = await db
    .select({ id: p.id, available: count(q.id) })
    .from(p)
    .leftJoin(q, and(eq(q.poolId, p.id), eq(q.status, "live")))
    .where(and(inArray(p.id, ids), eq(p.certCode, input.certCode)))
    .groupBy(p.id);
  need(ids.length === pools.length, "Choose pools that match this course.");
  if (input.status === "published")
    need(
      input.blueprint.every((b) =>
        pools.some((p) => p.id === b.poolId && p.available >= b.count),
      ),
      "There are not enough live questions in the selected pools.",
    );
  const id = input.id || randomUUID();
  const fields = {
    ...assignment,
    courseId: input.courseId,
    certCode: input.certCode,
    title: input.title.trim(),
    mode: practice ? "practice" : "exam",
    startsAt, endsAt,
    durationMinutes: input.durationMinutes,
    passScaled: pass,
    status: input.status ?? "draft",
    blueprint: input.blueprint.map(({ poolId, count, questionIds }) =>
      questionIds ? { poolId, count, questionIds } : { poolId, count },
    ),
  };
  if (existing) {
    if (
      existing?.courseId !== fields.courseId ||
      existing.passScaled !== pass
    ) {
      const used = await hasGradedAudience(id);
      need(
        !used,
        "Students have attempted this exam. Create a new exam to change its course or pass mark.",
      );
    }
    const changed = practice !== isPractice(existing) || startsAt !== existing.startsAt || endsAt !== existing.endsAt;
    if (!practice && fields.status === "published" && (changed || existing.status !== "published"))
      need(endsAt && endsAt > Date.now(), "Choose an end time in the future.");
    // Make the lock atomic with the update, including concurrent first starts.
    const updated = await db.update(schema.exams).set(fields).where(and(eq(schema.exams.id, id),
      changed ? sql`NOT EXISTS (SELECT 1 FROM exam_attempts a WHERE a.exam_id = ${id} AND coalesce(json_extract(a.question_set, '$[0].adminPreview'), 0) = 0)` : undefined,
      sql`mode = ${existing.mode} AND starts_at IS ${existing.startsAt} AND ends_at IS ${existing.endsAt}`));
    need(updated.rowsAffected, "The schedule changed or a student has started. Refresh or create a new exam.");
  } else await db.insert(schema.exams).values({ id, ...fields });
  await log(user.id, input.id ? "update" : "create", "exam", id, fields.title);
  return { id };
}

/* ─── People & batches ─── */
export async function listPeople(user: SessionUser) {
  assertStaff(user);
  const [users, batches, members] = await Promise.all([
    db.query.user.findMany({
      columns: { id: true, name: true, email: true, role: true, banned: true },
      orderBy: [desc(schema.user.createdAt)],
    }),
    db.query.batches.findMany({
      columns: { id: true, name: true, orgName: true },
      orderBy: [desc(schema.batches.createdAt)],
    }),
    db.query.batchMembers.findMany({
      columns: { batchId: true, userId: true },
    }),
  ]);
  return { users, batches, members };
}

type BatchDetails = { name: string; orgName?: string | null };
export function createBatch(user: SessionUser, input: BatchDetails) {
  return saveBatch(user, input, null);
}
export async function updateBatch(
  user: SessionUser,
  input: BatchDetails & { id: string },
) {
  assertStaff(user);
  need(typeof input?.id === "string" && input.id.trim(), "Choose a batch.");
  return saveBatch(user, input, input.id);
}
async function saveBatch(
  user: SessionUser,
  input: BatchDetails,
  id: string | null,
) {
  assertStaff(user);
  need(
    typeof input?.name === "string" &&
      input.name.trim() &&
      input.name.trim().length <= 160,
    "Enter a batch name up to 160 characters.",
  );
  need(
    input.orgName == null ||
      (typeof input.orgName === "string" && input.orgName.trim().length <= 160),
    "Enter a college up to 160 characters.",
  );
  const name = input.name.trim(),
    orgName = input.orgName?.trim() || null;
  const key = id ?? randomUUID();
  const b = schema.batches;
  return db.transaction(async (tx) => {
    const matches = await tx
      .select({ id: b.id })
      .from(b)
      .where(
        and(
          sql`lower(trim(${b.name})) = lower(${name})`,
          sql`lower(trim(coalesce(${b.orgName}, ''))) = lower(${orgName ?? ""})`,
        ),
      );
    if (matches.some((row) => row.id !== id))
      throw new AuthError(
        "That batch already exists. Choose another name or college.",
        409,
      );
    if (id === null) await tx.insert(b).values({ id: key, name, orgName });
    else {
      const [row] = await tx
        .update(b)
        .set({ name, orgName })
        .where(eq(b.id, id))
        .returning({ id: b.id });
      if (!row) throw new AuthError("Batch not found.", 404);
    }
    await tx.insert(schema.activityLog).values({
      id: randomUUID(),
      userId: user.id,
      action: id === null ? "create" : "update",
      entity: "batch",
      entityId: key,
      detail: name,
    });
    return { id: key };
  });
}
export async function assignUnbatchedStudent(
  user: SessionUser,
  input: { id: string; userId: string },
) {
  assertStaff(user);
  need(
    typeof input?.id === "string" &&
      input.id.trim() &&
      typeof input.userId === "string" &&
      input.userId.trim(),
    "Choose a student and a batch.",
  );
  const { id, userId } = input;
  const { batches, batchMembers, user: users } = schema;
  return db.transaction(async (tx) => {
    if (
      !(await tx.query.batches.findFirst({
        where: eq(batches.id, id),
        columns: { id: true },
      }))
    )
      throw new AuthError("Batch not found.", 404);
    if (
      !(await tx.query.user.findFirst({
        where: and(eq(users.id, userId), eq(users.role, "student")),
        columns: { id: true },
      }))
    )
      throw new AuthError("Student not found.", 404);
    if (
      await tx.query.batchMembers.findFirst({
        where: eq(batchMembers.userId, userId),
      })
    )
      throw new AuthError(
        "This student already has a batch. Refresh to see the current list.",
        409,
      );
    await tx
      .insert(batchMembers)
      .values({ id: randomUUID(), batchId: id, userId });
    await tx.insert(schema.activityLog).values({
      id: randomUUID(),
      userId: user.id,
      action: "assign",
      entity: "batch",
      entityId: id,
      detail: userId,
    });
    return { id };
  });
}

/** CSV: name,email — enrol existing students without shared passwords. */
export async function provisionBatch(
  user: SessionUser,
  input: { batchId: string; csv: string; courseIds: string[] },
) {
  assertStaff(user);
  need(
    input.batchId && input.csv && Array.isArray(input.courseIds),
    "batchId, csv and courseIds are required",
  );
  need(
    typeof input.csv === "string" &&
      input.csv.length <= 100000 &&
      input.csv.split("\n").length <= 501,
    "Enter up to 500 rows.",
  );
  need(
    await db.query.batches.findFirst({
      where: eq(schema.batches.id, input.batchId),
    }),
    "Batch not found.",
  );
  need(
    input.courseIds.length > 0 &&
      (
        await db
          .select({ id: schema.courses.id })
          .from(schema.courses)
          .where(inArray(schema.courses.id, input.courseIds))
      ).length === input.courseIds.length,
    "Choose the courses for this batch.",
  );
  const lines = input.csv
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  let created = 0,
    enrolled = 0;
  const errors: string[] = [];
  for (const [i, line] of lines.entries()) {
    const [name, email] = line.split(/[,\t]/).map((s) => s?.trim());
    if (i === 0 && email?.toLowerCase() === "email") continue;
    if (!name || !email || !email.includes("@")) {
      errors.push(`Line ${i + 1}: expected "name,email"`);
      continue;
    }
    let target = await db.query.user.findFirst({
      where: eq(schema.user.email, email.toLowerCase()),
    });
    if (!target || target.role !== "student") {
      errors.push(
        `Line ${i + 1}: ask an administrator to add this student first.`,
      );
      continue;
    }
    const existingMember = await db.query.batchMembers.findFirst({
      where: and(
        eq(schema.batchMembers.batchId, input.batchId),
        eq(schema.batchMembers.userId, target.id),
      ),
    });
    if (!existingMember) {
      await db.insert(schema.batchMembers).values({
        id: randomUUID(),
        batchId: input.batchId,
        userId: target.id,
      });
    }
    for (const courseId of input.courseIds) {
      const g = await db.query.accessGrants.findFirst({
        where: and(
          eq(schema.accessGrants.userId, target.id),
          eq(schema.accessGrants.courseId, courseId),
        ),
      });
      if (!g) {
        await db.insert(schema.accessGrants).values({
          id: randomUUID(),
          userId: target.id,
          courseId,
          source: "batch",
          batchId: input.batchId,
          grantedBy: user.id,
        });
        enrolled++;
      }
    }
  }
  await log(
    user.id,
    "provision",
    "batch",
    input.batchId,
    `${created} created, ${enrolled} grants`,
  );
  return { created, enrolled, errors };
}

export { grantCourse } from "./course-grants";

export async function createInvite(
  user: SessionUser,
  input: { code: string; courseIds: string[]; maxUses: number; note?: string },
) {
  assertStaff(user);
  need(
    typeof input.code === "string" &&
      /^[A-Z0-9_-]{4,64}$/i.test(input.code.trim()),
    "Use 4–64 letters, digits, hyphens or underscores.",
  );
  need(
    Number.isInteger(input.maxUses) &&
      input.maxUses > 0 &&
      input.maxUses <= 100000,
    "Choose 1–100,000 places.",
  );
  need(
    Array.isArray(input.courseIds) &&
      input.courseIds.length > 0 &&
      input.courseIds.length <= 100,
    "Choose at least one course.",
  );
  const courses = await db
    .select({ id: schema.courses.id })
    .from(schema.courses)
    .where(inArray(schema.courses.id, input.courseIds));
  need(courses.length === input.courseIds.length, "Choose valid courses.");
  need(
    !(await db.query.inviteCodes.findFirst({
      where: eq(schema.inviteCodes.code, input.code.trim().toUpperCase()),
    })),
    "Code already exists. Choose another one.",
  );
  const id = randomUUID();
  await db.insert(schema.inviteCodes).values({
    id,
    code: input.code.trim().toUpperCase(),
    courseIds: input.courseIds,
    maxUses: input.maxUses,
    note: input.note,
  });
  await log(user.id, "create", "invite", id, input.code);
  return { id };
}

export async function gradebook(user: SessionUser, batchId: string) {
  assertStaff(user);
  // Rank only finished attempts and keep members who have never submitted.
  return db.all<{
    id: string;
    name: string;
    email: string;
    attempts: number;
    best: number | null;
    latest: number | null;
    certCode: string | null;
    passed: number | null;
  }>(sql`with ranked as (
    select u.id, u.name, u.email, a.exam_id, a.scaled_score as latest,
      count(a.id) over student as attempts,
      max(a.scaled_score) over student as best,
      max(a.passed) over student as passed,
      row_number() over (partition by u.id order by a.started_at desc, a.id desc) as rank
    from batch_members m join user u on u.id = m.user_id
    left join exam_attempts a on a.user_id = u.id and a.status in ('submitted', 'auto_submitted') and coalesce(json_extract(a.question_set, '$[0].adminPreview'), 0) = 0
    where m.batch_id = ${batchId}
    window student as (partition by u.id)
  )
  select r.id, r.name, r.email, r.attempts, r.best, r.latest, r.passed, e.cert_code as certCode
  from ranked r left join exams e on e.id = r.exam_id
  where r.rank = 1 order by r.name, r.id`);
}