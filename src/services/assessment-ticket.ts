import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, lte } from "drizzle-orm";
import { db, schema } from "@/db";
const v = schema.verification;
const purpose = "windows-assessment-v2";
const idFor = (ticket: string) =>
  purpose + ":" + createHash("sha256").update(ticket).digest("hex");
export async function issueTicket() {
  const ticket = randomBytes(32).toString("base64url");
  const now = new Date();
  await db.batch([
    db.delete(v).where(and(eq(v.identifier, purpose), lte(v.expiresAt, now))),
    db
      .insert(v)
      .values({
        id: idFor(ticket),
        identifier: purpose,
        value: "launch",
        expiresAt: new Date(now.getTime() + 120000),
        createdAt: now,
        updatedAt: now,
      }),
  ]);
  return ticket;
}
export async function consumeTicket(ticket: unknown) {
  if (typeof ticket !== "string" || !/^[\w-]{43}$/.test(ticket)) return false;
  const consumed = await db
    .delete(v)
    .where(
      and(
        eq(v.id, idFor(ticket)),
        eq(v.identifier, purpose),
        gt(v.expiresAt, new Date()),
      ),
    )
    .returning({ id: v.id });
  return consumed.length === 1;
}
