CREATE TABLE "mcp_runs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"owner" text NOT NULL,
	"status" text NOT NULL,
	"answer" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"settled_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "schedules" ADD COLUMN "running_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "schedules" ADD COLUMN "requeued" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "mcp_runs_created_idx" ON "mcp_runs" USING btree ("created_at");