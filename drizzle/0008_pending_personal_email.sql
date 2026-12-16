CREATE TABLE `pending_personal_emails` (
  `user_id` text PRIMARY KEY NOT NULL REFERENCES `user`(`id`) ON DELETE CASCADE,
  `email` text NOT NULL COLLATE NOCASE,
  `updated_at` integer NOT NULL
);
