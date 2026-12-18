import { count, desc, eq, gt, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { generateUniquePin, pinTaken, resetPin } from '../access/service';
import { isValidPin, pinLookup } from '../access/policy';
import { getBusinessById } from '../business';
import { decryptOptional, encryptField, encryptOptional } from '../crypto/fields';
import { db } from '../db/client';
import { adminAudit, business, deviceUnlock, product, supplier } from '../db/schema';
import { env } from '../env';
import { ApiError, validationError, type FieldCode } from '../http';
import { settingsView, SettingsInput, updateSettings, validateBusiness } from '../services/setup';
import { withBusiness } from '../tenant';
import { blankToNull } from '../validation';

/** Fields the admin enters for a customer: the details the old setup wizard collected. */
export const BusinessInput = z
  .object({
    locale: z.enum(['de', 'en']).optional(),
    business_name: z.string(),
    time_zone: z.string(),
    brief_time: z.string(),
    alert_channel: z.enum(['email', 'whatsapp']),
    alert_email: z.string().nullable().optional(),
    whatsapp: z.string().nullable().optional(),
    contact_person: z.string(),
    delivery_address: z.string(),
    nightly_estimate: z.boolean().optional(),
    /** A 6-digit PIN chosen by the admin; omit and set `generate_pin` to get a random one. */
    pin: z.string().optional(),
    generate_pin: z.boolean().optional(),
  })
  .strict();
export type BusinessInput = z.infer<typeof BusinessInput>;

export interface BusinessListItem {
  id: string;
  name: string;
  active: boolean;
  set_up: boolean;
  products: number;
  suppliers: number;
  created_at: string;
}

export async function listBusinesses(): Promise<BusinessListItem[]> {
  const rows = await db().select().from(business).orderBy(desc(business.createdAt));
  const products = await db()
    .select({ id: product.businessId, n: count() })
    .from(product)
    .where(isNull(product.deletedAt))
    .groupBy(product.businessId);
  const suppliers = await db()
    .select({ id: supplier.businessId, n: count() })
    .from(supplier)
    .where(isNull(supplier.archivedAt))
    .groupBy(supplier.businessId);
  const pBy = new Map(products.map((r) => [r.id, Number(r.n)]));
  const sBy = new Map(suppliers.map((r) => [r.id, Number(r.n)]));
  return rows.map((b) => ({
    id: b.id,
    name: b.name,
    active: b.deactivatedAt === null,
    set_up: b.setupCompletedAt !== null,
    products: pBy.get(b.id) ?? 0,
    suppliers: sBy.get(b.id) ?? 0,
    created_at: b.createdAt.toISOString(),
  }));
}

export async function getBusinessDetail(id: string) {
  if (!z.uuid().safeParse(id).success) throw new ApiError(404, 'not_found');
  const [b] = await db().select().from(business).where(eq(business.id, id));
  if (!b) throw new ApiError(404, 'not_found');
  return {
    id: b.id,
    active: b.deactivatedAt === null,
    pin_changed_at: b.pinChangedAt?.toISOString() ?? null,
    ...settingsView(b),
  };
}

function checkPin(pin: string | undefined, fields: Record<string, FieldCode>) {
  if (pin !== undefined && !isValidPin(pin)) fields.pin = 'invalid';
}

/**
 * Creates a business for a customer, sets it up (every field the wizard required) and gives it a
 * 6-digit PIN, unique across businesses. The PIN is stored encrypted (never in plain text) so the
 * admin can look it up later; a generated PIN is also returned here once.
 */
export async function createBusiness(input: BusinessInput): Promise<{ id: string; pin?: string }> {
  const m = {
    name: input.business_name.trim(),
    timeZone: input.time_zone.trim(),
    briefTime: input.brief_time.trim(),
    alertChannel: input.alert_channel,
    alertEmail: blankToNull(input.alert_email),
    whatsapp: blankToNull(input.whatsapp),
    contactPerson: input.contact_person.trim(),
    deliveryAddress: input.delivery_address.trim(),
  };
  const fields = validateBusiness(m, false);
  checkPin(input.pin, fields);
  if (!input.pin && !input.generate_pin) fields.pin = 'required';
  if (Object.keys(fields).length) throw validationError(fields);

  let pin = input.pin;
  if (pin) {
    if (await pinTaken(pin)) throw new ApiError(409, 'pin_taken');
  } else pin = await generateUniquePin();

  try {
    const [row] = await db()
      .insert(business)
      .values({
        name: m.name,
        timeZone: m.timeZone,
        briefTime: m.briefTime,
        alertChannel: m.alertChannel,
        alertEmail: m.alertEmail,
        whatsappEnc: encryptOptional(m.whatsapp),
        contactPerson: m.contactPerson,
        deliveryAddress: m.deliveryAddress,
        locale: input.locale ?? 'de',
        nightlyEstimate: input.nightly_estimate ?? true,
        setupCompletedAt: new Date(),
        pinLookup: pinLookup(pin, env().PANTRY_DATA_KEY ?? ''),
        pinEnc: encryptField(pin),
        pinChangedAt: new Date(),
      })
      .returning({ id: business.id });
    return { id: row!.id, ...(input.pin ? {} : { pin }) };
  } catch (err) {
    if ((err as { code?: string }).code === '23505') throw new ApiError(409, 'pin_taken');
    throw err;
  }
}

/** Edits a customer's business details (same validation as the customer's own Settings). */
export async function updateBusinessDetails(id: string, input: SettingsInput) {
  await getBusinessById(id).catch(() => {
    throw new ApiError(404, 'not_found');
  });
  const view = await withBusiness(id, () => updateSettings(input));
  // A business that was never created through the admin (e.g. the blank row from the first
  // migration) becomes usable once its required details are filled in.
  const contact = view.alert_channel === 'whatsapp' ? view.whatsapp : view.alert_email;
  if (
    !view.setup_completed &&
    view.business_name.trim() &&
    view.contact_person.trim() &&
    view.delivery_address.trim() &&
    contact
  ) {
    await db().update(business).set({ setupCompletedAt: new Date() }).where(eq(business.id, id));
  }
  return view;
}

export const PinInput = z
  .object({ pin: z.string().optional(), generate: z.boolean().optional() })
  .strict();

/** Admin sets or generates a new PIN (also the reset for a forgotten PIN); locks every device. */
export async function setPinForBusiness(
  id: string,
  input: z.infer<typeof PinInput>,
): Promise<{ pin?: string }> {
  await getBusinessById(id).catch(() => {
    throw new ApiError(404, 'not_found');
  });
  const fields: Record<string, FieldCode> = {};
  checkPin(input.pin, fields);
  if (!input.pin && !input.generate) fields.pin = 'required';
  if (Object.keys(fields).length) throw validationError(fields);
  const pin = input.pin ?? (await generateUniquePin());
  if ((await resetPin(id, pin)) === 'taken') throw new ApiError(409, 'pin_taken');
  return input.pin ? {} : { pin };
}

async function mustFind(id: string) {
  if (!z.uuid().safeParse(id).success) throw new ApiError(404, 'not_found');
  const [b] = await db().select().from(business).where(eq(business.id, id));
  if (!b) throw new ApiError(404, 'not_found');
  return b;
}

/** Locks every device at once (see validUnlock). Data and the PIN stay; jobs and alerts stop. */
export async function deactivateBusiness(id: string) {
  const b = await mustFind(id);
  await db().update(business).set({ deactivatedAt: new Date() }).where(eq(business.id, id));
  return { id, name: b.name };
}

/** Restores access with the existing PIN. */
export async function reactivateBusiness(id: string) {
  const b = await mustFind(id);
  await db().update(business).set({ deactivatedAt: null }).where(eq(business.id, id));
  return { id, name: b.name };
}

export const DeleteInput = z.object({ confirm_name: z.string() }).strict();

/**
 * Permanently deletes a business and everything it owns (cascading foreign keys: suppliers,
 * products, stock movements, orders and lines, send attempts, briefs, devices, push subscriptions,
 * job runs). The name must be typed to confirm. The PIN becomes available again.
 */
export async function deleteBusiness(id: string, confirmName: string) {
  const b = await mustFind(id);
  if (confirmName.trim() !== b.name.trim()) throw validationError({ confirm_name: 'invalid' });
  await db().delete(business).where(eq(business.id, id));
  return { id, name: b.name };
}

export interface PinOverviewRow {
  id: string;
  name: string;
  active: boolean;
  has_pin: boolean;
  /** The current PIN for the admin to read out; null when it was set before PINs were kept. */
  current_pin: string | null;
  pin_changed_at: string | null;
  devices: number;
}

/** PIN state, the current PIN (decrypted for the admin) and unlocked devices per business. */
function readPin(enc: Buffer | null): string | null {
  try {
    return decryptOptional(enc);
  } catch {
    return null;
  }
}

export async function pinOverview(): Promise<PinOverviewRow[]> {
  const rows = await db().select().from(business).orderBy(business.name);
  const devices = await db()
    .select({ id: deviceUnlock.businessId, n: count() })
    .from(deviceUnlock)
    .where(gt(deviceUnlock.expiresAt, new Date()))
    .groupBy(deviceUnlock.businessId);
  const by = new Map(devices.map((d) => [d.id, Number(d.n)]));
  return rows.map((b) => ({
    id: b.id,
    name: b.name,
    active: b.deactivatedAt === null,
    has_pin: b.pinLookup !== null || b.pinHash !== '',
    current_pin: readPin(b.pinEnc),
    pin_changed_at: b.pinChangedAt?.toISOString() ?? null,
    devices: by.get(b.id) ?? 0,
  }));
}

export async function recentAudit(limit = 200) {
  return db().select().from(adminAudit).orderBy(desc(adminAudit.at)).limit(limit);
}
