CREATE TABLE `library_books` (
	`owner` text NOT NULL,
	`book_id` text NOT NULL,
	`payload` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`owner`, `book_id`)
);
--> statement-breakpoint
CREATE TABLE `library_photos` (
	`owner` text NOT NULL,
	`book_id` text NOT NULL,
	`slot` text NOT NULL,
	`object_key` text NOT NULL,
	`removed` integer DEFAULT 0 NOT NULL,
	`width` integer NOT NULL,
	`height` integer NOT NULL,
	`saved_at` text NOT NULL,
	PRIMARY KEY(`owner`, `book_id`, `slot`)
);
