CREATE TABLE "weekly_schedule_sync_entries" (
	"tutor_id" text NOT NULL,
	"id" text NOT NULL,
	"student_id" text NOT NULL,
	"timezone" text NOT NULL,
	"rule" jsonb NOT NULL,
	CONSTRAINT "weekly_schedule_sync_entries_tutor_id_id_pk" PRIMARY KEY("tutor_id","id"),
	CONSTRAINT "weekly_schedule_sync_dhaka_only" CHECK ("weekly_schedule_sync_entries"."timezone" = 'Asia/Dhaka')
);
--> statement-breakpoint
ALTER TABLE "weekly_schedule_sync_entries" ADD CONSTRAINT "weekly_schedule_sync_entries_tutor_id_users_id_fk" FOREIGN KEY ("tutor_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "weekly_schedule_sync_entries" ADD CONSTRAINT "weekly_schedule_sync_student_tenant_fk" FOREIGN KEY ("tutor_id","student_id") REFERENCES "public"."students"("tutor_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "weekly_schedule_sync_by_student" ON "weekly_schedule_sync_entries" USING btree ("tutor_id","student_id");