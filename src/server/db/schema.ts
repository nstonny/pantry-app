import { sql } from 'drizzle-orm';
import {
  boolean,
  customType,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  time,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

/** Binary column for AES-GCM ciphertext (see src/server/crypto/fields.ts). */
const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => 'bytea',
});

/** Quantities are numeric(12,3), exchanged as decimal strings with a point. */
const qty = (name: string) => numeric(name, { precision: 12, scale: 3 });

const timestamps = {
  id: uuid('id').primaryKey().defaultRandom(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

export const localeEnum = pgEnum('locale', ['de', 'en']);
export const alertChannelEnum = pgEnum('alert_channel', ['email', 'whatsapp']);
export const supplierChannelEnum = pgEnum('supplier_channel', ['whatsapp', 'email']);
export const orderStatusEnum = pgEnum('order_status', [
  'draft',
  'sent',
  'partially_received',
  'received',
]);
export const deliveryStatusEnum = pgEnum('delivery_status', [
  'queued',
  'delivered',
  'failed',
  'unknown',
]);
export const sendChannelEnum = pgEnum('send_channel', ['email', 'whatsapp_link', 'whatsapp_cloud']);
export const lineSourceEnum = pgEnum('line_source', ['auto', 'manual']);
export const movementKindEnum = pgEnum('movement_kind', ['count', 'receipt', 'edit', 'estimate']);

export interface WhatsappCloudConfig {
  phoneNumberId?: string;
  tokenRef?: string;
  templates?: {
    supplier_order?: Partial<Record<'de' | 'en', 'approved' | 'pending'>>;
    owner_alert?: Partial<Record<'de' | 'en', 'approved' | 'pending'>>;
  };
}

/** One row per customer business; every other business-owned table carries its business_id. */
export const business = pgTable('business', {
  ...timestamps,
  name: text('name').notNull().default(''),
  timeZone: text('time_zone').notNull().default('Europe/Berlin'),
  alertChannel: alertChannelEnum('alert_channel').notNull().default('email'),
  alertEmail: text('alert_email'),
  whatsappEnc: bytea('whatsapp_enc'),
  contactPerson: text('contact_person').notNull().default(''),
  deliveryAddress: text('delivery_address').notNull().default(''),
  setupCompletedAt: timestamp('setup_completed_at', { withTimezone: true }),
  briefTime: time('brief_time').notNull().default('06:15'),
  nightlyEstimate: boolean('nightly_estimate').notNull().default(true),
  locale: localeEnum('locale').notNull().default('de'),
  /** Legacy scrypt hash of a pre-multi-business PIN; kept only so old installs can still unlock. */
  pinHash: text('pin_hash').notNull().default(''),
  /** Keyed HMAC of the 6-digit PIN (see access/policy.ts). Unique: the PIN identifies the business. */
  pinLookup: text('pin_lookup').unique(),
  pinChangedAt: timestamp('pin_changed_at', { withTimezone: true }),
  /** The current PIN, AES-256-GCM encrypted with the data key, so the admin can read it out to a customer who forgot it. Null for PINs set before this column existed. */
  pinEnc: bytea('pin_enc'),
  /** Set when the admin deactivates the business; its devices are locked until reactivated. */
  deactivatedAt: timestamp('deactivated_at', { withTimezone: true }),
  whatsappCloud: jsonb('whatsapp_cloud').$type<WhatsappCloudConfig>(),
});

export const supplier = pgTable('supplier', {
  ...timestamps,
  businessId: uuid('business_id')
    .notNull()
    .references(() => business.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  /** Days from order to delivery; null when the business does not know it (shown as nothing). */
  leadDays: integer('lead_days'),
  cutoff: text('cutoff').notNull().default(''),
  usualDelivery: text('usual_delivery').notNull().default(''),
  channel: supplierChannelEnum('channel').notNull(),
  language: localeEnum('language').notNull().default('de'),
  whatsappEnc: bytea('whatsapp_enc'),
  emailEnc: bytea('email_enc'),
  archivedAt: timestamp('archived_at', { withTimezone: true }),
});

export const product = pgTable(
  'product',
  {
    ...timestamps,
    businessId: uuid('business_id')
      .notNull()
      .references(() => business.id, { onDelete: 'cascade' }),
    /** The customer's own Product ID (bulk upload key); unique per business among live products. */
    code: text('code'),
    name: text('name').notNull(),
    unit: text('unit').notNull(),
    supplierId: uuid('supplier_id')
      .notNull()
      .references(() => supplier.id, { onDelete: 'cascade' }),
    onHand: qty('on_hand').notNull().default('0'),
    dailyUse: qty('daily_use').notNull(),
    minStock: qty('min_stock').notNull(),
    maxOrder: qty('max_order').notNull(),
    step: qty('step').notNull().default('1'),
    lastCountedAt: timestamp('last_counted_at', { withTimezone: true }),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (t) => [
    index('product_supplier_idx').on(t.supplierId),
    index('product_business_idx').on(t.businessId),
    uniqueIndex('product_business_code')
      .on(t.businessId, t.code)
      .where(sql`${t.code} is not null and ${t.deletedAt} is null`),
  ],
);

export const order = pgTable(
  'order',
  {
    ...timestamps,
    businessId: uuid('business_id')
      .notNull()
      .references(() => business.id, { onDelete: 'cascade' }),
    supplierId: uuid('supplier_id')
      .notNull()
      .references(() => supplier.id, { onDelete: 'cascade' }),
    status: orderStatusEnum('status').notNull().default('draft'),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    sentVia: sendChannelEnum('sent_via'),
    sentToEnc: bytea('sent_to_enc'),
    messageBody: text('message_body'),
    messageLocale: localeEnum('message_locale'),
    deliveryStatus: deliveryStatusEnum('delivery_status'),
    receivedAt: timestamp('received_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('order_one_draft_per_supplier')
      .on(t.supplierId)
      .where(sql`${t.status} = 'draft'`),
  ],
);

export const orderLine = pgTable(
  'order_line',
  {
    ...timestamps,
    orderId: uuid('order_id')
      .notNull()
      .references(() => order.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => product.id, { onDelete: 'cascade' }),
    source: lineSourceEnum('source').notNull(),
    quantity: qty('quantity').notNull(),
    quantityEdited: boolean('quantity_edited').notNull().default(false),
    removed: boolean('removed').notNull().default(false),
    receivedQty: qty('received_qty'),
    receivedAt: timestamp('received_at', { withTimezone: true }),
  },
  (t) => [uniqueIndex('order_line_order_product').on(t.orderId, t.productId)],
);

export const stockMovement = pgTable(
  'stock_movement',
  {
    ...timestamps,
    productId: uuid('product_id')
      .notNull()
      .references(() => product.id, { onDelete: 'cascade' }),
    kind: movementKindEnum('kind').notNull(),
    quantityBefore: qty('quantity_before').notNull(),
    quantityAfter: qty('quantity_after').notNull(),
    orderLineId: uuid('order_line_id').references(() => orderLine.id, { onDelete: 'cascade' }),
    clientMutationId: uuid('client_mutation_id'),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('stock_movement_product_idx').on(t.productId, t.occurredAt),
    uniqueIndex('stock_movement_client_mutation').on(t.clientMutationId),
  ],
);

export const sendAttempt = pgTable('send_attempt', {
  ...timestamps,
  orderId: uuid('order_id')
    .notNull()
    .references(() => order.id, { onDelete: 'cascade' }),
  channel: sendChannelEnum('channel').notNull(),
  recipientEnc: bytea('recipient_enc').notNull(),
  body: text('body').notNull(),
  providerMessageId: text('provider_message_id'),
  status: deliveryStatusEnum('status').notNull().default('queued'),
  error: text('error'),
});

export const brief = pgTable(
  'brief',
  {
    ...timestamps,
    businessId: uuid('business_id')
      .notNull()
      .references(() => business.id, { onDelete: 'cascade' }),
    localDate: date('local_date').notNull(),
    facts: jsonb('facts').notNull(),
    summary: text('summary').notNull(),
    locale: localeEnum('locale').notNull(),
    payload: jsonb('payload').notNull(),
  },
  (t) => [uniqueIndex('brief_business_date').on(t.businessId, t.localDate)],
);

export const pushSubscription = pgTable('push_subscription', {
  ...timestamps,
  businessId: uuid('business_id')
    .notNull()
    .references(() => business.id, { onDelete: 'cascade' }),
  endpoint: text('endpoint').notNull().unique(),
  p256dh: text('p256dh').notNull(),
  auth: text('auth').notNull(),
  userAgent: text('user_agent'),
});

export const deviceUnlock = pgTable('device_unlock', {
  ...timestamps,
  businessId: uuid('business_id')
    .notNull()
    .references(() => business.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(),
  userAgent: text('user_agent'),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
});

export const unlockAttempt = pgTable('unlock_attempt', {
  ...timestamps,
  key: text('key').notNull().unique(),
  failures: integer('failures').notNull().default(0),
  lockedUntil: timestamp('locked_until', { withTimezone: true }),
  lastFailedAt: timestamp('last_failed_at', { withTimezone: true }),
});

export const idempotencyKey = pgTable('idempotency_key', {
  ...timestamps,
  key: text('key').notNull().unique(),
  requestHash: text('request_hash').notNull(),
  response: jsonb('response').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
});

/** Once-per-local-day jobs (nightly estimate, cleanup): one row per job and local date. */
export const jobRun = pgTable(
  'job_run',
  {
    ...timestamps,
    businessId: uuid('business_id')
      .notNull()
      .references(() => business.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    localDate: date('local_date').notNull(),
  },
  (t) => [uniqueIndex('job_run_business_name_date').on(t.businessId, t.name, t.localDate)],
);

/** Pantry operators who run the admin panel. Created directly in the database (no sign-up flow). */
export const adminUser = pgTable('admin_user', {
  ...timestamps,
  username: text('username').notNull().unique(),
  /** bcrypt hash; never the password. */
  passwordHash: text('password_hash').notNull(),
  displayName: text('display_name').notNull().default(''),
});

/** Server-side admin sessions: the cookie holds a random token, the database only its SHA-256. */
export const adminSession = pgTable('admin_session', {
  ...timestamps,
  tokenHash: text('token_hash').notNull().unique(),
  adminId: uuid('admin_id')
    .notNull()
    .references(() => adminUser.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
});

/** Who did what to which business and when (create/edit, PIN reset, upload, deactivate, delete). */
export const adminAudit = pgTable('admin_audit', {
  id: uuid('id').primaryKey().defaultRandom(),
  at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  adminId: uuid('admin_id').references(() => adminUser.id, { onDelete: 'set null' }),
  adminName: text('admin_name').notNull(),
  /** Kept as plain text next to the id so the entry survives deleting the business. */
  businessId: uuid('business_id'),
  businessName: text('business_name').notNull().default(''),
  action: text('action').notNull(),
  detail: jsonb('detail'),
});
