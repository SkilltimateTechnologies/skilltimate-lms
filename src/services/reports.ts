import { testStudentId } from "@/lib/test-student";
import { db } from "@/db";
import { sql } from "drizzle-orm";
import { checkStaff, type Staff } from "./curriculum";

type Filters = { course: string; student: string; batch: string; lms?: string };
type Person = {
  userId: string;
  name: string;
  email: string;
  course: string;
  code: string;
};
type Progress = Person & {
  completed: number;
  total: number;
  started: number;
  attempts: number;
  best: number | null;
};
type Result = Person & {
  attemptId: string;
  exam: string;
  submitted: number;
  score: number;
  passed: number;
};
type Practice = Person & {
  exam: string;
  attempts: number;
  best: number;
  latest: number;
  last: number;
  pass: number;
};
export type ReportView = "exams" | "courses" | "practice";
export type ReportRow = Result | Practice | Progress;
// Keep unfinished attempts, response bodies and question keys out of exports.
export async function studentReport(
  staff: Staff,
  view: ReportView,
  filters: Filters,
): Promise<ReportRow[]> {
  checkStaff(staff);
  const { course, student, batch, lms } = filters;
  const where = sql`u.role='student' and u.id<>${testStudentId()}
 ${course ? sql`and c.id=${course}` : sql``}
 ${student ? sql`and u.id=${student}` : sql``}
 ${batch ? sql`and exists (select 1 from batch_members bm where bm.user_id=u.id and bm.batch_id=${batch})` : sql``}
 ${lms === "off" ? sql`and coalesce(u.banned,0)=1` : lms === "on" ? sql`and coalesce(u.banned,0)=0` : sql``}`;
  const scored = sql`coalesce(json_extract(a.question_set,'$[0].adminPreview'),0)=0 and a.status in ('submitted','auto_submitted') and a.scaled_score is not null`;
  if (view === "exams")
    return db.all<Result>(sql`select a.id as attemptId,u.id as userId,u.name,u.email,c.title as course,c.cert_code as code,e.title as exam,a.submitted_at as submitted,a.scaled_score as score,a.passed
 from exam_attempts a join exams e on e.id=a.exam_id join courses c on c.id=e.course_id join user u on u.id=a.user_id
 where ${where} and e.mode<>'practice' and ${scored}
 order by a.submitted_at desc,u.name`);
  // One row per student and practice test: retakes are unlimited, so list the summary, not every attempt.
  if (view === "practice")
    return db.all<Practice>(sql`with tries as (select a.user_id,a.exam_id,a.submitted_at,a.scaled_score,
   row_number() over (partition by a.user_id,a.exam_id order by a.submitted_at desc,a.id desc) n,
   count(*) over (partition by a.user_id,a.exam_id) attempts,
   max(a.scaled_score) over (partition by a.user_id,a.exam_id) best
   from exam_attempts a join exams e on e.id=a.exam_id where e.mode='practice' and ${scored})
 select u.id as userId,u.name,u.email,c.title as course,coalesce(c.cert_code,e.cert_code) as code,e.title as exam,t.attempts,t.best,t.scaled_score as latest,t.submitted_at as last,e.pass_scaled as pass
 from tries t join exams e on e.id=t.exam_id left join courses c on c.id=e.course_id join user u on u.id=t.user_id
 where t.n=1 and ${where}
 order by t.submitted_at desc,u.name`);
  // Include explicit enrollments and actual activity on open courses, not every user x course pair.
  return db.all<Progress>(sql`with volume as (select m.course_id,count(*) total from modules m join lessons l on l.module_id=m.id group by m.course_id),
 study as (select p.user_id,m.course_id,count(*) started,sum(case when p.status='completed' then 1 else 0 end) completed from lesson_progress p join lessons l on l.id=p.lesson_id join modules m on m.id=l.module_id group by p.user_id,m.course_id),
 grades as (select a.user_id,e.course_id,count(*) attempts,max(a.scaled_score) best from exam_attempts a join exams e on e.id=a.exam_id where a.status in ('submitted','auto_submitted') group by a.user_id,e.course_id),
 enrolled as (select user_id,course_id from access_grants where expires_at is null or expires_at>${Date.now()} union select user_id,course_id from study union select user_id,course_id from grades)
 select u.id userId,u.name,u.email,c.title as course,c.cert_code as code,coalesce(s.completed,0) completed,coalesce(s.started,0) started,coalesce(v.total,0) total,coalesce(g.attempts,0) attempts,g.best
 from enrolled x join user u on u.id=x.user_id join courses c on c.id=x.course_id left join volume v on v.course_id=c.id left join study s on s.course_id=c.id and s.user_id=u.id left join grades g on g.course_id=c.id and g.user_id=u.id
 where ${where} order by u.name,c.title`);
}