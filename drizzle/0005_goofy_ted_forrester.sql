CREATE TABLE `app_invitations` (
	`email` text PRIMARY KEY NOT NULL,
	`active` integer DEFAULT 1 NOT NULL,
	`invited_at` text NOT NULL,
	`updated_at` text NOT NULL
);
