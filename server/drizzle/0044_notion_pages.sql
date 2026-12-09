CREATE TABLE "notion_pages" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"url" text NOT NULL,
	"content" text NOT NULL,
	"last_edited_at" timestamp with time zone NOT NULL,
	"unread_blocks" integer DEFAULT 0 NOT NULL,
	"search" "tsvector" NOT NULL,
	"seen_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "notion_pages_search_idx" ON "notion_pages" USING gin ("search");