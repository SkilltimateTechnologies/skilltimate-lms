import { randomBytes, randomUUID } from "node:crypto";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import { and, eq, gt } from "drizzle-orm";
import { db, schema } from "@/db";
import { AuthError } from "@/lib/session";
import {
  issueEmailCode,
  emailRequired,
  verifyCode,
  setupId,
} from "./setup-email";
import { needsSetup, type Principal } from "@/lib/student-setup";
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
  await db.transaction(async (tx) => {
    const student = await tx.query.user.findFirst({
      where: and(eq(user.id, userId), eq(user.role, "student")),
      columns: { id: true },
    });
    if (!student) throw new AuthError("Student login not found.", 404);
    if (proof) {
      const active = await tx.query.user.findFirst({
        where: and(
          eq(user.id, userId),
          eq(user.email, proof.email),
          eq(user.role, "student"),
        ),
        columns: { banned: true },
      });
      if (!active || active.banned) throw new AuthError("Sign in again.", 403);
      const v = schema.verification;
      const [used] = await tx
        .delete(v)
        .where(
          and(
            eq(v.id, setupId(userId)),
            eq(v.value, proof.value),
            gt(v.expiresAt, new Date()),
          ),
        )
        .returning({ id: v.id });
      if (!used) throw new AuthError("Request a new email code.", 409);
      await tx
        .update(user)
        .set({ emailVerified: true })
        .where(eq(user.id, userId));
    } else
      await tx
        .delete(schema.verification)
        .where(eq(schema.verification.id, setupId(userId)));
    // Compare against the verified credential so concurrent resets cannot overwrite a newer one.
    const [updated] = await tx
      .update(account)
      .set({ password: hash, updatedAt: new Date() })
      .where(
        and(
          eq(account.id, credential.id),
          eq(account.userId, userId),
          eq(account.providerId, "credential"),
          eq(account.password, credential.password),
        ),
      )
      .returning({ id: account.id });
    if (!updated)
      throw new AuthError("Password already changed. Sign in again.", 409);
    await tx.delete(session).where(eq(session.userId, userId));
    if (temporary) await tx.delete(setup).where(eq(setup.userId, userId));
    else {
      const marker = tx
        .insert(setup)
        .values({ userId, completedAt: Date.now() });
      if (recovery) await marker.onConflictDoNothing();
      else await marker;
    }
    await tx.insert(activityLog).values({
      id: randomUUID(),
      userId: actor.id,
      entity: "student",
      entityId: userId,
      action: temporary
        ? "reset_password"
        : recovery
          ? "student_password_recovery"
          : "password_setup",
    });
  });
}
export async function resetStudentPassword(
  actor: Principal,
  input: { userId?: unknown },
) {
  if (actor.role !== "admin") throw new AuthError("Forbidden", 403);
  if (typeof input?.userId !== "string" || !input.userId.trim())
    throw new AuthError("Choose a student.", 422);
  const credential = await studentCredential(input.userId);
  const temporaryPassword = randomBytes(18).toString("base64url");
  await replaceCredential(
    actor,
    input.userId,
    credential,
    temporaryPassword,
    true,
  );
  return { temporaryPassword };
}
export async function finishSetup(
  actor: Principal,
  input: { currentPassword?: unknown; newPassword?: unknown; code?: unknown },
) {
  if (actor.role !== "student") throw new AuthError("Forbidden", 403);
  const current = input?.currentPassword,
    next = input?.newPassword;
  if (typeof next !== "string" || next.trim().length < 15 || next.length > 128)
    throw new AuthError("Use 15 to 128 characters for your new password.", 422);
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
  const proof = emailRequired()
    ? await verifyCode(actor.id, credential.password, input.code)
    : undefined;
  await replaceCredential(actor, actor.id, credential, next, false, proof);
  return { ok: true };
}

type Purpose = "first" | "recovery";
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
  if (!student || (purpose === "first" && !(await needsSetup(student)))) return;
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
  if (typeof next !== "string" || next.trim().length < 15 || next.length > 128)
    throw new AuthError("Use 15 to 128 characters for your new password.", 422);
  const student = await studentByEmail(input.email);
  if (!student || (input.purpose === "first" && !(await needsSetup(student))))
    throw new AuthError("Invalid or expired code.", 403);
  const credential = await studentCredential(student.id);
  const proof = await verifyCode(
    student.id,
    credential.password,
    input.code,
    input.purpose,
  );
  if (proof.email.toLowerCase() !== input.email.trim().toLowerCase())
    throw new AuthError("Request another code.", 403);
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
