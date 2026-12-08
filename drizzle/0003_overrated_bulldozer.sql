CREATE TABLE `ai_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`month` text NOT NULL,
	`day` text NOT NULL,
	`cost` integer NOT NULL,
	`input_tokens` integer DEFAULT 0 NOT NULL,
	`cached_tokens` integer DEFAULT 0 NOT NULL,
	`output_tokens` integer DEFAULT 0 NOT NULL,
	`feature` text NOT NULL,
	`completed` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `ai_requests_month` ON `ai_requests` (`month`);--> statement-breakpoint
CREATE INDEX `ai_requests_owner_day` ON `ai_requests` (`owner`,`day`);--> statement-breakpoint
CREATE INDEX `ai_requests_owner_month` ON `ai_requests` (`owner`,`month`);