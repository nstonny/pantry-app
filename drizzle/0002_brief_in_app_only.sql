ALTER TABLE "brief" DROP COLUMN "alerted_at";--> statement-breakpoint
ALTER TABLE "brief" DROP COLUMN "alert_via";--> statement-breakpoint
ALTER TABLE "brief" DROP COLUMN "pushed_at";--> statement-breakpoint
DROP TYPE "public"."alert_via";