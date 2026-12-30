ALTER TABLE "video_versions" ADD COLUMN "export_status" text;--> statement-breakpoint
ALTER TABLE "video_versions" ADD COLUMN "export_progress" integer;--> statement-breakpoint
ALTER TABLE "video_versions" ADD COLUMN "export_eta_seconds" integer;--> statement-breakpoint
ALTER TABLE "video_versions" ADD COLUMN "export_error" text;--> statement-breakpoint
ALTER TABLE "video_versions" ADD COLUMN "export_cancel_requested" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "video_versions" ADD COLUMN "export_queued_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "video_versions" ADD COLUMN "exported_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "video_versions_export_queued_idx" ON "video_versions" USING btree ("export_status","export_queued_at");