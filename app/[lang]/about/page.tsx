import type { Metadata } from 'next';
import Link from 'next/link';
import type { Lang } from '@/lib/types';
import { getDict, isLang } from '@/lib/i18n';
import { eventSources, getUpcomingEvents } from '@/lib/events';
import { getJobsData, openRolesByCompany } from '@/lib/jobs';
import SiteHeader from '@/components/SiteHeader';
import ShowcaseVideoPlayer, { type ShowcaseChapter } from '@/components/ShowcaseVideoPlayer';

export const revalidate = 1800;

export function generateMetadata({ params }: { params: { lang: string } }): Metadata {
  const lang = isLang(params.lang) ? params.lang : 'zh';
  const t = getDict(lang).about;
  return {
    title: t.metaTitle,
    description: t.metaDescription,
    keywords: [
      'SG AI Oasis',
      '人在坡岛',
      'Stay SG',
      '关于我们',
      'About SG AI Oasis',
      'Singapore AI events',
      'Singapore AI jobs',
      'MCP',
    ],
    openGraph: {
      title: t.metaTitle,
      description: t.metaDescription,
      siteName: 'SG AI Oasis',
      url: `/${lang}/about`,
      images: ['/videos/sg-ai-oasis-showcase-poster.png'],
    },
    alternates: {
      canonical: `/${lang}/about`,
      languages: {
        'zh-Hans': '/zh/about',
        en: '/en/about',
      },
    },
  };
}

export default async function AboutPage({ params }: { params: { lang: Lang } }) {
  const lang = params.lang;
  const t = getDict(lang).about;

  const [events45d, jobsData] = await Promise.all([
    getUpcomingEvents(45),
    getJobsData(),
  ]);
  const openRoles = openRolesByCompany(jobsData.jobs);

  const stats = [
    { value: events45d.length, label: t.statEvents },
    { value: eventSources.length, label: t.statSources },
    { value: jobsData.jobs.length.toLocaleString(), label: t.statJobs },
    { value: Object.keys(openRoles).length, label: t.statCompanies },
    { value: 6, label: t.statMcp },
  ];

  const chapters: ShowcaseChapter[] = t.chapters.map((ch) => ({
    seconds: ch.seconds,
    timeLabel: ch.timeLabel,
    title: ch.title,
    subtitle: ch.subtitle,
    href: `/${lang}${ch.route}`,
  }));

  return (
    <>
      <SiteHeader lang={lang} active="about" />
      <main>
        {/* Hero */}
        <section className="container-page pb-10 pt-12 sm:pb-12 sm:pt-16">
          <div className="flex items-center gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full border border-[#d4d4d4] bg-white p-1.5 shadow-[0_1px_3px_rgba(15,23,42,0.06)]">
              <img
                src="/stay-sg-logo.png"
                alt="Stay SG"
                className="h-full w-full object-contain"
              />
            </span>
            <p className="eyebrow">{t.eyebrow}</p>
          </div>
          <h1 className="h-display mt-4 max-w-3xl !text-[30px] sm:!text-[40px]">
            {t.title}
          </h1>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted sm:text-[17px]">
            {t.lead}
          </p>

          <dl className="mt-8 grid max-w-3xl grid-cols-2 gap-x-6 gap-y-4 border-t border-[var(--border)] pt-6 sm:grid-cols-5">
            {stats.map((s) => (
              <div key={s.label}>
                <dd className="text-2xl font-semibold tracking-tight tabular-nums sm:text-[26px]">
                  {s.value}
                </dd>
                <dt className="mt-1 text-[12px] leading-snug text-muted">{s.label}</dt>
              </div>
            ))}
          </dl>
        </section>

        {/* 60s Showcase Video */}
        <section className="mx-auto w-full max-w-[1200px] px-4 pb-16 sm:px-6 sm:pb-20">
          <div className="mb-5">
            <p className="eyebrow">{t.videoEyebrow}</p>
            <h2 className="h-section mt-1.5">{t.videoTitle}</h2>
            <p className="mt-1.5 max-w-2xl text-sm text-muted sm:text-[15px]">{t.videoLead}</p>
          </div>
          <ShowcaseVideoPlayer
            videoSrc="/videos/sg-ai-oasis-showcase.mp4"
            posterSrc="/videos/sg-ai-oasis-showcase-poster.png"
            chapters={chapters}
            jumpHint={t.videoJumpHint}
            openPageLabel={t.openPageLabel}
          />
        </section>

        {/* Five Core Modules */}
        <section className="border-y border-[var(--border)] bg-[#fafafa] py-14 sm:py-20">
          <div className="container-page">
            <p className="eyebrow">{t.featuresEyebrow}</p>
            <h2 className="h-section mt-1.5">{t.featuresTitle}</h2>
            <p className="mt-2 max-w-2xl text-muted">{t.featuresLead}</p>
            <ul className="mt-8 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {t.features.map((f, idx) => (
                <li
                  key={f.tag}
                  className={`card hover-card flex flex-col justify-between p-5 ${
                    idx === t.features.length - 1 ? 'sm:col-span-2 lg:col-span-2' : ''
                  }`}
                >
                  <div>
                    <p className="font-mono text-[11px] font-semibold tracking-wide text-[#1257FD]">
                      {f.tag}
                    </p>
                    <h3 className="mt-2 text-[16px] font-semibold leading-snug">
                      {f.title}
                    </h3>
                    <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
                      {f.body}
                    </p>
                  </div>
                  <Link
                    href={`/${lang}${f.route}`}
                    className="mt-4 inline-flex items-center gap-1 text-[13px] font-medium text-[#1257FD] hover:underline"
                  >
                    <span>{f.cta}</span>
                    <span aria-hidden>→</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* About Stay SG / 人在坡岛 */}
        <section className="container-page py-16 sm:py-20">
          <div className="max-w-2xl">
            <p className="eyebrow">{t.brandEyebrow}</p>
            <h2 className="h-section mt-1.5">{t.brandTitle}</h2>
            <p className="mt-2 text-base leading-relaxed text-muted sm:text-[16px]">
              {t.brandLead}
            </p>
          </div>

          <ul className="mt-8 grid gap-4 sm:grid-cols-2">
            {t.pillars.map((p) => (
              <li key={p.num} className="card p-5 sm:p-6">
                <span className="font-mono text-xs font-semibold text-[#1257FD]">
                  {p.num}
                </span>
                <h3 className="mt-2 text-[16px] font-semibold leading-snug">
                  {p.title}
                </h3>
                <p className="mt-2 text-[14px] leading-relaxed text-muted">
                  {p.body}
                </p>
              </li>
            ))}
          </ul>

          {/* Follow & Connect bar */}
          <div className="card mt-8 flex flex-col justify-between gap-5 bg-[#fafafa] p-6 lg:flex-row lg:items-center">
            <div className="max-w-md">
              <h3 className="text-[16px] font-semibold">{t.followTitle}</h3>
              <p className="mt-1 text-[13px] leading-relaxed text-muted">{t.followLead}</p>
            </div>
            <div className="flex flex-wrap gap-2.5 lg:shrink-0 lg:flex-nowrap">
              <a
                href={t.xhsHref}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-primary whitespace-nowrap"
              >
                {t.xhsBtn} ↗
              </a>
              <a
                href="https://github.com/NodeXign/sg-ai-oasis"
                target="_blank"
                rel="noopener noreferrer"
                className="btn whitespace-nowrap"
              >
                {t.githubBtn} ↗
              </a>
              <Link href={`/${lang}/community`} className="btn whitespace-nowrap">
                {t.communityBtn} →
              </Link>
            </div>
          </div>
        </section>

        {/* Open Principles & Boundaries */}
        <section className="container-page pb-6">
          <div className="border-t border-[var(--border)] pt-14">
            <p className="eyebrow">{t.principlesEyebrow}</p>
            <h2 className="h-section mt-1.5">{t.principlesTitle}</h2>
            <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {t.principles.map((p) => (
                <li key={p.title} className="card p-4">
                  <h3 className="text-[14px] font-semibold leading-snug">{p.title}</h3>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{p.body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </main>
    </>
  );
}
