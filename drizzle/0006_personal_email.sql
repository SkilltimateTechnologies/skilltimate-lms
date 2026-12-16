CREATE TABLE `student_personal_emails` (
  `user_id` text PRIMARY KEY NOT NULL REFERENCES `user`(`id`) ON DELETE CASCADE,
  `email` text NOT NULL COLLATE NOCASE UNIQUE,
  `verified_at` integer NOT NULL
);
