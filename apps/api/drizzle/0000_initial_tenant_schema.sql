CREATE TYPE "public"."student_status" AS ENUM('active', 'paused', 'archived', 'discontinued');--> statement-breakpoint
CREATE TABLE "guardians" (
	"tutor_id" text NOT NULL,
	"id" text NOT NULL,
	"full_name" text NOT NULL,
	"phone" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "guardians_tutor_id_id_pk" PRIMARY KEY("tutor_id","id"),
	CONSTRAINT "guardians_nonblank_name" CHECK (char_length(btrim("guardians"."full_name")) > 0)
);
--> statement-breakpoint
CREATE TABLE "student_guardians" (
	"tutor_id" text NOT NULL,
	"id" text NOT NULL,
	"student_id" text NOT NULL,
	"guardian_id" text NOT NULL,
	"relationship" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "student_guardians_tutor_id_id_pk" PRIMARY KEY("tutor_id","id")
);
--> statement-breakpoint
CREATE TABLE "students" (
	"tutor_id" text NOT NULL,
	"id" text NOT NULL,
	"full_name" text NOT NULL,
	"phone" text,
	"institution" text,
	"grade" text,
	"address" text,
	"enrollment_date" date,
	"monthly_fee_minor" bigint,
	"notes" text,
	"status" "student_status" DEFAULT 'active' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "students_tutor_id_id_pk" PRIMARY KEY("tutor_id","id"),
	CONSTRAINT "students_nonblank_name" CHECK (char_length(btrim("students"."full_name")) > 0),
	CONSTRAINT "students_safe_fee" CHECK ("students"."monthly_fee_minor" between 0 and 9007199254740991)
);
--> statement-breakpoint
CREATE TABLE "user_settings" (
	"tutor_id" text PRIMARY KEY NOT NULL,
	"timezone" text DEFAULT 'Asia/Dhaka' NOT NULL,
	"currency" text DEFAULT 'BDT' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_settings_currency" CHECK ("user_settings"."currency" = 'BDT')
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY NOT NULL,
	"display_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "guardians" ADD CONSTRAINT "guardians_tutor_id_users_id_fk" FOREIGN KEY ("tutor_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_guardians" ADD CONSTRAINT "student_guardians_tutor_id_users_id_fk" FOREIGN KEY ("tutor_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_guardians" ADD CONSTRAINT "student_guardians_student_tenant_fk" FOREIGN KEY ("tutor_id","student_id") REFERENCES "public"."students"("tutor_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_guardians" ADD CONSTRAINT "student_guardians_guardian_tenant_fk" FOREIGN KEY ("tutor_id","guardian_id") REFERENCES "public"."guardians"("tutor_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "students" ADD CONSTRAINT "students_tutor_id_users_id_fk" FOREIGN KEY ("tutor_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_settings" ADD CONSTRAINT "user_settings_tutor_id_users_id_fk" FOREIGN KEY ("tutor_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "student_guardians_pair" ON "student_guardians" USING btree ("tutor_id","student_id","guardian_id");--> statement-breakpoint
CREATE INDEX "student_guardians_by_guardian" ON "student_guardians" USING btree ("tutor_id","guardian_id");--> statement-breakpoint
CREATE INDEX "students_status_by_tutor" ON "students" USING btree ("tutor_id","status");