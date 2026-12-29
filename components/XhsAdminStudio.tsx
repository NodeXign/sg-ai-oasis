'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Lang, SgEvent } from '@/lib/types';
import { resolveEventGeo } from '@/lib/sg-geo';
import { trackEvent } from '@/lib/analytics';
import { renderClientMapSnapshot } from '@/lib/client-map-snapshot';
import { renderCardHtmlToPngClient } from '@/lib/client-card-png';
import {
  buildRichEventEditorial,
  checkFooterTopic,
  dedupeExactSameSlotEvents,
  generateXhsLifePack,
  selectSmartCuratedIds,
  sgDateKey,
  type DetailDensity,
  type DiagrammeStyle,
  type GeneratedXhsPack,
  type MapFocusMode,
  type TemplateVariant,
  type XhsEventItem,
  type XhsSourceBadge,
} from '@/lib/xhs-life-cards';

const LOCAL_FRIEND_KEY = 'sg_ai_oasis_admin_friend_events_v1';

interface Props {
  lang: Lang;
  syncedEvents: XhsEventItem[];
  initialFriendEvents: XhsEventItem[];
  communityLogos?: XhsSourceBadge[];
  defaultStartDate: string;
  defaultEndDate: string;
}

interface EnvStatus {
  checked: boolean;
  rendererAvailable: boolean;
  playwrightFound: boolean;
  browserFound: boolean;
  authRequired: boolean;
  renderCommand: string;
}

interface ParseCapabilities {
  checked: boolean;
  urlParseAvailable: boolean;
  textParseAvailable: boolean;
  ocrAvailable: boolean;
  ocrEngine: string;
}

interface RenderedPageResult {
  pageNumber: string;
  filename: string;
  pngFilename: string;
  pngDataUrl: string;
  scrollHeight: number;
  overflow: boolean;
  imagesOk: boolean;
  hasBrandPill: boolean;
  hasStaySgLogo: boolean;
  minFontPx?: number;
  pixelWidth?: number;
  pixelHeight?: number;
  variant?: TemplateVariant;
}

interface FriendFormState {
  id?: string;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  organiser: string;
  isOnline: boolean;
  venue: string;
  address: string;
  lat?: number | null;
  lng?: number | null;
  url: string;
  coverImageUrl?: string | null;
  isFree: boolean;
  price: string;
  status: 'open' | 'approval' | 'waitlist' | 'sold_out';
  friendNote: string;
  publishToSite: boolean;
}

type StudioMode = 'variant-a' | 'variant-b' | 'compare';
type PreviewView = 'phone' | 'large' | 'actual';

function addDaysYmd(ymd: string, delta: number): string {
  const d = new Date(`${ymd}T12:00:00+08:00`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Singapore' });
}

function toSgtIso(dateYmd: string, timeHm: string): string {
  const safeTime = /^\d{2}:\d{2}$/.test(timeHm) ? timeHm : '19:00';
  return new Date(`${dateYmd}T${safeTime}:00+08:00`).toISOString();
}

function fmtShortDayTime(iso: string): string {
  const d = new Date(iso);
  const ymd = sgDateKey(iso);
  const parts = ymd.split('-');
  const md = parts.length === 3 ? `${Number(parts[1])}/${Number(parts[2])}` : ymd;
  const wd = new Intl.DateTimeFormat('zh-CN', { weekday: 'short', timeZone: 'Asia/Singapore' }).format(d);
  const tm = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Singapore' }).format(d);
  return `${md} ${wd} ${tm}`;
}

function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadDataUrl(filename: string, dataUrl: string) {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

const STYLE_LABELS: Record<DiagrammeStyle, string> = {
  notionaly: 'Notionaly',
  'diagram-design': 'Diagram Design',
  hairline: 'Hairline',
};

function emptyFriendForm(defaultDate: string): FriendFormState {
  return {
    title: '',
    date: defaultDate,
    startTime: '19:00',
    endTime: '21:00',
    organiser: '',
    isOnline: false,
    venue: '',
    address: '',
    lat: null,
    lng: null,
    url: '',
    coverImageUrl: null,
    isFree: true,
    price: '',
    status: 'open',
    friendNote: '',
    publishToSite: false,
  };
}

export default function XhsAdminStudio({
  lang,
  syncedEvents,
  initialFriendEvents,
  communityLogos,
  defaultStartDate,
  defaultEndDate,
}: Props) {
  const isZh = lang === 'zh';

  // ── Production Template & View Controls (V1 Selected Default) ──
  const [studioMode, setStudioMode] = useState<StudioMode>('variant-a');
  const [previewView, setPreviewView] = useState<PreviewView>('large');
  const [mapFocusMode, setMapFocusMode] = useState<MapFocusMode>('corridor');
  const [detailDensity, setDetailDensity] = useState<DetailDensity | 'auto'>('3-up');
  const [includeFullSummary, setIncludeFullSummary] = useState(true);
  const [summaryCompactMode, setSummaryCompactMode] = useState<'single-28' | 'spacious-16'>('single-28');
  const [hiddenSummaryIds, setHiddenSummaryIds] = useState<Set<string>>(new Set());
  const [zoomModalCard, setZoomModalCard] = useState<{ label: string; html: string } | null>(null);

  // ── Left workbench tab ──
  const [activeTab, setActiveTab] = useState<'events' | 'friends' | 'style'>('events');
  const [expandedEditIds, setExpandedEditIds] = useState<Set<string>>(new Set());
  const [manualFormOpen, setManualFormOpen] = useState(false);

  // ── Friend events state ──
  const [friendEvents, setFriendEvents] = useState<XhsEventItem[]>(initialFriendEvents);
  const [storageMode, setStorageMode] = useState<'file' | 'readonly'>('file');
  const [adminToken, setAdminToken] = useState('');
  const [friendForm, setFriendForm] = useState<FriendFormState>(() => emptyFriendForm(defaultStartDate));
  const [friendFeedback, setFriendFeedback] = useState<string | null>(null);
  const [savingFriend, setSavingFriend] = useState(false);

  // ── Smart Import state ──
  const [smartInput, setSmartInput] = useState('');
  const [smartImageFile, setSmartImageFile] = useState<File | null>(null);
  const [smartImagePreview, setSmartImagePreview] = useState<string | null>(null);
  const [smartParsing, setSmartParsing] = useState(false);
  const [smartStatus, setSmartStatus] = useState<{
    kind: 'ok' | 'warn' | 'err';
    message: string;
    rawOcrText?: string;
  } | null>(null);
  const [isDraggingImg, setIsDraggingImg] = useState(false);
  const [parseCaps, setParseCaps] = useState<ParseCapabilities>({
    checked: false,
    urlParseAvailable: true,
    textParseAvailable: true,
    ocrAvailable: false,
    ocrEngine: 'none',
  });

  // ── Date range & curation state (Default: Next 2 Weeks / 14 Days) ──
  const [startDate, setStartDate] = useState(defaultStartDate);
  const [endDate, setEndDate] = useState(defaultEndDate);
  const [eventFilter, setEventFilter] = useState<'all' | 'poster' | 'hiring' | 'free' | 'friends'>('all');
  const [excludedIds, setExcludedIds] = useState<Set<string>>(new Set());
  const [pickIds, setPickIds] = useState<string[]>([]);
  const [audienceNotes, setAudienceNotes] = useState<Record<string, string>>({});
  const [detailNotes, setDetailNotes] = useState<Record<string, string>>({});
  const [customPosters, setCustomPosters] = useState<Record<string, string>>({});

  // ── Deck metadata & screenshots ──
  const [kicker, setKicker] = useState('SG AI OASIS · 新加坡 AI 活动指南');
  const [footerTopic, setFooterTopic] = useState('SG AI OASIS · 新加坡 AI 活动地图');
  const [coverTitle, setCoverTitle] = useState('');
  const [coverIntro, setCoverIntro] = useState('');
  const [siteUrl, setSiteUrl] = useState('sgaioasis.vercel.app/zh');
  const [searchKeywords, setSearchKeywords] = useState('SG AI Oasis · sgaioasis · 人在坡岛');
  const [coverMapSnapshotDataUrl, setCoverMapSnapshotDataUrl] = useState<string | null>(null);
  const [coverMapWideDataUrl, setCoverMapWideDataUrl] = useState<string | null>(null);
  const [manualCoverMap, setManualCoverMap] = useState(false);
  const [capturedMapKey, setCapturedMapKey] = useState('');
  const [card4ScreenshotDataUrl, setCard4ScreenshotDataUrl] = useState<string | null>(null);
  const [capturingTarget, setCapturingTarget] = useState<'map' | 'gonogo' | null>(null);
  const [exceptionReason, setExceptionReason] = useState('');
  const [cardHtmlOverrides, setCardHtmlOverrides] = useState<Record<string, string>>({});
  const [renderProgress, setRenderProgress] = useState<string | null>(null);

  // ── Preview & export state ──
  const [activePageIdx, setActivePageIdx] = useState(0);
  const [showHtmlEditor, setShowHtmlEditor] = useState(false);
  const [captionOverride, setCaptionOverride] = useState<string | null>(null);
  const [copiedCaption, setCopiedCaption] = useState(false);
  const [envStatus, setEnvStatus] = useState<EnvStatus>({
    checked: false,
    rendererAvailable: false,
    playwrightFound: false,
    browserFound: false,
    authRequired: false,
    renderCommand: 'node ~/AI-Harness/templates/diagramme-xhs/render.mjs --dir <folder>',
  });
  const [rendering, setRendering] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [renderedA, setRenderedA] = useState<RenderedPageResult[]>([]);
  const [renderedB, setRenderedB] = useState<RenderedPageResult[]>([]);
  const [savedDirs, setSavedDirs] = useState<string[]>([]);

  const previewWrapRef = useRef<HTMLDivElement | null>(null);
  const [previewWidth, setPreviewWidth] = useState(560);
  const compareWrapRef = useRef<HTMLDivElement | null>(null);
  const [compareColWidth, setCompareColWidth] = useState(380);

  // Merge localStorage friend events
  useEffect(() => {
    try {
      const raw = localStorage.getItem(LOCAL_FRIEND_KEY);
      if (raw) {
        const localItems = JSON.parse(raw) as XhsEventItem[];
        if (Array.isArray(localItems) && localItems.length > 0) {
          setFriendEvents((prev) => {
            const map = new Map(prev.map((e) => [e.id, e]));
            for (const item of localItems) if (!map.has(item.id)) map.set(item.id, item);
            return Array.from(map.values()).sort((a, b) => a.startAt.localeCompare(b.startAt));
          });
        }
      }
    } catch {
      // ignore
    }
  }, []);

  // Check Playwright / OCR capabilities
  useEffect(() => {
    let alive = true;
    fetch('/api/admin/export-pack')
      .then((r) => r.json())
      .then((data) => {
        if (!alive) return;
        setEnvStatus({
          checked: true,
          rendererAvailable: Boolean(data.rendererAvailable),
          playwrightFound: Boolean(data.playwrightFound),
          browserFound: Boolean(data.browserFound),
          authRequired: Boolean(data.authRequired),
          renderCommand: data.renderCommand || 'node ~/AI-Harness/templates/diagramme-xhs/render.mjs --dir <folder>',
        });
      })
      .catch(() => {
        if (alive) setEnvStatus((s) => ({ ...s, checked: true }));
      });

    fetch('/api/admin/parse-event')
      .then((r) => r.json())
      .then((data) => {
        if (!alive) return;
        setParseCaps({
          checked: true,
          urlParseAvailable: Boolean(data.urlParseAvailable),
          textParseAvailable: Boolean(data.textParseAvailable),
          ocrAvailable: Boolean(data.ocrAvailable),
          ocrEngine: data.ocrEngine || 'none',
        });
      })
      .catch(() => {
        if (alive) setParseCaps((c) => ({ ...c, checked: true }));
      });

    return () => {
      alive = false;
    };
  }, []);

  // Observe preview containers for sharp scaling
  useEffect(() => {
    const el = previewWrapRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      if (w > 120) {
        setPreviewWidth(previewView === 'phone' ? Math.min(w - 32, 392) : Math.min(w - 24, 640));
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [previewView, studioMode]);

  useEffect(() => {
    const el = compareWrapRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      if (w > 240) {
        setCompareColWidth(Math.max(240, Math.floor((w - 24) / 2) - 24));
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [studioMode]);

  // Combined pool
  const allEvents = useMemo<XhsEventItem[]>(() => {
    const map = new Map<string, XhsEventItem>();
    for (const e of syncedEvents) map.set(e.id, e);
    for (const f of friendEvents) map.set(f.id, { ...f, isFriendEvent: true });
    return Array.from(map.values()).sort((a, b) => a.startAt.localeCompare(b.startAt));
  }, [syncedEvents, friendEvents]);

  const eventsInRange = useMemo(() => {
    return allEvents.filter((e) => {
      const day = sgDateKey(e.startAt);
      return day >= startDate && day <= endDate;
    });
  }, [allEvents, startDate, endDate]);

  const hasInitialCuratedRef = useRef(false);
  useEffect(() => {
    if (hasInitialCuratedRef.current || eventsInRange.length === 0) return;
    hasInitialCuratedRef.current = true;
    const { selectedIds, pickIds: smartPicks } = selectSmartCuratedIds(eventsInRange, 6);
    const keepSet = new Set(selectedIds);
    const nextExcluded = new Set<string>();
    eventsInRange.forEach((e) => {
      if (!keepSet.has(e.id)) nextExcluded.add(e.id);
    });
    setExcludedIds(nextExcluded);
    setPickIds(smartPicks);
  }, [eventsInRange]);

  const posterCountInRange = useMemo(
    () => eventsInRange.filter((e) => Boolean(customPosters[e.id] || e.coverImageUrl)).length,
    [eventsInRange, customPosters],
  );

  const visibleRangeEvents = useMemo(() => {
    return eventsInRange.filter((e) => {
      if (eventFilter === 'poster') return Boolean(customPosters[e.id] || e.coverImageUrl);
      if (eventFilter === 'friends') return Boolean(e.isFriendEvent);
      if (eventFilter === 'hiring') return (e.hiringCompanyNames?.length ?? 0) > 0;
      if (eventFilter === 'free') return e.isFree === true;
      return true;
    });
  }, [eventsInRange, eventFilter, customPosters]);

  const selectedEventsList = useMemo(
    () => eventsInRange.filter((e) => !excludedIds.has(e.id)),
    [eventsInRange, excludedIds],
  );
  const selectedEventIds = useMemo(() => selectedEventsList.map((e) => e.id), [selectedEventsList]);
  const selectedIdSet = useMemo(() => new Set(selectedEventIds), [selectedEventIds]);
  const dedupedRangeEvents = useMemo(
    () => dedupeExactSameSlotEvents(eventsInRange, selectedIdSet),
    [eventsInRange, selectedIdSet],
  );
  const summaryEventsList = useMemo(
    () => dedupedRangeEvents.filter((e) => !hiddenSummaryIds.has(e.id) || selectedIdSet.has(e.id)),
    [dedupedRangeEvents, hiddenSummaryIds, selectedIdSet],
  );
  const summaryEventIds = useMemo(() => summaryEventsList.map((e) => e.id), [summaryEventsList]);
  const selectedMapKey = useMemo(
    () => `${lang}:${mapFocusMode}:${selectedEventIds.join(',')}`,
    [lang, mapFocusMode, selectedEventIds],
  );

  // Auto-sync BOTH A1 tall map (976x688) and A2 wide map (976x440)
  useEffect(() => {
    if (manualCoverMap || selectedEventsList.length === 0) return;
    if (capturedMapKey === selectedMapKey && coverMapSnapshotDataUrl && coverMapWideDataUrl) return;

    let cancelled = false;
    const timer = setTimeout(async () => {
      setCapturingTarget('map');
      try {
        const [tallUrl, wideUrl] = await Promise.all([
          renderClientMapSnapshot(selectedEventsList, lang, {
            focusMode: mapFocusMode,
            width: 808,
            height: 1012,
            rightReservePx: 0,
            accentStyle: 'editorial',
          }),
          renderClientMapSnapshot(selectedEventsList, lang, {
            focusMode: mapFocusMode,
            width: 976,
            height: 1012,
            rightReservePx: 166,
            accentStyle: 'editorial',
          }),
        ]);
        if (!cancelled) {
          setCoverMapSnapshotDataUrl(tallUrl);
          setCoverMapWideDataUrl(wideUrl);
          setCapturedMapKey(selectedMapKey);
        }
      } catch {
        // fallback cleanly to corridor SVG map
      } finally {
        if (!cancelled) setCapturingTarget((cur) => (cur === 'map' ? null : cur));
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      setCapturingTarget((cur) => (cur === 'map' ? null : cur));
    };
  }, [
    manualCoverMap,
    selectedMapKey,
    capturedMapKey,
    coverMapSnapshotDataUrl,
    coverMapWideDataUrl,
    selectedEventsList,
    mapFocusMode,
    lang,
  ]);

  const activePickIds = useMemo(() => {
    const selectedSet = new Set(selectedEventIds);
    return pickIds.filter((id) => selectedSet.has(id));
  }, [pickIds, selectedEventIds]);

  const baseConfig = useMemo(
    () => ({
      startDate,
      endDate,
      kicker,
      footerTopic,
      coverTitle,
      coverIntro,
      siteUrl,
      searchKeywords,
      selectedEventIds,
      summaryEventIds,
      pickEventIds: activePickIds,
      audienceNotes,
      detailNotes,
      customPosters,
      communityLogos,
      coverMapSnapshotDataUrl,
      coverMapWideDataUrl,
      includeOverflowChecklist: includeFullSummary,
      includeFullSummary,
      summaryMaxPerPage: summaryCompactMode === 'single-28' ? 28 : 16,
      proxyExternalImages: true,
      mapFocusMode,
      exceptionReason,
      cardHtmlOverrides: studioMode === 'compare' ? {} : cardHtmlOverrides,
    }),
    [
      startDate,
      endDate,
      kicker,
      footerTopic,
      coverTitle,
      coverIntro,
      siteUrl,
      searchKeywords,
      selectedEventIds,
      summaryEventIds,
      activePickIds,
      audienceNotes,
      detailNotes,
      customPosters,
      communityLogos,
      coverMapSnapshotDataUrl,
      coverMapWideDataUrl,
      includeFullSummary,
      summaryCompactMode,
      mapFocusMode,
      exceptionReason,
      cardHtmlOverrides,
      studioMode,
    ],
  );

  // Live generated V2 A1 & A2 packs simultaneously!
  const packA = useMemo<GeneratedXhsPack>(
    () =>
      generateXhsLifePack(allEvents, {
        ...baseConfig,
        templateVariant: 'variant-a',
        detailDensity: detailDensity === 'auto' ? '3-up' : detailDensity,
      }),
    [allEvents, baseConfig, detailDensity],
  );
  const packB = useMemo<GeneratedXhsPack>(
    () =>
      generateXhsLifePack(allEvents, {
        ...baseConfig,
        templateVariant: 'variant-b',
        detailDensity: detailDensity === 'auto' ? '6-up' : detailDensity,
      }),
    [allEvents, baseConfig, detailDensity],
  );

  const activeVariant: TemplateVariant = studioMode === 'variant-b' ? 'variant-b' : 'variant-a';
  const activePack = activeVariant === 'variant-b' ? packB : packA;
  const maxPages = studioMode === 'compare' ? Math.max(packA.cards.length, packB.cards.length) : activePack.cards.length;
  const safePageIdx = Math.min(activePageIdx, Math.max(0, maxPages - 1));
  const currentCard = activePack.cards[safePageIdx] ?? activePack.cards[0];
  const compareCardA = packA.cards[safePageIdx] ?? packA.cards[packA.cards.length - 1];
  const compareCardB = packB.cards[safePageIdx] ?? packB.cards[packB.cards.length - 1];
  const captionValue = captionOverride ?? activePack.captionMd;
  const footerViolations = useMemo(() => checkFooterTopic(footerTopic), [footerTopic]);

  const activeRendered = activeVariant === 'variant-b' ? renderedB : renderedA;

  const friendGeoPreview = useMemo(() => {
    if (friendForm.isOnline || (!friendForm.venue.trim() && !friendForm.address.trim() && friendForm.lat == null)) return null;
    return resolveEventGeo({
      id: 'preview',
      title: friendForm.title || 'preview',
      startAt: new Date().toISOString(),
      venue: friendForm.venue,
      address: friendForm.address,
      lat: friendForm.lat ?? null,
      lng: friendForm.lng ?? null,
      url: '',
      organiser: '',
      isFree: true,
      status: 'open',
      isOnline: false,
      tags: [],
      sourceIds: [],
      companyIds: [],
      firstSeen: '',
    } as SgEvent);
  }, [friendForm.isOnline, friendForm.venue, friendForm.address, friendForm.lat, friendForm.lng, friendForm.title]);

  // ── Actions ──
  function applyPreset(days: number) {
    setStartDate(defaultStartDate);
    setEndDate(addDaysYmd(defaultStartDate, days - 1));
    setRenderedA([]);
    setRenderedB([]);
  }

  function applySmartCurate(maxCount: number) {
    const { selectedIds, pickIds: smartPicks } = selectSmartCuratedIds(eventsInRange, maxCount);
    const keepSet = new Set(selectedIds);
    const nextExcluded = new Set<string>();
    eventsInRange.forEach((e) => {
      if (!keepSet.has(e.id)) nextExcluded.add(e.id);
    });
    setExcludedIds(nextExcluded);
    setPickIds(smartPicks);
    setRenderedA([]);
    setRenderedB([]);
    setActivePageIdx(0);
  }

  function toggleInclude(id: string) {
    setExcludedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSummaryHidden(id: string) {
    setHiddenSummaryIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function togglePick(id: string) {
    setPickIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 3) return [...prev.slice(1), id];
      return [...prev, id];
    });
  }

  function toggleExpandEdit(id: string) {
    setExpandedEditIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleUploadEventPoster(eventId: string, e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCustomPosters((prev) => ({ ...prev, [eventId]: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  function selectAllVisible() {
    setExcludedIds((prev) => {
      const next = new Set(prev);
      visibleRangeEvents.forEach((e) => next.delete(e.id));
      return next;
    });
  }

  function clearAllVisible() {
    setExcludedIds((prev) => {
      const next = new Set(prev);
      visibleRangeEvents.forEach((e) => next.add(e.id));
      return next;
    });
  }

  function persistLocalFriends(items: XhsEventItem[]) {
    try {
      localStorage.setItem(LOCAL_FRIEND_KEY, JSON.stringify(items));
    } catch {
      // ignore
    }
  }

  async function saveFriendPayload(formState: FriendFormState): Promise<{
    ok: boolean;
    storageMode: 'file' | 'readonly';
    savedEvent?: XhsEventItem;
    error?: string;
  }> {
    const payload = {
      id: formState.id,
      title: formState.title.trim(),
      startAt: toSgtIso(formState.date, formState.startTime),
      endAt: formState.endTime ? toSgtIso(formState.date, formState.endTime) : null,
      organiser: formState.organiser.trim() || '朋友社群',
      isOnline: formState.isOnline,
      venue: formState.venue.trim(),
      address: formState.address.trim(),
      lat: formState.lat ?? null,
      lng: formState.lng ?? null,
      url: formState.url.trim(),
      coverImageUrl: formState.coverImageUrl ?? null,
      isFree: formState.isFree,
      price: formState.isFree ? null : formState.price.trim() || null,
      status: formState.status,
      friendNote: formState.friendNote.trim(),
      publishToSite: formState.publishToSite,
    };

    const res = await fetch('/api/admin/friend-events', {
      method: formState.id ? 'PUT' : 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(adminToken ? { 'x-admin-token': adminToken } : {}),
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      return { ok: false, storageMode: 'file', error: data.error || 'Save failed' };
    }

    const savedList: XhsEventItem[] = (data.events ?? []).map((item: SgEvent) => {
      const geo = resolveEventGeo(item);
      return {
        ...item,
        isFriendEvent: true,
        mrtLabel:
          geo?.precision === 'area' && geo.areaLabel
            ? `${geo.areaLabel} 区域`
            : geo?.mrtName
              ? `${geo.mrtName} 站`
              : undefined,
      };
    });

    setFriendEvents(savedList);
    persistLocalFriends(savedList);
    const mode = data.storageMode === 'readonly' ? 'readonly' : 'file';
    setStorageMode(mode);

    const savedEvent = savedList.find((x) => x.id === data.event?.id);
    if (savedEvent) {
      setExcludedIds((prev) => {
        const next = new Set(prev);
        next.delete(savedEvent.id);
        return next;
      });
      setPickIds((prev) => (prev.includes(savedEvent.id) ? prev : [savedEvent.id, ...prev].slice(0, 3)));
      const fDay = sgDateKey(savedEvent.startAt);
      if (fDay < startDate) setStartDate(fDay);
      if (fDay > endDate) setEndDate(fDay);
    }
    return { ok: true, storageMode: mode, savedEvent };
  }

  async function handleSaveFriendEvent(ev: React.FormEvent) {
    ev.preventDefault();
    if (!friendForm.title.trim()) {
      setFriendFeedback('请填写活动原名');
      return;
    }
    setSavingFriend(true);
    setFriendFeedback(null);
    try {
      const result = await saveFriendPayload(friendForm);
      if (!result.ok) throw new Error(result.error);
      setFriendForm(emptyFriendForm(startDate));
      setFriendFeedback(
        result.storageMode === 'readonly'
          ? '已保存到浏览器本地（只读环境可导出 friend_events.json 提交仓库）。'
          : '已写入 data/friend_events.json，并自动纳入本次导出版面。',
      );
    } catch (err) {
      setFriendFeedback(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSavingFriend(false);
    }
  }

  function attachSmartImage(file: File) {
    if (!file.type.startsWith('image/')) return;
    setSmartImageFile(file);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setSmartImagePreview(reader.result);
    };
    reader.readAsDataURL(file);
  }

  async function handleSmartParse(autoImport: boolean) {
    if (!smartInput.trim() && !smartImageFile) {
      setSmartStatus({ kind: 'warn', message: '请先粘贴活动链接、微信/WhatsApp 文案，或拖入海报截图。' });
      return;
    }
    setSmartParsing(true);
    setSmartStatus(null);
    try {
      const fd = new FormData();
      const trimmed = smartInput.trim();
      if (/^https?:\/\/\S+$/i.test(trimmed)) fd.append('url', trimmed);
      else if (trimmed) fd.append('text', trimmed);
      fd.append('fallbackDate', startDate);
      if (smartImageFile) fd.append('image', smartImageFile);

      const res = await fetch('/api/admin/parse-event', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || '解析失败');

      const d = data.draft || {};
      const nextForm: FriendFormState = {
        ...emptyFriendForm(startDate),
        title: d.title || '',
        date: d.date || startDate,
        startTime: d.startTime || '19:00',
        endTime: d.endTime || '21:00',
        organiser: d.organiser || '',
        isOnline: Boolean(d.isOnline),
        venue: d.venue || '',
        address: d.address || '',
        lat: d.lat ?? null,
        lng: d.lng ?? null,
        url: d.url || '',
        coverImageUrl: d.coverImageUrl ?? null,
        isFree: d.isFree !== false,
        price: d.price || '',
        status: d.status || 'open',
        friendNote: d.friendNote || '',
        publishToSite: friendForm.publishToSite,
      };

      if (autoImport && data.readyForOneClick && nextForm.title && d.date) {
        const saved = await saveFriendPayload(nextForm);
        if (!saved.ok) throw new Error(saved.error || '自动保存失败');
        if (saved.savedEvent && !saved.savedEvent.coverImageUrl && smartImagePreview) {
          setCustomPosters((prev) => ({ ...prev, [saved.savedEvent!.id]: smartImagePreview }));
        }
        setSmartInput('');
        setSmartImageFile(null);
        setSmartImagePreview(null);
        setFriendForm(emptyFriendForm(startDate));
        setSmartStatus({
          kind: 'ok',
          message: `⚡ 已一键导入「${nextForm.title}」（${nextForm.date} ${nextForm.startTime}）！`,
          rawOcrText: data.rawOcrText,
        });
        return;
      }

      setFriendForm(nextForm);
      setManualFormOpen(true);
      const warns: string[] = [...(data.warnings ?? [])];
      setSmartStatus({
        kind: warns.length ? 'warn' : 'ok',
        message: warns.length ? warns.join(' ') : '已自动填表，请展开下方核对后保存。',
        rawOcrText: data.rawOcrText,
      });
    } catch (err) {
      setSmartStatus({ kind: 'err', message: err instanceof Error ? err.message : '解析失败' });
    } finally {
      setSmartParsing(false);
    }
  }

  async function handleDeleteFriendEvent(id: string) {
    try {
      const res = await fetch(`/api/admin/friend-events?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: adminToken ? { 'x-admin-token': adminToken } : undefined,
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Delete failed');
      const nextList = friendEvents.filter((f) => f.id !== id);
      setFriendEvents(nextList);
      persistLocalFriends(nextList);
      setPickIds((prev) => prev.filter((x) => x !== id));
      setFriendFeedback('已删除该朋友活动。');
    } catch (err) {
      setFriendFeedback(err instanceof Error ? err.message : 'Delete failed');
    }
  }

  function handleEditFriendEvent(item: XhsEventItem) {
    const day = sgDateKey(item.startAt);
    const fmtHm = (iso: string) =>
      new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Singapore' }).format(
        new Date(iso),
      );
    setFriendForm({
      id: item.id,
      title: item.title,
      date: day,
      startTime: fmtHm(item.startAt),
      endTime: item.endAt ? fmtHm(item.endAt) : '',
      organiser: item.organiser,
      isOnline: item.isOnline,
      venue: item.venue,
      address: item.address,
      lat: item.lat ?? null,
      lng: item.lng ?? null,
      url: item.url,
      coverImageUrl: null,
      isFree: item.isFree !== false,
      price: item.price ?? '',
      status: item.status,
      friendNote: item.friendNote ?? '',
      publishToSite: Boolean(item.publishToSite),
    });
    setManualFormOpen(true);
    setActiveTab('friends');
  }

  async function handleCaptureSite(target: 'map' | 'gonogo') {
    setCapturingTarget(target);
    setRenderError(null);
    try {
      if (target === 'map') {
        const [tallUrl, wideUrl] = await Promise.all([
          renderClientMapSnapshot(selectedEventsList, lang, {
            focusMode: mapFocusMode,
            width: 808,
            height: 1012,
            rightReservePx: 0,
            accentStyle: 'editorial',
          }),
          renderClientMapSnapshot(selectedEventsList, lang, {
            focusMode: mapFocusMode,
            width: 976,
            height: 1012,
            rightReservePx: 166,
            accentStyle: 'editorial',
          }),
        ]);
        setCoverMapSnapshotDataUrl(tallUrl);
        setCoverMapWideDataUrl(wideUrl);
        setManualCoverMap(false);
        setCapturedMapKey(selectedMapKey);
        setActivePageIdx(0);
        return;
      }

      const res = await fetch('/api/admin/capture-site', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target: 'gonogo', lang, startDate, endDate, selectedIds: selectedEventIds }),
      });
      const data = await res.json();
      if (!data.ok || !data.dataUrl) {
        setRenderError(data.error || '网页截图失败');
        return;
      }
      setCard4ScreenshotDataUrl(data.dataUrl);
      setActivePageIdx(Math.max(0, activePack.cards.length - 1));
    } catch (err) {
      setRenderError(err instanceof Error ? err.message : '截图失败');
    } finally {
      setCapturingTarget(null);
    }
  }

  function handleUploadImageToSlot(e: React.ChangeEvent<HTMLInputElement>, slot: 'map' | 'card4') {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        if (slot === 'map') {
          setCoverMapSnapshotDataUrl(reader.result);
          setManualCoverMap(true);
          setActivePageIdx(0);
        } else {
          setCard4ScreenshotDataUrl(reader.result);
          setActivePageIdx(Math.max(0, activePack.cards.length - 1));
        }
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  async function renderSinglePack(targetVariant: TemplateVariant, saveToDisk: boolean): Promise<{
    pages: RenderedPageResult[];
    savedDir: string | null;
  }> {
    // Ensure crisp 2D MapLibre map snapshot exists before export
    let tallMap = coverMapSnapshotDataUrl;
    let wideMap = coverMapWideDataUrl;
    if (!manualCoverMap && selectedEventsList.length > 0 && (capturedMapKey !== selectedMapKey || !tallMap || !wideMap)) {
      setRenderProgress('正在生成核心活动区放大 2D 地图…');
      try {
        [tallMap, wideMap] = await Promise.all([
          renderClientMapSnapshot(selectedEventsList, lang, { focusMode: mapFocusMode, width: 808, height: 1012, rightReservePx: 0, accentStyle: 'editorial' }),
          renderClientMapSnapshot(selectedEventsList, lang, { focusMode: mapFocusMode, width: 976, height: 1012, rightReservePx: 166, accentStyle: 'editorial' }),
        ]);
        setCoverMapSnapshotDataUrl(tallMap);
        setCoverMapWideDataUrl(wideMap);
        setCapturedMapKey(selectedMapKey);
      } catch {
        // continue with SVG fallback
      }
    }

    const activeGen = generateXhsLifePack(allEvents, {
      ...baseConfig,
      templateVariant: targetVariant,
      detailDensity: detailDensity === 'auto' ? (targetVariant === 'variant-b' ? '6-up' : '3-up') : detailDensity,
      coverMapSnapshotDataUrl: tallMap,
      coverMapWideDataUrl: wideMap,
      proxyExternalImages: true,
      cardHtmlOverrides: targetVariant === activeVariant && studioMode !== 'compare' ? cardHtmlOverrides : {},
    });

    if (envStatus.rendererAvailable) {
      setRenderProgress(`Playwright 2× 渲染方案 ${targetVariant === 'variant-a' ? 'A' : 'B'}（${activeGen.cards.length} 页 · 2160×2880）…`);
      const res = await fetch('/api/admin/export-pack', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(adminToken ? { 'x-admin-token': adminToken } : {}),
        },
        body: JSON.stringify({
          packSlug: activeGen.packSlug,
          cards: activeGen.cards.map((c) => ({
            pageNumber: c.pageNumber,
            filename: c.filename,
            pngFilename: c.pngFilename,
            html: c.html,
          })),
          captionMd: captionOverride ?? activeGen.captionMd,
          usageJson: activeGen.usageJson,
          saveToDisk,
        }),
      });
      const data = await res.json();
      if (data.ok) {
        return {
          pages: (data.pages ?? []).map((p: RenderedPageResult) => ({ ...p, variant: targetVariant })),
          savedDir: data.savedDir ?? null,
        };
      }
    }

    const outPages: RenderedPageResult[] = [];
    for (let i = 0; i < activeGen.cards.length; i++) {
      const c = activeGen.cards[i];
      setRenderProgress(`浏览器 2× 渲染方案 ${targetVariant === 'variant-a' ? 'A' : 'B'}（${i + 1}/${activeGen.cards.length}）…`);
      const rendered = await renderCardHtmlToPngClient({
        pageNumber: c.pageNumber,
        filename: c.filename,
        pngFilename: c.pngFilename,
        html: c.html,
      });
      outPages.push({ ...rendered, variant: targetVariant });
    }
    return { pages: outPages, savedDir: null };
  }

  async function handleRenderPng(mode: 'current' | 'both') {
    setRendering(true);
    setRenderError(null);
    setSavedDirs([]);
    try {
      const dirs: string[] = [];
      if (mode === 'both' || studioMode === 'compare') {
        const resA = await renderSinglePack('variant-a', true);
        setRenderedA(resA.pages);
        if (resA.savedDir) dirs.push(resA.savedDir);

        const resB = await renderSinglePack('variant-b', true);
        setRenderedB(resB.pages);
        if (resB.savedDir) dirs.push(resB.savedDir);

        trackEvent('admin_export_render', {
          lang,
          mode: 'ab_both',
          page_count_a: resA.pages.length,
          page_count_b: resB.pages.length,
          event_count: selectedEventsList.length,
        });
      } else {
        const res = await renderSinglePack(activeVariant, true);
        if (activeVariant === 'variant-a') setRenderedA(res.pages);
        else setRenderedB(res.pages);
        if (res.savedDir) dirs.push(res.savedDir);

        trackEvent('admin_export_render', {
          lang,
          mode: activeVariant,
          page_count: res.pages.length,
          event_count: selectedEventsList.length,
        });
      }
      setSavedDirs(dirs);
    } catch (err) {
      setRenderError(err instanceof Error ? err.message : '渲染失败');
    } finally {
      setRendering(false);
      setRenderProgress(null);
    }
  }

  function handleDownloadAllPngs(pages: RenderedPageResult[], prefix: string) {
    pages.forEach((p, idx) => {
      setTimeout(() => downloadDataUrl(`${prefix}_${p.pngFilename}`, p.pngDataUrl), idx * 150);
    });
  }

  function handleDownloadAllHtml(pack: GeneratedXhsPack) {
    pack.cards.forEach((c, idx) => {
      setTimeout(() => downloadTextFile(`${pack.variant}_${c.filename}`, c.html, 'text/html;charset=utf-8'), idx * 120);
    });
    setTimeout(() => downloadTextFile(`${pack.variant}_caption.md`, captionOverride ?? pack.captionMd, 'text/markdown;charset=utf-8'), pack.cards.length * 120 + 60);
    setTimeout(() => downloadTextFile(`${pack.variant}_usage.json`, pack.usageJson, 'application/json;charset=utf-8'), pack.cards.length * 120 + 180);
  }

  async function handleCopyCaption() {
    try {
      await navigator.clipboard.writeText(captionValue);
      setCopiedCaption(true);
      setTimeout(() => setCopiedCaption(false), 1800);
    } catch {
      // ignore
    }
  }

  const singleScale = previewWidth / 1080;
  const compareScale = compareColWidth / 1080;

  return (
    <div className="space-y-5">
      {/* ════════════ TOP A/B TEST CONTROL BAR ════════════ */}
      <section className="card p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-full bg-[#141414] px-3 py-0.5 text-xs font-bold tracking-wide text-white">
                人在坡岛
              </span>
              <span className="badge badge-primary">2× Retina · 2160 × 2880 超清</span>
              <span className="badge">
                {envStatus.checked
                  ? envStatus.rendererAvailable
                    ? 'Playwright 2× 渲染就绪'
                    : '浏览器 2× 渲染就绪'
                  : '检测渲染引擎…'}
              </span>
            </div>
            <h1 className="text-lg font-semibold tracking-tight sm:text-xl">
              SG AI Oasis 图文后台 · 正式版（版本 1 · 未来两周精选 + 全量汇总）
            </h1>
            <p className="text-xs text-muted">
              默认已选定版本 1：左 3:4 竖图 + 右圆窗栏封面 · 1页3场大字精选 · 期内全量活动汇总页 · 极简三模块扫码末页（2× 2160×2880 超清）。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={rendering || footerViolations.length > 0 || selectedEventsList.length === 0}
              onClick={() => handleRenderPng('current')}
              className="btn btn-primary btn-sm"
            >
              {rendering
                ? renderProgress || '渲染中…'
                : studioMode === 'compare'
                  ? '⚡ 一键双出 A+B 对比 PNG'
                  : `⚡ 渲染${activeVariant === 'variant-a' ? '版本 1' : '版本 2'}（2× PNG）`}
            </button>
            {studioMode !== 'compare' && (
              <button
                type="button"
                disabled={rendering || footerViolations.length > 0 || selectedEventsList.length === 0}
                onClick={() => handleRenderPng('both')}
                className="btn btn-sm"
              >
                🧪 双出 A+B 对比包
              </button>
            )}
          </div>
        </div>

        {/* 3-Way Template Switcher (V1 Default Production) */}
        <div className="mt-4 grid gap-2 border-t border-[var(--border)] pt-4 sm:grid-cols-3">
          {(
            [
              {
                id: 'variant-a' as StudioMode,
                title: '★ 默认正式版 · 版本 1（左 3:4 竖图 + 右独立圆窗栏）',
                desc: '上部下移 84px 大标题 + 独立左右分区 + 1页3场 + 全量汇总页',
              },
              {
                id: 'variant-b' as StudioMode,
                title: '备选方案 · 版本 2（全幅竖图 + 右悬浮圆窗 Dock）',
                desc: '上部下移 84px 大标题 + 毛玻璃悬浮圆窗 + 1页6场 + 全量汇总页',
              },
              {
                id: 'compare' as StudioMode,
                title: '⚖️ 版本 1 / 版本 2 同屏对比',
                desc: '左右并排对照竖向地图封面、3/6 场内页、汇总页与极简末页',
              },
            ]
          ).map((item) => {
            const active = studioMode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setStudioMode(item.id);
                  setShowHtmlEditor(false);
                }}
                className={`rounded-lg border p-3 text-left transition-all ${
                  active
                    ? 'border-[#1257fd] bg-[#eef3ff] ring-1 ring-[#1257fd]/30'
                    : 'border-[var(--border)] bg-white hover:bg-[var(--muted)]/60'
                }`}
              >
                <div className={`text-xs font-semibold sm:text-[13px] ${active ? 'text-[#0b45d6]' : 'text-[var(--foreground)]'}`}>
                  {item.title}
                </div>
                <p className="mt-0.5 text-[11px] leading-snug text-muted">{item.desc}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* ════════════ MAIN 2-COLUMN WORKBENCH ════════════ */}
      <div className="grid gap-5 lg:grid-cols-[400px_minmax(0,1fr)] xl:grid-cols-[420px_minmax(0,1fr)]">
        {/* LEFT COLUMN: Decluttered controls */}
        <div className="space-y-4">
          <div className="tabs grid w-full grid-cols-3">
            <button
              type="button"
              className="tab justify-center text-xs"
              aria-pressed={activeTab === 'events'}
              onClick={() => setActiveTab('events')}
            >
              1. 活动 ({selectedEventIds.length}/{summaryEventIds.length})
            </button>
            <button
              type="button"
              className="tab justify-center text-xs"
              aria-pressed={activeTab === 'friends'}
              onClick={() => setActiveTab('friends')}
            >
              2. 朋友局 ({friendEvents.length})
            </button>
            <button
              type="button"
              className="tab justify-center text-xs"
              aria-pressed={activeTab === 'style'}
              onClick={() => setActiveTab('style')}
            >
              3. 版式设置
            </button>
          </div>

          {/* ── TAB 1: Event Selection (Smart Curate + Clean Thumb Rows) ── */}
          {activeTab === 'events' && (
            <section className="card space-y-3.5 p-4">
              {/* Smart Curate Banner */}
              <div className="rounded-lg border border-[#bdd2ff] bg-[#eef3ff]/70 p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#0b45d6]">精选详讲 + 全量汇总双层机制</span>
                  <span className="text-[11px] text-[#0b45d6]/80 tabular-nums">
                    精选 {selectedEventIds.length} · 汇总 {summaryEventIds.length} 场
                  </span>
                </div>
                <p className="text-[10.5px] leading-snug text-[#1e3a8a]/80">
                  勾选的活动上封面地图与 1页3场详情卡；期内其余活动自动收录进「全量活动汇总页」，避免遗漏。
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => applySmartCurate(6)}
                    className="btn btn-primary btn-sm !h-7 !px-2.5 !text-xs"
                  >
                    ✨ 智能精选 6 场详讲
                  </button>
                  <button
                    type="button"
                    onClick={() => applySmartCurate(9)}
                    className="btn btn-sm !h-7 !px-2.5 !text-xs"
                  >
                    精选 9 场详讲
                  </button>
                  <label className="ml-auto inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-[#0b45d6]">
                    <input
                      type="checkbox"
                      checked={includeFullSummary}
                      onChange={(e) => setIncludeFullSummary(e.target.checked)}
                      className="h-3.5 w-3.5 accent-[#1257fd]"
                    />
                    附全量汇总页
                  </label>
                </div>
              </div>

              {/* Date Range */}
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1 text-[11px] text-muted">
                    <span>开始日期 (SGT)</span>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => {
                        setStartDate(e.target.value);
                        hasInitialCuratedRef.current = true;
                        setRenderedA([]);
                        setRenderedB([]);
                      }}
                      className="input h-8 text-xs tabular-nums"
                    />
                  </label>
                  <label className="space-y-1 text-[11px] text-muted">
                    <span>结束日期 (SGT)</span>
                    <input
                      type="date"
                      value={endDate}
                      onChange={(e) => {
                        setEndDate(e.target.value);
                        hasInitialCuratedRef.current = true;
                        setRenderedA([]);
                        setRenderedB([]);
                      }}
                      className="input h-8 text-xs tabular-nums"
                    />
                  </label>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {([
                    [7, '未来 7 天'],
                    [14, '未来 14 天（两周）'],
                    [21, '未来 21 天'],
                    [30, '未来 30 天'],
                  ] as const).map(([d, label]) => {
                    const active = startDate === defaultStartDate && endDate === addDaysYmd(defaultStartDate, d - 1);
                    return (
                      <button
                        key={d}
                        type="button"
                        className={`btn btn-sm !h-6 !px-2 !text-[11px] ${active ? '!border-[#1257fd] !bg-[#eef3ff] !font-semibold !text-[#0b45d6]' : ''}`}
                        onClick={() => applyPreset(d)}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Filter Chips */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-2.5">
                <div className="flex flex-wrap gap-1">
                  {(
                    [
                      ['all', '全部'],
                      ['poster', `有图 (${posterCountInRange})`],
                      ['hiring', '在招'],
                      ['free', '免费'],
                      ['friends', '朋友'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setEventFilter(key)}
                      className={`rounded-full border px-2 py-0.5 text-[11px] transition-colors ${
                        eventFilter === key
                          ? 'border-[var(--foreground)] bg-[var(--foreground)] text-white'
                          : 'border-[var(--border)] bg-white text-muted hover:bg-[var(--muted)]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2 text-[11px]">
                  <button type="button" className="link" onClick={selectAllVisible}>全选</button>
                  <button type="button" className="text-muted hover:underline" onClick={clearAllVisible}>清空</button>
                </div>
              </div>

              {/* Clean Event List Rows */}
              <div className="max-h-[540px] space-y-2 overflow-y-auto pr-1">
                {visibleRangeEvents.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-[var(--border)] p-5 text-center text-xs text-muted">
                    当前筛选下暂无活动，可放宽日期或导入朋友局。
                  </div>
                ) : (
                  visibleRangeEvents.map((e) => {
                    const included = !excludedIds.has(e.id);
                    const inSummary = !hiddenSummaryIds.has(e.id) || included;
                    const starred = activePickIds.includes(e.id);
                    const expanded = expandedEditIds.has(e.id);
                    const ed = buildRichEventEditorial(e);
                    const thumbSrc = customPosters[e.id] || e.coverImageUrl;
                    const srcBadge = e.sourceBadges?.[0];
                    const hasCustom = Boolean(
                      (detailNotes[e.id] ?? '').trim() ||
                      (audienceNotes[e.id] ?? '').trim() ||
                      customPosters[e.id],
                    );

                    return (
                      <div
                        key={e.id}
                        className={`rounded-lg border p-2.5 transition-colors ${
                          included
                            ? 'border-[#1257fd]/40 bg-white'
                            : inSummary && includeFullSummary
                              ? 'border-[var(--border)] bg-[var(--muted)]/35'
                              : 'border-dashed border-[var(--border)] bg-[var(--muted)]/50 opacity-55'
                        }`}
                      >
                        <div className="flex items-start gap-2">
                          <input
                            type="checkbox"
                            checked={included}
                            onChange={() => toggleInclude(e.id)}
                            className="mt-3 h-4 w-4 shrink-0 accent-[#1257fd]"
                            aria-label={e.title}
                          />
                          {/* Real Poster Thumbnail */}
                          <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-md border border-[var(--border)] bg-[#18181b]">
                            {thumbSrc ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={thumbSrc}
                                alt=""
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <span className="grid h-full w-full place-items-center text-[10px] font-bold text-white/80">
                                AI
                              </span>
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1 text-[10.5px] text-muted">
                              <span className="font-semibold text-[var(--foreground)] tabular-nums">
                                {fmtShortDayTime(e.startAt)}
                              </span>
                              {srcBadge?.avatarUrl && (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={srcBadge.avatarUrl}
                                  alt={srcBadge.shortName}
                                  className="h-3.5 w-3.5 rounded-full object-contain border border-[var(--border)] bg-white"
                                />
                              )}
                              {e.hiringCompanyNames?.length ? (
                                <span className="badge badge-primary !h-4 !px-1 !text-[10px]">在招</span>
                              ) : null}
                              {e.isOnline && <span className="badge !h-4 !px-1 !text-[10px]">线上</span>}
                            </div>
                            <p className="mt-0.5 line-clamp-1 text-xs font-medium leading-snug">{e.title}</p>
                            <div className="mt-1 flex items-center justify-between gap-2 text-[10.5px]">
                              <span className="truncate text-muted">
                                {ed.cnCategory} · {e.mrtLabel || (e.isOnline ? '线上' : e.venue || '待公布')}
                              </span>
                              {included ? (
                                <button
                                  type="button"
                                  onClick={() => toggleExpandEdit(e.id)}
                                  className={`shrink-0 ${hasCustom ? 'font-semibold text-[#1257fd]' : 'text-muted hover:text-[var(--foreground)]'}`}
                                >
                                  {expanded ? '收起 ▲' : hasCustom ? '已定制 ✎' : '微调 ✎'}
                                </button>
                              ) : includeFullSummary ? (
                                <div className="flex shrink-0 items-center gap-1.5">
                                  <span className={`rounded px-1 py-0.5 text-[10px] font-medium ${inSummary ? 'bg-[#e5e7eb] text-[#141414]' : 'bg-amber-50 text-amber-800'}`}>
                                    {inSummary ? '入汇总页' : '已隐藏'}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => toggleSummaryHidden(e.id)}
                                    className="text-[10.5px] text-muted hover:text-[var(--foreground)]"
                                  >
                                    {inSummary ? '移出' : '恢复'}
                                  </button>
                                </div>
                              ) : null}
                            </div>
                          </div>

                          {included && (
                            <button
                              type="button"
                              onClick={() => togglePick(e.id)}
                              className={`shrink-0 rounded-md border px-1.5 py-1 text-[11px] font-medium ${
                                starred
                                  ? 'border-[#141414] bg-[#141414] text-white'
                                  : 'border-[var(--border)] bg-white text-muted hover:text-[var(--foreground)]'
                              }`}
                              title="加入封面实图与重点推荐（最多 3 场）"
                            >
                              {starred ? '★' : '☆'}
                            </button>
                          )}
                        </div>

                        {/* Progressive Disclosure: only expand on click */}
                        {included && expanded && (
                          <div className="mt-2.5 space-y-2 border-t border-[var(--border)] pt-2.5 pl-6 text-[11px]">
                            <label className="block space-y-1">
                              <span className="font-medium text-muted">活动细节导读（留空使用智能细腻文案）</span>
                              <textarea
                                rows={2}
                                value={detailNotes[e.id] ?? ''}
                                onChange={(ev) => setDetailNotes((prev) => ({ ...prev, [e.id]: ev.target.value }))}
                                placeholder={ed.detailSummary}
                                className="input h-auto py-1.5 text-[11px] leading-relaxed"
                              />
                            </label>
                            <label className="block space-y-1">
                              <span className="font-medium text-muted">适合谁（留空使用默认人群推荐）</span>
                              <input
                                type="text"
                                value={audienceNotes[e.id] ?? e.friendNote ?? ''}
                                onChange={(ev) => setAudienceNotes((prev) => ({ ...prev, [e.id]: ev.target.value }))}
                                placeholder={ed.whoItsFor}
                                className="input h-7 text-[11px]"
                              />
                            </label>
                            <div className="flex items-center justify-between gap-2 pt-0.5">
                              <label className="link cursor-pointer">
                                📷 上传/替换实拍图或海报
                                <input
                                  type="file"
                                  accept="image/*"
                                  onChange={(ev) => handleUploadEventPoster(e.id, ev)}
                                  className="hidden"
                                />
                              </label>
                              {customPosters[e.id] && (
                                <button
                                  type="button"
                                  className="text-red-600 hover:underline"
                                  onClick={() =>
                                    setCustomPosters((prev) => {
                                      const next = { ...prev };
                                      delete next[e.id];
                                      return next;
                                    })
                                  }
                                >
                                  还原官方图
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          )}

          {/* ── TAB 2: Friend Events (Smart Dropzone + Collapsible Form) ── */}
          {activeTab === 'friends' && (
            <section className="card space-y-3.5 p-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold">智能导入朋友活动</h2>
                  <p className="text-[11px] text-muted">粘贴 Luma/Eventbrite 链接、群文字，或 Cmd+V 贴海报截图</p>
                </div>
                <span className="badge text-[10px]">{storageMode === 'readonly' ? '本地' : 'JSON'}</span>
              </div>

              <div
                onDragOver={(e) => { e.preventDefault(); setIsDraggingImg(true); }}
                onDragLeave={() => setIsDraggingImg(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingImg(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f?.type.startsWith('image/')) attachSmartImage(f);
                }}
                className={`rounded-xl border-2 border-dashed p-3 space-y-2.5 ${
                  isDraggingImg ? 'border-[var(--primary)] bg-[var(--primary-soft)]/50' : 'border-[var(--border)] bg-[var(--muted)]/40'
                }`}
              >
                <div className="flex items-center justify-between text-[10.5px]">
                  <span className="badge !h-5 !text-[10px]">
                    {parseCaps.ocrAvailable ? '链接 + 文字 + OCR 就绪' : '链接 + 文字就绪'}
                  </span>
                  <label className="link cursor-pointer font-medium">
                    + 上传海报
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) attachSmartImage(f);
                        e.target.value = '';
                      }}
                      className="hidden"
                    />
                  </label>
                </div>
                <textarea
                  rows={3}
                  value={smartInput}
                  onChange={(e) => setSmartInput(e.target.value)}
                  onPaste={(e) => {
                    const items = e.clipboardData?.items;
                    if (!items) return;
                    for (let i = 0; i < items.length; i++) {
                      if (items[i].type.startsWith('image/')) {
                        const file = items[i].getAsFile();
                        if (file) {
                          e.preventDefault();
                          attachSmartImage(file);
                          break;
                        }
                      }
                    }
                  }}
                  placeholder="直接粘贴活动链接、文字，或按 Cmd+V 粘贴海报截图…"
                  className="input h-auto w-full bg-white py-2 text-xs"
                />
                {smartImagePreview && (
                  <div className="flex items-center gap-2 rounded border border-[var(--border)] bg-white p-1.5 text-xs">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={smartImagePreview} alt="" className="h-10 w-10 rounded object-cover" />
                    <span className="flex-1 truncate text-[11px]">{smartImageFile?.name || '已附截图'}</span>
                    <button type="button" className="text-[11px] text-red-600" onClick={() => { setSmartImageFile(null); setSmartImagePreview(null); }}>
                      移除
                    </button>
                  </div>
                )}
                <div className="flex gap-2">
                  <button type="button" disabled={smartParsing} onClick={() => handleSmartParse(true)} className="btn btn-primary btn-sm !h-8 !text-xs">
                    {smartParsing ? '解析中…' : '⚡ 一键导入'}
                  </button>
                  <button type="button" disabled={smartParsing} onClick={() => handleSmartParse(false)} className="btn btn-sm !h-8 !text-xs">
                    先填表核对
                  </button>
                </div>
                {smartStatus && (
                  <p className={`rounded border p-2 text-[11px] ${
                    smartStatus.kind === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                      : smartStatus.kind === 'warn' ? 'border-amber-200 bg-amber-50 text-amber-900'
                        : 'border-red-200 bg-red-50 text-red-900'
                  }`}>
                    {smartStatus.message}
                  </p>
                )}
              </div>

              <details open={manualFormOpen} onToggle={(e) => setManualFormOpen(e.currentTarget.open)} className="rounded-lg border border-[var(--border)] p-3">
                <summary className="cursor-pointer text-xs font-semibold">
                  {friendForm.id ? '编辑朋友活动' : '手动填写 / 核对活动字段'}
                </summary>
                <form onSubmit={handleSaveFriendEvent} className="mt-3 space-y-2.5 text-xs">
                  <input
                    type="text"
                    required
                    value={friendForm.title}
                    onChange={(e) => setFriendForm((f) => ({ ...f, title: e.target.value }))}
                    placeholder="活动原名 *"
                    className="input h-8 text-xs"
                  />
                  <div className="grid grid-cols-3 gap-1.5">
                    <input type="date" required value={friendForm.date} onChange={(e) => setFriendForm((f) => ({ ...f, date: e.target.value }))} className="input h-8 text-[11px]" />
                    <input type="time" required value={friendForm.startTime} onChange={(e) => setFriendForm((f) => ({ ...f, startTime: e.target.value }))} className="input h-8 text-[11px]" />
                    <input type="time" value={friendForm.endTime} onChange={(e) => setFriendForm((f) => ({ ...f, endTime: e.target.value }))} className="input h-8 text-[11px]" />
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input type="text" value={friendForm.organiser} onChange={(e) => setFriendForm((f) => ({ ...f, organiser: e.target.value }))} placeholder="主办方" className="input h-8 text-xs" />
                    <select value={friendForm.status} onChange={(e) => setFriendForm((f) => ({ ...f, status: e.target.value as FriendFormState['status'] }))} className="input h-8 text-xs">
                      <option value="open">可报名</option>
                      <option value="approval">需审核</option>
                      <option value="waitlist">候补</option>
                      <option value="sold_out">已满</option>
                    </select>
                  </div>
                  {!friendForm.isOnline && (
                    <div className="grid grid-cols-2 gap-1.5">
                      <input type="text" value={friendForm.venue} onChange={(e) => setFriendForm((f) => ({ ...f, venue: e.target.value }))} placeholder="场地名 / MRT" className="input h-8 text-xs" />
                      <input type="text" value={friendForm.address} onChange={(e) => setFriendForm((f) => ({ ...f, address: e.target.value }))} placeholder="详细地址" className="input h-8 text-xs" />
                    </div>
                  )}
                  {friendGeoPreview && (
                    <p className="text-[11px] text-emerald-700">✓ 已定位：{friendGeoPreview.mrtName || friendGeoPreview.areaLabel}</p>
                  )}
                  <div className="flex flex-wrap items-center gap-3 text-[11px]">
                    <label className="inline-flex items-center gap-1"><input type="checkbox" checked={friendForm.isOnline} onChange={(e) => setFriendForm((f) => ({ ...f, isOnline: e.target.checked }))} />线上</label>
                    <label className="inline-flex items-center gap-1"><input type="checkbox" checked={friendForm.isFree} onChange={(e) => setFriendForm((f) => ({ ...f, isFree: e.target.checked }))} />免费</label>
                    {!friendForm.isFree && <input type="text" value={friendForm.price} onChange={(e) => setFriendForm((f) => ({ ...f, price: e.target.value }))} placeholder="S$15" className="input h-7 w-20 text-[11px]" />}
                    <label className="inline-flex items-center gap-1"><input type="checkbox" checked={friendForm.publishToSite} onChange={(e) => setFriendForm((f) => ({ ...f, publishToSite: e.target.checked }))} />公开到网站</label>
                  </div>
                  <input type="text" value={friendForm.friendNote} onChange={(e) => setFriendForm((f) => ({ ...f, friendNote: e.target.value }))} placeholder="适合人群 / 看点备注" className="input h-8 text-xs" />
                  <button type="submit" disabled={savingFriend} className="btn btn-primary btn-sm !h-8 !text-xs">
                    {savingFriend ? '保存中…' : friendForm.id ? '更新活动' : '+ 保存到后台库'}
                  </button>
                  {friendFeedback && <p className="text-[11px] text-[var(--primary)]">{friendFeedback}</p>}
                </form>
              </details>

              {friendEvents.length > 0 && (
                <ul className="max-h-44 space-y-1.5 overflow-y-auto border-t border-[var(--border)] pt-2.5">
                  {friendEvents.map((f) => (
                    <li key={f.id} className="flex items-center justify-between gap-2 rounded border border-[var(--border)] px-2.5 py-1.5 text-xs">
                      <span className="truncate font-medium">{f.title}</span>
                      <div className="flex shrink-0 gap-2 text-[11px]">
                        <button type="button" className="link" onClick={() => handleEditFriendEvent(f)}>编辑</button>
                        <button type="button" className="text-red-600" onClick={() => handleDeleteFriendEvent(f.id)}>删</button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {/* ── TAB 3: Layout, Map Focus & Screenshots (High-freq first, Advanced collapsed) ── */}
          {activeTab === 'style' && (
            <section className="card space-y-4 p-4 text-xs">
              <div className="space-y-2">
                <span className="font-semibold">1. 封面地图视野（核心清晰度）</span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => { setMapFocusMode('corridor'); setManualCoverMap(false); setCapturedMapKey(''); }}
                    className={`rounded-lg border p-2.5 text-left ${mapFocusMode === 'corridor' ? 'border-[#1257fd] bg-[#eef3ff] text-[#0b45d6]' : 'border-[var(--border)] bg-white'}`}
                  >
                    <div className="font-semibold">🔍 核心走廊放大</div>
                    <div className="mt-0.5 text-[10.5px] opacity-80">推荐 · 放大活动密集区</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setMapFocusMode('island'); setManualCoverMap(false); setCapturedMapKey(''); }}
                    className={`rounded-lg border p-2.5 text-left ${mapFocusMode === 'island' ? 'border-[#1257fd] bg-[#eef3ff] text-[#0b45d6]' : 'border-[var(--border)] bg-white'}`}
                  >
                    <div className="font-semibold">🗺 新加坡全岛</div>
                    <div className="mt-0.5 text-[10.5px] opacity-80">全岛跨区分布较多时用</div>
                  </button>
                </div>
              </div>

              <div className="space-y-2 border-t border-[var(--border)] pt-3">
                <span className="font-semibold">2. 内页每页放几场（控制页数与字号）</span>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ['auto', '✨ 默认对比（A1:3场 / A2:6场）', '同屏看两种密度'],
                      ['3-up', '每页 3 场精讲', '6场=2页 · 蓝/黑顶栏'],
                      ['6-up', '每页 6 场全览', '6场=1页 · 最省页数'],
                      ['2-up', '每页 2 场超大字', '极致阅读舒适'],
                    ] as const
                  ).map(([val, title, desc]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setDetailDensity(val)}
                      className={`rounded-lg border p-2 text-left ${detailDensity === val ? 'border-[#1257fd] bg-[#eef3ff] text-[#0b45d6]' : 'border-[var(--border)] bg-white'}`}
                    >
                      <div className="font-semibold">{title}</div>
                      <div className="mt-0.5 text-[10.5px] opacity-80">{desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 border-t border-[var(--border)] pt-3">
                <span className="font-semibold">3. 全量活动汇总页设置</span>
                <label className="flex cursor-pointer items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={includeFullSummary}
                    onChange={(e) => setIncludeFullSummary(e.target.checked)}
                    className="h-4 w-4 accent-[#1257fd]"
                  />
                  <span>启用期内全量活动汇总页（当前 {summaryEventIds.length} 场）</span>
                </label>
                {includeFullSummary && (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setSummaryCompactMode('single-28')}
                      className={`rounded-lg border p-2 text-left ${summaryCompactMode === 'single-28' ? 'border-[#1257fd] bg-[#eef3ff] text-[#0b45d6]' : 'border-[var(--border)] bg-white'}`}
                    >
                      <div className="font-semibold">一页最全总览</div>
                      <div className="mt-0.5 text-[10.5px] opacity-80">≤28 场一页装完（推荐）</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSummaryCompactMode('spacious-16')}
                      className={`rounded-lg border p-2 text-left ${summaryCompactMode === 'spacious-16' ? 'border-[#1257fd] bg-[#eef3ff] text-[#0b45d6]' : 'border-[var(--border)] bg-white'}`}
                    >
                      <div className="font-semibold">宽松双页大字</div>
                      <div className="mt-0.5 text-[10.5px] opacity-80">≤16 场/页，字号更大</div>
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-2 border-t border-[var(--border)] pt-3">
                <span className="font-semibold">4. 实景地图与末页截图</span>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={capturingTarget !== null} onClick={() => handleCaptureSite('map')} className="btn btn-sm !h-7 !text-xs">
                    {capturingTarget === 'map' ? '刷新中…' : '↻ 刷新 2D 放大地图'}
                  </button>
                  <button type="button" disabled={capturingTarget !== null} onClick={() => handleCaptureSite('gonogo')} className="btn btn-sm !h-7 !text-xs">
                    📷 截取 GO/NOGO 网页
                  </button>
                </div>
                <div className="flex flex-wrap gap-3 text-[11px]">
                  <label className="link cursor-pointer">
                    上传封面地图图
                    <input type="file" accept="image/*" onChange={(e) => handleUploadImageToSlot(e, 'map')} className="hidden" />
                  </label>
                  <label className="link cursor-pointer">
                    上传末页网站截图
                    <input type="file" accept="image/*" onChange={(e) => handleUploadImageToSlot(e, 'card4')} className="hidden" />
                  </label>
                  {card4ScreenshotDataUrl && (
                    <button type="button" className="text-red-600" onClick={() => setCard4ScreenshotDataUrl(null)}>还原内置界面</button>
                  )}
                </div>
              </div>

              <label className="block space-y-1 border-t border-[var(--border)] pt-3">
                <span className="font-semibold">封面主标题覆盖（可选，支持换行）</span>
                <textarea
                  rows={2}
                  value={coverTitle}
                  onChange={(e) => setCoverTitle(e.target.value)}
                  placeholder="留空自动按 A/B 模板生成高对比主标题"
                  className="input h-auto py-1.5 text-xs"
                />
              </label>

              {/* Low-frequency advanced settings tucked away */}
              <details className="rounded-lg border border-[var(--border)] bg-[var(--muted)]/35 p-3">
                <summary className="cursor-pointer font-semibold text-muted">更多品牌 / 页脚 / 配比记录</summary>
                <div className="mt-3 space-y-2.5">
                  <label className="block space-y-1">
                    <span className="text-muted">小标题 (.kicker)</span>
                    <input type="text" value={kicker} onChange={(e) => setKicker(e.target.value)} className="input h-8 text-xs" />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-muted">二维码网址</span>
                    <input type="text" value={siteUrl} onChange={(e) => setSiteUrl(e.target.value)} className="input h-8 text-xs" />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-muted">搜索关键词（· 分隔）</span>
                    <input type="text" value={searchKeywords} onChange={(e) => setSearchKeywords(e.target.value)} className="input h-8 text-xs" />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-muted">左下角页脚主题（禁止写口吻指令）</span>
                    <input type="text" value={footerTopic} onChange={(e) => setFooterTopic(e.target.value)} className={`input h-8 text-xs ${footerViolations.length ? 'border-red-500' : ''}`} />
                    {footerViolations.map((v) => <span key={v} className="block text-[11px] text-red-600">⚠ {v}</span>)}
                  </label>
                  {envStatus.authRequired && (
                    <input type="password" value={adminToken} onChange={(e) => setAdminToken(e.target.value)} placeholder="后台写盘口令" className="input h-8 text-xs" />
                  )}
                  <div className="grid grid-cols-3 gap-1.5 text-center pt-1">
                    {(['notionaly', 'diagram-design', 'hairline'] as DiagrammeStyle[]).map((st) => (
                      <div key={st} className="rounded border border-[var(--border)] bg-white p-1.5">
                        <div className="text-[10px] text-muted">{STYLE_LABELS[st]}</div>
                        <div className="font-bold">{activePack.ratio.percents[st]}%</div>
                      </div>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={exceptionReason}
                    onChange={(e) => setExceptionReason(e.target.value)}
                    placeholder="配比偏差备注（可选）"
                    className="input h-8 text-xs"
                  />
                </div>
              </details>
            </section>
          )}
        </div>

        {/* ════════════ RIGHT COLUMN: High-Clarity Preview & A/B Comparison Stage ════════════ */}
        <div className="space-y-4">
          {/* Status / Quality Results */}
          {(renderError || savedDirs.length > 0 || renderedA.length > 0 || renderedB.length > 0) && (
            <section className="card space-y-3 p-4">
              {renderError && (
                <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">{renderError}</div>
              )}
              {savedDirs.length > 0 && (
                <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 space-y-1">
                  <div className="font-semibold">✓ 2× 超清 PNG（2160 × 2880）与可编辑 HTML 已保存到：</div>
                  {savedDirs.map((d) => (
                    <code key={d} className="block rounded bg-white px-2 py-0.5 font-mono text-[11px]">{d}</code>
                  ))}
                </div>
              )}

              {[
                { label: '方案 A · 放大地图 × 实图展板', prefix: 'variant-a', pages: renderedA },
                { label: '方案 B · 实图画报 × 买手策展', prefix: 'variant-b', pages: renderedB },
              ]
                .filter((g) => g.pages.length > 0)
                .map((group) => (
                  <div key={group.prefix} className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold">{group.label}（{group.pages.length} 张）</span>
                      <button type="button" className="btn btn-sm !h-7 !text-xs" onClick={() => handleDownloadAllPngs(group.pages, group.prefix)}>
                        下载全部 PNG
                      </button>
                    </div>
                    <div className="overflow-x-auto rounded-md border border-[var(--border)]">
                      <table className="w-full text-left text-[11px]">
                        <thead className="bg-[var(--muted)] text-muted">
                          <tr>
                            <th className="px-2.5 py-1.5">页码</th>
                            <th className="px-2.5 py-1.5">分辨率</th>
                            <th className="px-2.5 py-1.5">高度 ≤1440</th>
                            <th className="px-2.5 py-1.5">最小字号</th>
                            <th className="px-2.5 py-1.5">人在坡岛</th>
                            <th className="px-2.5 py-1.5">Stay SG</th>
                            <th className="px-2.5 py-1.5">图片</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border)]">
                          {group.pages.map((p) => (
                            <tr key={p.pageNumber}>
                              <td className="px-2.5 py-1 font-mono font-semibold">{p.pngFilename}</td>
                              <td className="px-2.5 py-1 tabular-nums">{p.pixelWidth || 2160}×{p.pixelHeight || 2880}</td>
                              <td className={`px-2.5 py-1 tabular-nums ${p.overflow ? 'font-bold text-red-600' : 'text-emerald-700'}`}>
                                {p.scrollHeight}px {p.overflow ? '⚠' : '✓'}
                              </td>
                              <td className="px-2.5 py-1 tabular-nums">{p.minFontPx ? `${p.minFontPx}px` : '—'}</td>
                              <td className="px-2.5 py-1">{p.hasBrandPill ? '✓' : '✗'}</td>
                              <td className="px-2.5 py-1">{p.hasStaySgLogo ? '✓' : '✗'}</td>
                              <td className="px-2.5 py-1">{p.imagesOk ? '✓' : '✗'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
            </section>
          )}

          {/* Main Stage Card */}
          <section className="card space-y-4 p-4">
            {/* Shared Page Bar + View Mode Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {Array.from({ length: maxPages }).map((_, idx) => {
                  const refCard = studioMode === 'compare' ? packA.cards[idx] : activePack.cards[idx];
                  const numLbl = String(idx + 1).padStart(2, '0');
                  const summaryIdx =
                    refCard?.kind === 'summary'
                      ? (studioMode === 'compare' ? packA.cards : activePack.cards).slice(0, idx + 1).filter((c) => c.kind === 'summary').length
                      : 0;
                  const totalSummaries = (studioMode === 'compare' ? packA.cards : activePack.cards).filter((c) => c.kind === 'summary').length;
                  const tabLabel =
                    idx === 0
                      ? `${numLbl} 封面`
                      : refCard?.kind === 'closing' || idx === maxPages - 1
                        ? `${numLbl} 末页`
                        : refCard?.kind === 'summary'
                          ? totalSummaries > 1
                            ? `${numLbl} 汇总${summaryIdx}`
                            : `${numLbl} 全量汇总`
                          : refCard?.kind === 'detail'
                            ? `${numLbl} 精选`
                            : numLbl;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setActivePageIdx(idx)}
                      className={`rounded-md border px-2.5 py-1 text-xs font-medium tabular-nums ${
                        idx === safePageIdx
                          ? 'border-[var(--foreground)] bg-[var(--foreground)] text-white'
                          : 'border-[var(--border)] bg-white hover:bg-[var(--muted)]'
                      }`}
                    >
                      {tabLabel}
                    </button>
                  );
                })}
              </div>

              {studioMode !== 'compare' ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <div className="tabs !h-7">
                    <button type="button" className="tab !h-full !px-2 !text-[11px]" aria-pressed={previewView === 'phone'} onClick={() => setPreviewView('phone')}>
                      📱 手机模拟
                    </button>
                    <button type="button" className="tab !h-full !px-2 !text-[11px]" aria-pressed={previewView === 'large'} onClick={() => setPreviewView('large')}>
                      🖼 大画布
                    </button>
                    <button
                      type="button"
                      className="tab !h-full !px-2 !text-[11px]"
                      onClick={() => currentCard && setZoomModalCard({ label: `${activeVariant === 'variant-a' ? '方案 A' : '方案 B'} · ${currentCard.pngFilename}`, html: currentCard.html })}
                    >
                      🔍 1:1 放大
                    </button>
                  </div>
                  <button type="button" className="btn btn-sm !h-7 !text-[11px]" onClick={() => setShowHtmlEditor((v) => !v)}>
                    {showHtmlEditor ? '看图' : 'HTML'}
                  </button>
                  <button type="button" className="btn btn-sm !h-7 !text-[11px]" onClick={() => handleDownloadAllHtml(activePack)}>
                    下载源码包
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <div className="tabs !h-7">
                    {(
                      [
                        ['auto', 'A1:3场/A2:6场'],
                        ['3-up', '均 3场/页'],
                        ['6-up', '均 6场/页'],
                      ] as const
                    ).map(([val, lbl]) => (
                      <button
                        key={val}
                        type="button"
                        className="tab !h-full !px-2 !text-[11px]"
                        aria-pressed={detailDensity === val}
                        onClick={() => setDetailDensity(val)}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                  <span className="text-[11px] text-muted">{capturingTarget === 'map' ? '↻ 刷新地图…' : ''}</span>
                </div>
              )}
            </div>

            {/* ── SIDE-BY-SIDE A/B COMPARE STAGE ── */}
            {studioMode === 'compare' && (
              <div ref={compareWrapRef} className="grid gap-4 md:grid-cols-2">
                {[
                  { key: 'variant-a' as TemplateVariant, badge: '版本 1', title: '左 3:4 竖图 + 右独立圆窗栏', card: compareCardA, rendered: renderedA.find((p) => p.pageNumber === compareCardA?.pageNumber), accent: 'border-[#141414]' },
                  { key: 'variant-b' as TemplateVariant, badge: '版本 2', title: '全幅竖图 + 右悬浮圆窗 Dock', card: compareCardB, rendered: renderedB.find((p) => p.pageNumber === compareCardB?.pageNumber), accent: 'border-[#1257fd]' },
                ].map((col) => (
                  <div key={col.key} className={`flex flex-col rounded-xl border-2 bg-[#f4f4f5] p-3 ${col.accent}`}>
                    <div className="mb-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold text-white ${col.key === 'variant-b' ? 'bg-[#1257fd]' : 'bg-[#141414]'}`}>
                            {col.badge}
                          </span>
                          <span className="truncate text-xs font-semibold">{col.title}</span>
                        </div>
                        <p className="mt-0.5 truncate text-[10.5px] text-muted">{col.card?.role}</p>
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <button
                          type="button"
                          className="btn btn-sm !h-7 !px-2 !text-[11px]"
                          onClick={() => col.card && setZoomModalCard({ label: `${col.badge} · ${col.card.pngFilename}`, html: col.card.html })}
                        >
                          🔍
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm !h-7 !px-2 !text-[11px]"
                          onClick={() => setStudioMode(col.key)}
                        >
                          选定
                        </button>
                      </div>
                    </div>

                    <div className="flex justify-center">
                      {col.card && (
                        <div
                          className="relative overflow-hidden rounded-lg bg-white shadow-sm ring-1 ring-black/10"
                          style={{ width: compareColWidth, height: Math.round(1440 * compareScale) }}
                        >
                          <iframe
                            title={`${col.key}-${col.card.filename}`}
                            srcDoc={col.card.html}
                            sandbox="allow-same-origin"
                            className="pointer-events-none origin-top-left border-0 bg-white"
                            style={{ width: 1080, height: 1440, transform: `scale(${compareScale})` }}
                          />
                        </div>
                      )}
                    </div>

                    <div className="mt-2.5 flex items-center justify-between text-[11px] text-muted">
                      <span>
                        共 {(col.key === 'variant-a' ? packA : packB).cards.length} 页 · 2× 2160×2880
                      </span>
                      {col.rendered && (
                        <button type="button" className="link" onClick={() => downloadDataUrl(`${col.key}_${col.rendered!.pngFilename}`, col.rendered!.pngDataUrl)}>
                          下载本页 PNG
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* ── SINGLE VARIANT HIGH-CLARITY STAGE ── */}
            {studioMode !== 'compare' && currentCard && (
              <div ref={previewWrapRef} className="w-full">
                <div className="mb-2 flex items-center justify-between text-xs text-muted">
                  <span>{currentCard.role}</span>
                  <span>{currentCard.pageNumber} / {currentCard.pageTotal} · {capturingTarget === 'map' ? '地图刷新中…' : '1080×1440 CSS → 2160×2880 导出'}</span>
                </div>

                {showHtmlEditor ? (
                  <textarea
                    rows={24}
                    value={currentCard.html}
                    onChange={(e) => setCardHtmlOverrides((prev) => ({ ...prev, [currentCard.pageNumber]: e.target.value }))}
                    className="input h-[560px] w-full font-mono text-xs"
                  />
                ) : (
                  <div className="flex justify-center rounded-xl border border-[var(--border)] bg-[#f4f4f5] p-4 sm:p-6">
                    {previewView === 'phone' ? (
                      /* Realistic Xiaohongshu Mobile Frame */
                      <div className="rounded-[34px] border-[10px] border-[#18181b] bg-[#18181b] p-1 shadow-xl">
                        <div className="mx-auto mb-1.5 h-1 w-16 rounded-full bg-white/25" />
                        <div className="overflow-hidden rounded-[22px] bg-white">
                          <div
                            className="relative overflow-hidden bg-white"
                            style={{ width: previewWidth, height: Math.round(1440 * singleScale) }}
                          >
                            <iframe
                              title={currentCard.filename}
                              srcDoc={currentCard.html}
                              sandbox="allow-same-origin"
                              className="pointer-events-none origin-top-left border-0 bg-white"
                              style={{ width: 1080, height: 1440, transform: `scale(${singleScale})` }}
                            />
                          </div>
                          <div className="flex items-center justify-between border-t border-[#f0f0f0] bg-white px-4 py-2 text-[11px] text-[#666]">
                            <span>小红书真机 3:4 比例参考</span>
                            <span className="font-semibold text-[#111]">❤ 收藏 · 评论</span>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div
                        className="relative overflow-hidden rounded-lg bg-white shadow-sm ring-1 ring-black/10"
                        style={{ width: previewWidth, height: Math.round(1440 * singleScale) }}
                      >
                        <iframe
                          title={currentCard.filename}
                          srcDoc={currentCard.html}
                          sandbox="allow-same-origin"
                          className="pointer-events-none origin-top-left border-0 bg-white"
                          style={{ width: 1080, height: 1440, transform: `scale(${singleScale})` }}
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Editable Caption.md */}
          <section className="card space-y-2.5 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">小红书配套文案（caption.md）</h2>
              <div className="flex gap-1.5">
                {captionOverride !== null && (
                  <button type="button" className="btn btn-sm !h-7 !text-xs" onClick={() => setCaptionOverride(null)}>重新生成</button>
                )}
                <button type="button" className="btn btn-sm !h-7 !text-xs" onClick={handleCopyCaption}>
                  {copiedCaption ? '✓ 已复制' : '复制配文'}
                </button>
                <button type="button" className="btn btn-sm !h-7 !text-xs" onClick={() => downloadTextFile('caption.md', captionValue, 'text/markdown;charset=utf-8')}>
                  下载 .md
                </button>
              </div>
            </div>
            <textarea
              rows={8}
              value={captionValue}
              onChange={(e) => setCaptionOverride(e.target.value)}
              className="input h-auto w-full py-2.5 text-[13px] leading-relaxed"
            />
          </section>
        </div>
      </div>

      {/* ════════════ 1:1 FULL-RESOLUTION INSPECTOR MODAL ════════════ */}
      {zoomModalCard && (
        <div
          className="fixed inset-0 z-[1200] flex flex-col bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setZoomModalCard(null)}
        >
          <div className="mx-auto mb-3 flex w-full max-w-[1120px] items-center justify-between rounded-lg bg-white px-4 py-2 text-sm shadow">
            <span className="font-semibold">🔍 1:1 原尺寸检视 · {zoomModalCard.label}（1080 × 1440 CSS）</span>
            <button type="button" className="btn btn-sm" onClick={() => setZoomModalCard(null)}>关闭 (ESC)</button>
          </div>
          <div
            className="mx-auto flex-1 overflow-auto rounded-lg bg-[#e5e7eb] p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <iframe
              title="1to1-inspector"
              srcDoc={zoomModalCard.html}
              sandbox="allow-same-origin"
              className="border-0 bg-white shadow"
              style={{ width: 1080, height: 1440 }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
