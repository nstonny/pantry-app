import { NextResponse } from 'next/server';
import { adminRoute } from '@/server/admin/auth';

export const GET = adminRoute(async (_req, _ctx, admin) =>
  NextResponse.json({ username: admin.username, display_name: admin.displayName }),
);
