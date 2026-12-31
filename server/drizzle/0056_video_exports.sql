ALTER TABLE "video_versions" ADD COLUMN "export_status" text;--> statement-breakpoint
ALTER TABLE "video_versions" ADD COLUMN "export_progress" integer;--> statement-breakpoint
ALTER TABLE "video_versions" ADD COLUMN "export_eta_seconds" integer;--> statement-breakpoint
ALTER TABLE "video_versions" ADD COLUMN "export_error" text;--> statement-breakpoint
ALTER TABLE "video_versions" ADD COLUMN "export_cancel_requested" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "video_versions" ADD COLUMN "export_queued_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "video_versions" ADD COLUMN "exported_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "video_versions_export_queued_idx" ON "video_versions" USING btree ("export_status","export_queued_at");--> statement-breakpoint
UPDATE "video_versions"
SET "exported_at" = "finished_at"
WHERE "mp4" IS NOT NULL;--> statement-breakpoint
UPDATE "video_versions"
SET
  "export_status" = CASE
    WHEN "status" IN ('queued', 'running') AND NOT "cancel_requested" THEN 'queued'
    WHEN "status" = 'failed' THEN 'failed'
    ELSE 'cancelled'
  END,
  "export_error" = CASE WHEN "status" = 'failed' THEN "error" END,
  "export_queued_at" = "queued_at",
  "status" = 'ready',
  "error" = NULL,
  "phase" = NULL,
  "progress" = NULL,
  "step" = NULL,
  "eta_seconds" = NULL,
  "cancel_requested" = false,
  "finished_at" = COALESCE("finished_at", now())
WHERE "preview_ready" = true AND "status" <> 'ready';
