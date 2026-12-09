CREATE TABLE "schedule_occurrence_sync_entries" (
	"tutor_id" text NOT NULL,
	"collection" text NOT NULL,
	"id" text NOT NULL,
	"schedule_id" text NOT NULL,
	"occurrence_key" text NOT NULL,
	"wire" jsonb NOT NULL,
	CONSTRAINT "schedule_occurrence_sync_entries_tutor_id_collection_id_pk" PRIMARY KEY("tutor_id","collection","id"),
	CONSTRAINT "schedule_occurrence_sync_collection" CHECK ("schedule_occurrence_sync_entries"."collection" in ('class_replacements', 'class_attendance'))
);
--> statement-breakpoint
ALTER TABLE "schedule_occurrence_sync_entries" ADD CONSTRAINT "schedule_occurrence_sync_entries_tutor_id_users_id_fk" FOREIGN KEY ("tutor_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_occurrence_sync_entries" ADD CONSTRAINT "schedule_occurrence_sync_schedule_tenant_fk" FOREIGN KEY ("tutor_id","schedule_id") REFERENCES "public"."weekly_schedule_sync_entries"("tutor_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "schedule_occurrence_sync_unique_origin" ON "schedule_occurrence_sync_entries" USING btree ("tutor_id","collection","occurrence_key");