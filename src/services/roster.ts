import { db } from "@/db";
import { sql } from "drizzle-orm";
import { checkStaff, type Staff } from "./curriculum";
export type Enrollment = {
  userId: string;
  courseId: string;
  completed: number;
  total: number;
  best: number | null;
  attempts: number;
};
export async function roster(user: Staff) {
  checkStaff(user);
  return db.all<Enrollment>(sql`WITH volume AS (select m.course_id, count(*) as total from lessons l join modules m on m.id=l.module_id group by m.course_id),
 done AS (select p.user_id,m.course_id,count(*) as completed from lesson_progress p join lessons l on l.id=p.lesson_id join modules m on m.id=l.module_id where p.status='completed' group by p.user_id,m.course_id),
 grades AS (select a.user_id,e.course_id,max(a.scaled_score) as best,count(*) as attempts from exam_attempts a join exams e on e.id=a.exam_id where a.status!='in_progress' and coalesce(json_extract(a.question_set,'$[0].adminPreview'),0)=0 group by a.user_id,e.course_id)
 select g.user_id as userId,g.course_id as courseId,coalesce(d.completed,0) as completed,coalesce(v.total,0) as total,h.best,coalesce(h.attempts,0) as attempts from access_grants g left join volume v on v.course_id=g.course_id left join done d on d.user_id=g.user_id and d.course_id=g.course_id left join grades h on h.user_id=g.user_id and h.course_id=g.course_id where g.expires_at is null or g.expires_at>${Date.now()}`);
}