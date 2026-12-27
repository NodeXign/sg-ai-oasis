import { NextResponse } from 'next/server';
import {
  CACHE_HEADERS_PUBLIC_GET,
  CORS_HEADERS,
  SITE_URL,
} from '@/lib/public-api';

export const dynamic = 'force-dynamic';

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export function GET() {
  const manifest = {
    schema_version: 'v1',
    name_for_human: 'SG AI Oasis',
    name_for_model: 'sg_ai_oasis',
    description_for_human:
      'Discover live Singapore AI events, community calendars, verified open AI/tech roles, and Go/No-Go event scores.',
    description_for_model:
      'Strictly read-only access to SG AI Oasis data: upcoming Singapore AI events with MRT proximity, verified open AI & tech roles (Singapore and Remote Global), hiring companies attending upcoming events, and deterministic Go/No-Go event evaluations. Always preserve official event and job titles verbatim, include official registration or apply links, and note that attending an event does not guarantee a referral or interview.',
    auth: {
      type: 'none',
    },
    api: {
      type: 'openapi',
      url: `${SITE_URL}/api/openapi.json`,
      is_user_authenticated: false,
    },
    logo_url: `${SITE_URL}/stay-sg-icon-square.png`,
    contact_email: 'hello@sgaioasis.org',
    legal_info_url: 'https://github.com/NodeXign/sg-ai-oasis',
  };

  return NextResponse.json(manifest, {
    status: 200,
    headers: { ...CORS_HEADERS, ...CACHE_HEADERS_PUBLIC_GET },
  });
}
