ALTER TABLE "video_messages" ADD COLUMN "instants" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "video_versions" ADD COLUMN "storyboard" jsonb;