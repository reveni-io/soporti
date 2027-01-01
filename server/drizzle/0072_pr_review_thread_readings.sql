ALTER TABLE "pr_review_findings" ADD COLUMN "thread_resolved_by" text;--> statement-breakpoint
ALTER TABLE "pr_review_findings" ADD COLUMN "thread_resolved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reviewed_pull_requests" ADD COLUMN "threads_read_at" timestamp with time zone;