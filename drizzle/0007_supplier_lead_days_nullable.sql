ALTER TABLE "supplier" ALTER COLUMN "lead_days" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "supplier" ALTER COLUMN "lead_days" DROP NOT NULL;