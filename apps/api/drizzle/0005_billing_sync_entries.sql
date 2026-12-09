CREATE TABLE "billing_sync_entries" (
	"tutor_id" text NOT NULL,
	"collection" text NOT NULL,
	"id" text NOT NULL,
	"student_id" text NOT NULL,
	"business_key" text NOT NULL,
	"snapshot" jsonb NOT NULL,
	CONSTRAINT "billing_sync_entries_tutor_id_collection_id_pk" PRIMARY KEY("tutor_id","collection","id"),
	CONSTRAINT "billing_sync_collection" CHECK ("billing_sync_entries"."collection" in ('local_billing_plans', 'local_billing_invoices', 'local_billing_pauses'))
);
--> statement-breakpoint
ALTER TABLE "billing_sync_entries" ADD CONSTRAINT "billing_sync_entries_tutor_id_users_id_fk" FOREIGN KEY ("tutor_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_sync_entries" ADD CONSTRAINT "billing_sync_student_tenant_fk" FOREIGN KEY ("tutor_id","student_id") REFERENCES "public"."students"("tutor_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "billing_sync_unique_business_key" ON "billing_sync_entries" USING btree ("tutor_id","collection","student_id","business_key");