import { NextResponse } from 'next/server';
import { getBusiness } from '@/server/business';
import { parseJson, route } from '@/server/http';
import { setLocaleCookie } from '@/server/access/service';
import { settingsView, SettingsInput, updateSettings } from '@/server/services/setup';

export const GET = route(async () => NextResponse.json(settingsView(await getBusiness())));

export const PATCH = route(async (req) => {
  const view = await updateSettings(await parseJson(req, SettingsInput));
  const res = NextResponse.json(view);
  setLocaleCookie(res, view.locale);
  return res;
});
