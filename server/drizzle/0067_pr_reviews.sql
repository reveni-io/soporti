CREATE TABLE "pr_reviews" (
	"id" serial PRIMARY KEY NOT NULL,
	"pull_request_id" integer NOT NULL,
	"status" text NOT NULL,
	"reason" text,
	"kind" text NOT NULL,
	"requested_by" text,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"attempt" integer DEFAULT 0 NOT NULL,
	"restarts" integer DEFAULT 0 NOT NULL,
	"step" text,
	"steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"passes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"checks_done" integer DEFAULT 0 NOT NULL,
	"checks_total" integer DEFAULT 0 NOT NULL,
	"head_sha" text,
	"is_pr_head" boolean,
	"model" text,
	"input_tokens" integer DEFAULT 0 NOT NULL,
	"output_tokens" integer DEFAULT 0 NOT NULL,
	"cached_input_tokens" integer DEFAULT 0 NOT NULL,
	"cache_write_tokens" integer DEFAULT 0 NOT NULL,
	"summary" text,
	"risk" text,
	"effort" integer,
	"ci_state" text,
	"standards" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"stories" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"approved" boolean,
	"review_url" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reviewed_pull_requests" (
	"id" serial PRIMARY KEY NOT NULL,
	"repo_full_name" text NOT NULL,
	"pr_number" integer NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"branch" text,
	"changed_files" integer,
	"additions" integer,
	"deletions" integer,
	"head_sha" text,
	"commits_since_review" integer DEFAULT 0,
	"has_commits_since_review" boolean DEFAULT false NOT NULL,
	"state" text DEFAULT 'open' NOT NULL,
	"opened_at" timestamp with time zone,
	"merged_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "review_jobs" ADD COLUMN "review_id" integer;--> statement-breakpoint
ALTER TABLE "pr_reviews" ADD CONSTRAINT "pr_reviews_pull_request_id_reviewed_pull_requests_id_fk" FOREIGN KEY ("pull_request_id") REFERENCES "public"."reviewed_pull_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pr_reviews_pull_request_idx" ON "pr_reviews" USING btree ("pull_request_id");--> statement-breakpoint
CREATE INDEX "pr_reviews_status_idx" ON "pr_reviews" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "reviewed_pull_requests_repo_number_idx" ON "reviewed_pull_requests" USING btree ("repo_full_name","pr_number");--> statement-breakpoint
ALTER TABLE "review_jobs" ADD CONSTRAINT "review_jobs_review_id_pr_reviews_id_fk" FOREIGN KEY ("review_id") REFERENCES "public"."pr_reviews"("id") ON DELETE set null ON UPDATE no action;