ALTER TABLE `exams` ADD `audience` text DEFAULT 'course' NOT NULL;--> statement-breakpoint
ALTER TABLE `exams` ADD `batch_id` text REFERENCES batches(id);