CREATE TABLE `notifications` (
	`owner` text NOT NULL,
	`event_key` text NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`book_id` text,
	`kind` text NOT NULL,
	`created_at` text NOT NULL,
	`read_at` text,
	PRIMARY KEY(`owner`, `event_key`)
);
--> statement-breakpoint
CREATE INDEX `notifications_owner_created` ON `notifications` (`owner`,`created_at`);