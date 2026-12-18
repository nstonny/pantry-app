import { eq, isNull, and } from 'drizzle-orm';
import { z } from 'zod';
import { decryptOptional, encryptOptional } from '../crypto/fields';
import { db, type Tx } from '../db/client';
import { business, supplier } from '../db/schema';
import { getBusinessForUpdate, type Business } from '../business';
import { validationError, type FieldCode } from '../http';
import { PLACEHOLDER_SUPPLIER_NAME } from '../placeholder-supplier';
import { blankToNull, isE164, isEmail } from '../validation';
import { createSupplier, SupplierInput, updateSupplier, type SupplierView } from './suppliers';

export const SettingsInput = z
  .object({
    locale: z.enum(['de', 'en']).optional(),
    business_name: z.string().optional(),
    time_zone: z.string().optional(),
    brief_time: z.string().optional(),
    alert_channel: z.enum(['email', 'whatsapp']).optional(),
    alert_email: z.string().nullable().optional(),
    whatsapp: z.string().nullable().optional(),
    contact_person: z.string().optional(),
    delivery_address: z.string().optional(),
    nightly_estimate: z.boolean().optional(),
  })
  .strict();
export type SettingsInput = z.infer<typeof SettingsInput>;

export const SetupInput = SettingsInput.extend({
  /** Step 2: suppliers to create (no id) or update (with id), e.g. the Email/WhatsApp toggle. */
  suppliers: z.array(SupplierInput.extend({ id: z.string().optional() })).optional(),
}).strict();
export type SetupInput = z.infer<typeof SetupInput>;

export function settingsView(b: Business) {
  return {
    locale: b.locale,
    brief_time: b.briefTime.slice(0, 5),
    time_zone: b.timeZone,
    nightly_estimate: b.nightlyEstimate,
    business_name: b.name,
    alert_channel: b.alertChannel,
    alert_email: b.alertEmail,
    whatsapp: decryptOptional(b.whatsappEnc),
    contact_person: b.contactPerson,
    delivery_address: b.deliveryAddress,
    setup_completed: b.setupCompletedAt !== null,
    alert_fallback: alertFallback(b),
  };
}
export type SettingsView = ReturnType<typeof settingsView>;

/**
 * WhatsApp alerts need the WhatsApp Business Platform and an approved template; until then
 * they fall back to email when an alert email is set, else push only (FR-034).
 */
export function alertFallback(b: Business): 'email' | 'push_only' | null {
  if (b.alertChannel !== 'whatsapp') return null;
  const approved =
    b.whatsappCloud?.phoneNumberId &&
    b.whatsappCloud.templates?.owner_alert?.[b.locale] === 'approved';
  if (approved) return null;
  return b.alertEmail ? 'email' : 'push_only';
}

export function isTimeZone(tz: string): boolean {
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return tz.includes('/') || tz === 'UTC';
  } catch {
    return false;
  }
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

interface Merged {
  name: string;
  timeZone: string;
  briefTime: string;
  alertChannel: 'email' | 'whatsapp';
  alertEmail: string | null;
  whatsapp: string | null;
  contactPerson: string;
  deliveryAddress: string;
}

/** FR-001 step 1 rules over the merged values. `whatsappNeeded` = any supplier on WhatsApp. */
export function validateBusiness(m: Merged, whatsappNeeded: boolean): Record<string, FieldCode> {
  const f: Record<string, FieldCode> = {};
  if (!m.name) f.business_name = 'required';
  if (!m.timeZone) f.time_zone = 'required';
  else if (!isTimeZone(m.timeZone)) f.time_zone = 'invalid';
  if (!m.briefTime) f.brief_time = 'required';
  else if (!TIME.test(m.briefTime)) f.brief_time = 'invalid';
  if (m.alertChannel === 'email' && !m.alertEmail) f.alert_email = 'required';
  if (m.alertEmail && !isEmail(m.alertEmail)) f.alert_email = 'invalid';
  if ((m.alertChannel === 'whatsapp' || whatsappNeeded) && !m.whatsapp) f.whatsapp = 'required';
  if (m.whatsapp && !isE164(m.whatsapp)) f.whatsapp = 'invalid';
  if (!m.contactPerson) f.contact_person = 'required';
  if (!m.deliveryAddress) f.delivery_address = 'required';
  return f;
}

function merge(b: Business, input: SettingsInput): Merged {
  const pick = <T>(v: T | undefined, fallback: T) => (v === undefined ? fallback : v);
  return {
    name: pick(input.business_name, b.name).trim(),
    timeZone: pick(input.time_zone, b.timeZone).trim(),
    briefTime: pick(input.brief_time, b.briefTime.slice(0, 5)).trim(),
    alertChannel: pick(input.alert_channel, b.alertChannel),
    alertEmail: blankToNull(pick(input.alert_email, b.alertEmail)),
    whatsapp: blankToNull(pick(input.whatsapp, decryptOptional(b.whatsappEnc))),
    contactPerson: pick(input.contact_person, b.contactPerson).trim(),
    deliveryAddress: pick(input.delivery_address, b.deliveryAddress).trim(),
  };
}

const fieldKeys: Record<string, keyof SettingsInput> = {
  business_name: 'business_name',
  time_zone: 'time_zone',
  brief_time: 'brief_time',
  alert_email: 'alert_email',
  whatsapp: 'whatsapp',
  contact_person: 'contact_person',
  delivery_address: 'delivery_address',
};

/**
 * Errors relevant to this request: on fields it sent, plus the contacts that a changed alert
 * channel makes required. Before setup is complete the other fields may still be empty.
 */
function relevantErrors(
  errors: Record<string, FieldCode>,
  input: SettingsInput,
): Record<string, FieldCode> {
  const out: Record<string, FieldCode> = {};
  for (const [field, code] of Object.entries(errors)) {
    const key = fieldKeys[field];
    const sent = key !== undefined && input[key] !== undefined;
    const triggered =
      input.alert_channel !== undefined && (field === 'alert_email' || field === 'whatsapp');
    if (sent || triggered) out[field] = code;
  }
  return out;
}

async function anySupplierOnWhatsapp(tx: Tx): Promise<boolean> {
  const rows = await tx
    .select({ id: supplier.id })
    .from(supplier)
    .where(and(eq(supplier.channel, 'whatsapp'), isNull(supplier.archivedAt)))
    .limit(1);
  return rows.length > 0;
}

function toColumns(m: Merged, input: SettingsInput) {
  return {
    name: m.name,
    timeZone: m.timeZone,
    briefTime: m.briefTime,
    alertChannel: m.alertChannel,
    alertEmail: m.alertEmail,
    whatsappEnc: encryptOptional(m.whatsapp),
    contactPerson: m.contactPerson,
    deliveryAddress: m.deliveryAddress,
    ...(input.locale ? { locale: input.locale } : {}),
    ...(input.nightly_estimate !== undefined ? { nightlyEstimate: input.nightly_estimate } : {}),
  };
}

/** PATCH /settings: any setup field, alerts, nightly estimate or locale, validated like setup. */
export async function updateSettings(input: SettingsInput): Promise<SettingsView> {
  return db().transaction(async (tx) => {
    const b = await getBusinessForUpdate(tx);
    const m = merge(b, input);
    const errors = relevantErrors(validateBusiness(m, await anySupplierOnWhatsapp(tx)), input);
    if (Object.keys(errors).length) throw validationError(errors);
    const [row] = await tx
      .update(business)
      .set(toColumns(m, input))
      .where(eq(business.id, b.id))
      .returning();
    if (input.locale && input.locale !== b.locale) {
      // The "unassigned" placeholder supplier is data: follow the language so it reads right.
      await tx
        .update(supplier)
        .set({ name: PLACEHOLDER_SUPPLIER_NAME[input.locale] })
        .where(
          and(
            eq(supplier.businessId, b.id),
            eq(supplier.name, PLACEHOLDER_SUPPLIER_NAME[b.locale]),
          ),
        );
    }
    return settingsView(row!);
  });
}

/**
 * POST /setup/complete: validates every step 1 field (FR-001), saves step 2 suppliers and marks
 * setup complete. Also used when setup is run again; nothing is saved unless all of it is valid.
 */
export async function completeSetup(
  input: SetupInput,
): Promise<{ settings: SettingsView; suppliers: SupplierView[] }> {
  return db().transaction(async (tx) => {
    const b = await getBusinessForUpdate(tx);
    const m = merge(b, input);
    const incoming = input.suppliers ?? [];
    const whatsappNeeded =
      (await anySupplierOnWhatsapp(tx)) || incoming.some((s) => s.channel === 'whatsapp');
    const errors = validateBusiness(m, whatsappNeeded);
    if (Object.keys(errors).length) throw validationError(errors);

    await tx
      .update(business)
      .set({ ...toColumns(m, input), setupCompletedAt: b.setupCompletedAt ?? new Date() })
      .where(eq(business.id, b.id));

    const saved: SupplierView[] = [];
    const supplierErrors: Record<string, FieldCode> = {};
    for (const [i, s] of incoming.entries()) {
      const { id, ...fields } = s;
      try {
        saved.push(id ? await updateSupplier(id, fields, tx) : await createSupplier(fields, tx));
      } catch (err) {
        const f = (err as { fields?: Record<string, FieldCode> }).fields;
        if (!f) throw err;
        for (const [k, code] of Object.entries(f)) supplierErrors[`suppliers.${i}.${k}`] = code;
      }
    }
    if (Object.keys(supplierErrors).length) throw validationError(supplierErrors);

    const [row] = await tx.select().from(business).where(eq(business.id, b.id));
    return { settings: settingsView(row!), suppliers: saved };
  });
}
