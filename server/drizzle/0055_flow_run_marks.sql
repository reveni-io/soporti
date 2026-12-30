ALTER TABLE "flow_asks" ADD COLUMN "notified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "flow_runs" ADD COLUMN "continued_at" timestamp with time zone;--> statement-breakpoint
UPDATE "flow_asks" SET "notified_at" = "created_at" WHERE "answered_at" IS NULL AND "kind" <> 'wait';