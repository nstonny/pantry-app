import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, inArray, lt } from 'drizzle-orm';
import { NextResponse, type NextRequest } from 'next/server';
import { db } from '../db/client';
import { adminAudit, adminSession, adminUser, unlockAttempt } from '../db/schema';
import { env } from '../env';
import { ApiError, errorResponse } from '../http';
import { afterFailure, retryAfterSeconds, type AttemptState } from '../access/policy';
import { verifyPassword } from './password';

/**
 * Admin sign-in, ported from gildepilot (services/api/internal/auth/auth.go, SafeReturnTo and the
 * session cookie; apps/web/src/lib/session.ts, the X-Requested-With guard). The Go/Keycloak flow is replaced by username +
 * password in Pantry's own database. The browser holds only an opaque random token in an HttpOnly
 * cookie; the database stores its SHA-256. Sessions last 12 hours and end on sign-out.
 */

export const ADMIN_COOKIE = 'pantry_admin';
export const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
/** Custom header every state-changing admin request must carry (same as gildepilot's guard). */
export const CSRF_HEADER = 'x-requested-with';
export const CSRF_VALUE = 'pantry-admin';

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/** Only same-origin relative paths may be used as the post-sign-in destination (no open redirect). */
export function safeReturnTo(p: string | null | undefined): string {
  if (
    !p ||
    !p.startsWith('/') ||
    p.startsWith('//') ||
    p.startsWith('/\\') ||
    /[\r\n]/.test(p) ||
    !(p === '/admin' || p.startsWith('/admin/'))
  )
    return '/admin';
  return p;
}

export type AdminRow = typeof adminUser.$inferSelect;

export async function validAdminSession(
  token: string | undefined,
  now = new Date(),
): Promise<AdminRow | null> {
  if (!token) return null;
  const [row] = await db()
    .select({ admin: adminUser })
    .from(adminSession)
    .innerJoin(adminUser, eq(adminUser.id, adminSession.adminId))
    .where(and(eq(adminSession.tokenHash, hashToken(token)), gt(adminSession.expiresAt, now)))
    .limit(1);
  return row?.admin ?? null;
}

export async function adminFromRequest(req: NextRequest): Promise<AdminRow | null> {
  return validAdminSession(req.cookies.get(ADMIN_COOKIE)?.value);
}

// --- sign-in with rate limiting ------------------------------------------------------------

export type SignInResult =
  | { kind: 'ok'; token: string; admin: AdminRow }
  | { kind: 'wrong' }
  | { kind: 'locked'; retryAfter: number };

const keys = (username: string, ip: string) => [
  `admin-user:${username.toLowerCase()}`,
  `admin-ip:${ip}`,
];

async function load(ks: string[]) {
  const rows = await db().select().from(unlockAttempt).where(inArray(unlockAttempt.key, ks));
  return new Map(rows.map((r) => [r.key, { failures: r.failures, lockedUntil: r.lockedUntil }]));
}

// A hash of nothing in particular, so a missing username costs as much time as a wrong password.
const DUMMY_HASH =
  'argon2id$19456$2$1$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';

/** Username + password check: 5 wrong attempts per username or IP lock it for 15 minutes. */
export async function signIn(
  username: string,
  password: string,
  ip: string,
  now = new Date(),
): Promise<SignInResult> {
  const ks = keys(username, ip);
  const attempts = await load(ks);
  const wait = Math.max(0, ...[...attempts.values()].map((s) => retryAfterSeconds(s, now)));
  if (wait > 0) return { kind: 'locked', retryAfter: wait };

  const [admin] = await db().select().from(adminUser).where(eq(adminUser.username, username));
  const ok = await verifyPassword(password, admin?.passwordHash ?? DUMMY_HASH);
  if (!admin || !ok) {
    const states: AttemptState[] = [];
    for (const key of ks) {
      const next = afterFailure(attempts.get(key), now);
      states.push(next);
      await db()
        .insert(unlockAttempt)
        .values({ key, failures: next.failures, lockedUntil: next.lockedUntil, lastFailedAt: now })
        .onConflictDoUpdate({
          target: unlockAttempt.key,
          set: { failures: next.failures, lockedUntil: next.lockedUntil, lastFailedAt: now },
        });
    }
    console.warn(`admin sign-in failed for "${username}" from ${ip}`);
    const retry = Math.max(...states.map((s) => retryAfterSeconds(s, now)));
    return retry > 0 ? { kind: 'locked', retryAfter: retry } : { kind: 'wrong' };
  }
  await db()
    .update(unlockAttempt)
    .set({ failures: 0, lockedUntil: null })
    .where(inArray(unlockAttempt.key, ks));
  const token = randomBytes(32).toString('base64url');
  await db()
    .insert(adminSession)
    .values({
      tokenHash: hashToken(token),
      adminId: admin.id,
      expiresAt: new Date(now.getTime() + SESSION_TTL_MS),
    });
  await db().delete(adminSession).where(lt(adminSession.expiresAt, now));
  await audit(admin, null, 'auth.sign_in');
  return { kind: 'ok', token, admin };
}

/** Ends the session on the server, not just in the browser. */
export async function signOut(token: string | undefined): Promise<void> {
  if (!token) return;
  await db()
    .delete(adminSession)
    .where(eq(adminSession.tokenHash, hashToken(token)));
}

export function setAdminCookie(res: NextResponse, token: string): void {
  res.cookies.set(ADMIN_COOKIE, token, {
    httpOnly: true,
    secure: !env().PANTRY_INSECURE_COOKIES,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_MS / 1000,
  });
}

export function clearAdminCookie(res: NextResponse): void {
  res.cookies.set(ADMIN_COOKIE, '', {
    httpOnly: true,
    secure: !env().PANTRY_INSECURE_COOKIES,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

// --- audit log -----------------------------------------------------------------------------

export async function audit(
  admin: Pick<AdminRow, 'id' | 'username'>,
  business: { id: string; name: string } | null,
  action: string,
  detail?: Record<string, unknown>,
): Promise<void> {
  await db()
    .insert(adminAudit)
    .values({
      adminId: admin.id,
      adminName: admin.username,
      businessId: business?.id ?? null,
      businessName: business?.name ?? '',
      action,
      detail: detail ?? null,
    });
}

// --- route wrapper -------------------------------------------------------------------------

type Ctx<P> = { params: Promise<P> };
type AdminHandler<P> = (req: NextRequest, ctx: Ctx<P>, admin: AdminRow) => Promise<Response>;

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Wraps an admin API route: 401 without a valid admin session (the same answer whatever the
 * resource), 403 when a state-changing request lacks the CSRF header. A customer device cookie is
 * never looked at here, so a customer PIN cannot reach admin APIs.
 */
export function adminRoute<P = Record<string, never>>(
  handler: AdminHandler<P>,
  options: { public?: boolean } = {},
) {
  return async (req: NextRequest, ctx: Ctx<P>): Promise<Response> => {
    try {
      if (!SAFE_METHODS.has(req.method) && req.headers.get(CSRF_HEADER) !== CSRF_VALUE)
        throw new ApiError(403, 'forbidden');
      if (options.public) return await handler(req, ctx, undefined as unknown as AdminRow);
      const admin = await adminFromRequest(req);
      if (!admin) throw new ApiError(401, 'unauthorized');
      return await handler(req, ctx, admin);
    } catch (err) {
      if (err instanceof ApiError) return errorResponse(err);
      console.error(err);
      return errorResponse(new ApiError(500, 'unknown'));
    }
  };
}
