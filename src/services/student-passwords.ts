import { MIN_PASSWORD_LENGTH } from "@/lib/password-policy";
import { randomUUID } from "node:crypto";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import { and, eq, gt, isNotNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { AuthError } from "@/lib/session";
import { issueEmailCode, verifyCode, setupId } from "./setup-email";
import { needsSetup, type Principal } from "@/lib/student-setup";
import { DEFAULT_STUDENT_PASSWORD, isStarter } from "@/lib/student-starter";
const {
  user,
  account,
  session,
  studentPasswordSetup: setup,
  activityLog,
} = schema;

async function studentCredential(userId: string) {
  const [row] = await db
    .select({ id: account.id, password: account.password })
    .from(account)
    .innerJoin(user, eq(account.userId, user.id))
    .where(
      and(
        eq(user.id, userId),
        eq(user.role, "student"),
        eq(account.providerId, "credential"),
      ),
    );
  if (!row?.password) throw new AuthError("Student login not found.", 404);
  return { id: row.id, password: row.password };
}
async function replaceCredential(
  actor: Principal,
  userId: string,
  credential: { id: string; password: string },
  password: string,
  temporary: boolean,
  proof?: { email: string; value: string },
  recovery = false,
) {
  const hash = await hashPassword(password);
  const [student] = await db
    .select({ banned: user.banned })
    .from(user)
    .where(and(eq(user.id, userId), eq(user.role, "student")));
  if (!student) throw new AuthError("Student login not found.", 404);
  const v = schema.verification;
  const code = and(
    eq(v.id, setupId(userId)),
    eq(v.value, proof?.value ?? ""),
    gt(v.expiresAt, new Date()),
  );
  if (proof) {
    const [mailbox] = await db
      .select({ userId: user.id })
      .from(user)
      .where(
        and(
          eq(user.id, userId),
          sql`exists(select 1 from student_personal_emails where user_id=${userId} and email=${proof.email})`,
        ),
      );
    if (!mailbox || student.banned) throw new AuthError("Sign in again.", 403);
    const [unused] = await db.select({ id: v.id }).from(v).where(code);
    if (!unused) throw new AuthError("Request a new email code.", 409);
  }
  // One round trip. A transaction kept open across several would make every other write
  // (sign-ins, saved answers) wait while students set their passwords before an exam.
  // The password changes only if it is still the verified one and, for recovery, the code is
  // unused; each later statement applies only when that change happened.
  const changed = sql`EXISTS (SELECT 1 FROM ${account} WHERE ${account.id} = ${credential.id} AND ${account.password} = ${hash})`;
  const [updated] = await db.batch([
    db
      .update(account)
      .set({ password: hash, updatedAt: new Date() })
      .where(
        and(
          eq(account.id, credential.id),
          eq(account.userId, userId),
          eq(account.providerId, "credential"),
          // Compare against the verified credential so concurrent resets cannot overwrite a newer one.
          eq(account.password, credential.password),
          proof ? sql`EXISTS (SELECT 1 FROM ${v} WHERE ${code})` : undefined,
        ),
      ),
    db.delete(v).where(and(eq(v.id, setupId(userId)), changed)),
    db.delete(session).where(and(eq(session.userId, userId), changed)),
    temporary
      ? db.delete(setup).where(and(eq(setup.userId, userId), changed))
      : db.run(
          sql`INSERT INTO student_password_setup (user_id, completed_at) SELECT ${userId}, ${Date.now()} WHERE ${changed} ${recovery ? sql`ON CONFLICT DO NOTHING` : sql``}`,
        ),
    db.run(
      sql`INSERT INTO activity_log (id, user_id, entity, entity_id, action, created_at) SELECT ${randomUUID()}, ${actor.id}, 'student', ${userId}, ${
        temporary
          ? "reset_password"
          : recovery
            ? "student_password_recovery"
            : "password_setup"
      }, ${Date.now()} WHERE ${changed}`,
    ),
  ]);
  if (!updated.rowsAffected)
    throw new AuthError("Password already changed. Sign in again.", 409);
}
export async function resetStudentPassword(
  actor: Principal,
  input: { userId?: unknown },
) {
  if (actor.role !== "admin") throw new AuthError("Forbidden", 403);
  if (typeof input?.userId !== "string" || !input.userId.trim())
    throw new AuthError("Choose a student.", 422);
  const credential = await studentCredential(input.userId);
  // A reset always goes back to the default password; the student chooses their own at sign-in.
  const temporaryPassword = DEFAULT_STUDENT_PASSWORD;
  await replaceCredential(
    actor,
    input.userId,
    credential,
    temporaryPassword,
    true,
  );
  return { temporaryPassword };
}
/**
 * Puts every student who has not chosen their own password on the default one, as an admin reset
 * would. Safe to run again: students already on it are skipped, and a student who chooses a password
 * while this runs keeps it. Students with their own password and staff are never touched.
 */
export async function applyDefaultPassword(actor: Principal) {
  if (actor.role !== "admin") throw new AuthError("Forbidden", 403);
  const unset = (userId: unknown) =>
    sql`NOT EXISTS (SELECT 1 FROM student_password_setup WHERE user_id = ${userId})`;
  const pending = await db
    .select({ userId: user.id, id: account.id, password: account.password })
    .from(account)
    .innerJoin(user, eq(account.userId, user.id))
    .where(
      and(
        eq(user.role, "student"),
        eq(account.providerId, "credential"),
        isNotNull(account.password),
        unset(user.id),
      ),
    );
  const v = schema.verification;
  let changed = 0,
    alreadyDefault = 0;
  // A few students per round trip, so sign-ins and saved answers never wait long for the writer.
  for (let i = 0; i < pending.length; i += 20) {
    const writes = [];
    for (const row of pending.slice(i, i + 20)) {
      const old = row.password!;
      if (await verifyPassword({ hash: old, password: DEFAULT_STUDENT_PASSWORD })) {
        alreadyDefault++;
        continue;
      }
      const hash = await hashPassword(DEFAULT_STUDENT_PASSWORD);
      const done = sql`EXISTS (SELECT 1 FROM account WHERE id = ${row.id} AND password = ${hash})`;
      writes.push(
        db
          .update(account)
          .set({ password: hash, updatedAt: new Date() })
          .where(
            and(
              eq(account.id, row.id),
              eq(account.providerId, "credential"),
              // Only if nothing changed since the list was read.
              eq(account.password, old),
              unset(row.userId),
            ),
          ),
        db.delete(v).where(and(eq(v.id, setupId(row.userId)), done)),
        db.delete(session).where(and(eq(session.userId, row.userId), done)),
        db.run(
          sql`INSERT INTO activity_log (id, user_id, entity, entity_id, action, created_at) SELECT ${randomUUID()}, ${actor.id}, 'student', ${row.userId}, 'reset_password', ${Date.now()} WHERE ${done}`,
        ),
      );
    }
    if (!writes.length) continue;
    const results = await db.batch(writes as [(typeof writes)[0], ...typeof writes]);
    for (let j = 0; j < results.length; j += 4)
      changed += (results[j] as { rowsAffected: number }).rowsAffected;
  }
  return { pending: pending.length, changed, alreadyDefault };
}
export async function finishSetup(
  actor: Principal,
  input: { currentPassword?: unknown; newPassword?: unknown; code?: unknown },
) {
  if (actor.role !== "student") throw new AuthError("Forbidden", 403);
  const current = input?.currentPassword,
    next = input?.newPassword;
  if (
    typeof next !== "string" ||
    next.trim().length < MIN_PASSWORD_LENGTH ||
    next.length > 128
  )
    throw new AuthError(
      `Use ${MIN_PASSWORD_LENGTH} to 128 characters for your new password.`,
      422,
    );
  if (isStarter(next)) throw new AuthError("Choose a personal password.", 422);
  if (typeof current !== "string" || !current || current.length > 128)
    throw new AuthError("Enter your temporary password.", 422);
  const credential = await studentCredential(actor.id);
  if (!(await needsSetup(actor)))
    throw new AuthError("Your password is already set.", 409);
  if (!(await verifyPassword({ password: current, hash: credential.password })))
    throw new AuthError("Check your temporary password.", 403);
  if (current.normalize("NFKC") === next.normalize("NFKC"))
    throw new AuthError(
      "Choose a different password from the temporary one.",
      422,
    );
  await replaceCredential(actor, actor.id, credential, next, false);
  return { ok: true };
}

type Purpose = "recovery";
async function studentByEmail(email: string) {
  const [row] = await db
    .select({ id: user.id, role: user.role, banned: user.banned })
    .from(user)
    .where(
      and(eq(user.email, email.trim().toLowerCase()), eq(user.role, "student")),
    );
  return row && !row.banned ? row : null;
}
export async function requestStudentCode(email: string, purpose: Purpose) {
  const student = await studentByEmail(email);
  if (purpose !== "recovery" || !student || (await needsSetup(student))) return;
  try {
    await issueEmailCode(student.id, purpose);
  } catch (error) {
    // Never disclose registration status, counts, or provider error bodies to a public caller.
    if (error instanceof AuthError && [403, 429].includes(error.status)) return;
    throw error;
  }
}
export async function finishStudentRecovery(input: {
  email: string;
  purpose: Purpose;
  code: unknown;
  newPassword: unknown;
}) {
  const next = input.newPassword;
  if (
    typeof next !== "string" ||
    next.trim().length < MIN_PASSWORD_LENGTH ||
    next.length > 128
  )
    throw new AuthError(
      `Use ${MIN_PASSWORD_LENGTH} to 128 characters for your new password.`,
      422,
    );
  if (isStarter(next)) throw new AuthError("Choose a personal password.", 422);
  const student = await studentByEmail(input.email);
  if (input.purpose !== "recovery" || !student || (await needsSetup(student)))
    throw new AuthError("Invalid or expired code.", 403);
  const credential = await studentCredential(student.id);
  const proof = await verifyCode(
    student.id,
    credential.password,
    input.code,
    input.purpose,
  );
  if (await verifyPassword({ hash: credential.password, password: next }))
    throw new AuthError("Choose a different password.", 422);
  await replaceCredential(
    student,
    student.id,
    credential,
    next,
    false,
    proof,
    input.purpose === "recovery",
  );
}
