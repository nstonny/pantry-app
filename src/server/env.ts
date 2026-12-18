import { z } from 'zod';

const optional = z
  .string()
  .optional()
  .transform((v) => (v === undefined || v === '' ? undefined : v));

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  PANTRY_DATA_KEY: optional,
  PANTRY_PUBLIC_URL: z.string().default('http://localhost:3000'),
  VAPID_PUBLIC_KEY: optional,
  VAPID_PRIVATE_KEY: optional,
  VAPID_SUBJECT: optional,
  SMTP_HOST: z.string().default('localhost'),
  SMTP_PORT: z.coerce.number().int().default(1025),
  SMTP_USER: optional,
  SMTP_PASSWORD: optional,
  SMTP_FROM: z.string().default('Pantry <pantry@example.com>'),
  EMAIL_WEBHOOK_SECRET: optional,
  WHATSAPP_APP_SECRET: optional,
  WHATSAPP_TOKEN: optional,
  WHATSAPP_API_VERSION: z.string().default('v21.0'),
  WHATSAPP_VERIFY_TOKEN: optional,
  ELEVENLABS_API_KEY: optional,
  ELEVENLABS_AGENT_ID: optional,
  GOOGLE_VISION_API_KEY: optional,
  OPENAI_API_KEY: optional,
  OPENAI_MODEL: optional,
  PANTRY_INSECURE_COOKIES: optional.transform((v) => v === '1' || v === 'true'),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

/** Typed, validated environment. Throws with every problem listed when invalid. */
export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment: ${problems}`);
  }
  cached = parsed.data;
  return cached;
}

/** Test hook: forget the cached environment after changing process.env. */
export function resetEnvCache(): void {
  cached = undefined;
}
