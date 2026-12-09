import posthog from 'posthog-js';
import { track as vercelTrack } from '@vercel/analytics';

export type AnalyticsEventName =
  | 'gonogo_batch_flip'
  | 'gonogo_drawer_open'
  | 'gonogo_drawer_flip'
  | 'gonogo_decision_saved'
  | 'gonogo_reflection_saved'
  | 'event_register_click'
  | 'map_event_select'
  | 'map_view_toggle'
  | 'map_evaluate_click'
  | 'jobs_filter_change'
  | 'job_apply_click'
  | 'admin_export_render'
  | 'admin_export_download'
  | 'admin_export_copy_caption'
  | 'ecosystem_track_change'
  | 'ecosystem_item_click';

export type AnalyticsProps = Record<string, string | number | boolean | null | undefined>;

let posthogInitialized = false;

/**
 * Returns true for `/admin`, `/zh/admin`, `/en/admin` and nested admin sub-routes,
 * whether passed a relative path or a full URL.
 */
export function isAdminPath(urlOrPath: string): boolean {
  let pathname = urlOrPath;
  try {
    pathname = new URL(urlOrPath, 'https://local.invalid').pathname;
  } catch {
    pathname = urlOrPath.split(/[?#]/)[0] || '';
  }
  return /^\/(?:zh|en)\/admin(?:\/|$)/i.test(pathname) || /^\/admin(?:\/|$)/i.test(pathname);
}

/**
 * Lazily initializes PostHog Cloud on the client when `NEXT_PUBLIC_POSTHOG_KEY` is configured.
 * Drops `$pageview` and `$pageleave` events on `/admin` routes while allowing explicit actions.
 */
export function initPostHog(): boolean {
  if (typeof window === 'undefined') return false;
  if (posthogInitialized) return true;

  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim();
  if (!key) return false;

  try {
    posthog.init(key, {
      api_host: process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim() || 'https://us.i.posthog.com',
      person_profiles: 'identified_only',
      capture_pageview: false,
      capture_pageleave: true,
      autocapture: false,
      before_send: (event) => {
        if (!event) return null;
        if (event.event === '$pageview' || event.event === '$pageleave') {
          const eventUrl = String(event.properties?.$current_url ?? event.properties?.$pathname ?? '');
          if (isAdminPath(eventUrl) || isAdminPath(window.location.pathname)) {
            return null;
          }
        }
        return event;
      },
    });
    posthogInitialized = true;
    return true;
  } catch {
    return false;
  }
}

/**
 * Captures a client-side route `$pageview` in PostHog for non-admin pages.
 */
export function capturePageview(url: string, lang?: string): void {
  if (typeof window === 'undefined' || isAdminPath(url)) return;
  try {
    if (!initPostHog()) return;
    posthog.capture('$pageview', {
      $current_url: url,
      ...(lang ? { lang } : {}),
    });
  } catch {
    // Analytics must never interrupt navigation.
  }
}

/**
 * Sends a structured product event to PostHog (and optionally Vercel Pro custom events).
 * Never throws or blocks user actions.
 */
export function trackEvent(name: AnalyticsEventName, props: AnalyticsProps = {}): void {
  if (typeof window === 'undefined') return;
  try {
    const cleaned: Record<string, string | number | boolean | null> = {};
    for (const [k, v] of Object.entries(props)) {
      if (v !== undefined) cleaned[k] = v;
    }

    if (initPostHog()) {
      posthog.capture(name, cleaned);
    }

    // Opt-in only for Vercel Pro accounts; Vercel Hobby rejects custom events with 403.
    if (process.env.NEXT_PUBLIC_VERCEL_CUSTOM_EVENTS === 'true') {
      const vercelProps: Record<string, string | number | boolean> = {};
      let count = 0;
      for (const [k, v] of Object.entries(cleaned)) {
        if (v !== null && count < 2) {
          vercelProps[k] = v;
          count++;
        }
      }
      vercelTrack(name, Object.keys(vercelProps).length ? vercelProps : undefined);
    }

    if (
      process.env.NODE_ENV === 'development' &&
      window.localStorage?.getItem('sg_analytics_debug') === '1'
    ) {
      console.debug('[analytics]', name, cleaned);
    }
  } catch {
    // Analytics must never interrupt user actions.
  }
}
