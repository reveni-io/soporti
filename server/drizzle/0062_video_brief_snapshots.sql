ALTER TABLE "video_versions" ADD COLUMN "brief" jsonb;--> statement-breakpoint
ALTER TABLE "videos" ADD COLUMN "storyboard_brief" jsonb;