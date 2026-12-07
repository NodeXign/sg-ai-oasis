import fs from 'node:fs';
import path from 'node:path';
import type {
  EcosystemCommunity,
  EcosystemProduct,
  EnrichedEcosystemCommunity,
  EnrichedEcosystemProduct,
} from './types';
import { getUpcomingEvents } from './events';
import { getJobsData, openRolesByCompany } from './jobs';

interface RawEcosystem {
  products: EcosystemProduct[];
  communities: EcosystemCommunity[];
}

export interface EcosystemData {
  products: EnrichedEcosystemProduct[];
  communities: EnrichedEcosystemCommunity[];
  totalUpcomingEvents: number;
}

export async function getEcosystemData(): Promise<EcosystemData> {
  const filePath = path.join(process.cwd(), 'data', 'ecosystem.json');
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as RawEcosystem;

  const [{ jobs }, upcomingEvents] = await Promise.all([
    getJobsData(),
    getUpcomingEvents(45),
  ]);

  const rolesByCompany = openRolesByCompany(jobs);

  const products: EnrichedEcosystemProduct[] = raw.products.map((p) => ({
    ...p,
    openRolesCount: p.companyId ? (rolesByCompany[p.companyId] ?? 0) : 0,
  }));

  const communities: EnrichedEcosystemCommunity[] = raw.communities.map((c) => ({
    ...c,
    upcomingEventsCount: c.sourceId
      ? upcomingEvents.filter((e) => e.sourceIds.includes(c.sourceId!)).length
      : 0,
  }));

  return {
    products,
    communities,
    totalUpcomingEvents: upcomingEvents.length,
  };
}
