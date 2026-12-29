import type { Metadata } from 'next';
import type { Company, EventSource, Lang } from '@/lib/types';
import { eventSources, getAdminEventsData } from '@/lib/events';
import { getJobsData, openRolesByCompany } from '@/lib/jobs';
import { toXhsEventItem } from '@/lib/xhs-life-cards';
import SiteHeader from '@/components/SiteHeader';
import XhsAdminStudio from '@/components/XhsAdminStudio';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

function sgtTodayYmd(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Singapore' });
}

function addDaysYmd(ymd: string, delta: number): string {
  const d = new Date(`${ymd}T12:00:00+08:00`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Singapore' });
}

export default async function AdminPage({ params }: { params: { lang: Lang } }) {
  const lang = params.lang;
  const [{ syncedEvents, friendEvents }, { jobs, companies }] = await Promise.all([
    getAdminEventsData(),
    getJobsData(),
  ]);

  const openRoles = openRolesByCompany(jobs);
  const companyById: Record<string, Company> = Object.fromEntries(companies.map((c) => [c.id, c]));
  const sourceById: Record<string, EventSource> = Object.fromEntries(eventSources.map((s) => [s.id, s]));

  const enrichedSynced = syncedEvents.map((e) => toXhsEventItem(e, companyById, openRoles, sourceById));
  const enrichedFriends = friendEvents.map((e) => toXhsEventItem(e, companyById, openRoles, sourceById));
  const communityLogos = eventSources
    .filter((s) => s.avatarUrl)
    .map((s) => ({ id: s.id, name: s.name, shortName: s.name.split('·')[0].trim(), avatarUrl: s.avatarUrl, avatarFit: s.avatarFit }));

  const today = sgtTodayYmd();
  const end = addDaysYmd(today, 13);

  return (
    <>
      <SiteHeader lang={lang} active="admin" />
      <main className="mx-auto w-full max-w-[1360px] px-4 py-6 sm:px-6 sm:py-8">
        <XhsAdminStudio
          lang={lang}
          syncedEvents={enrichedSynced}
          initialFriendEvents={enrichedFriends}
          communityLogos={communityLogos}
          defaultStartDate={today}
          defaultEndDate={end}
        />
      </main>
    </>
  );
}
