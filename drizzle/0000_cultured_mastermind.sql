CREATE TABLE `amazon_cache` (
	`owner` text NOT NULL,
	`cache_key` text NOT NULL,
	`payload` text NOT NULL,
	`expires_at` integer NOT NULL,
	PRIMARY KEY(`owner`, `cache_key`)
);
--> statement-breakpoint
CREATE TABLE `amazon_credentials` (
	`owner` text PRIMARY KEY NOT NULL,
	`ciphertext` text NOT NULL,
	`iv` text NOT NULL,
	`enabled` integer DEFAULT 0 NOT NULL,
	`request_limit` integer DEFAULT 100 NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `amazon_usage` (
	`meter_key` text PRIMARY KEY NOT NULL,
	`used` integer DEFAULT 0 NOT NULL
);
