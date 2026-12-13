import { route } from "../../../_helpers";
import { importQuestionsCsv } from "@/services/studio";
import { AuthError } from "@/lib/session";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";
import { questionRows } from "./csv";

export const POST = route(
  async (user, body) => {
    if (
      typeof body?.poolId !== "string" ||
      !(await db.query.questionPools.findFirst({ where: eq(schema.questionPools.id, body.poolId) }))
    ) {
      throw new AuthError("Choose an existing question pool.", 422);
    }
    return importQuestionsCsv(user, body.poolId, questionRows(body.csv));
  },
  { roles: ["admin", "instructor"] },
);
