CREATE TABLE `course_projects` (
	`id` text PRIMARY KEY NOT NULL,
	`course_id` text NOT NULL,
	`title` text NOT NULL,
	`instructions` text NOT NULL,
	`file_name` text NOT NULL,
	`size` integer NOT NULL,
	`archive` blob NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`course_id`) REFERENCES `courses`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `projects_by_course` ON `course_projects` (`course_id`,`created_at`);