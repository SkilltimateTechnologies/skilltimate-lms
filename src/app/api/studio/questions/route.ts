import { route } from "../../_helpers";
import { upsertQuestion } from "@/services/studio";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";
import { AuthError } from "@/lib/session";
import { validateQuestion } from "./validate";

export const POST = route(
  async (user, body) => {
    const { id, poolId, type, stemMd, options, answer, explanationMd = "", status = "live" } = body ?? {};
    if (
      typeof poolId !== "string" ||
      !(await db.query.questionPools.findFirst({ where: eq(schema.questionPools.id, poolId) }))
    )
      throw new AuthError("Choose a question bank.", 422);
    if (
      typeof stemMd !== "string" ||
      !stemMd.trim() ||
      typeof explanationMd !== "string" ||
      !["draft", "review", "live", "retired"].includes(status)
    )
      throw new AuthError("Check the question text and status.", 422);
    if (id != null) {
      const existing =
        typeof id === "string" &&
        (await db.query.questions.findFirst({ where: eq(schema.questions.id, id) }));
      if (!existing || existing.poolId !== poolId || existing.type !== type)
        throw new AuthError("Question not found in this bank.", 404);
      if (existing.status === "retired")
        throw new AuthError(
          "Retired questions are kept for past reports. Create a new question instead.",
          422,
        );
      if (existing.status === "live" && status !== "live") {
        if (status !== "retired")
          throw new AuthError("Retire this live question and create a new draft instead.", 422);
        // Preserve the original key and option identifiers for existing attempts.
        return upsertQuestion(user, {
          id,
          poolId,
          type,
          status,
          stemMd: existing.stemMd,
          options: existing.options,
          answer: existing.answer,
          explanationMd: existing.explanationMd,
        });
      }
    }
    validateQuestion(type, options, answer);
    return upsertQuestion(user, {
      ...(id ? { id } : {}),
      poolId,
      type,
      stemMd: stemMd.trim(),
      options,
      answer,
      explanationMd,
      status,
    });
  },
  { roles: ["admin", "instructor"] },
);
