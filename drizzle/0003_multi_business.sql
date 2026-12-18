ALTER TABLE "order" DROP CONSTRAINT "order_supplier_id_supplier_id_fk";--> statement-breakpoint
ALTER TABLE "order_line" DROP CONSTRAINT "order_line_order_id_order_id_fk";--> statement-breakpoint
ALTER TABLE "order_line" DROP CONSTRAINT "order_line_product_id_product_id_fk";--> statement-breakpoint
ALTER TABLE "product" DROP CONSTRAINT "product_supplier_id_supplier_id_fk";--> statement-breakpoint
ALTER TABLE "send_attempt" DROP CONSTRAINT "send_attempt_order_id_order_id_fk";--> statement-breakpoint
ALTER TABLE "stock_movement" DROP CONSTRAINT "stock_movement_product_id_product_id_fk";--> statement-breakpoint
ALTER TABLE "stock_movement" DROP CONSTRAINT "stock_movement_order_line_id_order_line_id_fk";--> statement-breakpoint
ALTER TABLE "brief" ADD COLUMN "business_id" uuid;--> statement-breakpoint
ALTER TABLE "device_unlock" ADD COLUMN "business_id" uuid;--> statement-breakpoint
ALTER TABLE "job_run" ADD COLUMN "business_id" uuid;--> statement-breakpoint
ALTER TABLE "order" ADD COLUMN "business_id" uuid;--> statement-breakpoint
ALTER TABLE "product" ADD COLUMN "business_id" uuid;--> statement-breakpoint
ALTER TABLE "push_subscription" ADD COLUMN "business_id" uuid;--> statement-breakpoint
ALTER TABLE "supplier" ADD COLUMN "business_id" uuid;--> statement-breakpoint
ALTER TABLE "business" ADD COLUMN "pin_lookup" text;--> statement-breakpoint
ALTER TABLE "business" ADD COLUMN "deactivated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "brief" DROP CONSTRAINT "brief_local_date_unique";--> statement-breakpoint
DROP INDEX "job_run_name_date";--> statement-breakpoint
-- Existing single-business installations: every row belongs to the one existing business.
DROP INDEX IF EXISTS "business_singleton";--> statement-breakpoint
UPDATE "brief" SET "business_id" = (SELECT "id" FROM "business" LIMIT 1);--> statement-breakpoint
ALTER TABLE "brief" ALTER COLUMN "business_id" SET NOT NULL;--> statement-breakpoint
UPDATE "device_unlock" SET "business_id" = (SELECT "id" FROM "business" LIMIT 1);--> statement-breakpoint
ALTER TABLE "device_unlock" ALTER COLUMN "business_id" SET NOT NULL;--> statement-breakpoint
UPDATE "job_run" SET "business_id" = (SELECT "id" FROM "business" LIMIT 1);--> statement-breakpoint
ALTER TABLE "job_run" ALTER COLUMN "business_id" SET NOT NULL;--> statement-breakpoint
UPDATE "order" SET "business_id" = (SELECT "id" FROM "business" LIMIT 1);--> statement-breakpoint
ALTER TABLE "order" ALTER COLUMN "business_id" SET NOT NULL;--> statement-breakpoint
UPDATE "product" SET "business_id" = (SELECT "id" FROM "business" LIMIT 1);--> statement-breakpoint
ALTER TABLE "product" ALTER COLUMN "business_id" SET NOT NULL;--> statement-breakpoint
UPDATE "push_subscription" SET "business_id" = (SELECT "id" FROM "business" LIMIT 1);--> statement-breakpoint
ALTER TABLE "push_subscription" ALTER COLUMN "business_id" SET NOT NULL;--> statement-breakpoint
UPDATE "supplier" SET "business_id" = (SELECT "id" FROM "business" LIMIT 1);--> statement-breakpoint
ALTER TABLE "supplier" ALTER COLUMN "business_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "order" ADD CONSTRAINT "order_supplier_id_supplier_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."supplier"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_line" ADD CONSTRAINT "order_line_order_id_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."order"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_line" ADD CONSTRAINT "order_line_product_id_product_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."product"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product" ADD CONSTRAINT "product_supplier_id_supplier_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."supplier"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "send_attempt" ADD CONSTRAINT "send_attempt_order_id_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."order"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movement" ADD CONSTRAINT "stock_movement_product_id_product_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."product"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movement" ADD CONSTRAINT "stock_movement_order_line_id_order_line_id_fk" FOREIGN KEY ("order_line_id") REFERENCES "public"."order_line"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brief" ADD CONSTRAINT "brief_business_id_business_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."business"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "device_unlock" ADD CONSTRAINT "device_unlock_business_id_business_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."business"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_run" ADD CONSTRAINT "job_run_business_id_business_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."business"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order" ADD CONSTRAINT "order_business_id_business_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."business"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product" ADD CONSTRAINT "product_business_id_business_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."business"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_subscription" ADD CONSTRAINT "push_subscription_business_id_business_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."business"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier" ADD CONSTRAINT "supplier_business_id_business_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."business"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "brief_business_date" ON "brief" USING btree ("business_id","local_date");--> statement-breakpoint
CREATE UNIQUE INDEX "job_run_business_name_date" ON "job_run" USING btree ("business_id","name","local_date");--> statement-breakpoint
CREATE INDEX "product_business_idx" ON "product" USING btree ("business_id");--> statement-breakpoint
ALTER TABLE "business" ADD CONSTRAINT "business_pin_lookup_unique" UNIQUE("pin_lookup");
