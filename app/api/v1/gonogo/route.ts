import { NextRequest, NextResponse } from 'next/server';
import {
  CACHE_HEADERS_NO_STORE,
  CACHE_HEADERS_PUBLIC_GET,
  CORS_HEADERS,
  PublicApiError,
  evaluateEventGoNoGo,
  parseLang,
  type WeightInput,
} from '@/lib/public-api';

export const dynamic = 'force-dynamic';

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

function numParam(v: string | null): number | undefined {
  if (v == null || v.trim() === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const keywordsRaw = sp.get('keywords') ?? '';
    const presetKeywords = keywordsRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const wLearning = numParam(sp.get('wLearning'));
    const wNetworking = numParam(sp.get('wNetworking'));
    const wCareer = numParam(sp.get('wCareer'));
    const weights: WeightInput | undefined =
      wLearning !== undefined || wNetworking !== undefined || wCareer !== undefined
        ? { learning: wLearning, networking: wNetworking, career: wCareer }
        : undefined;

    const data = await evaluateEventGoNoGo({
      eventId: sp.get('eventId') ?? undefined,
      eventQuery: sp.get('eventQuery') ?? undefined,
      presetKeywords,
      weights,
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
    console.error('[api/v1/gonogo GET] unexpected error', err);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500, headers: { ...CORS_HEADERS, ...CACHE_HEADERS_NO_STORE } },
    );
  }
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    const parsed = await req.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new PublicApiError(400, 'Request body must be a JSON object.');
    }
    body = parsed as Record<string, unknown>;
  } catch (err) {
    if (err instanceof PublicApiError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.status, headers: { ...CORS_HEADERS, ...CACHE_HEADERS_NO_STORE } },
      );
    }
    return NextResponse.json(
      { error: 'Invalid JSON request body.' },
      { status: 400, headers: { ...CORS_HEADERS, ...CACHE_HEADERS_NO_STORE } },
    );
  }

  try {
    const presetKeywords = Array.isArray(body.presetKeywords)
      ? body.presetKeywords.filter((x): x is string => typeof x === 'string')
      : undefined;
    const customKeywords = Array.isArray(body.customKeywords)
      ? body.customKeywords.filter((x): x is string => typeof x === 'string')
      : undefined;
    const rawWeights =
      body.weights && typeof body.weights === 'object' && !Array.isArray(body.weights)
        ? (body.weights as WeightInput)
        : undefined;

    const data = await evaluateEventGoNoGo({
      eventId: typeof body.eventId === 'string' ? body.eventId : undefined,
      eventQuery: typeof body.eventQuery === 'string' ? body.eventQuery : undefined,
      presetKeywords,
      customKeywords,
      weights: rawWeights,
      lang: parseLang(body.lang, 'en'),
    });

    return NextResponse.json(data, {
      status: 200,
      headers: { ...CORS_HEADERS, ...CACHE_HEADERS_NO_STORE },
    });
  } catch (err) {
    if (err instanceof PublicApiError) {
      return NextResponse.json(
        { error: err.message, ...(err.details ? { details: err.details } : {}) },
        { status: err.status, headers: { ...CORS_HEADERS, ...CACHE_HEADERS_NO_STORE } },
      );
    }
    console.error('[api/v1/gonogo POST] unexpected error', err);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500, headers: { ...CORS_HEADERS, ...CACHE_HEADERS_NO_STORE } },
    );
  }
}
