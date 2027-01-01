CREATE TABLE "pr_review_finding_replies" (
	"id" serial PRIMARY KEY NOT NULL,
	"finding_id" integer NOT NULL,
	"github_comment_id" text NOT NULL,
	"author" text NOT NULL,
	"body" text NOT NULL,
	"url" text,
	"github_created_at" timestamp with time zone NOT NULL,
	"github_updated_at" timestamp with time zone NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pr_review_finding_replies" ADD CONSTRAINT "pr_review_finding_replies_finding_id_pr_review_findings_id_fk" FOREIGN KEY ("finding_id") REFERENCES "public"."pr_review_findings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "pr_review_finding_replies_comment_idx" ON "pr_review_finding_replies" USING btree ("github_comment_id");--> statement-breakpoint
CREATE INDEX "pr_review_finding_replies_finding_idx" ON "pr_review_finding_replies" USING btree ("finding_id");--> statement-breakpoint
CREATE INDEX "pr_review_findings_comment_idx" ON "pr_review_findings" USING btree ("github_comment_id");