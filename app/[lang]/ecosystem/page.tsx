import type { Lang } from '@/lib/types';
import { getEcosystemData } from '@/lib/ecosystem';
import SiteHeader from '@/components/SiteHeader';
import EcosystemExplorer from '@/components/EcosystemExplorer';

export const dynamic = 'force-dynamic';

export default async function EcosystemPage({ params }: { params: { lang: Lang } }) {
  const lang = params.lang;
  const { products, communities, totalUpcomingEvents } = await getEcosystemData();

  return (
    <>
      <SiteHeader lang={lang} active="ecosystem" />
      <main className="container-page pb-20 pt-12 sm:pt-16">
        <EcosystemExplorer
          lang={lang}
          products={products}
          communities={communities}
          totalUpcomingEvents={totalUpcomingEvents}
        />
      </main>
    </>
  );
}
