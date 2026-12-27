import type { Lang } from '@/lib/types';
import { fmtShort, getDict } from '@/lib/i18n';
import { eventSources, getUpcomingEvents } from '@/lib/events';
import { getJobsData, openRolesByCompany } from '@/lib/jobs';
import SiteHeader from '@/components/SiteHeader';
import CommunityGraphPanel, {
  type CommunityBridge,
  type CommunityCategory,
  type CommunityGraphNode,
} from '@/components/CommunityGraphPanel';
import CommunityConnectorPanel from '@/components/CommunityConnectorPanel';

export const revalidate = 1800;

const SOURCE_META: Record<
  string,
  { shortName: string; monogram: string; category: CommunityCategory }
> = {
  'ai-tinkerers-sg': { shortName: 'AI Tinkerers SG', monogram: 'AT', category: 'builders' },
  'lorong-ai': { shortName: 'Lorong AI', monogram: 'LA', category: 'hubs' },
  'claude-sg': { shortName: 'Claude SG', monogram: 'CS', category: 'builders' },
  'ai-at-singapore': { shortName: 'AI @ Singapore', monogram: 'SG', category: 'calendars' },
  'gdg-singapore': { shortName: 'GDG Singapore', monogram: 'GDG', category: 'builders' },
  'gdg-cloud-singapore': { shortName: 'GDG Cloud SG', monogram: 'GC', category: 'builders' },
  'notion-singapore': { shortName: 'Notion SG', monogram: 'NS', category: 'hubs' },
  sginnovate: { shortName: 'SGInnovate', monogram: 'SGI', category: 'hubs' },
  'luma-singapore': { shortName: 'Luma · Singapore', monogram: 'LU', category: 'calendars' },
  'eventbrite-sg-ai': { shortName: 'Eventbrite SG', monogram: 'EB', category: 'calendars' },
  'meetup-sg-ai': { shortName: 'Meetup SG', monogram: 'MU', category: 'calendars' },
  'peatix-sg-ai': { shortName: 'Peatix SG', monogram: 'PX', category: 'calendars' },
};

function makeFallbackMonogram(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return `${words[0][0]}${words[1][0]}`.toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

export default async function CommunityPage({ params }: { params: { lang: Lang } }) {
  const lang = params.lang;
  const dict = getDict(lang);
  const t = dict.community;

  const [events7d, events30d, jobsData] = await Promise.all([
    getUpcomingEvents(7),
    getUpcomingEvents(30),
    getJobsData(),
  ]);
  const openRoles = openRolesByCompany(jobsData.jobs);

  const stats = [
    { value: events7d.length, label: t.statEvents },
    { value: jobsData.jobs.length, label: t.statJobs },
    { value: Object.keys(openRoles).length, label: t.statCompanies },
    { value: eventSources.length, label: t.statSources },
  ];

  const sourceIds = new Set(eventSources.map((s) => s.id));

  const graphNodes: CommunityGraphNode[] = eventSources.map((src) => {
    const meta = SOURCE_META[src.id] ?? {
      shortName: src.name,
      monogram: makeFallbackMonogram(src.name),
      category: 'calendars' as CommunityCategory,
    };
    const matched = events30d.filter((e) => e.sourceIds.includes(src.id));
    return {
      id: src.id,
      name: src.name,
      shortName: meta.shortName,
      monogram: meta.monogram,
      category: meta.category,
      url: src.url,
      avatarUrl: src.avatarUrl,
      avatarFit: src.avatarFit ?? 'cover',
      aiFilter: src.aiFilter,
      desc: lang === 'zh' ? src.descZh : src.descEn,
      upcomingCount: matched.length,
      upcomingEvents: matched.slice(0, 3).map((e) => ({
        id: e.id,
        title: e.title,
        dateLabel: fmtShort(e.startAt, lang),
        url: e.url,
        isFree: e.isFree,
      })),
    };
  });

  // Connect communities that share synced events inside the 30-day window
  const bridgeCounts = new Map<string, number>();
  events30d.forEach((ev) => {
    const ids = Array.from(new Set(ev.sourceIds.filter((id) => sourceIds.has(id)))).sort();
    for (let i = 0; i < ids.length; i += 1) {
      for (let j = i + 1; j < ids.length; j += 1) {
        const key = `${ids[i]}::${ids[j]}`;
        bridgeCounts.set(key, (bridgeCounts.get(key) ?? 0) + 1);
      }
    }
  });
  const bridges: CommunityBridge[] = Array.from(bridgeCounts.entries()).map(([key, sharedCount]) => {
    const [fromId, toId] = key.split('::');
    return { fromId, toId, sharedCount };
  });

  return (
    <>
      <SiteHeader lang={lang} active="community" />
      <main className="community-shell pb-14 pt-6 sm:pb-16 sm:pt-8">
        {/* Compact Purpose-Clear Header */}
        <section className="flex flex-col justify-between gap-4 border-b border-[var(--border)] pb-5 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <p className="eyebrow">{t.eyebrow}</p>
            <h1 className="mt-1.5 text-2xl font-semibold leading-tight tracking-[-0.025em] sm:text-3xl">
              {t.title}
            </h1>
            <p className="mt-1.5 text-sm text-muted sm:text-[15px]">{t.lead}</p>
          </div>
          <dl className="grid shrink-0 grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-4">
            {stats.map((s) => (
              <div key={s.label}>
                <dd className="text-lg font-semibold leading-none tracking-tight tabular-nums sm:text-xl">
                  {s.value}
                </dd>
                <dt className="mt-1 text-[11px] leading-snug text-muted">{s.label}</dt>
              </div>
            ))}
          </dl>
        </section>

        {/* Main 2/3 + 1/3 Split Workspace */}
        <section className="mt-6 grid gap-5 lg:grid-cols-12 lg:items-start">
          <div id="partners" className="min-w-0 scroll-mt-20 lg:col-span-8">
            <CommunityGraphPanel lang={lang} nodes={graphNodes} bridges={bridges} />
          </div>
          <div id="connector" className="min-w-0 scroll-mt-20 lg:sticky lg:top-20 lg:col-span-4">
            <CommunityConnectorPanel lang={lang} />
          </div>
        </section>
      </main>
    </>
  );
}
