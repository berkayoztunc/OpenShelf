CREATE TABLE `xml_feed_links` (
	`feed_id` text NOT NULL,
	`external_key` text NOT NULL,
	`product_id` text NOT NULL,
	`last_run_id` text,
	`last_seen_at` integer,
	PRIMARY KEY(`feed_id`, `external_key`),
	FOREIGN KEY (`feed_id`) REFERENCES `xml_feeds`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `xml_feed_links_product_idx` ON `xml_feed_links` (`product_id`);--> statement-breakpoint
CREATE TABLE `xml_feeds` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`source_url` text,
	`upload_key` text,
	`upload_name` text,
	`upload_xml` text,
	`schema` text NOT NULL,
	`auto_sync` text DEFAULT 'off' NOT NULL,
	`last_run` text,
	`last_run_at` integer,
	`created_by` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL
);
