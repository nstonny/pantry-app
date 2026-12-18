import { requireAdmin } from '@/server/admin/session';
import { AdminShell } from './AdminShell';

export const dynamic = 'force-dynamic';

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  return <AdminShell username={admin.username}>{children}</AdminShell>;
}
