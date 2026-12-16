import { verifyPassword } from "better-auth/crypto";
import { isTestStudent } from "@/lib/test-student";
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
const {
  personalEmails: personal,
  pendingPersonalEmails: draft,
  verification: v,
  activityLog: log,
  user,
  account,
} = schema;
export const setupId = (id: string) => `student-email:${id}`;
export type CodePurpose = "personal" | "recovery";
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
export async function issueEmailCode(
  userId: string,
  purpose: CodePurpose,
  target?: string,
) {
  const id = setupId(userId);
  const now = Date.now();
  const nonce = randomUUID();
  const code = String(randomInt(0, 1000000)).padStart(6, "0");
  const { email, name, value } = await db.transaction(async (tx) => {
    const [student] = await tx
      .select({
        email: personal.email,
        name: user.name,
        hash: account.password,
        banned: user.banned,
      })
      .from(user)
      .innerJoin(account, eq(account.userId, user.id))
      .leftJoin(personal, eq(personal.userId, user.id))
      .where(
        and(
          eq(user.id, userId),
          eq(user.role, "student"),
          eq(account.providerId, "credential"),
        ),
      );
    if (!student?.hash || student.banned)
      throw new AuthError("Not available.", 403);
    const to = purpose === "personal" ? target : student.email;
    if (
      !to ||
      !(await tx.query.studentPasswordSetup.findFirst({
        where: eq(schema.studentPasswordSetup.userId, userId),
      }))
    )
      throw new AuthError("Not available.", 403);
    if (
      purpose === "personal" &&
      (await tx.query.user.findFirst({
        where: eq(user.email, to),
        columns: { id: true },
      }))
    )
      throw new AuthError(
        "Use a personal address, not an LMS sign-in address.",
        422,
      );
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
      digest(purpose, userId, to, student.hash, code, nonce),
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
    return { email: to, name: student.name, value };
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
  purpose: CodePurpose,
  target?: string,
) {
  if (typeof raw !== "string" || !/^\d{6}$/.test(raw))
    throw new AuthError("Enter the six-digit code from your email.", 422);
  const id = setupId(userId);
  // Commit failed checks too. The password write rechecks and consumes the exact proof in its own transaction.
  const verified = await db.transaction(async (tx) => {
    const [row] = await tx
      .select({ email: personal.email, value: v.value })
      .from(v)
      .leftJoin(personal, eq(personal.userId, userId))
      .where(and(eq(v.id, id), gt(v.expiresAt, new Date())));
    const to = purpose === "personal" ? target : row?.email;
    if (!row || !to) return null;
    const [nonce, mac, count] = row.value.split(":");
    if (
      timingSafeEqual(
        Buffer.from(mac, "hex"),
        Buffer.from(digest(purpose, userId, to, hash, raw, nonce), "hex"),
      )
    )
      return { email: to, value: row.value };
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
export async function verifiedPersonalEmail(id: string) {
  return (
    (
      await db.query.personalEmails.findFirst({
        where: eq(personal.userId, id),
        columns: { email: true },
      })
    )?.email ?? null
  );
}
export async function pendingPersonalEmail(id: string) {
  const row = await db.query.pendingPersonalEmails.findFirst({
    where: eq(draft.userId, id),
    columns: { email: true },
  });
  return row?.email ?? null;
}

export async function personalEmail(
  actor: Principal,
  input: {
    action?: unknown;
    email?: unknown;
    password?: unknown;
    code?: unknown;
  },
) {
  if (
    actor.role !== "student" ||
    isTestStudent(actor) ||
    (await needsSetup(actor))
  )
    throw new AuthError("Not available.", 403);
  const email =
    typeof input?.email === "string" ? input.email.trim().toLowerCase() : "";
  if (!/^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/.test(email) || email.length > 254)
    throw new AuthError("Enter a valid personal email address.", 422);
  if (input.action === "save" || input.action === "request") {
    // Commit the draft before any rate limit, code generation or external send.
    await db.transaction(async (tx) => {
      const [owner] = await tx.select({ id: user.id }).from(user)
        .where(and(eq(user.id, actor.id), eq(user.role, "student"), sql`coalesce(${user.banned},0)=0`));
      if (!owner) throw new AuthError("Not available.", 403);
      if (await tx.query.user.findFirst({ where: eq(user.email, email), columns: { id: true } }))
        throw new AuthError("Use a personal email, not a username.", 422);
      const fields = { email, updatedAt: Date.now() };
      await tx.insert(draft).values({ userId: actor.id, ...fields })
        .onConflictDoUpdate({ target: draft.userId, set: fields });
    });
    if (input.action === "save") return { saved: true };
    return issueEmailCode(actor.id, "personal", email);
  }
  if (input.action !== "verify") throw new AuthError("Invalid action.", 422);
  const [credential] = await db
    .select({ hash: account.password })
    .from(account)
    .where(
      and(eq(account.userId, actor.id), eq(account.providerId, "credential")),
    );
  if (!credential?.hash) throw new AuthError("Sign in again.", 403);
  const hash = credential.hash;
  const proof = await verifyCode(actor.id, hash, input.code, "personal", email);
  // A mailbox proof cannot replace the current password for changing recovery details.
  if (
    typeof input.password !== "string" ||
    !input.password ||
    input.password.length > 128 ||
    !(await verifyPassword({ hash, password: input.password }))
  ) {
    await db
      .delete(v)
      .where(and(eq(v.id, setupId(actor.id)), eq(v.value, proof.value)));
    throw new AuthError(
      "Check your current password and request a new code.",
      403,
    );
  }
  await db.transaction(async (tx) => {
    const [valid] = await tx
      .select({ id: user.id })
      .from(user)
      .innerJoin(account, eq(account.userId, user.id))
      .where(
        and(
          eq(user.id, actor.id),
          eq(user.role, "student"),
          sql`coalesce(${user.banned},0)=0`,
          eq(account.providerId, "credential"),
          eq(account.password, hash),
        ),
      );
    if (!valid) throw new AuthError("Sign in again.", 403);
    const [used] = await tx
      .delete(v)
      .where(
        and(
          eq(v.id, setupId(actor.id)),
          eq(v.value, proof.value),
          gt(v.expiresAt, new Date()),
        ),
      )
      .returning({ id: v.id });
    if (!used) throw new AuthError("Request a new code.", 409);
    const [promoted] = await tx.delete(draft)
      .where(and(eq(draft.userId, actor.id), eq(draft.email, email)))
      .returning({ id: draft.userId });
    if (!promoted) throw new AuthError("Your saved address changed. Request a new code.", 409);
    const taken = await tx.query.personalEmails.findFirst({
      where: eq(personal.email, email),
    });
    if (
      (taken && taken.userId !== actor.id) ||
      (await tx.query.user.findFirst({
        where: eq(user.email, email),
        columns: { id: true },
      }))
    )
      throw new AuthError("Choose a different personal email address.", 409);
    const fields = { email, verifiedAt: Date.now() };
    await tx
      .insert(personal)
      .values({ userId: actor.id, ...fields })
      .onConflictDoUpdate({ target: personal.userId, set: fields });
    await tx
      .insert(log)
      .values({
        id: randomUUID(),
        userId: actor.id,
        action: "personal_email_verified",
        entity: "student",
        createdAt: Date.now(),
      });
  });
  return { verified: true };
}
