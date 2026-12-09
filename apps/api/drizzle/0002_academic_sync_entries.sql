CREATE TABLE "academic_sync_entries" (
	"tutor_id" text NOT NULL,
	"collection" text NOT NULL,
	"id" text NOT NULL,
	"student_id" text NOT NULL,
	"snapshot" jsonb NOT NULL,
	CONSTRAINT "academic_sync_entries_tutor_id_collection_id_pk" PRIMARY KEY("tutor_id","collection","id"),
	CONSTRAINT "academic_sync_entries_collection" CHECK ("academic_sync_entries"."collection" in ('local_homework', 'local_syllabus', 'local_exams'))
);
--> statement-breakpoint
ALTER TABLE "academic_sync_entries" ADD CONSTRAINT "academic_sync_entries_tutor_id_users_id_fk" FOREIGN KEY ("tutor_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "academic_sync_entries" ADD CONSTRAINT "academic_sync_entries_student_tenant_fk" FOREIGN KEY ("tutor_id","student_id") REFERENCES "public"."students"("tutor_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "academic_sync_entries_by_student" ON "academic_sync_entries" USING btree ("tutor_id","student_id","collection");