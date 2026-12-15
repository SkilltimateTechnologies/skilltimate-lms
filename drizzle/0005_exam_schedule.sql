ALTER TABLE exams ADD COLUMN starts_at integer;
--> statement-breakpoint
ALTER TABLE exams ADD COLUMN ends_at integer;
--> statement-breakpoint
CREATE INDEX ix_attempts_exam_user ON exam_attempts(exam_id, user_id, started_at);
--> statement-breakpoint
CREATE INDEX ix_attempts_due ON exam_attempts(status, deadline_at);
--> statement-breakpoint
CREATE TABLE student_presence (
 session_id text PRIMARY KEY NOT NULL REFERENCES session(id) ON DELETE CASCADE,
 seen_at integer NOT NULL,
 in_client integer NOT NULL
);
