import { db } from "@/db";
import { sql } from "drizzle-orm";
import { AuthError } from "@/lib/session";
import {
  signalTimeout,
  type ExamAlert,
  type ExamEvent,
} from "@/lib/exam-activity";
import { visibleExam } from "./exams";

type Actor = { id: string; role?: string | null };
const signals = ["here", "away", "left", "offline", "interrupted", "open"];
// One indexed row per paper. The start and submission already live on the attempt.
// A refresh updates a timestamp, not an event. Transitions append atomically.
export async function recordSignal(
  user: Actor,
  id: string,
  kind: unknown,
  offlineMs = 0,
) {
  await signalWrite(user, id, kind, offlineMs);
}
export function signalWrite(
  user: Actor,
  id: string,
  kind: unknown,
  offlineMs = 0,
) {
  if (user.role !== "student") throw new AuthError("Forbidden", 403);
  if (
    typeof kind !== "string" ||
    !signals.includes(kind) ||
    !id ||
    id.length > 128
  )
    throw new AuthError("Invalid exam event", 422);
  const now = Date.now(),
    state = kind === "open" ? "here" : kind;
  const since =
    state === "here" && Number.isSafeInteger(offlineMs) && offlineMs > 0
      ? now - Math.min(offlineMs, 86400000)
      : now;
  const key = "paper:" + id;
  // The WHERE check and the write are a single statement, including the submission race.
  const next = sql`excluded.created_at`;
  const gap = sql`activity_log.created_at+${signalTimeout}`;
  const hist = sql`activity_log.detail`;
  const last = sql`activity_log.action`;
  return db.run(sql`INSERT INTO activity_log (id,user_id,entity,entity_id,action,created_at,detail)
 SELECT ${key},a.user_id,'paper_activity',a.id,${state},${now},
 CASE WHEN ${state}='here' THEN '[]' ELSE json_array(json_object('kind',${state},'at',${now})) END
 FROM exam_attempts a JOIN exams ON exams.id=a.exam_id
 WHERE a.id=${id} AND a.user_id=${user.id} AND a.status='in_progress' AND a.deadline_at>${now}
 AND coalesce(json_extract(a.question_set,'$[0].adminPreview'),0)=0 AND ${visibleExam(user)}
 ON CONFLICT(id) DO UPDATE SET created_at=${next},action=excluded.action,
 detail=CASE
 WHEN excluded.action!='here' AND excluded.action!=${last} THEN json_insert(${hist},'$[#]',json_object('kind',excluded.action,'at',${next}))
 WHEN excluded.action!='here' THEN ${hist}
 WHEN ${last} IN ('away','left','interrupted') THEN json_insert(${hist},'$[#]',json_object('kind','rejoined','at',${next}))
 WHEN ${last}='offline' THEN json_insert(${hist},'$[#]',json_object('kind','restored','at',${next}))
 WHEN ${since}<${next} THEN json_insert(${hist},'$[#]',json_object('kind','offline','at',max(activity_log.created_at,${since})),'$[#]',json_object('kind','restored','at',${next}))
 WHEN ${gap}<=${next} THEN json_insert(${hist},'$[#]',json_object('kind','missing','at',${gap}),'$[#]',json_object('kind','restored','at',${next}))
 WHEN ${kind}='open' AND activity_log.created_at+2000<${next} THEN json_insert(${hist},'$[#]',json_object('kind','reopened','at',${next}))
 ELSE ${hist} END
 WHERE activity_log.entity='paper_activity' AND activity_log.user_id=excluded.user_id AND activity_log.created_at<=${next}
 AND (${last}!=excluded.action OR activity_log.created_at+2000<${next} OR ${since}<${next})`);
}
export function currentAlert(
  state: string | null,
  last: number | null,
  now: number,
): ExamAlert | null {
  if (
    state === "away" ||
    state === "left" ||
    state === "interrupted" ||
    state === "offline"
  )
    return state;
  return last != null && last + signalTimeout <= now ? "missing" : null;
}
export async function activityFor(
  user: { role?: string | null },
  id: string,
): Promise<ExamEvent[]> {
  if (user.role !== "admin") throw new AuthError("Forbidden", 403);
  const row = await db.get<{
    start: number;
    end: number | null;
    status: string;
    last: number | null;
    state: string | null;
    history: string | null;
  }>(
    sql`SELECT a.started_at AS start,a.submitted_at AS end,a.status,l.created_at AS last,l.action AS state,l.detail AS history FROM exam_attempts a JOIN user u ON u.id=a.user_id AND u.role='student' LEFT JOIN activity_log l ON l.id='paper:'||a.id AND l.user_id=a.user_id AND l.entity='paper_activity' WHERE a.id=${id} AND coalesce(json_extract(a.question_set,'$[0].adminPreview'),0)=0`,
  );
  if (!row) throw new AuthError("Attempt not found", 404);
  const events: ExamEvent[] = [
    { kind: "started", at: row.start },
    ...JSON.parse(row.history ?? "[]"),
  ];
  if (
    row.last &&
    currentAlert(row.state, row.last, row.end ?? Date.now()) === "missing"
  )
    events.push({ kind: "missing", at: row.last + signalTimeout });
  if (row.end)
    events.push({
      kind: row.status === "auto_submitted" ? "auto_submitted" : "submitted",
      at: row.end,
    });
  return events;
}
