CREATE TABLE "flow_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"flow_id" integer NOT NULL,
	"item_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "flows" ADD COLUMN "trigger_checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "flow_items" ADD CONSTRAINT "flow_items_flow_id_flows_id_fk" FOREIGN KEY ("flow_id") REFERENCES "public"."flows"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "flow_items_flow_key_idx" ON "flow_items" USING btree ("flow_id","item_key");