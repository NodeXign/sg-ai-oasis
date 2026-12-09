import { NextRequest, NextResponse } from 'next/server';
import {
  CACHE_HEADERS_NO_STORE,
  CACHE_HEADERS_PUBLIC_GET,
  CORS_HEADERS,
  PublicApiError,
  clampInt,
  queryOpenJobs,
} from '@/lib/public-api';

export const dynamic = 'force-dynamic';

const isTruthy = (v: string | null) => v === 'true' || v === '1';

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const data = await queryOpenJobs({
      company: sp.get('company') ?? undefined,
      category: sp.get('category') ?? undefined,
      seniority: sp.get('seniority') ?? undefined,
      aiOnly: isTruthy(sp.get('aiOnly')),
      remoteGlobal: isTruthy(sp.get('remoteGlobal')),
      q: sp.get('q') ?? undefined,
      limit: clampInt(sp.get('limit'), 1, 100, 30),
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
    console.error('[api/v1/jobs] unexpected error', err);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500, headers: { ...CORS_HEADERS, ...CACHE_HEADERS_NO_STORE } },
    );
  }
}
