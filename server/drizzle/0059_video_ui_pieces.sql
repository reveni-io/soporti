CREATE TABLE "video_ui_piece_assets" (
	"id" serial PRIMARY KEY NOT NULL,
	"piece_id" integer NOT NULL,
	"name" text NOT NULL,
	"mime_type" text NOT NULL,
	"data" "bytea" NOT NULL,
	"sha256" text NOT NULL,
	"source" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "video_ui_pieces" (
	"id" serial PRIMARY KEY NOT NULL,
	"repo" text NOT NULL,
	"folder" text NOT NULL,
	"file" text NOT NULL,
	"draws" text NOT NULL,
	"content" text NOT NULL,
	"sources" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "video_assets" ADD COLUMN "source" jsonb;--> statement-breakpoint
ALTER TABLE "video_ui_piece_assets" ADD CONSTRAINT "video_ui_piece_assets_piece_id_video_ui_pieces_id_fk" FOREIGN KEY ("piece_id") REFERENCES "public"."video_ui_pieces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "video_ui_piece_assets_piece_name_idx" ON "video_ui_piece_assets" USING btree ("piece_id","name");--> statement-breakpoint
CREATE UNIQUE INDEX "video_ui_pieces_repo_folder_file_idx" ON "video_ui_pieces" USING btree ("repo","folder","file");