import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ADMIN_COOKIE, validAdminSession, type AdminRow } from './auth';

/** For admin pages: the signed-in admin, or a redirect to the admin sign-in (defence in depth). */
export async function requireAdmin(): Promise<AdminRow> {
  const admin = await validAdminSession((await cookies()).get(ADMIN_COOKIE)?.value);
  if (!admin) redirect('/admin/sign-in');
  return admin;
}
