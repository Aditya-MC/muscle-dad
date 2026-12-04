CREATE TABLE "personal_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"muscle_id" integer NOT NULL,
	"exercise" text NOT NULL,
	"weight" numeric(7, 2) NOT NULL,
	"unit" text NOT NULL,
	"reps" smallint NOT NULL,
	"achieved_on" date NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "personal_records_unit_ck" CHECK ("personal_records"."unit" in ('kg', 'lb')),
	CONSTRAINT "personal_records_reps_ck" CHECK ("personal_records"."reps" between 1 and 100),
	CONSTRAINT "personal_records_weight_ck" CHECK ("personal_records"."weight" >= 0),
	CONSTRAINT "personal_records_exercise_len_ck" CHECK (char_length("personal_records"."exercise") between 1 and 60)
);
--> statement-breakpoint
ALTER TABLE "personal_records" ADD CONSTRAINT "personal_records_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personal_records" ADD CONSTRAINT "personal_records_muscle_id_muscle_groups_id_fk" FOREIGN KEY ("muscle_id") REFERENCES "public"."muscle_groups"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "personal_records_user_idx" ON "personal_records" USING btree ("user_id","muscle_id");