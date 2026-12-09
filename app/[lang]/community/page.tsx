import Link from 'next/link';
import type { Lang } from '@/lib/types';
import { getDict } from '@/lib/i18n';
import { eventSources, getUpcomingEvents } from '@/lib/events';
import { getJobsData, openRolesByCompany } from '@/lib/jobs';
import SiteHeader from '@/components/SiteHeader';
import CommunityConnectorPanel from '@/components/CommunityConnectorPanel';

export const revalidate = 1800;

export default async function CommunityPage({ params }: { params: { lang: Lang } }) {
  const lang = params.lang;
  const dict = getDict(lang);
  const t = dict.community;
  const p = t.partners;

  const [events, jobsData] = await Promise.all([getUpcomingEvents(7), getJobsData()]);
  const openRoles = openRolesByCompany(jobsData.jobs);

  const stats = [
    { value: events.length, label: t.statEvents },
    { value: jobsData.jobs.length, label: t.statJobs },
    { value: Object.keys(openRoles).length, label: t.statCompanies },
    { value: eventSources.length, label: t.statSources },
  ];

  return (
    <>
      <SiteHeader lang={lang} active="community" />
      <main>
        {/* Hero */}
        <section className="container-page pb-10 pt-12 sm:pb-12 sm:pt-16">
          <p className="eyebrow">{t.eyebrow}</p>
          <h1 className="h-display mt-3 max-w-3xl">{t.title}</h1>
          <p className="mt-4 max-w-2xl text-base text-muted sm:text-[17px]">{t.lead}</p>
          <div className="mt-7 flex flex-wrap gap-2.5">
            <a href="#connector" className="btn btn-primary btn-lg">
              {t.ctaConnector}
            </a>
            <a href="#partners" className="btn btn-lg">
              {t.ctaPartners}
            </a>
          </div>
          <dl className="mt-9 grid max-w-3xl grid-cols-2 gap-4 border-t border-[var(--border)] pt-6 sm:grid-cols-4">
            {stats.map((s) => (
              <div key={s.label}>
                <dd className="text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">{s.value}</dd>
                <dt className="mt-1 text-[13px] leading-snug text-muted">{s.label}</dt>
              </div>
            ))}
          </dl>
        </section>

        {/* Section 1: MCP / OpenAPI / Agent Skill Connector */}
        <section id="connector" className="container-page scroll-mt-20">
          <CommunityConnectorPanel lang={lang} />
        </section>

        {/* Section 2: Local AI Communities & Partnerships */}
        <section id="partners" className="mt-16 scroll-mt-20 border-t border-[var(--border)] bg-[#fafafa] py-14 sm:mt-20 sm:py-16">
          <div className="container-page">
            <p className="eyebrow">{p.eyebrow}</p>
            <h2 className="h-section mt-2 max-w-2xl">{p.title}</h2>
            <p className="mt-2 max-w-2xl text-muted">{p.lead}</p>

            {/* Knowledge Graph Preview Callout */}
            <div className="mt-6 rounded-lg border border-dashed border-[#b8cefe] bg-[var(--primary-soft)]/50 px-4 py-3.5 text-[13px]">
              <p className="font-semibold text-[var(--primary)]">{p.graphNoticeTitle}</p>
              <p className="mt-0.5 text-[var(--foreground)]">{p.graphNoticeBody}</p>
            </div>

            {/* Two Tracks */}
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              {p.tracks.map((track) => (
                <div key={track.tag} className="card flex flex-col justify-between p-5">
                  <div>
                    <span className="badge badge-primary">{track.tag}</span>
                    <h3 className="mt-3 text-base font-semibold">{track.title}</h3>
                    <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{track.body}</p>
                  </div>
                  <div className="mt-4 pt-2">
                    <Link href={track.href} className="link text-[13px] font-medium">
                      {track.cta}
                    </Link>
                  </div>
                </div>
              ))}
            </div>

            {/* Verified Open Community Calendars */}
            <div className="mt-12">
              <h3 className="text-base font-semibold">{p.sourcesTitle}</h3>
              <p className="mt-1 max-w-2xl text-[13px] text-muted">{p.sourcesLead}</p>
              <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {eventSources.map((src) => (
                  <li key={src.id} className="card hover-card flex flex-col justify-between p-4">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-sm font-semibold">{src.name}</span>
                        <span className="badge badge-muted shrink-0">
                          {src.aiFilter ? p.sourceAiLabel : p.sourceOpenLabel}
                        </span>
                      </div>
                      <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
                        {lang === 'zh' ? src.descZh : src.descEn}
                      </p>
                    </div>
                    <div className="mt-3 pt-1">
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="link text-xs font-medium"
                      >
                        {src.url.replace(/^https?:\/\//, '')} ↗
                      </a>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            {/* Partner Onboarding Card */}
            <div className="card mt-10 flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
              <div className="max-w-2xl">
                <h3 className="text-base font-semibold">{p.joinTitle}</h3>
                <p className="mt-1 text-[13px] leading-relaxed text-muted">{p.joinBody}</p>
                <p className="mt-2 text-xs text-muted">{p.disclaimer}</p>
              </div>
              <a
                href={p.joinHref}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-primary shrink-0"
              >
                {p.joinBtn}
              </a>
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
