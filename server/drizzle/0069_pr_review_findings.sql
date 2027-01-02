CREATE TABLE "pr_review_findings" (
	"id" serial PRIMARY KEY NOT NULL,
	"review_id" integer NOT NULL,
	"proposed_severity" text NOT NULL,
	"final_severity" text,
	"category" text NOT NULL,
	"lens" text NOT NULL,
	"path" text NOT NULL,
	"start_line" integer,
	"line" integer,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"suggestion" text,
	"fix_prompt" text NOT NULL,
	"evidence" text,
	"placement" text NOT NULL,
	"drop_reason" text,
	"checks" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pr_review_findings" ADD CONSTRAINT "pr_review_findings_review_id_pr_reviews_id_fk" FOREIGN KEY ("review_id") REFERENCES "public"."pr_reviews"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pr_review_findings_review_idx" ON "pr_review_findings" USING btree ("review_id");