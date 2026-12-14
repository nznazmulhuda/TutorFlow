CREATE TABLE "workspace_sync_entries" (
	"tutor_id" text NOT NULL,
	"collection" text NOT NULL,
	"id" text NOT NULL,
	"snapshot" jsonb NOT NULL,
	CONSTRAINT "workspace_sync_entries_tutor_id_collection_id_pk" PRIMARY KEY("tutor_id","collection","id"),
	CONSTRAINT "workspace_sync_collection" CHECK ("workspace_sync_entries"."collection" in ('batches', 'batch_members', 'teacher_details'))
);
--> statement-breakpoint
ALTER TABLE "workspace_sync_entries" ADD CONSTRAINT "workspace_sync_entries_tutor_id_users_id_fk" FOREIGN KEY ("tutor_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;