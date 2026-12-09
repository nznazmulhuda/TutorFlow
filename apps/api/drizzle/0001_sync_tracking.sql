CREATE TABLE "sync_clocks" (
	"tutor_id" text PRIMARY KEY NOT NULL,
	"revision" bigint DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sync_receipts" (
	"tutor_id" text NOT NULL,
	"hash" text NOT NULL,
	CONSTRAINT "sync_receipts_tutor_id_hash_pk" PRIMARY KEY("tutor_id","hash")
);
--> statement-breakpoint
CREATE TABLE "sync_record_versions" (
	"tutor_id" text NOT NULL,
	"collection" text NOT NULL,
	"record_id" text NOT NULL,
	"created_revision" bigint NOT NULL,
	"revision" bigint NOT NULL,
	"deleted" boolean DEFAULT false NOT NULL,
	CONSTRAINT "sync_record_versions_tutor_id_collection_record_id_pk" PRIMARY KEY("tutor_id","collection","record_id"),
	CONSTRAINT "sync_versions_revisions_ordered" CHECK ("sync_record_versions"."created_revision" <= "sync_record_versions"."revision")
);
--> statement-breakpoint
ALTER TABLE "sync_clocks" ADD CONSTRAINT "sync_clocks_tutor_id_users_id_fk" FOREIGN KEY ("tutor_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_receipts" ADD CONSTRAINT "sync_receipts_tutor_id_users_id_fk" FOREIGN KEY ("tutor_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_record_versions" ADD CONSTRAINT "sync_record_versions_tutor_id_users_id_fk" FOREIGN KEY ("tutor_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sync_versions_by_tutor_and_revision" ON "sync_record_versions" USING btree ("tutor_id","revision");