import { route } from "../../_helpers";
import { upsertPool } from "@/services/studio";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";
import { AuthError } from "@/lib/session";

export const POST = route(
  async (user, body) => {
    const { id, certCode, title, domainCode } = body ?? {};
    if (![certCode, title, domainCode].every((v) => typeof v === "string" && v.trim()))
      throw new AuthError("Choose a course and add a pool name and topic code.", 422);
    if (!(await db.query.courses.findFirst({ where: eq(schema.courses.certCode, certCode) })))
      throw new AuthError("Choose an existing course.", 422);
    if (id != null) {
      const pool =
        typeof id === "string" &&
        (await db.query.questionPools.findFirst({ where: eq(schema.questionPools.id, id) }));
      if (!pool || pool.certCode !== certCode)
        throw new AuthError("Choose an existing pool for this course.", 422);
    }
    return upsertPool(user, {
      ...(id ? { id } : {}),
      title: title.trim(),
      domainCode: domainCode.trim(),
      certCode,
    });
  },
  { roles: ["admin", "instructor"] },
);
