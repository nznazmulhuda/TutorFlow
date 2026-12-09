CREATE TABLE "billing_expense_sync_entries" (
	"tutor_id" text NOT NULL,
	"id" text NOT NULL,
	"position" integer NOT NULL,
	"reversal_of" text,
	"snapshot" jsonb NOT NULL,
	CONSTRAINT "billing_expense_sync_entries_tutor_id_id_pk" PRIMARY KEY("tutor_id","id")
);
--> statement-breakpoint
ALTER TABLE "billing_expense_sync_entries" ADD CONSTRAINT "billing_expense_sync_entries_tutor_id_users_id_fk" FOREIGN KEY ("tutor_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_expense_sync_entries" ADD CONSTRAINT "billing_expense_reversal_tenant_fk" FOREIGN KEY ("tutor_id","reversal_of") REFERENCES "public"."billing_expense_sync_entries"("tutor_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "billing_expense_reversed_once" ON "billing_expense_sync_entries" USING btree ("tutor_id","reversal_of");