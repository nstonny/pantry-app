CREATE TYPE "public"."alert_channel" AS ENUM('email', 'whatsapp');--> statement-breakpoint
CREATE TYPE "public"."alert_via" AS ENUM('email', 'whatsapp', 'push_only');--> statement-breakpoint
CREATE TYPE "public"."delivery_status" AS ENUM('queued', 'delivered', 'failed', 'unknown');--> statement-breakpoint
CREATE TYPE "public"."line_source" AS ENUM('auto', 'manual');--> statement-breakpoint
CREATE TYPE "public"."locale" AS ENUM('de', 'en');--> statement-breakpoint
CREATE TYPE "public"."movement_kind" AS ENUM('count', 'receipt', 'edit', 'estimate');--> statement-breakpoint
CREATE TYPE "public"."order_status" AS ENUM('draft', 'sent', 'partially_received', 'received');--> statement-breakpoint
CREATE TYPE "public"."send_channel" AS ENUM('email', 'whatsapp_link', 'whatsapp_cloud');--> statement-breakpoint
CREATE TYPE "public"."supplier_channel" AS ENUM('whatsapp', 'email');--> statement-breakpoint
CREATE TABLE "brief" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"local_date" date NOT NULL,
	"facts" jsonb NOT NULL,
	"summary" text NOT NULL,
	"locale" "locale" NOT NULL,
	"payload" jsonb NOT NULL,
	"alerted_at" timestamp with time zone,
	"alert_via" "alert_via",
	"pushed_at" timestamp with time zone,
	CONSTRAINT "brief_local_date_unique" UNIQUE("local_date")
);
--> statement-breakpoint
CREATE TABLE "business" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"time_zone" text DEFAULT 'Europe/Berlin' NOT NULL,
	"alert_channel" "alert_channel" DEFAULT 'email' NOT NULL,
	"alert_email" text,
	"whatsapp_enc" "bytea",
	"contact_person" text DEFAULT '' NOT NULL,
	"delivery_address" text DEFAULT '' NOT NULL,
	"setup_completed_at" timestamp with time zone,
	"brief_time" time DEFAULT '06:15' NOT NULL,
	"nightly_estimate" boolean DEFAULT false NOT NULL,
	"locale" "locale" DEFAULT 'de' NOT NULL,
	"pin_hash" text DEFAULT '' NOT NULL,
	"pin_changed_at" timestamp with time zone,
	"whatsapp_cloud" jsonb
);
--> statement-breakpoint
CREATE TABLE "device_unlock" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"token_hash" text NOT NULL,
	"user_agent" text,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "device_unlock_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "idempotency_key" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"key" text NOT NULL,
	"request_hash" text NOT NULL,
	"response" jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "idempotency_key_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "order" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"supplier_id" uuid NOT NULL,
	"status" "order_status" DEFAULT 'draft' NOT NULL,
	"sent_at" timestamp with time zone,
	"sent_via" "send_channel",
	"sent_to_enc" "bytea",
	"message_body" text,
	"message_locale" "locale",
	"delivery_status" "delivery_status",
	"received_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "order_line" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"order_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"source" "line_source" NOT NULL,
	"quantity" numeric(12, 3) NOT NULL,
	"quantity_edited" boolean DEFAULT false NOT NULL,
	"removed" boolean DEFAULT false NOT NULL,
	"received_qty" numeric(12, 3),
	"received_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "product" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"name" text NOT NULL,
	"unit" text NOT NULL,
	"supplier_id" uuid NOT NULL,
	"on_hand" numeric(12, 3) DEFAULT '0' NOT NULL,
	"daily_use" numeric(12, 3) NOT NULL,
	"min_stock" numeric(12, 3) NOT NULL,
	"max_order" numeric(12, 3) NOT NULL,
	"step" numeric(12, 3) DEFAULT '1' NOT NULL,
	"last_counted_at" timestamp with time zone,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "push_subscription" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"endpoint" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"user_agent" text,
	CONSTRAINT "push_subscription_endpoint_unique" UNIQUE("endpoint")
);
--> statement-breakpoint
CREATE TABLE "send_attempt" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"order_id" uuid NOT NULL,
	"channel" "send_channel" NOT NULL,
	"recipient_enc" "bytea" NOT NULL,
	"body" text NOT NULL,
	"provider_message_id" text,
	"status" "delivery_status" DEFAULT 'queued' NOT NULL,
	"error" text
);
--> statement-breakpoint
CREATE TABLE "stock_movement" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"product_id" uuid NOT NULL,
	"kind" "movement_kind" NOT NULL,
	"quantity_before" numeric(12, 3) NOT NULL,
	"quantity_after" numeric(12, 3) NOT NULL,
	"order_line_id" uuid,
	"client_mutation_id" uuid,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "supplier" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"name" text NOT NULL,
	"lead_days" integer DEFAULT 0 NOT NULL,
	"cutoff" text DEFAULT '' NOT NULL,
	"usual_delivery" text DEFAULT '' NOT NULL,
	"channel" "supplier_channel" NOT NULL,
	"language" "locale" DEFAULT 'de' NOT NULL,
	"whatsapp_enc" "bytea",
	"email_enc" "bytea",
	"archived_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "unlock_attempt" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"key" text NOT NULL,
	"failures" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	"last_failed_at" timestamp with time zone,
	CONSTRAINT "unlock_attempt_key_unique" UNIQUE("key")
);
--> statement-breakpoint
ALTER TABLE "order" ADD CONSTRAINT "order_supplier_id_supplier_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."supplier"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_line" ADD CONSTRAINT "order_line_order_id_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."order"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_line" ADD CONSTRAINT "order_line_product_id_product_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."product"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product" ADD CONSTRAINT "product_supplier_id_supplier_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."supplier"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "send_attempt" ADD CONSTRAINT "send_attempt_order_id_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."order"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movement" ADD CONSTRAINT "stock_movement_product_id_product_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."product"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movement" ADD CONSTRAINT "stock_movement_order_line_id_order_line_id_fk" FOREIGN KEY ("order_line_id") REFERENCES "public"."order_line"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "order_one_draft_per_supplier" ON "order" USING btree ("supplier_id") WHERE "order"."status" = 'draft';--> statement-breakpoint
CREATE UNIQUE INDEX "order_line_order_product" ON "order_line" USING btree ("order_id","product_id");--> statement-breakpoint
CREATE INDEX "product_supplier_idx" ON "product" USING btree ("supplier_id");--> statement-breakpoint
CREATE INDEX "stock_movement_product_idx" ON "stock_movement" USING btree ("product_id","occurred_at");--> statement-breakpoint
CREATE UNIQUE INDEX "stock_movement_client_mutation" ON "stock_movement" USING btree ("client_mutation_id");--> statement-breakpoint
-- One installation serves exactly one business (data-model.md).
CREATE UNIQUE INDEX "business_singleton" ON "business" ((true));--> statement-breakpoint
INSERT INTO "business" DEFAULT VALUES;
