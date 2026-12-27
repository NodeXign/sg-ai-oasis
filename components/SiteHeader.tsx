import Link from 'next/link';
import type { Lang } from '@/lib/types';
import { getDict } from '@/lib/i18n';

type PageKey = 'home' | 'events' | 'jobs' | 'gonogo' | 'community';
type ActiveKey = PageKey | 'admin' | 'about';
const PATH: Record<ActiveKey, string> = {
  home: '',
  events: '/events',
  jobs: '/jobs',
  gonogo: '/gonogo',
  community: '/community',
  admin: '/admin',
  about: '/about',
};
const NAV_KEYS: PageKey[] = ['home', 'events', 'jobs', 'gonogo', 'community'];

export default function SiteHeader({ lang, active }: { lang: Lang; active: ActiveKey }) {
  const t = getDict(lang);
  const other: Lang = lang === 'zh' ? 'en' : 'zh';
  return (
    <header className="sticky top-0 z-[1000] border-b border-[var(--border)] bg-white/85 backdrop-blur">
      <div className="container-page flex h-14 items-center justify-between gap-2 sm:gap-3">
        <div className="flex min-w-0 items-center gap-2 sm:gap-6">
          <Link href={`/${lang}`} className="flex shrink-0 items-center gap-2.5 text-[15px] font-semibold tracking-tight">
            <span className="grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-full border border-[#d4d4d4] bg-white p-1 shadow-[0_1px_2px_rgba(15,23,42,0.06)] sm:h-9 sm:w-9">
              <img
                src="/stay-sg-logo.png"
                alt="Stay SG · SG AI Oasis"
                className="h-full w-full object-contain"
              />
            </span>
            <span className="hidden sm:inline">AI Oasis</span>
          </Link>
          <nav className="no-scrollbar flex min-w-0 items-center gap-0 overflow-x-auto sm:gap-0.5" aria-label="Main">
            {NAV_KEYS.map((key) => (
              <Link key={key} href={`/${lang}${PATH[key]}`} className="nav-link shrink-0 whitespace-nowrap !px-1.5 !text-[12px] sm:!px-2.5 sm:!text-sm"
                    aria-current={key === active ? 'page' : undefined}>
                {t.nav[key]}
              </Link>
            ))}
          </nav>
        </div>
        <Link href={`/${other}${PATH[active]}`} className="btn btn-sm shrink-0 !h-7 !px-2 !text-xs sm:!h-8 sm:!px-3 sm:!text-[13px]" hrefLang={other}>
          {t.switchTo}
        </Link>
      </div>
    </header>
  );
}
