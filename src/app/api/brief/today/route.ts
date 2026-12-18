import { NextResponse } from 'next/server';
import { route } from '@/server/http';
import { renderedBriefToday } from '@/server/services/brief-view';

export const GET = route(async () => NextResponse.json(await renderedBriefToday()));
