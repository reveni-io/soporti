ALTER TABLE "pr_review_findings" ADD COLUMN "pass_position" integer;--> statement-breakpoint
ALTER TABLE "pr_reviews" ADD COLUMN "not_reviewed" jsonb;