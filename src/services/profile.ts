import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { AuthError } from "@/lib/session";
const { user, accountPhones, accountDirectory: directory } = schema;
type Owner = { id: string };
export async function readProfile(owner: Owner) {
  const [row] = await db
    .select({
      name: directory.name,
      username: directory.username,
      email: directory.email,
      phone: accountPhones.phone,
    })
    .from(directory)
    .leftJoin(accountPhones, eq(directory.userId, accountPhones.userId))
    .where(eq(directory.userId, owner.id));
  if (!row) throw new AuthError("Account not found.", 404);
  return { ...row, phone: row.phone ?? "" };
}
export async function saveProfile(owner: Owner, input: unknown) {
  if (
    !input ||
    typeof input !== "object" ||
    !("name" in input) ||
    typeof input.name !== "string" ||
    !("phone" in input) ||
    typeof input.phone !== "string"
  )
    throw new AuthError("Check your profile details.", 422);
  const name = input.name.trim(),
    phone = input.phone.trim();
  if (!name || name.length > 120 || /[\u0000-\u001f\u007f]/.test(name))
    throw new AuthError("Enter your name (up to 120 characters).", 422);
  if (
    phone &&
    (phone.length > 32 ||
      !/^\+?[0-9() .-]+$/.test(phone) ||
      !/^\d{7,15}$/.test(phone.replace(/\D/g, "")))
  )
    throw new AuthError(
      "Enter a phone number with 7 to 15 digits, or leave it blank.",
      422,
    );
  // Only the authenticated session determines which account is updated.
  await db.transaction(async (tx) => {
    await tx
      .update(user)
      .set({ name, updatedAt: new Date() })
      .where(eq(user.id, owner.id));
    if (phone)
      await tx
        .insert(accountPhones)
        .values({ userId: owner.id, phone })
        .onConflictDoUpdate({ target: accountPhones.userId, set: { phone } });
    else
      await tx.delete(accountPhones).where(eq(accountPhones.userId, owner.id));
  });
  return { ok: true };
}