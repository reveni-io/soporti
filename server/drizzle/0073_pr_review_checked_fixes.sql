ALTER TABLE "pr_review_findings" ADD COLUMN "fixed_checked_sha" text;--> statement-breakpoint
ALTER TABLE "pr_review_findings" ADD COLUMN "fixed_checked_at" timestamp with time zone;