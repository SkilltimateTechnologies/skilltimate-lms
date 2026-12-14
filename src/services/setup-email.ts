import {
  createHmac,
  randomInt,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import { and, eq, gt, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { AuthError } from "@/lib/session";
import { needsSetup, type Principal } from "@/lib/student-setup";
import { sendSetupCode } from "./zavu";
const { verification: v, activityLog: log, user, account } = schema;
export const setupId = (id: string) => `student-email:${id}`;
export function emailRequired() {
  const mode = process.env.LMS_EMAIL_SETUP;
  return !!mode && mode !== "off";
}
export type CodePurpose = "setup" | "first" | "recovery";
function digest(
  purpose: CodePurpose,
  id: string,
  email: string,
  hash: string,
  code: string,
  nonce: string,
) {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new AuthError("Email setup is unavailable.", 503);
  return createHmac("sha256", secret)
    .update(JSON.stringify([purpose, id, email, hash, code, nonce]))
    .digest("hex");
}
export async function requestSetupCode(actor: Principal) {
  if (
    !emailRequired() ||
    actor.role !== "student" ||
    !(await needsSetup(actor))
  )
    throw new AuthError("Not available.", 403);
  return issueEmailCode(actor.id, "setup");
}
export async function issueEmailCode(userId: string, purpose: CodePurpose) {
  const id = setupId(userId);
  const now = Date.now();
  const nonce = randomUUID();
  const code = String(randomInt(0, 1000000)).padStart(6, "0");
  const { email, name, value } = await db.transaction(async (tx) => {
    const [student] = await tx
      .select({
        email: user.email,
        name: user.name,
        hash: account.password,
        banned: user.banned,
      })
      .from(user)
      .innerJoin(account, eq(account.userId, user.id))
      .where(
        and(
          eq(user.id, userId),
          eq(user.role, "student"),
          eq(account.providerId, "credential"),
        ),
      );
    if (!student?.hash || student.banned)
      throw new AuthError("Not available.", 403);
    if (
      purpose !== "recovery" &&
      (await tx.query.studentPasswordSetup.findFirst({
        where: eq(schema.studentPasswordSetup.userId, userId),
      }))
    )
      throw new AuthError("Setup complete.", 403);
    const [stats] = await tx
      .select({
        total: sql<number>`count(*)`,
        own: sql<number>`count(case when ${log.userId}=${userId} then 1 end)`,
        last: sql<number>`max(case when ${log.userId}=${userId} then ${log.createdAt} end)`,
      })
      .from(log)
      .where(
        and(eq(log.action, "setup_email"), gt(log.createdAt, now - 3600000)),
      );
    if (stats.total >= 1000 || stats.own >= 5)
      throw new AuthError(
        "Too many email requests. Try again in an hour.",
        429,
      );
    if (stats.last && now - stats.last < 60000)
      throw new AuthError("Wait a minute before requesting another code.", 429);
    const value = [
      nonce,
      digest(purpose, userId, student.email, student.hash, code, nonce),
      0,
    ].join(":");
    const fields = {
      value,
      expiresAt: new Date(now + 600000),
      updatedAt: new Date(now),
    };
    await tx
      .insert(v)
      .values({ id, identifier: id, createdAt: new Date(now), ...fields })
      .onConflictDoUpdate({ target: v.id, set: fields });
    await tx.insert(log).values({
      id: nonce,
      userId: userId,
      entity: "student",
      action: "setup_email",
      createdAt: now,
    });
    return { email: student.email, name: student.name, value };
  });
  try {
    await sendSetupCode(email, code, purpose, name);
  } catch (e) {
    await db.delete(v).where(and(eq(v.id, id), eq(v.value, value)));
    throw e;
  }
  return { sent: true };
}
export async function verifyCode(
  userId: string,
  hash: string,
  raw: unknown,
  purpose: CodePurpose = "setup",
) {
  if (typeof raw !== "string" || !/^\d{6}$/.test(raw))
    throw new AuthError("Enter the six-digit code from your email.", 422);
  const id = setupId(userId);
  // Commit failed checks too. The password write rechecks and consumes the exact proof in its own transaction.
  const verified = await db.transaction(async (tx) => {
    const [row] = await tx
      .select({ email: user.email, value: v.value })
      .from(v)
      .innerJoin(user, eq(user.id, userId))
      .where(and(eq(v.id, id), gt(v.expiresAt, new Date())));
    if (!row) return null;
    const [nonce, mac, count] = row.value.split(":");
    if (
      timingSafeEqual(
        Buffer.from(mac, "hex"),
        Buffer.from(
          digest(purpose, userId, row.email, hash, raw, nonce),
          "hex",
        ),
      )
    )
      return row;
    if (Number(count) >= 4) await tx.delete(v).where(eq(v.id, id));
    else
      await tx
        .update(v)
        .set({ value: `${nonce}:${mac}:${Number(count) + 1}` })
        .where(eq(v.id, id));
    return null;
  });
  if (!verified)
    throw new AuthError(
      "Invalid or expired code. Check your email or request a new code.",
      403,
    );
  return verified;
}
