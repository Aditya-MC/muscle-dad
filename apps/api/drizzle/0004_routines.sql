CREATE TABLE "day_log_exercises" (
	"day_log_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"exercise" text NOT NULL,
	"muscle_id" integer NOT NULL,
	"weight" numeric(7, 2),
	"unit" text,
	"reps" smallint,
	CONSTRAINT "day_log_exercises_day_log_id_position_pk" PRIMARY KEY("day_log_id","position"),
	CONSTRAINT "day_log_exercises_set_ck" CHECK (("day_log_exercises"."weight" is null and "day_log_exercises"."reps" is null and "day_log_exercises"."unit" is null) or ("day_log_exercises"."weight" >= 0 and "day_log_exercises"."reps" between 1 and 100 and "day_log_exercises"."unit" in ('kg', 'lb'))),
	CONSTRAINT "day_log_exercises_name_len_ck" CHECK (char_length("day_log_exercises"."exercise") between 1 and 60)
);
--> statement-breakpoint
CREATE TABLE "plan_version_exercises" (
	"plan_version_id" uuid NOT NULL,
	"weekday" smallint NOT NULL,
	"position" smallint NOT NULL,
	"exercise" text NOT NULL,
	"muscle_id" integer NOT NULL,
	"sets" smallint NOT NULL,
	"rep_min" smallint NOT NULL,
	"rep_max" smallint NOT NULL,
	CONSTRAINT "plan_version_exercises_plan_version_id_weekday_position_pk" PRIMARY KEY("plan_version_id","weekday","position"),
	CONSTRAINT "plan_version_exercises_weekday_ck" CHECK ("plan_version_exercises"."weekday" between 0 and 6),
	CONSTRAINT "plan_version_exercises_sets_ck" CHECK ("plan_version_exercises"."sets" between 1 and 10),
	CONSTRAINT "plan_version_exercises_reps_ck" CHECK ("plan_version_exercises"."rep_min" between 1 and 100 and "plan_version_exercises"."rep_max" between "plan_version_exercises"."rep_min" and 100),
	CONSTRAINT "plan_version_exercises_name_len_ck" CHECK (char_length("plan_version_exercises"."exercise") between 1 and 60)
);
--> statement-breakpoint
CREATE TABLE "plan_version_routines" (
	"plan_version_id" uuid NOT NULL,
	"weekday" smallint NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "plan_version_routines_plan_version_id_weekday_pk" PRIMARY KEY("plan_version_id","weekday"),
	CONSTRAINT "plan_version_routines_weekday_ck" CHECK ("plan_version_routines"."weekday" between 0 and 6),
	CONSTRAINT "plan_version_routines_name_len_ck" CHECK (char_length("plan_version_routines"."name") between 1 and 40)
);
--> statement-breakpoint
ALTER TABLE "day_log_exercises" ADD CONSTRAINT "day_log_exercises_day_log_id_day_logs_id_fk" FOREIGN KEY ("day_log_id") REFERENCES "public"."day_logs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "day_log_exercises" ADD CONSTRAINT "day_log_exercises_muscle_id_muscle_groups_id_fk" FOREIGN KEY ("muscle_id") REFERENCES "public"."muscle_groups"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_version_exercises" ADD CONSTRAINT "plan_version_exercises_plan_version_id_plan_versions_id_fk" FOREIGN KEY ("plan_version_id") REFERENCES "public"."plan_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_version_exercises" ADD CONSTRAINT "plan_version_exercises_muscle_id_muscle_groups_id_fk" FOREIGN KEY ("muscle_id") REFERENCES "public"."muscle_groups"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_version_routines" ADD CONSTRAINT "plan_version_routines_plan_version_id_plan_versions_id_fk" FOREIGN KEY ("plan_version_id") REFERENCES "public"."plan_versions"("id") ON DELETE cascade ON UPDATE no action;