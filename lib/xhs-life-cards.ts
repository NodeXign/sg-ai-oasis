import QRCode from 'qrcode';
import type { Company, EventSource, SgEvent } from './types';
import { resolveEventGeo } from './sg-geo';

export type DiagrammeStyle = 'notionaly' | 'diagram-design' | 'hairline';
export type TemplateVariant = 'variant-a' | 'variant-b';
export type MapFocusMode = 'corridor' | 'island';
export type DetailDensity = '3-up' | '6-up' | '2-up';

export interface XhsSourceBadge {
  id: string;
  name: string;
  shortName: string;
  avatarUrl?: string;
  avatarFit?: 'cover' | 'contain';
}

export interface XhsCompanyBadge {
  id: string;
  name: string;
  sector: string;
  openRoles: number;
}

export interface XhsEventItem {
  id: string;
  title: string;
  startAt: string;
  endAt?: string | null;
  venue: string;
  address: string;
  lat?: number | null;
  lng?: number | null;
  url: string;
  coverImageUrl?: string | null;
  organiser: string;
  isFree: boolean | null;
  price?: string | null;
  status: 'open' | 'approval' | 'waitlist' | 'sold_out';
  isOnline: boolean;
  tags: string[];
  sourceIds?: string[];
  companyIds: string[];
  sourceBadges?: XhsSourceBadge[];
  companyBadges?: XhsCompanyBadge[];
  isFriendEvent?: boolean;
  friendNote?: string;
  publishToSite?: boolean;
  hiringCompanyNames?: string[];
  hiringRolesTotal?: number;
  mrtLabel?: string;
}

export interface XhsDeckConfig {
  startDate: string; // YYYY-MM-DD (SGT)
  endDate: string;   // YYYY-MM-DD (SGT)
  kicker: string;
  footerTopic: string;
  coverTitle: string;
  coverIntro: string;
  siteUrl: string;
  searchKeywords: string;
  selectedEventIds: string[];
  summaryEventIds?: string[];
  pickEventIds: string[];
  audienceNotes: Record<string, string>;
  detailNotes?: Record<string, string>;
  customPosters?: Record<string, string>;
  communityLogos?: XhsSourceBadge[];
  // Cover map snapshots (A1 = 808x1012 tall map, A2 = 976x1012 wide map)
  coverMapSnapshotDataUrl?: string | null;
  coverMapWideDataUrl?: string | null;
  includeOverflowChecklist: boolean;
  includeFullSummary?: boolean;
  summaryMaxPerPage?: number;
  proxyExternalImages?: boolean;
  templateVariant?: TemplateVariant;
  mapFocusMode?: MapFocusMode;
  detailDensity?: DetailDensity;
  exceptionReason?: string;
  cardHtmlOverrides?: Record<string, string>;
}

export interface GeneratedCard {
  pageNumber: string;
  pageTotal: string;
  filename: string;
  pngFilename: string;
  role: string;
  kind?: 'cover' | 'detail' | 'summary' | 'closing';
  primaryStyle: DiagrammeStyle;
  titlePlain: string;
  html: string;
  warnings: string[];
}

export interface StyleRatioSummary {
  total: number;
  counts: Record<DiagrammeStyle, number>;
  percents: Record<DiagrammeStyle, number>;
  target: Record<DiagrammeStyle, number>;
  matchesTarget: boolean;
}

export interface GeneratedXhsPack {
  packSlug: string;
  variant: TemplateVariant;
  cards: GeneratedCard[];
  captionMd: string;
  usageJson: string;
  ratio: StyleRatioSummary;
  footerViolations: string[];
}

export interface RichEventEditorial {
  cnCategory: string;
  mapShortTitle: string;
  durationLabel: string;
  detailSummary: string;
  whoItsFor: string;
  prepTip: string;
  buyerLine: string;
}

const TZ = 'Asia/Singapore';

const FORBIDDEN_FOOTER_PATTERNS: { re: RegExp; label: string }[] = [
  { re: /朋友口吻|口吻|语气/i, label: '口吻指令' },
  { re: /朋友分享版|分享版|受众指令/i, label: '受众版本指令' },
  { re: /给\s*AI|prompt\s*指令|人设/i, label: 'Agent 指令词' },
];

export function checkFooterTopic(topic: string): string[] {
  const issues: string[] = [];
  if (!topic.trim()) {
    issues.push('左下角主题不能为空');
    return issues;
  }
  for (const p of FORBIDDEN_FOOTER_PATTERNS) {
    if (p.re.test(topic)) {
      issues.push(`左下角页脚不能包含「${p.label}」，请只写内容主题`);
    }
  }
  return issues;
}

function esc(str: string): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function truncate(str: string, max: number): string {
  const clean = str.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).trimEnd()}…`;
}

function truncateSentence(str: string, max: number): string {
  const clean = str.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const slice = clean.slice(0, max);
  const lastPeriod = Math.max(slice.lastIndexOf('。'), slice.lastIndexOf('！'), slice.lastIndexOf('？'));
  if (lastPeriod >= Math.floor(max * 0.45)) return slice.slice(0, lastPeriod + 1);
  const lastComma = Math.max(slice.lastIndexOf('，'), slice.lastIndexOf('；'));
  if (lastComma >= Math.floor(max * 0.55)) return `${slice.slice(0, lastComma)}。`;
  return `${slice.trimEnd()}…`;
}

function dedupeVenueSub(venue: string, address: string, venueMain: string): string {
  const v = (venue || '').trim();
  const a = (address || '').trim();
  const parts: string[] = [];
  if (v && v.toLowerCase() !== venueMain.toLowerCase()) parts.push(v);
  if (a && a.toLowerCase() !== v.toLowerCase() && !v.toLowerCase().includes(a.toLowerCase())) {
    if (a.toLowerCase().includes(v.toLowerCase()) && parts.length > 0) parts.pop();
    parts.push(a);
  }
  return parts.join(' · ') || '详细地址以官方报名页为准';
}

export function sgDateKey(iso: string): string {
  return new Date(iso).toLocaleDateString('en-CA', { timeZone: TZ });
}

function fmtShortDate(ymd: string): string {
  const parts = ymd.split('-');
  if (parts.length !== 3) return ymd;
  return `${Number(parts[1])}.${Number(parts[2])}`;
}

function fmtWeekdayZh(iso: string): string {
  return new Intl.DateTimeFormat('zh-CN', { weekday: 'short', timeZone: TZ }).format(new Date(iso));
}

function fmtTimeOnly(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: TZ,
  }).format(new Date(iso));
}

function fmtEventDateTime(iso: string): string {
  return `${fmtShortDate(sgDateKey(iso))} ${fmtWeekdayZh(iso)} ${fmtTimeOnly(iso)}`;
}

function fmtEventTimeRange(startIso: string, endIso?: string | null): string {
  const base = fmtEventDateTime(startIso);
  if (!endIso) return base;
  return `${base}–${fmtTimeOnly(endIso)}`;
}

function durationLabelOf(startIso: string, endIso?: string | null): string {
  if (endIso) {
    const mins = Math.round((new Date(endIso).getTime() - new Date(startIso).getTime()) / 60000);
    if (mins >= 30 && mins <= 720) {
      if (mins % 60 === 0) return `${mins / 60} 小时`;
      if (mins > 60) return `${(mins / 60).toFixed(1).replace(/\.0$/, '')} 小时`;
      return `${mins} 分钟`;
    }
  }
  const hour = Number(fmtTimeOnly(startIso).split(':')[0]);
  if (hour < 6) return '凌晨场';
  if (hour < 12) return '上午场';
  if (hour < 18) return '下午场';
  return '晚间场';
}

function statusZh(status: XhsEventItem['status']): string {
  if (status === 'approval') return '需审核';
  if (status === 'waitlist') return '候补';
  if (status === 'sold_out') return '已满';
  return '可报名';
}

function priceDisplay(e: XhsEventItem): { main: string; shortPill: string; sub: string } {
  if (e.isFree === true) {
    return { main: '免费', shortPill: '免费', sub: e.status === 'approval' ? '需审核' : '公开报名' };
  }
  if (e.isFree === false) {
    const p = e.price ? truncate(e.price, 8) : '收费';
    return { main: p, shortPill: p, sub: '见官方页' };
  }
  const ch = channelNameOf(e);
  return { main: '待确认', shortPill: '待确认', sub: `${ch} 页` };
}

function channelNameOf(e: XhsEventItem): string {
  const primary = e.sourceBadges?.[0]?.shortName;
  if (primary) return primary;
  const u = (e.url || '').toLowerCase();
  if (u.includes('luma')) return 'Luma';
  if (u.includes('eventbrite')) return 'Eventbrite';
  if (u.includes('meetup')) return 'Meetup';
  if (u.includes('peatix')) return 'Peatix';
  if (u.includes('gdg.community')) return 'GDG';
  if (u.includes('sginnovate')) return 'SGInnovate';
  return '官方';
}

function shortVenue(e: XhsEventItem): string {
  if (e.isOnline) return '线上直播';
  if (e.mrtLabel) return e.mrtLabel;
  if (e.venue) return truncate(e.venue, 14);
  return '待公布';
}

function shortDisplaySourceName(raw: string): string {
  const clean = raw.trim();
  if (/ai\s*@\s*singapore/i.test(clean)) return 'AI @ SG';
  if (/luma\s*·\s*singapore/i.test(clean)) return 'Luma SG';
  if (/gdg\s+cloud/i.test(clean)) return 'GDG Cloud';
  if (/gdg\s+singapore/i.test(clean)) return 'GDG SG';
  if (/notion\s+singapore/i.test(clean)) return 'Notion SG';
  if (/lorong\s+ai/i.test(clean)) return 'Lorong AI';
  if (/claude\s+sg/i.test(clean)) return 'Claude SG';
  if (/ai\s+tinkerers/i.test(clean)) return 'AI Tinkerers';
  if (/eventbrite/i.test(clean)) return 'Eventbrite';
  if (/meetup/i.test(clean)) return 'Meetup';
  if (/peatix/i.test(clean)) return 'Peatix';
  if (/sginnovate/i.test(clean)) return 'SGInnovate';
  return truncate(clean, 12);
}

function resolveAssetUrl(raw: string | null | undefined, proxyExternalImages: boolean): string | null {
  if (!raw) return null;
  if (raw.startsWith('data:') || raw.startsWith('/')) return raw;
  if (proxyExternalImages && /^https:\/\//i.test(raw)) {
    return `/api/admin/image-proxy?url=${encodeURIComponent(raw)}`;
  }
  return raw;
}

function posterNeedsContain(e: XhsEventItem): boolean {
  return /embodied|wednesdays|colloquium|roast/i.test(e.title);
}

// ─── Smart Curation ──────────────────────────────────────────────────────────

function normalizeTitleStem(title: string): string {
  return title
    .toLowerCase()
    .replace(/\((?:mon|tue|wed|thu|thur|fri|sat|sun|week|nov|dec|jan|feb|周[一二三四五六日天]|[^\)]{0,24})\)/gi, '')
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, ' ')
    .trim()
    .slice(0, 38);
}

export function dedupeExactSameSlotEvents(
  events: XhsEventItem[],
  featuredSet?: Set<string>,
): XhsEventItem[] {
  const sorted = [...events].sort((a, b) => a.startAt.localeCompare(b.startAt));
  const bestByKey = new Map<string, XhsEventItem>();

  const rank = (e: XhsEventItem) =>
    (featuredSet?.has(e.id) ? 1000 : 0) +
    (e.isFriendEvent ? 200 : 0) +
    ((e.hiringCompanyNames?.length ?? 0) > 0 ? 80 : 0) +
    (e.coverImageUrl ? 40 : 0) +
    (!e.isOnline ? 15 : 0);

  for (const e of sorted) {
    const key = `${sgDateKey(e.startAt)}|${fmtTimeOnly(e.startAt)}|${normalizeTitleStem(e.title)}`;
    const prev = bestByKey.get(key);
    if (!prev || rank(e) > rank(prev)) {
      bestByKey.set(key, e);
    }
  }

  return Array.from(bestByKey.values()).sort((a, b) => a.startAt.localeCompare(b.startAt));
}

export function selectSmartCuratedIds(eventsInRange: XhsEventItem[], maxCount = 6): {
  selectedIds: string[];
  pickIds: string[];
} {
  const sorted = [...eventsInRange].sort((a, b) => a.startAt.localeCompare(b.startAt));
  const seenStems = new Set<string>();
  const scored: { e: XhsEventItem; score: number }[] = [];

  for (const e of sorted) {
    const stem = normalizeTitleStem(e.title);
    const isDuplicate = seenStems.has(stem);
    seenStems.add(stem);

    let score = 0;
    if (e.isFriendEvent) score += 80;
    if (e.hiringCompanyNames && e.hiringCompanyNames.length > 0) score += 45;
    else if (e.companyBadges && e.companyBadges.length > 0) score += 26;

    const srcIds = e.sourceIds ?? [];
    if (srcIds.some((s) => ['lorong-ai', 'ai-tinkerers-sg', 'gdg-singapore', 'gdg-cloud-singapore', 'claude-sg', 'notion-singapore', 'sginnovate', 'ai-at-singapore'].includes(s))) {
      score += 34;
    }
    if (e.coverImageUrl) score += 22;
    if (!e.isOnline && (e.venue || e.lat != null)) score += 18;
    if (e.isFree === true) score += 10;
    if (e.status === 'open') score += 6;
    if (isDuplicate) score -= 50;
    if (/certified|self study|course|paid\s+program/i.test(e.title)) score -= 8;

    scored.push({ e, score });
  }

  scored.sort((a, b) => b.score - a.score || a.e.startAt.localeCompare(b.e.startAt));
  const top = scored.slice(0, Math.min(maxCount, scored.length));
  const pickIds = top.slice(0, 4).map((x) => x.e.id);
  const selectedIds = top
    .map((x) => x.e)
    .sort((a, b) => a.startAt.localeCompare(b.startAt))
    .map((e) => e.id);

  return { selectedIds, pickIds };
}

// ─── Rich Deterministic Chinese Editorial Engine ─────────────────────────────

function buildPrepTip(e: XhsEventItem, isHandsOn: boolean): string {
  const parts: string[] = [];
  if (e.status === 'sold_out') parts.push('当前满员可盯候补');
  else if (e.status === 'waitlist') parts.push('候补中建议先登记');
  else if (e.status === 'approval') parts.push('需审核建议尽早填表');

  if (e.isOnline) parts.push('线上免通勤');
  else if (e.mrtLabel) parts.push(`近 ${e.mrtLabel}`);
  if (isHandsOn && !/drawing|tile|art/i.test(e.title)) parts.push('建议带电脑');
  if (e.hiringCompanyNames?.length) parts.push(`可顺看 ${e.hiringCompanyNames[0]} 在招岗`);

  return parts.length ? `${parts.slice(0, 2).join('，')}。` : '建议提前 10 分钟签到交流。';
}

export function buildRichEventEditorial(e: XhsEventItem): RichEventEditorial {
  const raw = `${e.title} ${e.organiser} ${(e.tags ?? []).join(' ')}`.toLowerCase();
  const dur = durationLabelOf(e.startAt, e.endAt);
  const host = e.organiser || channelNameOf(e);
  const companyTag = e.companyBadges?.[0]?.name;

  let cnCategory = 'AI 社区分享';
  let mapShortTitle = truncate(e.title, 13);
  let coreSummary = '';
  let whoItsFor = '';
  let isHandsOn = false;

  if (/trajectory|trajectories|eval|evaluation/.test(raw)) {
    cnCategory = 'Agent 评测实战';
    mapShortTitle = 'Agent 评测与轨迹分析';
    coreSummary = `聚焦 Agent 运行轨迹与效果评估方法，适合把 Demo 做进业务时排查稳定性与幻觉。`;
    whoItsFor = '做 Agent 开发的工程师、技术 PM 与独立开发者';
    isHandsOn = true;
  } else if (/kirocrew|crew control|harnessing ai agents/.test(raw)) {
    cnCategory = '多智能体协作';
    mapShortTitle = 'KiroCrew 智能体协作';
    coreSummary = `拆解如何编排管控多个 AI Agent（KiroCrew），聚焦任务分发、边界控制与团队提效。`;
    whoItsFor = '想引入多智能体提效的工程师与 Tech Lead';
  } else if (/aws\s+re:?invent|re:?cap/.test(raw)) {
    cnCategory = '云厂商前沿复盘';
    mapShortTitle = 'AWS re:Invent 复盘';
    coreSummary = `浓缩复盘 AWS re:Invent Agentic AI 核心发布，梳理云端大模型与企业落地新能力。`;
    whoItsFor = '云架构师、后端/AI 工程师及 AWS 生态从业者';
  } else if (/copilot.*coding agent|coding agent/.test(raw)) {
    cnCategory = 'AI 编程工作流';
    mapShortTitle = 'Copilot → 编程 Agent';
    coreSummary = `复盘从代码补全升级到自主 Coding Agent 的范式变化，拆解提示、审查与协作边界。`;
    whoItsFor = '想升级 AI 编程流的前后端开发者与技术主管';
    isHandsOn = true;
  } else if (/hand your weekly admin|ai teammate|busywork|automate/.test(raw)) {
    cnCategory = 'AI 行政自动化';
    mapShortTitle = 'AI 队友 · 行政提效';
    coreSummary = `把每周重复的邮件、表格与跟进交给 AI 队友，现场实操拆解可复用自动化流程。`;
    whoItsFor = '想给日常琐事减负的 OPC 创客与职场人';
    isHandsOn = true;
  } else if (/traditional drawing|ai art creation|手绘|tilepainting|nanyangstyle/.test(raw)) {
    cnCategory = '手绘 × AI 艺术坊';
    mapShortTitle = '手绘 + AI 绘画工坊';
    coreSummary = `结合传统手绘/南洋花砖与 AI 绘画的线下体验课，轻松完成自己的视觉作品。`;
    whoItsFor = '零基础想玩 AI 创意的艺术与设计爱好者';
    isHandsOn = true;
  } else if (/workspace studio|no[- ]?code|without coding|零代码/.test(raw)) {
    cnCategory = '零代码 AI 工作流';
    mapShortTitle = '零代码 AI 工作流';
    coreSummary = `零代码用办公套件搭建 AI 自动化，演示文档、表格与消息串联的上手路径。`;
    whoItsFor = '非技术背景职场人、运营与自由职业者';
    isHandsOn = true;
  } else if (/certified generative ai|certification|self study|认证/.test(raw)) {
    cnCategory = 'GenAI 能力认证';
    mapShortTitle = 'GenAI 认证辅导课';
    coreSummary = `围绕生成式 AI 认证核心知识点与框架，适合系统补齐底座和了解备考方向。`;
    whoItsFor = '计划考取 GenAI 认证或系统入门的从业者';
  } else if (/safety professional|safety|governance|compliance|风险|合规/.test(raw)) {
    cnCategory = 'AI 安全与落地';
    mapShortTitle = 'GenAI 安全与实践';
    coreSummary = `拆解生成式 AI 的实际用法、风险点与合规边界，更稳妥地把工具用进日常工作。`;
    whoItsFor = '关注 AI 安全、治理与落地的专业团队';
  } else if (/techconnect|virtual job|job and networking|求职|招聘/.test(raw)) {
    cnCategory = '求职与行业连接';
    mapShortTitle = 'TechConnect 求职社交';
    coreSummary = `结合科技岗位趋势与线上 networking，适合看机会或提前认识行业同行。`;
    whoItsFor = '正在新加坡看 AI/科技机会的求职者与转行者';
  } else if (/become an ai builder|odsc|bootcamp/.test(raw)) {
    cnCategory = 'AI Builder 路线';
    mapShortTitle = 'AI Builder 成长路径';
    coreSummary = `梳理 2027 AI Builder 能力模型、工程实践与常用工具栈，帮自己定学习计划。`;
    whoItsFor = '想转型 AI 开发或规划进阶路径的工程师';
  } else if (/free ai masterclass|masterclass/.test(raw)) {
    cnCategory = 'AI 入门公开课';
    mapShortTitle = '免费 AI 公开体验课';
    coreSummary = `面向大众的免费 AI 入门与变现应用课，快速看懂常见工具能解决哪些事。`;
    whoItsFor = '刚接触 AI 工具的初学者、职场人与小店主';
  } else if (/ai demo|show\s*&?\s*tell|demo day|micro-duck/.test(raw)) {
    cnCategory = '线下 Demo 局';
    mapShortTitle = /micro-duck/.test(raw) ? 'SQ 社区创客聚会' : 'AI 实机 Demo 演示';
    coreSummary = `轻松接地气的线下演示局，看创作者展示真实小项目与实验，边聊边交朋友。`;
    whoItsFor = '喜欢看真实作品、想认识本地创客的玩家';
  } else if (/robotics|embodied|physical ai|hardware/.test(raw)) {
    cnCategory = '具身智能 · 机器人';
    mapShortTitle = '具身智能与机器人';
    coreSummary = `聚焦物理世界 AI、机器人与硬件协同，近距离了解本地研究团队的技术路线。`;
    whoItsFor = '机器人研究者、硬件爱好者与硬科技工程师';
  } else if (/roast\s+my\s+tech|roast/i.test(raw)) {
    cnCategory = '技术产品吐槽局';
    mapShortTitle = '技术产品 Roast 现场';
    coreSummary = `直接带项目上台接受同行犀利点评与优化建议，比纯听讲座更快暴露盲区。`;
    whoItsFor = '正在打磨产品的独立开发者、PM 与创始人';
  } else if (/hackathon|build|prototyping|coding dojo|workshop|vibe cod|devfest/.test(raw)) {
    cnCategory = '动手实战工作坊';
    mapShortTitle = truncate(e.title.replace(/singapore|2026|2027/gi, '').trim(), 13) || 'AI 动手实战坊';
    coreSummary = `以动手实践为主的 ${dur}活动，从问题拆解到现场原型，重点把想法真跑通。`;
    whoItsFor = '想亲手写代码或搭原型的开发者与构建者';
    isHandsOn = true;
  } else if (/walk|coffee|mixer|drinks|networking|social|unite|breakfast|party|bbq/.test(raw)) {
    cnCategory = '轻松社区社交';
    mapShortTitle = truncate(e.title, 13);
    coreSummary = `低压力的线下破冰见面局，没有枯燥 PPT，直接认识新加坡同频 AI 伙伴。`;
    whoItsFor = '想拓展本地科技圈子的 AI 从业者与新朋友';
  } else {
    cnCategory = companyTag ? `${companyTag} 相关局` : 'AI 社区活动';
    mapShortTitle = truncate(e.title.replace(/\s*\([^)]*\)\s*/g, ' ').trim(), 13);
    coreSummary = `由 ${host} 组织的 ${dur}交流场次，围绕「${truncate(e.title, 28)}」展开实践讨论。`;
    whoItsFor = e.hiringCompanyNames?.length
      ? `关注 ${e.hiringCompanyNames[0]} 动态的求职者与开发者`
      : '关注新加坡 AI 落地的学习者与从业者';
  }

  const prepTip = buildPrepTip(e, isHandsOn);
  return {
    cnCategory,
    mapShortTitle,
    durationLabel: dur,
    detailSummary: `${coreSummary}${prepTip}`,
    whoItsFor,
    prepTip,
    buyerLine: truncate(coreSummary.replace(/。$/, ''), 26),
  };
}

export function inferAudienceFit(e: XhsEventItem): { audience: string; interest: string } {
  const ed = buildRichEventEditorial(e);
  return { audience: truncate(ed.whoItsFor, 24), interest: ed.cnCategory };
}

// ─── Brand Header & Shell (PORTABLE_SPEC.md compliant) ──────────────────────

const STAY_SG_INLINE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 92 48" width="90" height="47">
  <rect x="4" y="4" width="84" height="30" rx="6" fill="#231F20"/>
  <text x="46" y="25" text-anchor="middle" fill="#FFFFFF" font-family="-apple-system, 'Helvetica Neue', Arial, sans-serif" font-size="18" font-weight="800" font-style="italic" letter-spacing="-0.3">Stay SG</text>
  <g transform="translate(41, 25)">
    <path d="M4 2 C4 0.5 6.5 0.5 6.5 2 L6.5 7.5 L8 7.5 C9.2 7.5 10 8.3 10 9.5 L10 10.5 C11.2 10.5 12 11.3 12 12.5 L12 15.5 C12 18 10 20 7.5 20 L5.5 20 C3.2 20 1.5 18.2 1.5 15.8 L1.5 11.5 C1.5 10.2 2.5 9.5 4 9.5 Z" fill="#FFFFFF" stroke="#231F20" stroke-width="1.4" stroke-linejoin="round"/>
  </g>
</svg>`;

const SG_AI_OASIS_MINI_MARK = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" width="26" height="26" aria-hidden="true">
  <rect width="28" height="28" rx="8" fill="#1257FD"/>
  <text x="14" y="19" text-anchor="middle" fill="#FFFFFF" font-family="-apple-system, 'Helvetica Neue', Arial, sans-serif" font-size="12" font-weight="800" letter-spacing="-0.4">SG</text>
</svg>`;

function renderCardShell(opts: {
  titlePlain: string;
  bodyHtml: string;
  footerTopic: string;
  pageNum: string;
  pageTotal: string;
  variant: TemplateVariant;
}): string {
  const isB = opts.variant === 'variant-b';
  return `<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8">
<title>${esc(opts.titlePlain)}</title>
<style>
  :root {
    --ink: #141414;
    --accent: #1257FD;
    --accent-dark: #0B45D6;
    --accent-soft: #EEF3FF;
    --paper: ${isB ? '#FAFAF8' : '#FFFFFF'};
    --muted: #52525B;
    --line: #D4D8E0;
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body {
    width: 1080px;
    height: 1440px;
    padding: 34px 50px 64px;
    position: relative;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    background: var(--paper);
    color: var(--ink);
    font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .brand-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    border-bottom: 1.5px solid #E2E5EB;
    padding-bottom: 11px;
    margin-bottom: 10px;
    flex-shrink: 0;
  }
  .brand-left { display: inline-flex; align-items: center; gap: 12px; }
  .brand-pill {
    display: inline-flex; align-items: center; justify-content: center;
    background: #141414; color: #FFFFFF; border-radius: 999px;
    padding: 9px 28px; font-size: 27px; font-weight: 900; letter-spacing: 0.8px; line-height: 1.1;
  }
  .oasis-pill {
    display: inline-flex; align-items: center; gap: 8px;
    background: #FFFFFF; border: 1.5px solid #D4D8E0; border-radius: 999px;
    padding: 5px 17px 5px 8px; font-size: 24px; font-weight: 800; color: #141414; line-height: 1.1;
  }
  .brand-logo {
    display: inline-flex; align-items: center; justify-content: center;
    background: #FFFFFF; border: 1.5px solid #D4D8E0; border-radius: 999px; padding: 2px 10px; height: 50px;
  }
  .page-body {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  footer {
    position: absolute;
    bottom: 22px;
    left: 50px;
    right: 50px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 23px;
    font-weight: 700;
    color: var(--muted);
    border-top: 1.5px solid #E5E7EB;
    padding-top: 9px;
  }
  .cover-headline {
    font-size: 84px;
    font-weight: 900;
    line-height: 1.06;
    letter-spacing: -2.2px;
    text-align: center;
    white-space: nowrap;
    margin: 0;
    color: #0A0A0A;
  }
  .inner-headline {
    font-size: 68px;
    font-weight: 900;
    line-height: 1.08;
    letter-spacing: -1.8px;
    text-align: center;
    white-space: nowrap;
    margin: 0;
    color: #0A0A0A;
  }
  .closing-headline {
    font-size: 72px;
    font-weight: 900;
    line-height: 1.08;
    letter-spacing: -2px;
    text-align: center;
    white-space: nowrap;
    margin: 0;
    color: #0A0A0A;
  }
  .pill {
    display: inline-flex; align-items: center; gap: 5px;
    font-size: 21.5px; font-weight: 800; padding: 4px 13px; border-radius: 999px;
    border: 1.5px solid #141414; background: #FFFFFF; color: #141414;
    white-space: nowrap; line-height: 1.15;
  }
  .pill--dark { background: #141414; border-color: #141414; color: #FFFFFF; }
  .pill--blue { background: #1257FD; border-color: #1257FD; color: #FFFFFF; }
  .pill--blue-soft { background: #EEF3FF; border-color: #BDD2FF; color: #0B45D6; }
  .pill--soft { background: #F4F5F7; border-color: #D4D8E0; color: #27272A; }
  .pill--white { background: #FFFFFF; border-color: #FFFFFF; color: #0A0A0A; }
  .pill--gold { background: #FFF3B0; border-color: #FFF3B0; color: #141414; }
  .src-avatar {
    border-radius: 999px; border: 2px solid #FFFFFF; box-shadow: 0 0 0 1px #D4D8E0;
    overflow: hidden; background: #FFFFFF; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;
  }
  .src-avatar img { width: 100%; height: 100%; display: block; }
  .src-avatar-fallback {
    width: 100%; height: 100%; display: flex; align-items: center; justify-content: center;
    font-weight: 800; background: #141414; color: #FFFFFF;
  }
</style>
<body>
  <header class="brand-header">
    <div class="brand-left">
      <span class="brand-pill">人在坡岛</span>
      <span class="oasis-pill">${SG_AI_OASIS_MINI_MARK}<span>SG AI Oasis</span></span>
    </div>
    <span class="brand-logo" aria-label="Stay SG">${STAY_SG_INLINE_SVG}</span>
  </header>
  <div class="page-body">
    ${opts.bodyHtml}
  </div>
  <footer>
    <span>${esc(opts.footerTopic)}</span>
    <span style="font-variant-numeric:tabular-nums;">${esc(opts.pageNum)} / ${esc(opts.pageTotal)}</span>
  </footer>
</body>
</html>`;
}

// ─── Helpers: Avatar, Poster, QR, Fallback Map ──────────────────────────────

function renderAvatar(
  badge: XhsSourceBadge | undefined,
  fallback: string,
  proxy: boolean,
  sizePx = 32,
): string {
  const src = resolveAssetUrl(badge?.avatarUrl, proxy);
  const fit = badge?.avatarFit === 'contain' ? 'contain' : 'cover';
  const pad = badge?.avatarFit === 'contain' ? 'padding:3px;' : '';
  if (src) {
    return `<span class="src-avatar" style="width:${sizePx}px;height:${sizePx}px;"><img src="${esc(src)}" alt="${esc(badge?.shortName || fallback)}" style="object-fit:${fit};${pad}"/></span>`;
  }
  const init = (badge?.shortName || fallback || 'SG').trim().slice(0, 2).toUpperCase();
  return `<span class="src-avatar" style="width:${sizePx}px;height:${sizePx}px;"><span class="src-avatar-fallback" style="font-size:${Math.max(13, Math.round(sizePx * 0.42))}px;">${esc(init)}</span></span>`;
}

function renderPosterHtml(
  e: XhsEventItem,
  posterUrl: string | null,
  ed: RichEventEditorial,
  opts: { width: string; height: string; radius: number; border?: string; overlay?: string; forceContain?: boolean },
): string {
  const contain = opts.forceContain ?? posterNeedsContain(e);
  const bg = contain ? '#FFFFFF' : '#18181B';
  const img = posterUrl
    ? `<img src="${esc(posterUrl)}" alt="${esc(truncate(e.title, 28))}" style="width:100%;height:100%;object-fit:${contain ? 'contain' : 'cover'};display:block;${contain ? 'padding:6px;' : ''}"/>`
    : `<div style="width:100%;height:100%;display:flex;flex-direction:column;justify-content:space-between;padding:14px;background:linear-gradient(135deg,#18181B 0%,#2B303A 100%);color:#FFFFFF;">
         <span style="font-size:21px;font-weight:800;line-height:1.2;">${esc(ed.cnCategory)}</span>
         <span style="font-size:34px;font-weight:900;letter-spacing:-1px;">${esc(fmtShortDate(sgDateKey(e.startAt)))}</span>
       </div>`;
  return `<div style="position:relative;width:${opts.width};height:${opts.height};border-radius:${opts.radius}px;border:${opts.border ?? '1.8px solid #141414'};background:${bg};overflow:hidden;flex-shrink:0;">
    ${img}
    ${opts.overlay ?? ''}
  </div>`;
}

function buildScannableQrSvg(urlText: string, sizePx = 220): string {
  const fullUrl = /^https?:\/\//i.test(urlText) ? urlText : `https://${urlText}`;
  const qr = QRCode.create(fullUrl, { errorCorrectionLevel: 'M' });
  const count = qr.modules.size;
  const data = qr.modules.data;
  const margin = 2;
  const total = count + margin * 2;
  const rects: string[] = [];
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (data[r * count + c]) rects.push(`<rect x="${c + margin}" y="${r + margin}" width="1" height="1"/>`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${sizePx}" height="${sizePx}" shape-rendering="crispEdges" role="img" aria-label="扫码访问 ${esc(fullUrl)}" style="display:block;border-radius:12px;background:#FFFFFF;flex-shrink:0;">
    <rect width="${total}" height="${total}" fill="#FFFFFF"/>
    <g fill="#141414">${rects.join('')}</g>
  </svg>`;
}

const BIG_ICONS = {
  map: `<svg viewBox="0 0 48 48" width="52" height="52" fill="none" stroke="#141414" stroke-width="2.4" stroke-linejoin="round"><polygon points="6,13 18,8 30,13 42,8 42,35 30,40 18,35 6,40" fill="#EEF3FF"/><line x1="18" y1="8" x2="18" y2="35"/><line x1="30" y1="13" x2="30" y2="40"/><circle cx="24" cy="22" r="4.5" fill="#1257FD" stroke="#1257FD"/></svg>`,
  calendar: `<svg viewBox="0 0 48 48" width="52" height="52" fill="none" stroke="#141414" stroke-width="2.4" stroke-linejoin="round"><rect x="7" y="11" width="34" height="29" rx="5" fill="#FFFFFF"/><line x1="7" y1="20" x2="41" y2="20"/><line x1="15" y1="6" x2="15" y2="14"/><line x1="33" y1="6" x2="33" y2="14"/><rect x="14" y="26" width="8" height="8" rx="1.5" fill="#1257FD" stroke="#1257FD"/><line x1="27" y1="30" x2="35" y2="30"/></svg>`,
  community: `<svg viewBox="0 0 48 48" width="52" height="52" fill="none" stroke="#141414" stroke-width="2.4" stroke-linecap="round"><circle cx="24" cy="24" r="6" fill="#1257FD" stroke="#1257FD"/><circle cx="11" cy="14" r="4.5" fill="#EEF3FF"/><circle cx="37" cy="14" r="4.5" fill="#EEF3FF"/><circle cx="12" cy="36" r="4.5" fill="#FFFFFF"/><circle cx="36" cy="36" r="4.5" fill="#FFFFFF"/><line x1="15" y1="17" x2="19.5" y2="20.5"/><line x1="33" y1="17" x2="28.5" y2="20.5"/><line x1="16" y1="33" x2="19.5" y2="28"/><line x1="32" y1="33" x2="28.5" y2="28"/></svg>`,
};

function buildCorridorFallbackSvg(events: XhsEventItem[], focusMode: MapFocusMode, w = 976, h = 688): string {
  const mapped: { e: XhsEventItem; idx: number; lat: number; lng: number; hiring: boolean }[] = [];
  events.forEach((e, i) => {
    if (e.isOnline) return;
    const geo = resolveEventGeo(e as SgEvent);
    if (geo) mapped.push({ e, idx: i + 1, lat: geo.lat, lng: geo.lng, hiring: (e.hiringCompanyNames?.length ?? 0) > 0 });
  });
  let minLng = 103.65, maxLng = 103.99, minLat = 1.24, maxLat = 1.44;
  if (focusMode !== 'island' && mapped.length > 0) {
    const lats = mapped.map((p) => p.lat);
    const lngs = mapped.map((p) => p.lng);
    const cLat = (Math.min(...lats) + Math.max(...lats)) / 2;
    const cLng = (Math.min(...lngs) + Math.max(...lngs)) / 2;
    const sLat = Math.max(Math.max(...lats) - Math.min(...lats), 0.048);
    const sLng = Math.max(Math.max(...lngs) - Math.min(...lngs), 0.085);
    minLng = cLng - sLng * 0.72;
    maxLng = cLng + sLng * 0.72;
    minLat = cLat - sLat * 0.74;
    maxLat = cLat + sLat * 0.74;
  }
  const proj = (lat: number, lng: number) => ({
    x: Math.round(((lng - minLng) / (maxLng - minLng)) * (w - 80) + 40),
    y: Math.round((1 - (lat - minLat) / (maxLat - minLat)) * (h - 80) + 40),
  });
  const sgCoast: [number, number][] = [
    [1.334, 103.635], [1.378, 103.662], [1.412, 103.688], [1.438, 103.725], [1.452, 103.765], [1.468, 103.802],
    [1.462, 103.842], [1.434, 103.878], [1.412, 103.912], [1.392, 103.962], [1.364, 104.002], [1.326, 103.988],
    [1.312, 103.952], [1.300, 103.914], [1.292, 103.878], [1.278, 103.860], [1.268, 103.840], [1.265, 103.816],
    [1.276, 103.788], [1.292, 103.758], [1.304, 103.715], [1.315, 103.670],
  ];
  const coastPath = sgCoast.map(([lat, lng], i) => {
    const p = proj(lat, lng);
    return `${i === 0 ? 'M' : 'L'}${p.x} ${p.y}`;
  }).join(' ') + ' Z';
  const pins = mapped.slice(0, 8).map((m) => {
    const p = proj(m.lat, m.lng);
    const fill = m.hiring ? '#1257FD' : '#141414';
    return `<g><circle cx="${p.x}" cy="${p.y}" r="22" fill="${fill}" fill-opacity="0.18"/><circle cx="${p.x}" cy="${p.y}" r="15" fill="${fill}" stroke="#FFF" stroke-width="3"/><text x="${p.x}" y="${p.y + 6}" text-anchor="middle" font-size="16" font-weight="900" fill="#FFF">${String(m.idx).padStart(2, '0')}</text></g>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" style="width:100%;height:100%;display:block;background:#D4E2F2;"><path d="${coastPath}" fill="#F6F7F9" stroke="#9DB2C7" stroke-width="2.5" stroke-linejoin="round"/>${pins}</svg>`;
}

function collectUniqueSources(events: XhsEventItem[]): XhsSourceBadge[] {
  const map = new Map<string, XhsSourceBadge>();
  for (const e of events) for (const b of e.sourceBadges ?? []) if (!map.has(b.id)) map.set(b.id, b);
  return Array.from(map.values());
}

function chunkEvents<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

// Short micro-label underneath each circular logo window on the ultra-narrow right Dock
function shortChipLabel(cat: string): string {
  return cat
    .replace('云厂商前沿复盘', '云与前沿')
    .replace('多智能体协作', '多智能体')
    .replace('技术产品吐槽局', '产品吐槽局')
    .replace('具身智能 · 机器人', '具身机器人')
    .replace('Agent 评测实战', 'Agent 评测')
    .replace('线下 Demo 局', 'Demo 局')
    .replace('手绘 × AI 艺术坊', '手绘×AI')
    .replace('AI 行政自动化', 'AI 自动化')
    .replace('AI 编程工作流', 'AI 编程')
    .replace('零代码 AI 工作流', '零代码AI')
    .replace('动手实战工作坊', '实战工作坊')
    .replace('GenAI 能力认证', 'GenAI 认证')
    .replace('AI 安全与落地', 'AI 安全')
    .replace('求职与行业连接', '求职社交')
    .replace('AI Builder 路线', 'AI 进阶')
    .replace('AI 入门公开课', '入门公开课')
    .replace('轻松社区社交', '社区社交')
    .replace('Google 相关局', 'AI 营销')
    .replace('AI 社区活动', 'AI 社区');
}

function dockMicroLabel(e: XhsEventItem): string {
  const raw = e.title.toLowerCase();
  if (/aws\s+re:?invent/.test(raw)) return 'AWS';
  if (/kirocrew|crew control/.test(raw)) return 'Kiro';
  if (/micro-duck/.test(raw)) return 'Demo';
  if (/trajectory|eval/.test(raw)) return 'Agent';
  if (/embodied|robotics/.test(raw)) return '具身';
  if (/roast/.test(raw)) return 'Roast';
  if (/drawing|art/.test(raw)) return '手绘';
  if (/admin|teammate/.test(raw)) return '提效';
  if (/copilot|coding/.test(raw)) return '编程';
  return truncate(buildRichEventEditorial(e).cnCategory, 3).replace(/…$/, '');
}

function buildRightLogoCircleDockHtml(
  events: XhsEventItem[],
  opts: {
    mode: 'split-panel' | 'floating-glass';
    proxy: boolean;
    getPoster: (e: XhsEventItem) => string | null;
    indexMap: Map<string, number>;
    windowTotalCount?: number;
    periodLabel?: string;
  },
): string {
  const isFloat = opts.mode === 'floating-glass';
  const featuredCount = events.length;
  const displayTotal = Math.max(opts.windowTotalCount ?? featuredCount, featuredCount);
  const hasMoreInWindow = displayTotal > featuredCount;
  const maxCircles = displayTotal > 6 ? 5 : featuredCount;
  const shown = events.slice(0, maxCircles);
  const extraCount = displayTotal > shown.length ? displayTotal - shown.length : 0;
  const periodLabel = opts.periodLabel || '本周活动';

  const circlesHtml = shown
    .map((e) => {
      const idx = opts.indexMap.get(e.id) ?? 1;
      const isHiring = (e.hiringCompanyNames?.length ?? 0) > 0;
      const poster = opts.getPoster(e);
      const src = e.sourceBadges?.[0];
      const imgUrl = poster || resolveAssetUrl(src?.avatarUrl, opts.proxy);
      const contain = !poster || posterNeedsContain(e);
      const ringColor = isHiring ? '#1257FD' : '#141414';
      const inner = imgUrl
        ? `<img src="${esc(imgUrl)}" alt="" style="width:100%;height:100%;object-fit:${contain ? 'contain' : 'cover'};display:block;${contain ? 'padding:5px;background:#FFFFFF;' : ''}"/>`
        : `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:#141414;color:#FFFFFF;font-size:26px;font-weight:900;">${esc((e.organiser || 'AI').slice(0, 2).toUpperCase())}</div>`;

      return `<div style="display:flex;flex-direction:column;align-items:center;gap:5px;">
        <div style="position:relative;width:84px;height:84px;">
          <div style="width:84px;height:84px;border-radius:999px;border:3.5px solid ${ringColor};background:#FFFFFF;overflow:hidden;box-shadow:0 4px 12px rgba(15,23,42,0.12);">
            ${inner}
          </div>
          <span style="position:absolute;top:-5px;left:-6px;min-width:30px;height:26px;padding:0 5px;border-radius:999px;background:${ringColor};color:#FFFFFF;border:2.5px solid #FFFFFF;display:inline-flex;align-items:center;justify-content:center;font-size:16.5px;font-weight:900;line-height:1;">${String(idx).padStart(2, '0')}</span>
          ${src?.avatarUrl ? `<span style="position:absolute;right:-4px;bottom:-3px;">${renderAvatar(src, e.organiser, opts.proxy, 28)}</span>` : ''}
        </div>
        <span style="font-size:21px;font-weight:900;color:#141414;line-height:1.1;white-space:nowrap;">${esc(dockMicroLabel(e))}</span>
      </div>`;
    })
    .join('');

  const moreBubble =
    extraCount > 0
      ? `<div style="display:flex;flex-direction:column;align-items:center;gap:5px;">
           <div style="width:82px;height:82px;border-radius:999px;background:#141414;color:#FFFFFF;border:3px solid #FFFFFF;box-shadow:0 4px 10px rgba(0,0,0,0.16);display:flex;align-items:center;justify-content:center;font-size:27px;font-weight:900;">+${extraCount}</div>
           <span style="font-size:20px;font-weight:800;color:#3F3F46;white-space:nowrap;">${hasMoreInWindow ? '见汇总页' : '更多场'}</span>
         </div>`
      : '';

  const containerStyle = isFloat
    ? `position:absolute;top:14px;right:14px;bottom:14px;width:144px;border-radius:22px;background:rgba(255,255,255,0.88);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);border:2px solid rgba(20,20,20,0.85);box-shadow:0 12px 28px rgba(15,23,42,0.16);padding:16px 10px;display:flex;flex-direction:column;align-items:center;justify-content:space-between;`
    : `width:154px;flex-shrink:0;border-radius:20px;background:#F4F6FA;border:2.2px solid #141414;padding:18px 10px;display:flex;flex-direction:column;align-items:center;justify-content:space-between;`;

  return `<aside style="${containerStyle}">
    <div style="text-align:center;border-bottom:1.5px solid #D4D8E0;padding-bottom:10px;width:100%;">
      <div style="font-size:40px;font-weight:900;color:#1257FD;line-height:1;letter-spacing:-1px;">${displayTotal}<span style="font-size:22px;font-weight:900;color:#141414;margin-left:2px;">场</span></div>
      <div style="font-size:20px;font-weight:800;color:#3F3F46;margin-top:4px;white-space:nowrap;">${esc(periodLabel)}</div>
    </div>
    <div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:space-evenly;gap:6px;width:100%;padding-top:6px;">
      ${circlesHtml || `<div style="font-size:21px;color:#52525B;text-align:center;">暂无<br>活动</div>`}
      ${moreBubble}
    </div>
  </aside>`;
}

// Compute comfortable single-line title font-size clamp ONLY when custom user title is very long
function singleLineFontPx(text: string, basePx: number, maxLen: number): number {
  const cleanLen = text.replace(/\s+/g, '').length;
  if (cleanLen <= maxLen) return basePx;
  return Math.max(46, Math.round((basePx * maxLen) / cleanLen));
}

// ─── Main V2 Generator (A1 & A2 with Mid-Upper Single-Line Big Headlines + 3-up/6-up + 3-Pillar Closing) ─

export function generateXhsLifePack(
  allEvents: XhsEventItem[],
  config: XhsDeckConfig,
): GeneratedXhsPack {
  const variant: TemplateVariant = config.templateVariant ?? 'variant-a';
  const focusMode: MapFocusMode = config.mapFocusMode ?? 'corridor';
  const density: DetailDensity = config.detailDensity ?? (variant === 'variant-b' ? '6-up' : '3-up');
  const proxy = config.proxyExternalImages !== false;

  const byId = new Map(allEvents.map((e) => [e.id, e]));
  const selectedEvents = config.selectedEventIds
    .map((id) => byId.get(id))
    .filter((e): e is XhsEventItem => Boolean(e))
    .sort((a, b) => a.startAt.localeCompare(b.startAt));

  const indexMap = new Map<string, number>();
  selectedEvents.forEach((e, i) => indexMap.set(e.id, i + 1));
  const featuredSet = new Set(selectedEvents.map((e) => e.id));

  const includeFullSummary = config.includeFullSummary ?? config.includeOverflowChecklist ?? true;
  const rawSummarySource = config.summaryEventIds
    ? config.summaryEventIds.map((id) => byId.get(id)).filter((e): e is XhsEventItem => Boolean(e))
    : allEvents.filter((e) => {
        const d = sgDateKey(e.startAt);
        return d >= config.startDate && d <= config.endDate;
      });
  const summaryEvents = dedupeExactSameSlotEvents(rawSummarySource, featuredSet);

  const startMs = new Date(`${config.startDate}T12:00:00+08:00`).getTime();
  const endMs = new Date(`${config.endDate}T12:00:00+08:00`).getTime();
  const daysSpan = Math.max(1, Math.round((endMs - startMs) / 86400000) + 1);
  const isTwoWeeks = daysSpan >= 11 && daysSpan <= 16;
  const periodLabel = isTwoWeeks ? '两周活动' : daysSpan > 16 ? '近期活动' : '本周活动';
  const defaultCoverTitleA = isTwoWeeks
    ? '新加坡两周 AI 活动地图'
    : daysSpan > 16
      ? '新加坡近期 AI 活动地图'
      : '新加坡本周 AI 活动地图';
  const defaultCoverTitleB = isTwoWeeks
    ? '新加坡两周 AI 活动精选'
    : '新加坡 AI 活动本周精选';

  const explicitPicks = config.pickEventIds.map((id) => byId.get(id)).filter((e): e is XhsEventItem => Boolean(e));
  const heroPicks: XhsEventItem[] =
    explicitPicks.length > 0
      ? explicitPicks.slice(0, 4)
      : [...selectedEvents].sort((a, b) => {
          const score = (x: XhsEventItem) =>
            (x.isFriendEvent ? 50 : 0) + (x.hiringCompanyNames?.length ? 30 : 0) + (x.coverImageUrl ? 18 : 0);
          return score(b) - score(a);
        }).slice(0, 4);

  const dateRange = `${fmtShortDate(config.startDate)} – ${fmtShortDate(config.endDate)}`;
  const footerViolations = checkFooterTopic(config.footerTopic);

  const hiringTotal = selectedEvents.filter((e) => (e.hiringCompanyNames?.length ?? 0) > 0).length;
  const freeTotal = selectedEvents.filter((e) => e.isFree === true).length;
  const summaryHiringTotal = summaryEvents.filter((e) => (e.hiringCompanyNames?.length ?? 0) > 0).length;
  const summaryFreeTotal = summaryEvents.filter((e) => e.isFree === true).length;
  const onlineTotal = selectedEvents.filter((e) => e.isOnline).length;
  const mappedTotal = selectedEvents.filter((e) => !e.isOnline && resolveEventGeo(e as SgEvent) !== null).length;

  const uniqueSources = collectUniqueSources(summaryEvents.length > 0 ? summaryEvents : selectedEvents);
  const allCommunityLogos = (config.communityLogos && config.communityLogos.length > 0 ? config.communityLogos : uniqueSources).slice(0, 8);
  const cleanSiteUrl = (config.siteUrl || 'sgaioasis.vercel.app/zh').replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  const keywordsList = (config.searchKeywords || 'SG AI Oasis · sgaioasis · 人在坡岛')
    .split(/[·,，/]/)
    .map((s) => s.trim())
    .filter(Boolean);

  const getPoster = (e: XhsEventItem) => config.customPosters?.[e.id] || resolveAssetUrl(e.coverImageUrl, proxy);
  const getEd = (e: XhsEventItem): RichEventEditorial => {
    const base = buildRichEventEditorial(e);
    return {
      ...base,
      detailSummary: (config.detailNotes?.[e.id] ?? '').trim() || base.detailSummary,
      whoItsFor: (config.audienceNotes[e.id] ?? e.friendNote ?? '').trim() || base.whoItsFor,
    };
  };

  type DraftPage = {
    role: string;
    kind: 'cover' | 'detail' | 'summary' | 'closing';
    primaryStyle: DiagrammeStyle;
    titlePlain: string;
    bodyHtml: string;
    warnings: string[];
  };
  const drafts: DraftPage[] = [];

  // ═══════════════════════════════════════════════════════════════════════════
  // PAGE 01 — TOP-SHIFTED GIANT 84px SINGLE-LINE TITLE + LEFT 3:4 MAP + RIGHT NARROW CIRCLE DOCK
  // ═══════════════════════════════════════════════════════════════════════════
  const coverCountSummary = includeFullSummary && summaryEvents.length > selectedEvents.length
    ? `共 ${summaryEvents.length} 场 · 精选 ${selectedEvents.length} 场 · ${summaryFreeTotal} 场免费`
    : `${hiringTotal} 场在招 · ${freeTotal} 场免费`;

  if (variant === 'variant-a') {
    // Version 1 (A1): Independent Split UI — Left 808x1012 Vertical Map + Right 154x1012 Logo Circle Dock
    const rawTitle = (config.coverTitle || defaultCoverTitleA).replace(/\n/g, ' ').trim();
    const titlePx = singleLineFontPx(rawTitle, 84, 11);
    const mapImg = config.coverMapSnapshotDataUrl
      ? `<img src="${esc(config.coverMapSnapshotDataUrl)}" alt="竖向 3:4 核心活动区放大地图" style="width:100%;height:100%;object-fit:contain;display:block;background:#d4e2f2;"/>`
      : buildCorridorFallbackSvg(selectedEvents, focusMode, 808, 1012);

    const dockHtml = buildRightLogoCircleDockHtml(selectedEvents, {
      mode: 'split-panel',
      proxy,
      getPoster,
      indexMap,
      windowTotalCount: includeFullSummary ? summaryEvents.length : selectedEvents.length,
      periodLabel,
    });

    drafts.push({
      role: 'V3-A1 封面 · 上下移大标题 + 左 3:4 竖图 + 右圆窗窄栏',
      kind: 'cover',
      primaryStyle: 'hairline',
      titlePlain: rawTitle,
      warnings: selectedEvents.length === 0 ? ['请先在左侧选择活动'] : [],
      bodyHtml: `
        <!-- Shifted-down Upper Single-Line Giant Headline (generous breathing room) -->
        <div style="display:flex;flex-direction:column;align-items:center;gap:14px;padding:30px 0 8px;flex-shrink:0;">
          <div style="display:inline-flex;align-items:center;gap:14px;background:#EEF3FF;border:2px solid #1257FD;border-radius:999px;padding:7px 24px;">
            <span style="font-size:24.5px;font-weight:900;color:#0B45D6;white-space:nowrap;">${esc(dateRange)}</span>
            <span style="width:2px;height:20px;background:#93C5FD;flex-shrink:0;"></span>
            <span style="font-size:24.5px;font-weight:900;color:#141414;white-space:nowrap;">${esc(coverCountSummary)}</span>
          </div>
          <h1 class="cover-headline" style="font-size:${titlePx}px;">${esc(rawTitle)}</h1>
        </div>

        <!-- UI Left-Right Split Stage (1012px tall) -->
        <div style="display:flex;gap:16px;flex:1;min-height:0;align-items:stretch;">
          <div style="flex:1;min-width:0;border:2.5px solid #141414;border-radius:20px;overflow:hidden;background:#d4e2f2;display:flex;align-items:center;justify-content:center;position:relative;">
            ${mapImg}
          </div>
          ${dockHtml}
        </div>
      `,
    });
  } else {
    // Version 2 (A2): Full-Width Vertical 3:4 Map + Right Frosted-Glass Floating Circle Dock
    const rawTitle = (config.coverTitle || defaultCoverTitleB).replace(/\n/g, ' ').trim();
    const titlePx = singleLineFontPx(rawTitle, 84, 11);
    const mapWideUrl = config.coverMapWideDataUrl || config.coverMapSnapshotDataUrl;
    const mapImg = mapWideUrl
      ? `<img src="${esc(mapWideUrl)}" alt="全幅竖向 3:4 核心活动区地图" style="width:100%;height:100%;object-fit:contain;display:block;background:#d4e2f2;"/>`
      : buildCorridorFallbackSvg(selectedEvents, focusMode, 976, 1012);

    const floatingDockHtml = buildRightLogoCircleDockHtml(selectedEvents, {
      mode: 'floating-glass',
      proxy,
      getPoster,
      indexMap,
      windowTotalCount: includeFullSummary ? summaryEvents.length : selectedEvents.length,
      periodLabel,
    });

    drafts.push({
      role: 'V3-A2 封面 · 上下移大标题 + 全幅竖图 + 悬浮毛玻璃圆窗',
      kind: 'cover',
      primaryStyle: 'notionaly',
      titlePlain: rawTitle,
      warnings: selectedEvents.length === 0 ? ['请先在左侧选择活动'] : [],
      bodyHtml: `
        <!-- Shifted-down Upper Single-Line Giant Headline -->
        <div style="display:flex;flex-direction:column;align-items:center;gap:14px;padding:30px 0 8px;flex-shrink:0;">
          <div style="display:inline-flex;align-items:center;gap:14px;background:#141414;color:#FFFFFF;border-radius:999px;padding:7px 26px;">
            <span style="font-size:24.5px;font-weight:900;white-space:nowrap;">${esc(dateRange)}</span>
            <span style="width:2px;height:20px;background:rgba(255,255,255,0.35);flex-shrink:0;"></span>
            <span style="font-size:24.5px;font-weight:900;color:#FFF3B0;white-space:nowrap;">${esc(coverCountSummary)}</span>
          </div>
          <h1 class="cover-headline" style="font-size:${titlePx}px;">${esc(rawTitle)}</h1>
        </div>

        <!-- Full-Width Vertical 3:4 Map with Floating Glass Logo Dock inside Right Safe Zone -->
        <div style="flex:1;min-height:0;border:2.5px solid #141414;border-radius:22px;overflow:hidden;background:#d4e2f2;position:relative;display:flex;align-items:center;justify-content:center;">
          ${mapImg}
          ${floatingDockHtml}
        </div>
      `,
    });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // INNER PAGES — Scheme-A Blue/Black Header Cards (`3-up` / `6-up` / `2-up`)
  // ═══════════════════════════════════════════════════════════════════════════
  const perPage = density === '6-up' ? 6 : density === '2-up' ? 2 : 3;
  const groups = chunkEvents(selectedEvents, perPage);

  groups.forEach((group, gIdx) => {
    const firstD = group[0];
    const lastD = group[group.length - 1];
    const spanStr =
      fmtShortDate(sgDateKey(firstD.startAt)) === fmtShortDate(sgDateKey(lastD.startAt))
        ? `${fmtShortDate(sgDateKey(firstD.startAt))} ${fmtWeekdayZh(firstD.startAt)}`
        : `${fmtShortDate(sgDateKey(firstD.startAt))}–${fmtShortDate(sgDateKey(lastD.startAt))}`;
    const pageTitle =
      density === '6-up'
        ? `精选 ${group.length} 场活动一页全览`
        : `${spanStr} 精选活动详情`;

    if (density === '6-up') {
      // 2x3 EXTRA-LARGE FONT Poster Grid — all visible text >= 24px!
      const cardsHtml = group
        .map((e) => {
          const idx = indexMap.get(e.id) ?? 1;
          const ed = getEd(e);
          const src = e.sourceBadges?.[0];
          const isHiring = (e.hiringCompanyNames?.length ?? 0) > 0;
          const fee = priceDisplay(e);
          const placeTxt = e.isOnline ? '线上' : (e.mrtLabel || truncate(e.venue || '待公布', 9)).replace(/\s*站$/, '');

          return `<div style="border:2.2px solid #141414;border-radius:16px;overflow:hidden;background:#FFFFFF;display:flex;flex-direction:column;">
            <div style="background:${isHiring ? '#1257FD' : '#141414'};color:#FFFFFF;padding:8px 12px;display:flex;justify-content:space-between;align-items:center;gap:6px;flex-shrink:0;">
              <div style="display:flex;align-items:center;gap:7px;min-width:0;">
                <span style="background:#FFFFFF;color:${isHiring ? '#1257FD' : '#141414'};border-radius:7px;padding:1px 8px;font-size:24px;font-weight:900;flex-shrink:0;">${String(idx).padStart(2, '0')}</span>
                <span style="font-size:24.5px;font-weight:900;white-space:nowrap;">${esc(fmtShortDate(sgDateKey(e.startAt)))} ${esc(fmtTimeOnly(e.startAt))}</span>
              </div>
              <span class="pill ${isHiring ? 'pill--gold' : 'pill--white'}" style="font-size:23px;padding:2px 10px;border:0;">${isHiring ? '在招' : esc(fee.shortPill)}</span>
            </div>

            ${renderPosterHtml(e, getPoster(e), ed, {
              width: '100%',
              height: '112px',
              radius: 0,
              border: '0',
              overlay: `
                <div style="position:absolute;left:8px;bottom:8px;display:inline-flex;align-items:center;gap:6px;background:rgba(255,255,255,0.97);border:1.5px solid #141414;border-radius:999px;padding:2px 11px 2px 3px;">
                  ${renderAvatar(src, e.organiser, proxy, 26)}
                  <span style="font-size:23px;font-weight:900;color:#141414;">${esc(truncate(src?.shortName || e.organiser, 10))}</span>
                </div>
              `,
            })}

            <div style="padding:10px 13px;flex:1;display:flex;flex-direction:column;justify-content:space-between;gap:6px;border-top:1.5px solid #E5E7EB;">
              <div style="font-size:28.5px;font-weight:900;line-height:1.18;color:#0A0A0A;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">${esc(e.title)}</div>
              <div style="background:${isHiring ? '#EEF3FF' : '#F4F5F7'};border-left:4px solid ${isHiring ? '#1257FD' : '#141414'};border-radius:0 8px 8px 0;padding:5px 10px;font-size:24.5px;line-height:1.25;color:#141414;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">
                <b>适合：</b>${esc(ed.whoItsFor)}
              </div>
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:24px;font-weight:900;color:#27272A;">
                <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">📍 ${esc(placeTxt)}</span>
                <span style="color:${isHiring ? '#0B45D6' : '#52525B'};flex-shrink:0;">${esc(shortChipLabel(ed.cnCategory))}</span>
              </div>
            </div>
          </div>`;
        })
        .join('');

      drafts.push({
        role: `内页 6 场超大字 (${gIdx + 1}/${groups.length}) · ${spanStr}`,
        kind: 'detail',
        primaryStyle: 'diagram-design',
        titlePlain: pageTitle,
        warnings: [],
        bodyHtml: `
          <div style="display:flex;flex-direction:column;align-items:center;gap:6px;padding-top:18px;flex-shrink:0;">
            <h1 class="inner-headline" style="font-size:${singleLineFontPx(pageTitle, 68, 12)}px;">${esc(pageTitle)}</h1>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;grid-template-rows:repeat(${Math.ceil(group.length / 2)}, 1fr);gap:14px;flex:1;min-height:0;">
            ${cardsHtml}
          </div>
        `,
      });
    } else if (density === '3-up') {
      // 3-Up EXTRA-LARGE FONT Horizontal 2-Column Scheme-A Cards — all visible text >= 24.5px!
      const cardsHtml = group
        .map((e) => {
          const idx = indexMap.get(e.id) ?? 1;
          const ed = getEd(e);
          const src = e.sourceBadges?.[0];
          const comp = e.companyBadges?.[0];
          const isHiring = (e.hiringCompanyNames?.length ?? 0) > 0;
          const fee = priceDisplay(e);
          const placeTxt = e.isOnline ? '线上直播' : (e.mrtLabel || truncate(e.venue || '待公布', 10)).replace(/\s*站$/, '');

          return `<div style="border:2.2px solid #141414;border-radius:18px;overflow:hidden;background:#FFFFFF;display:flex;flex-direction:column;flex:1;min-height:0;">
            <div style="background:${isHiring ? '#1257FD' : '#141414'};color:#FFFFFF;padding:9px 18px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-shrink:0;">
              <div style="display:flex;align-items:center;gap:11px;">
                <span style="background:#FFFFFF;color:${isHiring ? '#1257FD' : '#141414'};border-radius:8px;padding:2px 11px;font-size:26px;font-weight:900;">${String(idx).padStart(2, '0')}</span>
                <span style="font-size:27px;font-weight:900;">${esc(fmtEventTimeRange(e.startAt, e.endAt))}</span>
              </div>
              <div style="display:flex;gap:8px;align-items:center;">
                ${isHiring ? `<span class="pill pill--gold" style="font-size:24px;padding:3px 12px;border:0;">在招${e.hiringRolesTotal ? ` ${e.hiringRolesTotal} 岗` : ''}</span>` : `<span class="pill pill--white" style="font-size:24px;padding:3px 12px;border:0;">${esc(shortChipLabel(ed.cnCategory))}</span>`}
              </div>
            </div>

            <div style="padding:14px 18px;display:grid;grid-template-columns:236px 1fr;gap:18px;align-items:stretch;flex:1;min-height:0;">
              <div style="display:flex;flex-direction:column;justify-content:space-between;gap:8px;">
                ${renderPosterHtml(e, getPoster(e), ed, { width: '236px', height: '154px', radius: 12 })}
                <div style="display:flex;flex-direction:column;gap:7px;">
                  <div style="background:#F4F5F7;border:1.5px solid #D4D8E0;border-radius:10px;padding:6px 10px;font-size:24.5px;font-weight:900;color:#141414;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">📍 ${esc(placeTxt)}</div>
                  <div style="background:${e.isFree === true ? '#EEF3FF' : '#FFFFFF'};border:1.5px solid ${e.isFree === true ? '#1257FD' : '#D4D8E0'};border-radius:10px;padding:6px 10px;font-size:24.5px;font-weight:900;color:${e.isFree === true ? '#0B45D6' : '#141414'};display:flex;justify-content:space-between;align-items:center;">
                    <span>${esc(fee.main)}</span>
                    <span style="font-size:23px;font-weight:800;color:#52525B;">${esc(channelNameOf(e))}</span>
                  </div>
                </div>
              </div>

              <div style="display:flex;flex-direction:column;justify-content:space-between;gap:7px;min-width:0;">
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                  ${renderAvatar(src, e.organiser, proxy, 32)}
                  <span style="font-size:24.5px;font-weight:800;color:#3F3F46;">${esc(truncate(e.organiser || src?.shortName || '社区主办', 14))}</span>
                  ${comp ? `<span class="pill ${comp.openRoles > 0 ? 'pill--blue-soft' : 'pill--soft'}" style="font-size:23.5px;padding:2px 11px;">${esc(comp.name)}</span>` : ''}
                </div>
                <div style="font-size:33px;font-weight:900;line-height:1.18;letter-spacing:-0.5px;color:#0A0A0A;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">${esc(e.title)}</div>
                <div style="font-size:26px;line-height:1.38;color:#27272A;font-weight:600;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">${esc(truncateSentence(ed.detailSummary, 58))}</div>
                <div style="background:${isHiring ? '#EEF3FF' : '#F4F6FA'};border-left:5px solid ${isHiring ? '#1257FD' : '#141414'};border-radius:0 10px 10px 0;padding:7px 14px;font-size:24.5px;line-height:1.3;color:#0A0A0A;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                  <b style="color:${isHiring ? '#0B45D6' : '#141414'};">适合：</b>${esc(ed.whoItsFor.replace('云架构师、后端/AI 工程师及 AWS 生态从业者', '云架构、AI 工程师及 AWS 从业者').replace('做 Agent 开发的工程师、技术 PM 与独立开发者', 'Agent 工程师、技术 PM 与开发者'))}
                </div>
              </div>
            </div>
          </div>`;
        })
        .join('');

      drafts.push({
        role: `内页 3 场超大字 (${gIdx + 1}/${groups.length}) · ${spanStr}`,
        kind: 'detail',
        primaryStyle: includeFullSummary || gIdx % 2 === 0 ? 'notionaly' : 'diagram-design',
        titlePlain: pageTitle,
        warnings: [],
        bodyHtml: `
          <div style="display:flex;flex-direction:column;align-items:center;gap:6px;padding-top:18px;flex-shrink:0;">
            <h1 class="inner-headline" style="font-size:${singleLineFontPx(pageTitle, 68, 12)}px;">${esc(pageTitle)}</h1>
          </div>
          <div style="display:flex;flex-direction:column;gap:16px;flex:1;min-height:0;">
            ${cardsHtml}
          </div>
        `,
      });
    } else {
      // Optional 2-Up Extra Spacious mode
      const cardsHtml = group
        .map((e) => {
          const idx = indexMap.get(e.id) ?? 1;
          const ed = getEd(e);
          const src = e.sourceBadges?.[0];
          const comp = e.companyBadges?.[0];
          const isHiring = (e.hiringCompanyNames?.length ?? 0) > 0;
          const fee = priceDisplay(e);
          const venueMain = e.isOnline ? '线上直播' : e.mrtLabel || e.venue || '地址待公布';
          const venueSub = e.isOnline ? '报名后通过确认邮件获取链接' : dedupeVenueSub(e.venue, e.address, venueMain);

          return `<div style="border:2px solid #141414;border-radius:16px;overflow:hidden;background:#FFFFFF;display:flex;flex-direction:column;flex:1;min-height:0;">
            <div style="background:${isHiring ? '#1257FD' : '#141414'};color:#FFFFFF;padding:11px 22px;display:flex;justify-content:space-between;align-items:center;flex-shrink:0;">
              <div style="display:flex;align-items:center;gap:12px;">
                <span style="background:#FFFFFF;color:${isHiring ? '#1257FD' : '#141414'};border-radius:8px;padding:2px 11px;font-size:24px;font-weight:900;">${String(idx).padStart(2, '0')}</span>
                <span style="font-size:25px;font-weight:800;">${esc(fmtEventTimeRange(e.startAt, e.endAt))}</span>
              </div>
              <span class="pill ${isHiring ? 'pill--gold' : 'pill--white'}" style="font-size:22px;padding:4px 13px;border:0;">${isHiring ? `在招${e.hiringRolesTotal ? ` ${e.hiringRolesTotal} 岗` : ''}` : esc(ed.cnCategory)}</span>
            </div>
            <div style="padding:20px 22px;display:flex;flex-direction:column;justify-content:space-between;gap:14px;flex:1;">
              <div style="display:flex;gap:18px;align-items:flex-start;">
                ${renderPosterHtml(e, getPoster(e), ed, { width: '264px', height: '178px', radius: 12 })}
                <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:9px;">
                  <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                    ${renderAvatar(src, e.organiser, proxy, 34)}
                    <span style="font-size:23px;font-weight:800;color:#3F3F46;">${esc(truncate(e.organiser || src?.shortName || '社区主办', 18))}</span>
                    ${comp ? `<span class="pill pill--blue-soft" style="font-size:21.5px;">关联 ${esc(comp.name)}</span>` : ''}
                  </div>
                  <div style="font-size:32px;font-weight:900;line-height:1.2;color:#0A0A0A;">${esc(e.title)}</div>
                </div>
              </div>
              <div style="font-size:25px;line-height:1.48;color:#1F1D1E;">${esc(truncateSentence(ed.detailSummary, 130))}</div>
              <div style="background:#EEF3FF;border-left:5px solid ${isHiring ? '#1257FD' : '#141414'};border-radius:0 12px 12px 0;padding:12px 16px;font-size:24px;color:#0A0A0A;">
                <b style="color:${isHiring ? '#0B45D6' : '#141414'};">适合谁：</b>${esc(ed.whoItsFor)}
              </div>
              <div style="display:grid;grid-template-columns:1fr 224px;gap:14px;border-top:1.5px solid #E5E7EB;padding-top:12px;">
                <div><div style="font-size:23px;font-weight:900;">📍 ${esc(venueMain)}</div><div style="font-size:21.5px;color:#52525B;">${esc(truncate(venueSub, 34))}</div></div>
                <div style="background:#F4F5F7;border-radius:12px;padding:8px 14px;text-align:center;"><div style="font-size:25px;font-weight:900;color:${e.isFree === true ? '#0B45D6' : '#141414'};">${esc(fee.main)}</div><div style="font-size:21px;color:#52525B;">${esc(fee.sub)}</div></div>
              </div>
            </div>
          </div>`;
        })
        .join('');

      drafts.push({
        role: `内页 2 场大字 (${gIdx + 1}/${groups.length}) · ${spanStr}`,
        kind: 'detail',
        primaryStyle: 'notionaly',
        titlePlain: pageTitle,
        warnings: [],
        bodyHtml: `
          <div style="display:flex;flex-direction:column;align-items:center;gap:4px;flex-shrink:0;">
            <h1 class="inner-headline" style="font-size:${singleLineFontPx(pageTitle, 54, 15)}px;">${esc(pageTitle)}</h1>
          </div>
          <div style="display:flex;flex-direction:column;gap:18px;flex:1;min-height:0;">
            ${cardsHtml}
          </div>
        `,
      });
    }
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // FULL ALL-EVENTS SUMMARY PAGE(S) — Complete Date Window Directory (All Events)
  // ═══════════════════════════════════════════════════════════════════════════
  const summaryStartPageNum = drafts.length + 1;
  let summaryPagesCount = 0;

  if (includeFullSummary && summaryEvents.length > 0) {
    const maxPerSummaryPage = Math.max(10, config.summaryMaxPerPage ?? 28);
    const totalSummaryPages = Math.ceil(summaryEvents.length / maxPerSummaryPage);
    const balancedPerPage = Math.ceil(summaryEvents.length / totalSummaryPages);
    const summaryChunks = chunkEvents(summaryEvents, balancedPerPage);
    summaryPagesCount = summaryChunks.length;

    const seqIndexMap = new Map<string, number>();
    summaryEvents.forEach((e, i) => seqIndexMap.set(e.id, i + 1));

    summaryChunks.forEach((chunk, sIdx) => {
      const compactDateSpan = dateRange.replace(/\s+/g, '');
      const summaryTitle =
        totalSummaryPages === 1
          ? isTwoWeeks
            ? `两周全部 ${summaryEvents.length} 场活动总览`
            : `${compactDateSpan} 全部 ${summaryEvents.length} 场总览`
          : `全部 ${summaryEvents.length} 场活动总览 (${sIdx + 1}/${totalSummaryPages})`;

      const titlePx = singleLineFontPx(summaryTitle, 64, 14);
      const kpiBarHtml = `
        <div style="display:flex;justify-content:center;align-items:center;gap:10px;flex-wrap:nowrap;">
          <span class="pill pill--dark" style="font-size:21px;padding:4px 14px;">${esc(dateRange)} 共 ${summaryEvents.length} 场</span>
          <span class="pill pill--blue" style="font-size:21px;padding:4px 14px;">★ 蓝底 = 前页精选详讲 (${selectedEvents.length})</span>
          <span class="pill pill--soft" style="font-size:21px;padding:4px 14px;">${summaryHiringTotal} 在招 · ${summaryFreeTotal} 免费</span>
        </div>
      `;

      let gridBodyHtml = '';
      if (chunk.length <= 10) {
        const rowsHtml = chunk
          .map((e) => {
            const seqIdx = seqIndexMap.get(e.id) ?? 1;
            const featIdx = indexMap.get(e.id);
            const isHiring = (e.hiringCompanyNames?.length ?? 0) > 0;
            const fee = priceDisplay(e);
            const ed = getEd(e);
            const placeTxt = e.isOnline ? '线上' : truncate((e.mrtLabel || e.venue || '待定').replace(/\s*站$/, ''), 12);
            const cardBg = featIdx ? '#EEF3FF' : isHiring ? '#F8FAFF' : '#FFFFFF';
            const cardBorder = featIdx ? '2.2px solid #1257FD' : isHiring ? '1.8px solid #60A5FA' : '1.6px solid #CBD5E1';
            const badgeHtml = featIdx
              ? `<span style="background:#1257FD;color:#FFFFFF;border-radius:7px;padding:2px 9px;font-size:21px;font-weight:900;flex-shrink:0;">★${String(featIdx).padStart(2, '0')}</span>`
              : `<span style="background:#141414;color:#FFFFFF;border-radius:7px;padding:2px 9px;font-size:21px;font-weight:900;flex-shrink:0;">${String(seqIdx).padStart(2, '0')}</span>`;

            return `<div style="display:flex;flex-direction:column;justify-content:center;gap:5px;padding:12px 16px;border-radius:14px;background:${cardBg};border:${cardBorder};min-width:0;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
                <div style="display:flex;align-items:center;gap:10px;min-width:0;">
                  ${badgeHtml}
                  <span style="font-size:23px;font-weight:900;color:#141414;font-variant-numeric:tabular-nums;white-space:nowrap;">${esc(fmtShortDate(sgDateKey(e.startAt)))} ${esc(fmtWeekdayZh(e.startAt))} ${esc(fmtTimeOnly(e.startAt))}</span>
                </div>
                <span style="font-size:21.5px;font-weight:800;color:${isHiring ? '#0B45D6' : '#3F3F46'};white-space:nowrap;">📍 ${esc(placeTxt)} · ${isHiring ? '在招' : esc(fee.shortPill)}</span>
              </div>
              <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;min-width:0;">
                <div style="font-size:27px;font-weight:900;color:#0A0A0A;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1;min-width:0;">${esc(e.title)}</div>
                <span style="font-size:21px;font-weight:800;color:#52525B;flex-shrink:0;">${esc(shortChipLabel(ed.cnCategory))}</span>
              </div>
            </div>`;
          })
          .join('');
        gridBodyHtml = `<div style="display:flex;flex-direction:column;justify-content:flex-start;gap:11px;flex:1;min-height:0;">${rowsHtml}</div>`;
      } else {
        const rows = Math.ceil(chunk.length / 2);
        const isDense = rows >= 12;
        const pad = isDense ? '5px 10px' : '8px 12px';
        const rad = isDense ? 10 : 12;
        const rowGap = rows >= 13 ? 6 : 9;
        const metaPx = isDense ? 20 : 21;
        const titlePxCell = isDense ? 21.5 : 23.5;
        const catPx = isDense ? 20 : 20.5;
        const badgePx = isDense ? 19.5 : 20.5;

        const cellsHtml = chunk
          .map((e) => {
            const seqIdx = seqIndexMap.get(e.id) ?? 1;
            const featIdx = indexMap.get(e.id);
            const isHiring = (e.hiringCompanyNames?.length ?? 0) > 0;
            const fee = priceDisplay(e);
            const ed = getEd(e);
            const placeRaw = e.isOnline ? '线上直播' : (e.mrtLabel || e.venue || '待公布').replace(/\s*站$/, '').replace(/\s*区域$/, '');
            const placeTxt = truncate(placeRaw, 12);
            const extraTag = isHiring ? '在招' : fee.shortPill !== '待确认' ? fee.shortPill : '';
            const metaRightTxt = extraTag ? `${placeTxt} · ${extraTag}` : placeTxt;
            const metaRightColor = isHiring ? '#0B45D6' : fee.shortPill === '免费' ? '#047857' : '#3F3F46';
            const weekdayShort = fmtWeekdayZh(e.startAt).replace('周', '');
            const cardBg = featIdx ? '#EEF3FF' : isHiring ? '#F8FAFF' : '#FFFFFF';
            const cardBorder = featIdx ? '2px solid #1257FD' : isHiring ? '1.8px solid #60A5FA' : '1.6px solid #CBD5E1';
            const badgeHtml = featIdx
              ? `<span style="background:#1257FD;color:#FFFFFF;border-radius:6px;padding:0px 6px;font-size:${badgePx}px;font-weight:900;line-height:1.25;flex-shrink:0;">★${String(featIdx).padStart(2, '0')}</span>`
              : `<span style="background:#E5E7EB;color:#141414;border-radius:6px;padding:0px 6px;font-size:${badgePx}px;font-weight:900;line-height:1.25;flex-shrink:0;">${String(seqIdx).padStart(2, '0')}</span>`;

            return `<div style="display:flex;flex-direction:column;justify-content:center;gap:2px;padding:${pad};border-radius:${rad}px;background:${cardBg};border:${cardBorder};min-width:0;min-height:0;overflow:hidden;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;white-space:nowrap;min-width:0;">
                <div style="display:flex;align-items:center;gap:5px;min-width:0;flex-shrink:0;">
                  ${badgeHtml}
                  <span style="font-size:${metaPx}px;font-weight:900;color:#141414;font-variant-numeric:tabular-nums;letter-spacing:-0.3px;">${esc(fmtShortDate(sgDateKey(e.startAt)))} ${esc(weekdayShort)} ${esc(fmtTimeOnly(e.startAt))}</span>
                </div>
                <span style="font-size:${metaPx}px;font-weight:800;color:${metaRightColor};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;">${esc(metaRightTxt)}</span>
              </div>
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;min-width:0;">
                <div style="font-size:${titlePxCell}px;font-weight:900;line-height:1.15;color:#0A0A0A;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1;min-width:0;">${esc(e.title)}</div>
                <span style="font-size:${catPx}px;font-weight:800;color:#52525B;white-space:nowrap;flex-shrink:0;">${esc(shortChipLabel(ed.cnCategory))}</span>
              </div>
            </div>`;
          })
          .join('');

        gridBodyHtml = `<div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);grid-template-rows:repeat(${rows},minmax(0,1fr));grid-auto-flow:column;column-gap:12px;row-gap:${rowGap}px;flex:1;min-height:0;">${cellsHtml}</div>`;
      }

      drafts.push({
        role: `全量汇总页 (${sIdx + 1}/${totalSummaryPages}) · 共 ${summaryEvents.length} 场完整时间表`,
        kind: 'summary',
        primaryStyle: 'diagram-design',
        titlePlain: summaryTitle,
        warnings: [],
        bodyHtml: `
          <div style="display:flex;flex-direction:column;align-items:center;gap:9px;padding-top:10px;flex-shrink:0;">
            <h1 class="inner-headline" style="font-size:${titlePx}px;">${esc(summaryTitle)}</h1>
            ${kpiBarHtml}
          </div>
          ${gridBodyHtml}
        `,
      });
    });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // CLOSING PAGE — ONLY 3 BIGGEST PILLARS (机会地图 / 活动日历 / Community) + SUMMARY + HUGE QR
  // ═══════════════════════════════════════════════════════════════════════════
  const communityLogoCluster = allCommunityLogos
    .slice(0, 7)
    .map((s) => `<span style="margin-left:-8px;">${renderAvatar(s, s.shortName, proxy, 44)}</span>`)
    .join('');

  if (variant === 'variant-a') {
    const closingTitle = '一站查全新加坡 AI 机会';
    const qrSvg = buildScannableQrSvg(`https://${cleanSiteUrl}`, 226);
    drafts.push({
      role: 'V3-A1 末页 · 大字三大核心模块 + Summary + 巨型 QR',
      kind: 'closing',
      primaryStyle: 'hairline',
      titlePlain: closingTitle,
      warnings: [],
      bodyHtml: `
        <div style="display:flex;flex-direction:column;align-items:center;gap:10px;padding:24px 0 6px;flex-shrink:0;">
          <h1 class="closing-headline" style="font-size:${singleLineFontPx(closingTitle, 72, 11)}px;">${esc(closingTitle)}</h1>
          <div style="font-size:30px;font-weight:800;color:#52525B;text-align:center;">开源免费 · 不用注册 · 每天自动更新</div>
        </div>

        <div style="display:flex;flex-direction:column;gap:16px;flex:1;justify-content:center;">
          <div style="border:2.4px solid #141414;border-radius:20px;background:#FFFFFF;padding:24px 28px;display:flex;align-items:center;justify-content:space-between;gap:20px;">
            <div style="flex:1;display:flex;flex-direction:column;gap:8px;">
              <div style="display:flex;align-items:center;gap:14px;">
                <span class="pill pill--blue" style="font-size:26px;padding:5px 16px;">01</span>
                <span style="font-size:44px;font-weight:900;letter-spacing:-1px;">机会地图</span>
              </div>
              <div style="font-size:29px;line-height:1.36;color:#27272A;font-weight:700;">看清活动位置与地铁步行距离，蓝点直连在招公司。</div>
            </div>
            <div style="width:88px;height:88px;border-radius:20px;background:#EEF3FF;border:2px solid #1257FD;display:flex;align-items:center;justify-content:center;flex-shrink:0;">${BIG_ICONS.map}</div>
          </div>

          <div style="border:2.4px solid #141414;border-radius:20px;background:#F8FAFC;padding:24px 28px;display:flex;align-items:center;justify-content:space-between;gap:20px;">
            <div style="flex:1;display:flex;flex-direction:column;gap:8px;">
              <div style="display:flex;align-items:center;gap:14px;">
                <span class="pill pill--dark" style="font-size:26px;padding:5px 16px;">02</span>
                <span style="font-size:44px;font-weight:900;letter-spacing:-1px;">活动日历</span>
              </div>
              <div style="font-size:29px;line-height:1.36;color:#27272A;font-weight:700;">每日同步 Luma、Meetup、Eventbrite 等 12 大源。</div>
            </div>
            <div style="width:88px;height:88px;border-radius:20px;background:#FFFFFF;border:2px solid #141414;display:flex;align-items:center;justify-content:center;flex-shrink:0;">${BIG_ICONS.calendar}</div>
          </div>

          <div style="border:2.4px solid #1257FD;border-radius:20px;background:#EEF3FF;padding:24px 28px;display:flex;align-items:center;justify-content:space-between;gap:20px;">
            <div style="flex:1;display:flex;flex-direction:column;gap:10px;">
              <div style="display:flex;align-items:center;gap:14px;">
                <span class="pill pill--blue" style="font-size:26px;padding:5px 16px;">03</span>
                <span style="font-size:44px;font-weight:900;letter-spacing:-1px;color:#0B45D6;">Community</span>
              </div>
              <div style="font-size:28px;line-height:1.34;color:#0F172A;font-weight:700;">连接 Lorong AI、GDG、AI Tinkerers 等本土社群。</div>
              <div style="display:flex;align-items:center;padding-left:8px;">${allCommunityLogos.slice(0, 7).map((s) => `<span style="margin-left:-8px;">${renderAvatar(s, s.shortName, proxy, 46)}</span>`).join('')}</div>
            </div>
            <div style="width:88px;height:88px;border-radius:20px;background:#FFFFFF;border:2px solid #1257FD;display:flex;align-items:center;justify-content:center;flex-shrink:0;">${BIG_ICONS.community}</div>
          </div>
        </div>

        <div style="border:2.5px solid #141414;border-radius:22px;background:#FFFFFF;padding:20px 26px;display:flex;align-items:center;justify-content:space-between;gap:20px;flex-shrink:0;">
          <div style="flex:1;display:flex;flex-direction:column;gap:12px;">
            <div style="font-size:38px;font-weight:900;letter-spacing:-0.6px;">扫码直达 · 关注「人在坡岛」</div>
            <div style="font-family:'SF Mono',Menlo,Consolas,monospace;font-size:30px;font-weight:900;color:#1257FD;">${esc(cleanSiteUrl)}</div>
            <div style="display:flex;flex-wrap:wrap;gap:9px;">
              ${keywordsList.map((k) => `<span class="pill pill--soft" style="font-size:24px;padding:5px 15px;">${esc(k)}</span>`).join('')}
            </div>
          </div>
          <div style="border:2.5px solid #141414;border-radius:16px;padding:6px;background:#FFFFFF;">${qrSvg}</div>
        </div>
      `,
    });
  } else {
    const closingTitle = '新加坡 AI 生态一站直达';
    const qrSvg = buildScannableQrSvg(`https://${cleanSiteUrl}`, 248);
    drafts.push({
      role: 'V3-A2 末页 · 上部大标题 + 大字三大模块 + 深色巨型扫码卡',
      kind: 'closing',
      primaryStyle: 'hairline',
      titlePlain: closingTitle,
      warnings: [],
      bodyHtml: `
        <div style="display:flex;flex-direction:column;align-items:center;gap:10px;padding:24px 0 6px;flex-shrink:0;">
          <h1 class="closing-headline" style="font-size:${singleLineFontPx(closingTitle, 72, 11)}px;">${esc(closingTitle)}</h1>
          <div style="font-size:30px;font-weight:800;color:#52525B;text-align:center;">活动、在招公司与本土社群，一个免费入口收齐。</div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:14px;flex-shrink:0;">
          <div style="border:2.4px solid #141414;border-radius:20px;background:#FFFFFF;padding:22px 18px;display:flex;flex-direction:column;gap:16px;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span class="pill pill--blue" style="font-size:25px;padding:4px 14px;">01</span>
              ${BIG_ICONS.map}
            </div>
            <div style="font-size:38px;font-weight:900;line-height:1.12;">机会地图</div>
            <div style="font-size:26px;line-height:1.36;color:#27272A;font-weight:700;">地铁步行标注，蓝点直连在招。</div>
          </div>

          <div style="border:2.4px solid #141414;border-radius:20px;background:#F4F6FA;padding:22px 18px;display:flex;flex-direction:column;gap:16px;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span class="pill pill--dark" style="font-size:25px;padding:4px 14px;">02</span>
              ${BIG_ICONS.calendar}
            </div>
            <div style="font-size:38px;font-weight:900;line-height:1.12;">活动日历</div>
            <div style="font-size:26px;line-height:1.36;color:#27272A;font-weight:700;">12 大公开源每日自动同步。</div>
          </div>

          <div style="border:2.4px solid #1257FD;border-radius:20px;background:#EEF3FF;padding:22px 18px;display:flex;flex-direction:column;gap:14px;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span class="pill pill--blue" style="font-size:25px;padding:4px 14px;">03</span>
              ${BIG_ICONS.community}
            </div>
            <div style="font-size:36px;font-weight:900;line-height:1.12;color:#0B45D6;">Community</div>
            <div style="font-size:25px;line-height:1.32;color:#0F172A;font-weight:700;">连接本地 AI 社群与只读 MCP。</div>
            <div style="display:flex;align-items:center;padding-left:8px;">
              ${allCommunityLogos.slice(0, 5).map((s) => `<span style="margin-left:-8px;">${renderAvatar(s, s.shortName, proxy, 42)}</span>`).join('')}
            </div>
          </div>
        </div>

        <div style="flex:1;min-height:0;border-radius:24px;background:#141414;color:#FFFFFF;padding:34px 36px;display:flex;align-items:center;justify-content:space-between;gap:28px;">
          <div style="flex:1;display:flex;flex-direction:column;justify-content:space-between;height:100%;">
            <div>
              <span style="display:inline-block;background:#1257FD;color:#FFFFFF;border-radius:999px;padding:7px 20px;font-size:24px;font-weight:900;margin-bottom:16px;">开源免费 · 免注册登录</span>
              <div style="font-size:44px;font-weight:900;line-height:1.16;">扫码收藏 SG AI Oasis</div>
            </div>
            <div style="display:flex;flex-direction:column;gap:12px;font-size:29px;font-weight:700;color:#E5E7EB;">
              <div>✓ 每天 07:00 自动同步活动与岗位</div>
              <div>✓ 在坡办活动欢迎评论区补录</div>
              <div>✓ 持续更新：关注「人在坡岛」</div>
            </div>
            <div style="display:flex;flex-direction:column;gap:12px;">
              <div style="font-family:'SF Mono',Menlo,Consolas,monospace;font-size:32px;font-weight:900;color:#93C5FD;">${esc(cleanSiteUrl)}</div>
              <div style="display:flex;flex-wrap:wrap;gap:10px;">
                ${keywordsList.map((k) => `<span style="background:rgba(255,255,255,0.16);border:1.5px solid rgba(255,255,255,0.34);border-radius:999px;padding:6px 16px;font-size:24px;font-weight:800;color:#FFFFFF;">${esc(k)}</span>`).join('')}
              </div>
            </div>
          </div>
          <div style="background:#FFFFFF;padding:14px;border-radius:20px;flex-shrink:0;">${qrSvg}</div>
        </div>
      `,
    });
  }

  // Finalize cards
  const totalStr = String(drafts.length).padStart(2, '0');
  const cards: GeneratedCard[] = drafts.map((d, idx) => {
    const numStr = String(idx + 1).padStart(2, '0');
    const override = config.cardHtmlOverrides?.[numStr];
    const html =
      override?.trim() ||
      renderCardShell({
        titlePlain: d.titlePlain,
        bodyHtml: d.bodyHtml,
        footerTopic: config.footerTopic,
        pageNum: numStr,
        pageTotal: totalStr,
        variant,
      });

    return {
      pageNumber: numStr,
      pageTotal: totalStr,
      filename: `${numStr}.html`,
      pngFilename: `${numStr}.png`,
      role: d.role,
      kind: d.kind,
      primaryStyle: d.primaryStyle,
      titlePlain: d.titlePlain,
      html,
      warnings: [...d.warnings, ...footerViolations],
    };
  });

  const counts: Record<DiagrammeStyle, number> = { notionaly: 0, 'diagram-design': 0, hairline: 0 };
  for (const c of cards) counts[c.primaryStyle] += 1;
  const total = Math.max(1, cards.length);
  const percents: Record<DiagrammeStyle, number> = {
    notionaly: Math.round((counts.notionaly / total) * 100),
    'diagram-design': Math.round((counts['diagram-design'] / total) * 100),
    hairline: Math.round((counts.hairline / total) * 100),
  };
  const target: Record<DiagrammeStyle, number> = { notionaly: 40, 'diagram-design': 20, hairline: 40 };
  const matchesTarget = percents.notionaly === 40 && percents['diagram-design'] === 20 && percents.hairline === 40;

  const packSlug = `xhs-v2-${variant}-${density}-${config.startDate}_to_${config.endDate}`;

  const topLines = heroPicks.slice(0, 3).map((e) => `· ${getEd(e).cnCategory}｜${e.title}`).join('\n');
  const detailEndPageNum = 1 + groups.length;
  const detailPageLabel = groups.length > 1 ? `图 2–${detailEndPageNum}` : groups.length === 1 ? '图 2' : '';
  const summaryEndPageNum = summaryStartPageNum + summaryPagesCount - 1;
  const summaryPageLabel =
    summaryPagesCount > 1
      ? `图 ${summaryStartPageNum}–${summaryEndPageNum}`
      : summaryPagesCount === 1
        ? `图 ${summaryStartPageNum}`
        : '';

  const captionLines = [
    includeFullSummary && summaryEvents.length > selectedEvents.length
      ? `【标题建议】新加坡 ${dateRange} AI 活动最全汇总（共 ${summaryEvents.length} 场）｜放大地图＋精选详单`
      : `【标题建议】新加坡 ${dateRange} AI 活动精选（${selectedEvents.length} 场）｜放大地图＋适合谁`,
    ``,
    `新加坡近期 AI 活动散在 Luma、Meetup、Eventbrite 和各个本地社群里，想下班挑一场顺路的，翻链接查地址挺花精力。`,
    ``,
    includeFullSummary && summaryEvents.length > selectedEvents.length
      ? `我用开源小站 SG AI Oasis 整理好了 ${dateRange} 全部 ${summaryEvents.length} 场活动（${summaryFreeTotal} 场免费 · ${summaryHiringTotal} 场关联在招公司），精选 ${selectedEvents.length} 场详讲 + 完整时间表，排成 ${cards.length} 张手机大字版：`
      : `我用开源小站 SG AI Oasis 整理好了这 ${selectedEvents.length} 场（${freeTotal} 场免费 · ${hiringTotal} 场关联在招公司），按大字手机友好版排成 ${cards.length} 张：`,
    ``,
    `📍 图 1｜核心活动走廊放大地图 + ${periodLabel}总览`,
    ...(detailPageLabel
      ? [`📋 ${detailPageLabel}｜精选 ${selectedEvents.length} 场${density === '6-up' ? '一页 6 场全览网格' : `每页 ${perPage} 场大字详情卡`}，重点可关注：`, topLines]
      : []),
    ...(summaryPageLabel
      ? [`🗓 ${summaryPageLabel}｜全部 ${summaryEvents.length} 场最全时间表（按日期排序，蓝底标 ★ 为前页精选详讲）`]
      : []),
    `🔗 图 ${cards.length}｜机会地图 × 活动日历 × Community 一站直达（https://${cleanSiteUrl}）`,
    ``,
    `边界说明：部分活动需审核或报名后才公布详细地址，实时费用与名额以官方页面为准。`,
    ``,
    `你最想冲哪一场？欢迎评论区告诉我或补充新活动。`,
    ``,
    `#新加坡AI #人在坡岛 #新加坡活动 #新加坡科技 #SGAI`,
  ];
  const captionMd = captionLines.join('\n');

  const usageObj = {
    schema_version: 4,
    scope: 'current-project-only',
    template_variant: variant,
    map_focus_mode: focusMode,
    detail_density: density,
    include_full_summary: includeFullSummary,
    resolution: '2160x2880 (2x Retina)',
    generated_at: new Date().toISOString(),
    date_window: { start: config.startDate, end: config.endDate, days_span: daysSpan },
    selected_events_count: selectedEvents.length,
    summary_events_count: summaryEvents.length,
    ratio_summary: { target_life: target, actual_percent: percents, actual_counts: counts },
    artifacts: cards.map((c) => ({
      artifact_id: `${packSlug}-${c.pageNumber}`,
      domain: 'life',
      kind: c.kind ?? 'detail',
      primary_style: c.primaryStyle,
      version: `v04-${variant}-${density}`,
      output: `src/${c.filename}`,
      rendered: c.pngFilename,
      validation: 'generated-pending-visual-review',
    })),
  };

  return {
    packSlug,
    variant,
    cards,
    captionMd,
    usageJson: `${JSON.stringify(usageObj, null, 2)}\n`,
    ratio: { total: cards.length, counts, percents, target, matchesTarget },
    footerViolations,
  };
}

export function toXhsEventItem(
  e: SgEvent,
  companyById: Record<string, Company>,
  openRoles: Record<string, number>,
  sourceById?: Record<string, EventSource>,
): XhsEventItem {
  const hiringIds = e.companyIds.filter((id) => openRoles[id] && companyById[id]);
  const hiringNames = hiringIds.map((id) => companyById[id].name);
  const hiringRolesTotal = hiringIds.reduce((sum, id) => sum + (openRoles[id] ?? 0), 0);

  const companyBadges: XhsCompanyBadge[] = e.companyIds
    .map((id) => companyById[id])
    .filter((c): c is Company => Boolean(c))
    .map((c) => ({ id: c.id, name: c.name, sector: c.sector, openRoles: openRoles[c.id] ?? 0 }));

  const sourceBadges: XhsSourceBadge[] = (e.sourceIds ?? [])
    .map((id) => sourceById?.[id])
    .filter((s): s is EventSource => Boolean(s))
    .map((s) => ({
      id: s.id,
      name: s.name,
      shortName: shortDisplaySourceName(s.name),
      avatarUrl: s.avatarUrl,
      avatarFit: s.avatarFit,
    }));

  const geo = resolveEventGeo(e);
  const mrtLabel =
    geo?.precision === 'area' && geo.areaLabel
      ? `${geo.areaLabel} 区域`
      : geo?.mrtName
        ? `${geo.mrtName} 站`
        : undefined;

  return {
    id: e.id,
    title: e.title,
    startAt: e.startAt,
    endAt: e.endAt,
    venue: e.venue,
    address: e.address,
    lat: e.lat,
    lng: e.lng,
    url: e.url,
    coverImageUrl: e.coverImageUrl ?? null,
    organiser: e.organiser,
    isFree: e.isFree,
    price: e.price,
    status: e.status,
    isOnline: e.isOnline,
    tags: e.tags,
    sourceIds: e.sourceIds ?? [],
    companyIds: e.companyIds,
    sourceBadges,
    companyBadges,
    isFriendEvent: e.isFriendEvent,
    friendNote: e.friendNote,
    publishToSite: e.publishToSite,
    hiringCompanyNames: hiringNames,
    hiringRolesTotal,
    mrtLabel,
  };
}
