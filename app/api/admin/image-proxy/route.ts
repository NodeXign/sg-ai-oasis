import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Strictly allowlisted event-poster & community-logo CDN hosts for browser/Playwright PNG rendering (zero SSRF)
const ALLOWED_HOSTS = new Set([
  'images.lumacdn.com',
  'social-images.lu.ma',
  'cdn.lu.ma',
  'luma.com',
  'res.cloudinary.com',
  'img.evbuc.com',
  'cdn.evbuc.com',
  'www.eventbrite.sg',
  'secure.meetupstatic.com',
  'www.meetup.com',
  'cdn.peatix.com',
  'peatix.com',
  'central.sginnovate.com',
  'www.sginnovate.com',
  'images.aitinkerers.org',
  'images.unsplash.com',
]);

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const rawUrl = searchParams.get('url')?.trim();
  if (!rawUrl) {
    return NextResponse.json({ error: 'Missing url parameter' }, { status: 400 });
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return NextResponse.json({ error: 'Invalid url' }, { status: 400 });
  }

  if (parsed.protocol !== 'https:' || !ALLOWED_HOSTS.has(parsed.hostname.toLowerCase())) {
    return NextResponse.json({ error: 'Host not allowlisted' }, { status: 403 });
  }

  try {
    const upstream = await fetch(parsed.toString(), {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; sg-ai-oasis/1.0)',
        Accept: 'image/*,*/*;q=0.8',
      },
      signal: AbortSignal.timeout(10000),
    });
    if (!upstream.ok) {
      return new NextResponse(null, { status: upstream.status });
    }
    const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
    const looksLikeImagePath = /\.(ico|png|jpe?g|webp|gif|svg)$/i.test(parsed.pathname);
    if (!contentType.startsWith('image/') && !looksLikeImagePath) {
      return NextResponse.json({ error: 'Upstream is not an image' }, { status: 415 });
    }
    const finalType = contentType.startsWith('image/')
      ? contentType
      : parsed.pathname.toLowerCase().endsWith('.ico')
        ? 'image/x-icon'
        : 'image/jpeg';
    const buf = await upstream.arrayBuffer();
    return new NextResponse(buf, {
      status: 200,
      headers: {
        'Content-Type': finalType,
        'Cache-Control': 'public, max-age=3600',
        'Access-Control-Allow-Origin': '*',
      },
    });
  } catch {
    return new NextResponse(null, { status: 502 });
  }
}
