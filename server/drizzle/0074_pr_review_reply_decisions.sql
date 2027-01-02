ALTER TABLE "pr_review_finding_replies" ADD COLUMN "author_association" text;--> statement-breakpoint
ALTER TABLE "pr_review_finding_replies" ADD COLUMN "decision" text;--> statement-breakpoint
ALTER TABLE "pr_review_finding_replies" ADD COLUMN "read_started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "pr_review_finding_replies" ADD COLUMN "read_attempts" integer DEFAULT 0 NOT NULL;