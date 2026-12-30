ALTER TABLE "flows" ADD COLUMN "watched_since" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
UPDATE "flows" SET "watched_since" = "updated_at";
