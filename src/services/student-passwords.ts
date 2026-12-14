import { randomBytes, randomUUID } from "node:crypto";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { AuthError } from "@/lib/session";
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
) {
  const hash = await hashPassword(password);
  await db.transaction(async (tx) => {
    const student = await tx.query.user.findFirst({
      where: and(eq(user.id, userId), eq(user.role, "student")),
      columns: { id: true },
    });
    if (!student) throw new AuthError("Student login not found.", 404);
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
    else await tx.insert(setup).values({ userId, completedAt: Date.now() });
    await tx.insert(activityLog).values({
      id: randomUUID(),
      userId: actor.id,
      entity: "student",
      entityId: userId,
      action: temporary ? "reset_password" : "password_setup",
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
  input: { currentPassword?: unknown; newPassword?: unknown },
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
  await replaceCredential(actor, actor.id, credential, next, false);
  return { ok: true };
}
