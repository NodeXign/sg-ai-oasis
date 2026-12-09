import { NextRequest, NextResponse } from 'next/server';
import {
  CACHE_HEADERS_NO_STORE,
  CACHE_HEADERS_PUBLIC_GET,
  CORS_HEADERS,
  PublicApiError,
  clampInt,
  parseLang,
  queryUpcomingEvents,
} from '@/lib/public-api';

export const dynamic = 'force-dynamic';

const isTruthy = (v: string | null) => v === 'true' || v === '1';

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const data = await queryUpcomingEvents({
      days: clampInt(sp.get('days'), 1, 60, 7),
      q: sp.get('q') ?? undefined,
      hiringOnly: isTruthy(sp.get('hiringOnly')),
      freeOnly: isTruthy(sp.get('freeOnly')),
      inPersonOnly: isTruthy(sp.get('inPersonOnly')),
      sourceId: sp.get('sourceId') ?? undefined,
      limit: clampInt(sp.get('limit'), 1, 100, 25),
      lang: parseLang(sp.get('lang'), 'en'),
    });

    return NextResponse.json(data, {
      status: 200,
      headers: { ...CORS_HEADERS, ...CACHE_HEADERS_PUBLIC_GET },
    });
  } catch (err) {
    if (err instanceof PublicApiError) {
      return NextResponse.json(
        { error: err.message, ...(err.details ? { details: err.details } : {}) },
        { status: err.status, headers: { ...CORS_HEADERS, ...CACHE_HEADERS_NO_STORE } },
      );
    }
    console.error('[api/v1/events] unexpected error', err);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500, headers: { ...CORS_HEADERS, ...CACHE_HEADERS_NO_STORE } },
    );
  }
}
