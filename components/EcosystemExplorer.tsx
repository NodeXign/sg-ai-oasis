'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import type {
  EcosystemTrack,
  EnrichedEcosystemCommunity,
  EnrichedEcosystemProduct,
  Lang,
} from '@/lib/types';
import { getDict } from '@/lib/i18n';
import { trackEvent } from '@/lib/analytics';

type TrackFilter = 'all' | EcosystemTrack;

const GITHUB_SUBMIT_URL =
  'https://github.com/NodeXign/sg-ai-oasis/issues/new?title=Ecosystem+Listing+%2F+Partnership+Request';

function Monogram({ name, logoUrl }: { name: string; logoUrl?: string | null }) {
  if (logoUrl) {
    return (
      <div className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-lg border border-[var(--border)] bg-white p-1.5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logoUrl} alt={`${name} logo`} className="h-full w-full object-contain" />
      </div>
    );
  }
  const letters = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <div
      aria-hidden
      className="grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-[var(--border)] bg-[#fafafa] text-xs font-semibold tracking-tight text-[var(--foreground)]"
    >
      {letters || 'AI'}
    </div>
  );
}

export default function EcosystemExplorer({
  lang,
  products,
  communities,
  totalUpcomingEvents,
}: {
  lang: Lang;
  products: EnrichedEcosystemProduct[];
  communities: EnrichedEcosystemCommunity[];
  totalUpcomingEvents: number;
}) {
  const t = getDict(lang).ecosystem;
  const [track, setTrack] = useState<TrackFilter>('all');
  const [query, setQuery] = useState('');

  const q = query.trim().toLowerCase();

  const filteredProducts = useMemo(() => {
    if (!q) return products;
    return products.filter((p) =>
      [p.name, p.categoryEn, p.categoryZh, p.summaryEn, p.summaryZh, p.hq ?? '', ...p.tags]
        .join(' ')
        .toLowerCase()
        .includes(q),
    );
  }, [products, q]);

  const filteredCommunities = useMemo(() => {
    if (!q) return communities;
    return communities.filter((c) =>
      [
        c.name,
        c.kindEn,
        c.kindZh,
        c.summaryEn,
        c.summaryZh,
        c.founderName ?? '',
        c.founderRoleEn ?? '',
        c.founderRoleZh ?? '',
        ...c.collaborationTopicsEn,
        ...c.collaborationTopicsZh,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q),
    );
  }, [communities, q]);

  const switchTrack = (next: TrackFilter) => {
    setTrack(next);
    trackEvent('ecosystem_track_change', { lang, track: next });
  };

  const showProducts = track === 'all' || track === 'products';
  const showCommunities = track === 'all' || track === 'communities';
  const isEmpty =
    (showProducts ? filteredProducts.length : 0) + (showCommunities ? filteredCommunities.length : 0) === 0;

  return (
    <div className="space-y-14">
      {/* Hero */}
      <section>
        <p className="eyebrow">{t.eyebrow}</p>
        <h1 className="h-display mt-3 max-w-3xl !text-[30px] sm:!text-[40px]">{t.title}</h1>
        <p className="mt-3 max-w-2xl text-[15px] text-muted sm:text-[17px]">{t.lead}</p>

        <dl className="mt-8 grid max-w-2xl grid-cols-3 gap-4 border-t border-[var(--border)] pt-5">
          <div>
            <dd className="text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">
              {products.length}
            </dd>
            <dt className="mt-1 text-[13px] leading-snug text-muted">{t.statProducts}</dt>
          </div>
          <div>
            <dd className="text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">
              {communities.length}
            </dd>
            <dt className="mt-1 text-[13px] leading-snug text-muted">{t.statCommunities}</dt>
          </div>
          <div>
            <dd className="text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">
              {totalUpcomingEvents}
            </dd>
            <dt className="mt-1 text-[13px] leading-snug text-muted">{t.statEvents}</dt>
          </div>
        </dl>
      </section>

      {/* Track switcher + search */}
      <section className="flex flex-wrap items-center justify-between gap-3">
        <div className="tabs !h-auto max-w-full flex-wrap gap-0.5 sm:!h-9 sm:flex-nowrap" role="tablist" aria-label={t.title}>
          {(['all', 'products', 'communities'] as const).map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={track === key}
              onClick={() => switchTrack(key)}
              className={`tab shrink-0 whitespace-nowrap py-1.5 sm:py-0 ${
                track === key ? '!bg-white !text-[var(--foreground)] shadow-sm' : ''
              }`}
            >
              {t.tabs[key]}
            </button>
          ))}
        </div>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t.searchPlaceholder}
          aria-label={t.searchPlaceholder}
          className="input sm:w-80"
        />
      </section>

      {isEmpty && <p className="card p-6 text-sm text-muted">{t.empty}</p>}

      {/* Track 1: AI Products */}
      {showProducts && filteredProducts.length > 0 && (
        <section>
          <div className="border-b border-[var(--border)] pb-3">
            <p className="eyebrow text-[var(--primary)]">{t.track1Eyebrow}</p>
            <h2 className="h-section mt-1">{t.track1Title}</h2>
            <p className="mt-1.5 max-w-2xl text-sm text-muted">{t.track1Lead}</p>
          </div>
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            {filteredProducts.map((p) => (
              <article key={p.id} className="card hover-card flex flex-col justify-between p-5">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <Monogram name={p.name} logoUrl={p.logoUrl} />
                      <div>
                        <h3 className="text-[16px] font-semibold leading-snug">{p.name}</h3>
                        <p className="text-xs text-muted">{lang === 'zh' ? p.categoryZh : p.categoryEn}</p>
                      </div>
                    </div>
                    {p.featured && <span className="badge badge-primary">{t.featuredBadge}</span>}
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-muted">
                    {lang === 'zh' ? p.summaryZh : p.summaryEn}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {p.tags.map((tag) => (
                      <span key={tag} className="badge badge-muted">
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3.5">
                  <div>
                    {p.companyId && p.openRolesCount > 0 ? (
                      <Link
                        href={`/${lang}/jobs?company=${p.companyId}`}
                        onClick={() =>
                          trackEvent('ecosystem_item_click', { lang, track: 'products', id: p.id, target: 'jobs' })
                        }
                        className="link text-[13px] font-medium"
                      >
                        {t.openRoles(p.openRolesCount)} →
                      </Link>
                    ) : (
                      <span className="text-xs text-muted">{p.hq ?? 'Singapore'}</span>
                    )}
                  </div>
                  <a
                    href={p.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() =>
                      trackEvent('ecosystem_item_click', { lang, track: 'products', id: p.id, target: 'external' })
                    }
                    className="btn btn-sm"
                  >
                    {t.visit} <span aria-hidden>↗</span>
                  </a>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Track 2: AI Communities & Founders */}
      {showCommunities && filteredCommunities.length > 0 && (
        <section>
          <div className="border-b border-[var(--border)] pb-3">
            <p className="eyebrow text-[var(--primary)]">{t.track2Eyebrow}</p>
            <h2 className="h-section mt-1">{t.track2Title}</h2>
            <p className="mt-1.5 max-w-2xl text-sm text-muted">{t.track2Lead}</p>
          </div>
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            {filteredCommunities.map((c) => {
              const topics = lang === 'zh' ? c.collaborationTopicsZh : c.collaborationTopicsEn;
              const founderRole = lang === 'zh' ? c.founderRoleZh : c.founderRoleEn;
              return (
                <article key={c.id} className="card hover-card flex flex-col justify-between p-5">
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <Monogram name={c.name} logoUrl={c.logoUrl} />
                        <div>
                          <h3 className="text-[16px] font-semibold leading-snug">{c.name}</h3>
                          <p className="text-xs text-muted">{lang === 'zh' ? c.kindZh : c.kindEn}</p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {c.featured && <span className="badge badge-primary">{t.featuredBadge}</span>}
                        <span className="badge">
                          {c.partnerStatus === 'partner' ? t.partnerBadge : t.listedBadge}
                        </span>
                      </div>
                    </div>

                    <p className="mt-3 text-sm leading-relaxed text-muted">
                      {lang === 'zh' ? c.summaryZh : c.summaryEn}
                    </p>

                    {/* Founder / Organiser slot */}
                    <div className="mt-3.5 rounded-md border border-[var(--border)] bg-[#fafafa] px-3 py-2 text-[13px]">
                      <span className="text-muted">{t.founderLabel}: </span>
                      {c.founderName ? (
                        c.founderUrl ? (
                          <a
                            href={c.founderUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="link font-medium"
                          >
                            {c.founderName}
                            {founderRole ? ` · ${founderRole}` : ''} ↗
                          </a>
                        ) : (
                          <span className="font-medium">
                            {c.founderName}
                            {founderRole ? ` · ${founderRole}` : ''}
                          </span>
                        )
                      ) : (
                        <span className="text-muted">{t.founderTbd}</span>
                      )}
                    </div>

                    {/* Collaboration topics */}
                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      <span className="text-xs text-muted">{t.collabLabel}:</span>
                      {topics.map((topic) => (
                        <span key={topic} className="badge badge-muted">
                          {topic}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3.5">
                    <div>
                      {c.upcomingEventsCount > 0 ? (
                        <Link
                          href={`/${lang}/events`}
                          onClick={() =>
                            trackEvent('ecosystem_item_click', {
                              lang,
                              track: 'communities',
                              id: c.id,
                              target: 'events',
                            })
                          }
                          className="link text-[13px] font-medium"
                        >
                          {t.upcomingEvents(c.upcomingEventsCount)} →
                        </Link>
                      ) : (
                        <Link href={`/${lang}/events`} className="text-xs text-muted hover:underline">
                          {t.ctaEvents} →
                        </Link>
                      )}
                    </div>
                    <a
                      href={c.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() =>
                        trackEvent('ecosystem_item_click', {
                          lang,
                          track: 'communities',
                          id: c.id,
                          target: 'external',
                        })
                      }
                      className="btn btn-sm"
                    >
                      {t.visit} <span aria-hidden>↗</span>
                    </a>
                  </div>
                </article>
              );
            })}
          </div>
          <p className="mt-3 text-xs text-muted">{t.logoNote}</p>
        </section>
      )}

      {/* Overseas Partnership Gateway */}
      <section className="card bg-[#fafafa] p-6 sm:p-8">
        <h2 className="h-section">{t.partnerTitle}</h2>
        <p className="mt-2 max-w-2xl text-sm text-muted sm:text-[15px]">{t.partnerLead}</p>

        <ul className="mt-6 grid gap-3 sm:grid-cols-3">
          {t.pillars.map((pillar) => (
            <li key={pillar.title} className="card p-4">
              <h3 className="text-[15px] font-semibold">{pillar.title}</h3>
              <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{pillar.body}</p>
            </li>
          ))}
        </ul>

        <div className="mt-6 flex flex-wrap gap-2.5">
          <a
            href={GITHUB_SUBMIT_URL}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() =>
              trackEvent('ecosystem_item_click', { lang, track: 'partnership', id: 'submit', target: 'github' })
            }
            className="btn btn-primary"
          >
            {t.ctaSubmit} <span aria-hidden>↗</span>
          </a>
          <Link href={`/${lang}/events`} className="btn">
            {t.ctaEvents}
          </Link>
        </div>
      </section>
    </div>
  );
}
