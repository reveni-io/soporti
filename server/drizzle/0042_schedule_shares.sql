CREATE TABLE "schedule_shares" (
	"id" serial PRIMARY KEY NOT NULL,
	"schedule_id" integer NOT NULL,
	"user_id" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "schedule_shares" ADD CONSTRAINT "schedule_shares_schedule_id_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."schedules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_shares" ADD CONSTRAINT "schedule_shares_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "schedule_shares_schedule_user_idx" ON "schedule_shares" USING btree ("schedule_id","user_id");--> statement-breakpoint
CREATE INDEX "schedule_shares_user_idx" ON "schedule_shares" USING btree ("user_id");