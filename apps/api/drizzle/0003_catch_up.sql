CREATE TABLE "catchup_dismissals" (
	"user_id" uuid NOT NULL,
	"week_start" date NOT NULL,
	"muscle_id" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "catchup_dismissals_user_id_week_start_muscle_id_pk" PRIMARY KEY("user_id","week_start","muscle_id")
);
--> statement-breakpoint
CREATE TABLE "plan_extras" (
	"user_id" uuid NOT NULL,
	"date" date NOT NULL,
	"muscle_id" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plan_extras_user_id_date_muscle_id_pk" PRIMARY KEY("user_id","date","muscle_id")
);
--> statement-breakpoint
ALTER TABLE "catchup_dismissals" ADD CONSTRAINT "catchup_dismissals_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catchup_dismissals" ADD CONSTRAINT "catchup_dismissals_muscle_id_muscle_groups_id_fk" FOREIGN KEY ("muscle_id") REFERENCES "public"."muscle_groups"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_extras" ADD CONSTRAINT "plan_extras_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_extras" ADD CONSTRAINT "plan_extras_muscle_id_muscle_groups_id_fk" FOREIGN KEY ("muscle_id") REFERENCES "public"."muscle_groups"("id") ON DELETE restrict ON UPDATE no action;