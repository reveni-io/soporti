CREATE TABLE "flow_asks" (
	"id" serial PRIMARY KEY NOT NULL,
	"run_id" integer NOT NULL,
	"user_id" integer NOT NULL,
	"interrupt_id" text NOT NULL,
	"block_id" text NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"text" text NOT NULL,
	"is_editable" boolean DEFAULT false NOT NULL,
	"answer" jsonb,
	"expires_at" timestamp with time zone,
	"answered_at" timestamp with time zone,
	"resumed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "flow_asks" ADD CONSTRAINT "flow_asks_run_id_flow_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."flow_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flow_asks" ADD CONSTRAINT "flow_asks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "flow_asks_run_interrupt_idx" ON "flow_asks" USING btree ("run_id","interrupt_id");--> statement-breakpoint
CREATE INDEX "flow_asks_user_idx" ON "flow_asks" USING btree ("user_id","answered_at");