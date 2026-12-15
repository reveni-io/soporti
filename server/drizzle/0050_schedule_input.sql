CREATE TABLE "schedule_input_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"schedule_id" integer NOT NULL,
	"source" text NOT NULL,
	"item_key" text NOT NULL,
	"ref" text NOT NULL,
	"status" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "schedules" ADD COLUMN "input" jsonb;--> statement-breakpoint
ALTER TABLE "schedules" ADD COLUMN "input_checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "schedule_input_items" ADD CONSTRAINT "schedule_input_items_schedule_id_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."schedules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "schedule_input_items_schedule_key_idx" ON "schedule_input_items" USING btree ("schedule_id","item_key");