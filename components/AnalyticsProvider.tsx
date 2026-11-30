'use client';

import { Suspense, useCallback, useEffect, useRef } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { Analytics, type BeforeSendEvent } from '@vercel/analytics/next';
import { capturePageview, initPostHog, isAdminPath } from '@/lib/analytics';
import type { Lang } from '@/lib/types';

function PostHogPageView({ lang }: { lang: Lang }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const lastUrlRef = useRef<string | null>(null);

  useEffect(() => {
    // Ensure PostHog is ready on first load (including /admin so export events still fire).
    initPostHog();
  }, []);

  useEffect(() => {
    if (!pathname || isAdminPath(pathname)) {
      lastUrlRef.current = null;
      return;
    }
    const qs = searchParams?.toString();
    const url = `${window.location.origin}${pathname}${qs ? `?${qs}` : ''}`;
    if (lastUrlRef.current === url) return;
    lastUrlRef.current = url;
    capturePageview(url, lang);
  }, [pathname, searchParams, lang]);

  return null;
}

export default function AnalyticsProvider({ lang }: { lang: Lang }) {
  const handleBeforeSend = useCallback((event: BeforeSendEvent): BeforeSendEvent | null => {
    if (event.type === 'pageview' && isAdminPath(event.url)) {
      return null;
    }
    return event;
  }, []);

  return (
    <>
      <Analytics beforeSend={handleBeforeSend} />
      <Suspense fallback={null}>
        <PostHogPageView lang={lang} />
      </Suspense>
    </>
  );
}
