import type { Company, Job, JobFunction, JobSeniority, Lang, SgEvent } from '@/lib/types';
import { eventSources, getUpcomingEvents, eventsLastRun, sgDayKey } from '@/lib/events';
import { getJobsData, openRolesByCompany } from '@/lib/jobs';
import { resolveEventGeo } from '@/lib/sg-geo';
import { getNearestMrt } from '@/lib/mrt-stations';
import {
  KEYWORD_PRESETS,
  WEIGHTS,
  evaluateEventRules,
  buildDecisionOutcome,
  getZhEventSummary,
  type DimensionKey,
  type EventEvalContext,
  type HiringCompanyBrief,
} from '@/lib/go-decision';
import { fmtDay, fmtTime, getDict } from '@/lib/i18n';

export const SITE_URL = 'https://sgaioasis.vercel.app';
export const DISCLAIMER =
  "Attending an event does not guarantee a referral or interview. Apply directly via the company's official careers page.";

export const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, Authorization, Mcp-Session-Id, MCP-Protocol-Version',
  'Access-Control-Expose-Headers': 'Mcp-Session-Id, MCP-Protocol-Version',
};

export const CACHE_HEADERS_PUBLIC_GET: Record<string, string> = {
  'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
};

export const CACHE_HEADERS_NO_STORE: Record<string, string> = {
  'Cache-Control': 'no-store',
};

export const JOB_FUNCTIONS: JobFunction[] = [
  'software',
  'ai_ml',
  'data',
  'product',
  'design',
  'infra',
  'solutions',
  'strategy',
  'gtm',
  'corporate',
  'other',
];

export const JOB_SENIORITIES: JobSeniority[] = ['intern', 'junior', 'mid', 'senior', 'lead'];

export const PRESET_KEYWORD_IDS: string[] = KEYWORD_PRESETS.map((k) => k.id);

export class PublicApiError extends Error {
  readonly status: number;
  readonly details?: unknown;

  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.name = 'PublicApiError';
    this.status = status;
    this.details = details;
  }
}

export function parseLang(value: unknown, fallback: Lang = 'en'): Lang {
  if (value === 'zh' || value === 'en') return value;
  return fallback;
}

export function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export interface WeightInput {
  learning?: number;
  networking?: number;
  career?: number;
}

export function normalizeWeights(input?: WeightInput | null): Record<DimensionKey, number> {
  if (!input) return { ...WEIGHTS };

  const rawLearning = typeof input.learning === 'number' && Number.isFinite(input.learning) && input.learning >= 0 ? input.learning : 0;
  const rawNetworking = typeof input.networking === 'number' && Number.isFinite(input.networking) && input.networking >= 0 ? input.networking : 0;
  const rawCareer = typeof input.career === 'number' && Number.isFinite(input.career) && input.career >= 0 ? input.career : 0;

  const hasAnyProvided =
    input.learning !== undefined || input.networking !== undefined || input.career !== undefined;
  if (!hasAnyProvided) return { ...WEIGHTS };

  const sum = rawLearning + rawNetworking + rawCareer;
  if (sum <= 0) return { ...WEIGHTS };

  const learning = Math.round((rawLearning / sum) * 1000) / 1000;
  const networking = Math.round((rawNetworking / sum) * 1000) / 1000;
  const career = Math.round((1 - learning - networking) * 1000) / 1000;
  return {
    learning,
    networking,
    career: Math.max(0, career),
  };
}

export interface PublicHiringCompanyRef {
  id: string;
  name: string;
  sector: string;
  openRoles: number;
  jobsUrl: string;
}

export interface PublicEvent {
  id: string;
  title: string;
  zhSummary?: string;
  startAt: string;
  endAt: string | null;
  sgDay: string;
  whenLabel: string;
  venue: string;
  address: string;
  isOnline: boolean;
  mrt: { name: string; walkMins: number } | null;
  url: string;
  organiser: string;
  isFree: boolean | null;
  price: string | null;
  status: SgEvent['status'];
  tags: string[];
  sourceIds: string[];
  hiringCompanies: PublicHiringCompanyRef[];
  gonogoUrl: string;
}

function formatWhenLabel(event: SgEvent, lang: Lang): string {
  const time = event.endAt
    ? `${fmtTime(event.startAt, lang)} – ${fmtTime(event.endAt, lang)}`
    : fmtTime(event.startAt, lang);
  return `${fmtDay(event.startAt, lang)} · ${time}`;
}

function buildHiringRefs(
  companyIds: string[],
  companyById: Record<string, Company>,
  openRoles: Record<string, number>,
  lang: Lang,
): PublicHiringCompanyRef[] {
  return companyIds
    .filter((id) => openRoles[id] && companyById[id])
    .map((id) => ({
      id,
      name: companyById[id].name,
      sector: companyById[id].sector,
      openRoles: openRoles[id],
      jobsUrl: `${SITE_URL}/${lang}/jobs?company=${encodeURIComponent(id)}`,
    }));
}

function buildPublicEvent(
  event: SgEvent,
  companyById: Record<string, Company>,
  openRoles: Record<string, number>,
  lang: Lang,
): PublicEvent {
  const geo = resolveEventGeo(event);
  const mrt =
    geo?.mrtName && geo.mrtWalkMins != null
      ? { name: geo.mrtName, walkMins: geo.mrtWalkMins }
      : null;
  const zhSummary = lang === 'zh' ? getZhEventSummary(event) : '';

  return {
    id: event.id,
    title: event.title,
    ...(zhSummary ? { zhSummary } : {}),
    startAt: event.startAt,
    endAt: event.endAt ?? null,
    sgDay: sgDayKey(event.startAt),
    whenLabel: formatWhenLabel(event, lang),
    venue: event.venue,
    address: event.address,
    isOnline: event.isOnline,
    mrt,
    url: event.url,
    organiser: event.organiser,
    isFree: event.isFree,
    price: event.price ?? null,
    status: event.status,
    tags: event.tags,
    sourceIds: event.sourceIds,
    hiringCompanies: buildHiringRefs(event.companyIds, companyById, openRoles, lang),
    gonogoUrl: `${SITE_URL}/${lang}/gonogo?event=${encodeURIComponent(event.id)}`,
  };
}

export interface QueryEventsParams {
  days?: number;
  q?: string;
  hiringOnly?: boolean;
  freeOnly?: boolean;
  inPersonOnly?: boolean;
  sourceId?: string;
  limit?: number;
  lang?: Lang;
}

export async function queryUpcomingEvents(params: QueryEventsParams = {}) {
  const lang = parseLang(params.lang, 'en');
  const days = clampInt(params.days, 1, 60, 7);
  const limit = clampInt(params.limit, 1, 100, 25);
  const q = params.q?.trim().toLowerCase() ?? '';
  const sourceId = params.sourceId?.trim() ?? '';

  const [rawEvents, jobsData] = await Promise.all([getUpcomingEvents(days), getJobsData()]);
  const openRoles = openRolesByCompany(jobsData.jobs);
  const companyById: Record<string, Company> = Object.fromEntries(jobsData.companies.map((c) => [c.id, c]));

  let mapped = rawEvents.map((e) => buildPublicEvent(e, companyById, openRoles, lang));

  if (params.hiringOnly) {
    mapped = mapped.filter((e) => e.hiringCompanies.length > 0);
  }
  if (params.freeOnly) {
    mapped = mapped.filter((e) => e.isFree === true);
  }
  if (params.inPersonOnly) {
    mapped = mapped.filter((e) => !e.isOnline);
  }
  if (sourceId) {
    mapped = mapped.filter((e) => e.sourceIds.includes(sourceId));
  }
  if (q) {
    mapped = mapped.filter((e) => {
      const haystack = [
        e.title,
        e.organiser,
        e.venue,
        e.address,
        ...e.tags,
        ...e.hiringCompanies.map((c) => c.name),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }

  const totalMatched = mapped.length;
  const events = mapped.slice(0, limit);

  return {
    meta: {
      totalMatched,
      returned: events.length,
      days,
      lastSyncedAt: eventsLastRun,
      timezone: 'Asia/Singapore',
      siteUrl: SITE_URL,
    },
    events,
  };
}

export interface QueryJobsParams {
  company?: string;
  category?: string;
  seniority?: string;
  aiOnly?: boolean;
  remoteGlobal?: boolean;
  q?: string;
  limit?: number;
}

export async function queryOpenJobs(params: QueryJobsParams = {}) {
  const category = params.category?.trim();
  const seniority = params.seniority?.trim();

  if (category && !JOB_FUNCTIONS.includes(category as JobFunction)) {
    throw new PublicApiError(400, `Invalid category "${category}".`, {
      allowedCategories: JOB_FUNCTIONS,
    });
  }
  if (seniority && !JOB_SENIORITIES.includes(seniority as JobSeniority)) {
    throw new PublicApiError(400, `Invalid seniority "${seniority}".`, {
      allowedSeniorities: JOB_SENIORITIES,
    });
  }

  const limit = clampInt(params.limit, 1, 100, 30);
  const companyFilter = params.company?.trim().toLowerCase() ?? '';
  const q = params.q?.trim().toLowerCase() ?? '';

  const jobsData = await getJobsData();
  const companyById: Record<string, Company> = Object.fromEntries(jobsData.companies.map((c) => [c.id, c]));

  let matchedCompanyIds: Set<string> | null = null;
  if (companyFilter) {
    const exact = jobsData.companies.filter((c) => c.id.toLowerCase() === companyFilter);
    const partial =
      exact.length > 0
        ? exact
        : jobsData.companies.filter(
            (c) => c.id.toLowerCase().includes(companyFilter) || c.name.toLowerCase().includes(companyFilter),
          );
    matchedCompanyIds = new Set(partial.map((c) => c.id));
  }

  let filtered = jobsData.jobs;

  if (matchedCompanyIds) {
    filtered = filtered.filter((j) => matchedCompanyIds!.has(j.companyId));
  }
  if (category) {
    filtered = filtered.filter((j) => j.category === category);
  }
  if (seniority) {
    filtered = filtered.filter((j) => j.seniority === seniority);
  }
  if (params.aiOnly) {
    filtered = filtered.filter((j) => j.isAiRelated);
  }
  if (params.remoteGlobal) {
    filtered = filtered.filter((j) => /remote/i.test(j.location));
  }
  if (q) {
    filtered = filtered.filter((j) => {
      const comp = companyById[j.companyId];
      const haystack = [j.title, j.roleFamily, j.location, comp?.name ?? '', comp?.sector ?? '']
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }

  const sorted = [...filtered].sort((a, b) => {
    if (a.isAiRelated !== b.isAiRelated) return a.isAiRelated ? -1 : 1;
    const pa = a.postedAt ?? a.firstSeen;
    const pb = b.postedAt ?? b.firstSeen;
    return pb.localeCompare(pa);
  });

  const roleCountsByMatchedCompany: Record<string, number> = {};
  sorted.forEach((j) => {
    roleCountsByMatchedCompany[j.companyId] = (roleCountsByMatchedCompany[j.companyId] ?? 0) + 1;
  });

  const companiesMatched = Object.entries(roleCountsByMatchedCompany)
    .sort((a, b) => b[1] - a[1])
    .map(([id, matchedRoles]) => {
      const c = companyById[id];
      return {
        id,
        name: c?.name ?? id,
        sector: c?.sector ?? '',
        aiFocus: c?.aiFocus ?? '',
        matchedRoles,
        careersUrl: c?.careersUrl ?? null,
        oasisJobsUrl: `${SITE_URL}/en/jobs?company=${encodeURIComponent(id)}`,
      };
    });

  const jobs = sorted.slice(0, limit).map((j) => {
    const comp = companyById[j.companyId];
    return {
      id: j.id,
      companyId: j.companyId,
      companyName: comp?.name ?? j.companyId,
      companySector: comp?.sector ?? '',
      title: j.title,
      roleFamily: j.roleFamily,
      location: j.location,
      category: j.category,
      seniority: j.seniority,
      isAiRelated: j.isAiRelated,
      applyUrl: j.applyUrl,
      careersUrl: comp?.careersUrl ?? null,
      postedAt: j.postedAt ?? null,
      lastVerified: j.lastVerified,
      oasisJobsUrl: `${SITE_URL}/en/jobs?company=${encodeURIComponent(j.companyId)}`,
    };
  });

  const allOpenCompanies = openRolesByCompany(jobsData.jobs);

  return {
    meta: {
      totalMatched: sorted.length,
      returned: jobs.length,
      totalOpenRoles: jobsData.jobs.length,
      totalCompanies: Object.keys(allOpenCompanies).length,
      lastSyncedAt: jobsData.lastRun,
      source: jobsData.source,
      siteUrl: SITE_URL,
      disclaimer: DISCLAIMER,
    },
    companiesMatched,
    jobs,
  };
}

export interface QueryHiringHostsParams {
  days?: number;
  q?: string;
  lang?: Lang;
}

export async function queryHiringHosts(params: QueryHiringHostsParams = {}) {
  const lang = parseLang(params.lang, 'en');
  const days = clampInt(params.days, 1, 60, 14);
  const q = params.q?.trim().toLowerCase() ?? '';

  const [rawEvents, jobsData] = await Promise.all([getUpcomingEvents(days), getJobsData()]);
  const openRoles = openRolesByCompany(jobsData.jobs);
  const companyById: Record<string, Company> = Object.fromEntries(jobsData.companies.map((c) => [c.id, c]));

  const jobsByCompany = new Map<string, Job[]>();
  jobsData.jobs.forEach((j) => {
    const list = jobsByCompany.get(j.companyId) ?? [];
    list.push(j);
    jobsByCompany.set(j.companyId, list);
  });

  let matches = rawEvents.flatMap((e) => {
    const hiringIds = e.companyIds.filter((id) => openRoles[id] && companyById[id]);
    if (!hiringIds.length) return [];
    const pubEvent = buildPublicEvent(e, companyById, openRoles, lang);

    return hiringIds.map((id) => {
      const comp = companyById[id];
      const roles = [...(jobsByCompany.get(id) ?? [])].sort((a, b) =>
        a.isAiRelated === b.isAiRelated ? 0 : a.isAiRelated ? -1 : 1,
      );
      return {
        event: pubEvent,
        company: {
          id: comp.id,
          name: comp.name,
          sector: comp.sector,
          aiFocus: comp.aiFocus,
          openRoles: openRoles[id],
          careersUrl: comp.careersUrl ?? null,
          oasisJobsUrl: `${SITE_URL}/${lang}/jobs?company=${encodeURIComponent(comp.id)}`,
        },
        sampleOpenRoles: roles.slice(0, 5).map((r) => ({
          id: r.id,
          title: r.title,
          location: r.location,
          category: r.category,
          seniority: r.seniority,
          isAiRelated: r.isAiRelated,
          applyUrl: r.applyUrl,
        })),
      };
    });
  });

  if (q) {
    matches = matches.filter((m) => {
      const haystack = [
        m.event.title,
        m.event.organiser,
        m.company.name,
        m.company.sector,
        m.company.aiFocus,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }

  const companySummaryMap = new Map<
    string,
    {
      id: string;
      name: string;
      sector: string;
      aiFocus: string;
      openRoles: number;
      upcomingEventCount: number;
      oasisJobsUrl: string;
    }
  >();

  matches.forEach((m) => {
    const existing = companySummaryMap.get(m.company.id);
    if (existing) {
      existing.upcomingEventCount += 1;
    } else {
      companySummaryMap.set(m.company.id, {
        id: m.company.id,
        name: m.company.name,
        sector: m.company.sector,
        aiFocus: m.company.aiFocus,
        openRoles: m.company.openRoles,
        upcomingEventCount: 1,
        oasisJobsUrl: m.company.oasisJobsUrl,
      });
    }
  });

  const companies = Array.from(companySummaryMap.values()).sort((a, b) => b.openRoles - a.openRoles);

  return {
    meta: {
      days,
      totalMatches: matches.length,
      uniqueCompanies: companies.length,
      lastSyncedAt: eventsLastRun,
      jobsLastSyncedAt: jobsData.lastRun,
      siteUrl: SITE_URL,
      disclaimer: DISCLAIMER,
    },
    matches,
    companies,
  };
}

function buildEventEvalContext(
  e: SgEvent,
  companyById: Record<string, Company>,
  openRoles: Record<string, number>,
  lang: Lang,
): EventEvalContext {
  const dict = getDict(lang);
  const hiringIds = e.companyIds.filter((id) => openRoles[id] && companyById[id]);
  const mrt = e.lat != null && e.lng != null ? getNearestMrt(e.lat, e.lng, 1)[0] : undefined;
  const nearMrt =
    mrt && mrt.walkMins <= 15 ? { name: mrt.name, walkMins: Math.max(mrt.walkMins, 1) } : undefined;
  const place = e.isOnline ? dict.events.online : e.venue || dict.events.addressHidden;

  const hiringCompanies: HiringCompanyBrief[] = hiringIds.map((id) => ({
    id,
    name: companyById[id].name,
    sector: companyById[id].sector,
    aiFocus: companyById[id].aiFocus,
    openRoles: openRoles[id],
  }));

  return {
    id: e.id,
    title: e.title,
    startAt: e.startAt,
    endAt: e.endAt,
    whenLabel: formatWhenLabel(e, lang),
    venue: place,
    isOnline: e.isOnline,
    mrtName: nearMrt?.name,
    mrtWalkMins: nearMrt?.walkMins,
    organiser: e.organiser,
    tags: e.tags,
    isFree: e.isFree,
    price: e.price,
    status: e.status,
    url: e.url,
    hiringCompanies,
  };
}

export interface EvaluateGoNoGoParams {
  eventId?: string;
  eventQuery?: string;
  presetKeywords?: string[];
  customKeywords?: string[];
  weights?: WeightInput;
  lang?: Lang;
}

export async function evaluateEventGoNoGo(params: EvaluateGoNoGoParams) {
  const lang = parseLang(params.lang, 'en');
  const eventId = params.eventId?.trim();
  const eventQuery = params.eventQuery?.trim().toLowerCase();

  if (!eventId && !eventQuery) {
    throw new PublicApiError(
      400,
      'Provide eventId or eventQuery. Call list_upcoming_events first to discover upcoming event IDs.',
    );
  }

  const [rawEvents, jobsData] = await Promise.all([getUpcomingEvents(60), getJobsData()]);
  const openRoles = openRolesByCompany(jobsData.jobs);
  const companyById: Record<string, Company> = Object.fromEntries(jobsData.companies.map((c) => [c.id, c]));

  let target: SgEvent | undefined;
  if (eventId) {
    target = rawEvents.find((e) => e.id === eventId);
  } else if (eventQuery) {
    target =
      rawEvents.find((e) => e.title.toLowerCase() === eventQuery) ??
      rawEvents.find((e) => `${e.title} ${e.organiser}`.toLowerCase().includes(eventQuery));
  }

  if (!target) {
    const candidates = rawEvents.slice(0, 5).map((e) => ({
      id: e.id,
      title: e.title,
      startAt: e.startAt,
    }));
    throw new PublicApiError(
      404,
      `No matching upcoming event found for ${eventId ? `eventId "${eventId}"` : `eventQuery "${params.eventQuery}"`}.`,
      { upcomingCandidates: candidates },
    );
  }

  const presetSet = new Set(PRESET_KEYWORD_IDS);
  const validPresetIds: string[] = [];
  const extraCustomFromPresetInput: string[] = [];

  (params.presetKeywords ?? []).forEach((item) => {
    const trimmed = item.trim();
    if (!trimmed) return;
    if (presetSet.has(trimmed)) {
      if (!validPresetIds.includes(trimmed)) validPresetIds.push(trimmed);
    } else {
      extraCustomFromPresetInput.push(trimmed);
    }
  });

  const allCustomKeywords = Array.from(
    new Set([
      ...extraCustomFromPresetInput,
      ...(params.customKeywords ?? []).map((s) => s.trim()).filter(Boolean),
    ]),
  );

  const selectedIds = [...validPresetIds, ...allCustomKeywords.map((kw) => `custom:${kw}`)];
  const weightsUsed = normalizeWeights(params.weights);

  const ctx = buildEventEvalContext(target, companyById, openRoles, lang);
  const ruleEval = evaluateEventRules(ctx, selectedIds, allCustomKeywords, lang);
  const suggestedScores = {
    learning: ruleEval.suggested.learning.score,
    networking: ruleEval.suggested.networking.score,
    career: ruleEval.suggested.career.score,
  };
  const outcome = buildDecisionOutcome(ctx, suggestedScores, ruleEval, lang, weightsUsed);
  const dict = getDict(lang).gonogo;
  const verdictMeta = dict.verdicts[outcome.verdict];
  const pubEvent = buildPublicEvent(target, companyById, openRoles, lang);

  return {
    event: pubEvent,
    evaluation: {
      total: outcome.total,
      verdict: outcome.verdict,
      verdictLabel: verdictMeta.badge,
      verdictHeadline: verdictMeta.headline,
      rationale: outcome.rationale,
      weightsUsed,
      dimensions: ruleEval.suggested,
      matchedPresetKeywords: ruleEval.matchedKeywordIds,
      matchedCustomKeywords: ruleEval.matchedCustomKeywords,
      relevantPresetKeywords: ruleEval.relevantPresetIds,
      timeCommitment: outcome.time,
      reflectionPrompt: outcome.prompt,
    },
    gonogoUrl: pubEvent.gonogoUrl,
    disclaimer: DISCLAIMER,
  };
}

// ─── ChatGPT Remote MCP / Deep Research standard `search` & `fetch` ──────────
export interface CatalogSearchResult {
  id: string;
  title: string;
  url: string;
}

export async function searchPublicCatalog(
  rawQuery: string,
  limit = 15,
): Promise<{ results: CatalogSearchResult[] }> {
  const q = rawQuery.trim().toLowerCase();
  const max = clampInt(limit, 1, 50, 15);
  const [events, jobsData] = await Promise.all([getUpcomingEvents(30), getJobsData()]);
  const companyById: Record<string, Company> = Object.fromEntries(
    jobsData.companies.map((c) => [c.id, c]),
  );

  const results: CatalogSearchResult[] = [];

  for (const ev of events) {
    if (results.length >= max) break;
    const companyNames = ev.companyIds.map((id) => companyById[id]?.name ?? id).join(' ');
    const hay = `${ev.title} ${ev.organiser} ${ev.venue} ${ev.tags.join(' ')} ${companyNames}`.toLowerCase();
    if (!q || hay.includes(q)) {
      results.push({
        id: `event:${ev.id}`,
        title: `[Event] ${ev.title}`,
        url: ev.url,
      });
    }
  }

  for (const src of eventSources) {
    if (results.length >= max) break;
    const hay = `${src.id} ${src.name} ${src.descEn} ${src.descZh}`.toLowerCase();
    if (!q || hay.includes(q)) {
      results.push({
        id: `community:${src.id}`,
        title: `[Community] ${src.name}`,
        url: src.url,
      });
    }
  }

  if (q && results.length < max) {
    for (const job of jobsData.jobs) {
      if (results.length >= max) break;
      const compName = companyById[job.companyId]?.name ?? job.companyId;
      const hay = `${job.title} ${job.roleFamily} ${job.location} ${compName}`.toLowerCase();
      if (hay.includes(q)) {
        results.push({
          id: `job:${job.id}`,
          title: `[Job] ${job.title} — ${compName}`,
          url: job.applyUrl,
        });
      }
    }
  }

  return { results };
}

export async function fetchPublicRecord(rawId: string): Promise<{
  id: string;
  title: string;
  text: string;
  url: string;
  metadata: Record<string, unknown>;
}> {
  const id = rawId.trim();
  if (!id) {
    throw new PublicApiError(400, 'Missing record id. Pass an id returned by the search tool.');
  }

  const [events, jobsData] = await Promise.all([getUpcomingEvents(60), getJobsData()]);
  const openRoles = openRolesByCompany(jobsData.jobs);
  const companyById: Record<string, Company> = Object.fromEntries(
    jobsData.companies.map((c) => [c.id, c]),
  );

  // Community source lookup
  if (id.startsWith('community:')) {
    const srcId = id.slice('community:'.length);
    const src = eventSources.find((s) => s.id === srcId);
    if (!src) {
      throw new PublicApiError(404, `Community source not found for id "${id}".`);
    }
    const upcoming = events.filter((e) => e.sourceIds.includes(src.id)).slice(0, 10);
    const lines = [
      `Community: ${src.name}`,
      `Calendar URL: ${src.url}`,
      `AI filter: ${src.aiFilter ? 'AI-filtered' : 'All upcoming events'}`,
      `Description: ${src.descEn}`,
      `Upcoming synced events (next 60 days): ${upcoming.length}`,
      ...upcoming.map((e) => `- ${e.startAt} | ${e.title} | ${e.url}`),
      '',
      DISCLAIMER,
    ];
    return {
      id: `community:${src.id}`,
      title: src.name,
      text: lines.join('\n'),
      url: src.url,
      metadata: {
        kind: 'community',
        sourceId: src.id,
        aiFilter: src.aiFilter,
        upcomingCount: upcoming.length,
        hubUrl: `${SITE_URL}/en/community`,
      },
    };
  }

  // Open job lookup
  if (id.startsWith('job:')) {
    const jobId = id.slice('job:'.length);
    const job = jobsData.jobs.find((j) => j.id === jobId);
    if (!job) {
      throw new PublicApiError(404, `Open job not found for id "${id}".`);
    }
    const comp = companyById[job.companyId];
    const lines = [
      `Role: ${job.title}`,
      `Company: ${comp?.name ?? job.companyId}`,
      `Location: ${job.location}`,
      `Function: ${job.category}`,
      `Seniority: ${job.seniority}`,
      `AI-related: ${job.isAiRelated ? 'Yes' : 'No'}`,
      `Last verified: ${job.lastVerified}`,
      `Official apply URL: ${job.applyUrl}`,
      '',
      DISCLAIMER,
    ];
    return {
      id: `job:${job.id}`,
      title: `${job.title} — ${comp?.name ?? job.companyId}`,
      text: lines.join('\n'),
      url: job.applyUrl,
      metadata: {
        kind: 'job',
        companyId: job.companyId,
        companyName: comp?.name ?? job.companyId,
        location: job.location,
        category: job.category,
        seniority: job.seniority,
        isAiRelated: job.isAiRelated,
        lastVerified: job.lastVerified,
      },
    };
  }

  // Event lookup (supports both `event:<id>` and bare `<id>`)
  const eventId = id.startsWith('event:') ? id.slice('event:'.length) : id;
  const ev = events.find((e) => e.id === eventId);
  if (!ev) {
    throw new PublicApiError(404, `Record not found for id "${id}".`);
  }
  const pubEvent = buildPublicEvent(ev, companyById, openRoles, 'en');
  const hiringText =
    pubEvent.hiringCompanies.length > 0
      ? pubEvent.hiringCompanies.map((c) => `${c.name} (${c.openRoles} open roles)`).join(', ')
      : 'None linked';
  const lines = [
    `Event: ${pubEvent.title}`,
    `When: ${pubEvent.whenLabel}`,
    `Venue: ${pubEvent.venue}`,
    `Organiser: ${pubEvent.organiser || '—'}`,
    `Status: ${pubEvent.status}`,
    `Free: ${pubEvent.isFree === null ? 'Unknown' : pubEvent.isFree ? 'Yes' : pubEvent.price ?? 'Paid'}`,
    `Linked hiring companies: ${hiringText}`,
    `Official registration URL: ${pubEvent.url}`,
    `Go/No-Go evaluator: ${pubEvent.gonogoUrl}`,
    '',
    DISCLAIMER,
  ];
  return {
    id: `event:${pubEvent.id}`,
    title: pubEvent.title,
    text: lines.join('\n'),
    url: pubEvent.url,
    metadata: {
      kind: 'event',
      eventId: pubEvent.id,
      startAt: pubEvent.startAt,
      isOnline: pubEvent.isOnline,
      isFree: pubEvent.isFree,
      hiringCompanies: pubEvent.hiringCompanies,
      gonogoUrl: pubEvent.gonogoUrl,
    },
  };
}
