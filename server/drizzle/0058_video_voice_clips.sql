CREATE TABLE "video_voice_clips" (
	"id" serial PRIMARY KEY NOT NULL,
	"video_id" uuid NOT NULL,
	"key" text NOT NULL,
	"text" text NOT NULL,
	"provider" text NOT NULL,
	"voice" text NOT NULL,
	"pcm" "bytea" NOT NULL,
	"duration_ms" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "video_voice_clips" ADD CONSTRAINT "video_voice_clips_video_id_videos_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."videos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "video_voice_clips_video_key_idx" ON "video_voice_clips" USING btree ("video_id","key");