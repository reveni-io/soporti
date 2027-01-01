ALTER TABLE "pr_review_findings" ALTER COLUMN "proposed_severity" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "pr_review_findings" ALTER COLUMN "lens" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "pr_reviews" ALTER COLUMN "kind" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "pr_reviews" ADD COLUMN "recovered" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "pr_reviews" ADD COLUMN "text_findings" integer;