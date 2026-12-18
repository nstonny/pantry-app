CREATE TABLE "job_run" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"name" text NOT NULL,
	"local_date" date NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "job_run_name_date" ON "job_run" USING btree ("name","local_date");