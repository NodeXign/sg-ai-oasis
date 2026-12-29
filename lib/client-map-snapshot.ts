'use client';

import type { Lang, SgEvent } from './types';
import { resolveEventGeo } from './sg-geo';
import { MAP_MRT_STATIONS } from '@/components/SgLandmarks';
import { buildRichEventEditorial, sgDateKey, type XhsEventItem } from './xhs-life-cards';

const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
const DEFAULT_W = 808;
const DEFAULT_H = 1012;
const DPR = 2;

export interface MapSnapshotOptions {
  focusMode?: 'corridor' | 'island';
  width?: number;
  height?: number;
  rightReservePx?: number;
  accentStyle?: 'classic' | 'editorial';
}

const DISTRICT_LABELS: { label: string; lat: number; lng: number }[] = [
  { label: 'NTU', lat: 1.3483, lng: 103.6831 },
  { label: 'one-north', lat: 1.2998, lng: 103.7871 },
  { label: 'Orchard', lat: 1.3040, lng: 103.8318 },
  { label: 'Bugis', lat: 1.3008, lng: 103.8559 },
  { label: 'Chinatown', lat: 1.2836, lng: 103.8444 },
  { label: 'Marina Bay', lat: 1.2815, lng: 103.8585 },
  { label: 'Toa Payoh', lat: 1.3343, lng: 103.8504 },
  { label: 'Paya Lebar', lat: 1.3182, lng: 103.8926 },
  { label: 'East Coast', lat: 1.3030, lng: 103.9130 },
];

function applyWebsiteMonochromeStyle(
  map: import('maplibre-gl').Map,
  accentStyle: 'classic' | 'editorial',
) {
  const style = map.getStyle();
  if (!style?.layers) return;
  const waterFill = accentStyle === 'editorial' ? '#d4e2f2' : '#d8e3ee';
  const parkFill = accentStyle === 'editorial' ? '#e7f0e9' : '#edf0f2';
  const bg = accentStyle === 'editorial' ? '#f6f8fb' : '#f7f8fa';

  for (const layer of style.layers) {
    const id = layer.id.toLowerCase();
    const type = layer.type;
    try {
      if (type === 'symbol') {
        map.setLayoutProperty(layer.id, 'visibility', 'none');
        continue;
      }
      if (type === 'background') {
        map.setPaintProperty(layer.id, 'background-color', bg);
        continue;
      }
      if (id.includes('water')) {
        if (type === 'fill') {
          map.setPaintProperty(layer.id, 'fill-color', waterFill);
          map.setPaintProperty(layer.id, 'fill-outline-color', '#b1c5d8');
        } else if (type === 'line') {
          map.setPaintProperty(layer.id, 'line-color', '#c9d7e5');
        }
        continue;
      }
      if (
        id.includes('park') ||
        id.includes('wood') ||
        id.includes('forest') ||
        id.includes('grass') ||
        id.includes('green') ||
        id.includes('landcover')
      ) {
        if (type === 'fill') {
          map.setPaintProperty(layer.id, 'fill-color', parkFill);
          map.setPaintProperty(layer.id, 'fill-opacity', 0.9);
        } else {
          map.setLayoutProperty(layer.id, 'visibility', 'none');
        }
        continue;
      }
      if (
        id.includes('building') ||
        id.includes('rail') ||
        id.includes('transit') ||
        id.includes('aero') ||
        id.includes('boundary') ||
        id.includes('border') ||
        id.includes('landuse') ||
        id.includes('residential') ||
        id.includes('industrial')
      ) {
        map.setLayoutProperty(layer.id, 'visibility', 'none');
        continue;
      }
      if (
        id.includes('road') ||
        id.includes('highway') ||
        id.includes('motorway') ||
        id.includes('trunk') ||
        id.includes('tunnel') ||
        id.includes('bridge')
      ) {
        if (
          id.includes('casing') ||
          id.includes('link') ||
          id.includes('ramp') ||
          id.includes('path') ||
          id.includes('track')
        ) {
          map.setLayoutProperty(layer.id, 'visibility', 'none');
          continue;
        }
        if (type === 'line') {
          const isMajor = id.includes('motorway') || id.includes('trunk') || id.includes('primary');
          map.setPaintProperty(layer.id, 'line-color', isMajor ? '#ffffff' : '#e2e7ee');
          map.setPaintProperty(layer.id, 'line-opacity', isMajor ? 0.98 : 0.78);
        }
      }
    } catch {
      // ignore unsupported properties
    }
  }
}

function fmtShortMd(iso: string): string {
  const ymd = sgDateKey(iso);
  const parts = ymd.split('-');
  return parts.length === 3 ? `${Number(parts[1])}.${Number(parts[2])}` : ymd;
}

function fmtShortTime(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Singapore',
  }).format(new Date(iso));
}

function truncText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (ctx.measureText(text).width <= maxW) return text;
  let out = text;
  while (out.length > 2 && ctx.measureText(`${out}…`).width > maxW) {
    out = out.slice(0, -1);
  }
  return `${out.trimEnd()}…`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

interface MappedItem {
  event: XhsEventItem;
  index: number;
  lat: number;
  lng: number;
  precision: 'exact' | 'area';
  locationLabel: string;
  shortTitle: string;
  hiring: boolean;
  friend: boolean;
}

interface MappedHub {
  lat: number;
  lng: number;
  x: number;
  y: number;
  items: MappedItem[];
  hasHiring: boolean;
  hasFriend: boolean;
  isAreaOnly: boolean;
}

/**
 * V3 Vertical 3:4 MapLibre Positron snapshot engine:
 * - Portrait 808x1012 (split UI) or 976x1012 with rightReservePx (floating glass Dock)
 * - Huge mobile-first bubble typography (26px single / 22.5px multi titles, 20px time & MRT)
 * - Dedicated floating bottom-left "Online" box & clear bottom-right legend strictly inside safe bounds
 */
export async function renderClientMapSnapshot(
  events: XhsEventItem[],
  lang: Lang,
  opts?: MapSnapshotOptions,
): Promise<string> {
  const maplibregl = (await import('maplibre-gl')).default;
  const W = opts?.width ?? DEFAULT_W;
  const H = opts?.height ?? DEFAULT_H;
  const rightReservePx = opts?.rightReservePx ?? 0;
  const usableRight = W - rightReservePx;
  const focusMode = opts?.focusMode ?? 'corridor';
  const accentStyle = opts?.accentStyle ?? 'editorial';

  const mapped: MappedItem[] = [];
  const onlineItems: { event: XhsEventItem; index: number; shortTitle: string; hiring: boolean }[] = [];

  events.forEach((e, idx) => {
    const num = idx + 1;
    const editorial = buildRichEventEditorial(e);
    if (e.isOnline) {
      onlineItems.push({
        event: e,
        index: num,
        shortTitle: editorial.mapShortTitle,
        hiring: (e.hiringCompanyNames?.length ?? 0) > 0,
      });
      return;
    }
    const geo = resolveEventGeo(e as SgEvent);
    if (!geo) return;
    const locationLabel =
      geo.precision === 'area' && geo.areaLabel
        ? `${geo.areaLabel} 区域 · 待公布`
        : geo.mrtName && geo.mrtWalkMins != null
          ? `${geo.mrtName} 站 · 步行 ${geo.mrtWalkMins} 分`
          : e.venue || geo.areaLabel || '';

    mapped.push({
      event: e,
      index: num,
      lat: geo.lat,
      lng: geo.lng,
      precision: geo.precision,
      locationLabel,
      shortTitle: editorial.mapShortTitle,
      hiring: (e.hiringCompanyNames?.length ?? 0) > 0,
      friend: Boolean(e.isFriendEvent),
    });
  });

  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-9999px';
  container.style.top = '0';
  container.style.width = `${W}px`;
  container.style.height = `${H}px`;
  container.style.pointerEvents = 'none';
  container.style.opacity = '0';
  document.body.appendChild(container);

  let map: import('maplibre-gl').Map | null = null;

  try {
    map = new maplibregl.Map({
      container,
      style: STYLE_URL,
      center: [103.825, 1.305],
      zoom: 11.7,
      pitch: 0,
      bearing: 0,
      interactive: false,
      attributionControl: false,
      fadeDuration: 0,
      preserveDrawingBuffer: true,
      pixelRatio: DPR,
    });

    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => resolve(), 8500);
      map!.on('error', (err) => {
        if (!map!.isStyleLoaded()) {
          clearTimeout(timeout);
          reject(err?.error ?? new Error('MapLibre failed to load style'));
        }
      });
      map!.on('load', () => {
        applyWebsiteMonochromeStyle(map!, accentStyle);

        let minLng = 103.655;
        let maxLng = 103.985;
        let minLat = 1.248;
        let maxLat = 1.425;

        if (focusMode !== 'island' && mapped.length > 0) {
          let rawMinLng = Infinity;
          let rawMaxLng = -Infinity;
          let rawMinLat = Infinity;
          let rawMaxLat = -Infinity;
          for (const p of mapped) {
            rawMinLng = Math.min(rawMinLng, p.lng);
            rawMaxLng = Math.max(rawMaxLng, p.lng);
            rawMinLat = Math.min(rawMinLat, p.lat);
            rawMaxLat = Math.max(rawMaxLat, p.lat);
          }

          const cLng = (rawMinLng + rawMaxLng) / 2;
          const cLat = (rawMinLat + rawMaxLat) / 2;
          const spanLng = Math.max(rawMaxLng - rawMinLng, 0.076);
          const spanLat = Math.max(rawMaxLat - rawMinLat, 0.075);

          minLng = Math.max(103.63, cLng - spanLng * 0.5 - spanLng * 0.24);
          maxLng = Math.min(104.01, cLng + spanLng * 0.5 + spanLng * 0.24);
          minLat = Math.max(1.242, cLat - spanLat * 0.5 - spanLat * 0.26);
          maxLat = Math.min(1.445, cLat + spanLat * 0.5 + spanLat * 0.26);
        } else if (mapped.length > 0) {
          for (const p of mapped) {
            minLng = Math.min(minLng, p.lng - 0.015);
            maxLng = Math.max(maxLng, p.lng + 0.015);
            minLat = Math.min(minLat, p.lat - 0.012);
            maxLat = Math.max(maxLat, p.lat + 0.012);
          }
        }

        map!.fitBounds(
          [
            [minLng, minLat],
            [maxLng, maxLat],
          ],
          {
            padding: { top: 118, bottom: 158, left: 68, right: 68 + rightReservePx },
            maxZoom: focusMode !== 'island' ? 12.9 : 11.75,
            duration: 0,
          },
        );

        map!.once('idle', () => {
          setTimeout(() => {
            clearTimeout(timeout);
            resolve();
          }, 240);
        });
      });
    });

    const out = document.createElement('canvas');
    out.width = W * DPR;
    out.height = H * DPR;
    const ctx = out.getContext('2d')!;
    ctx.scale(DPR, DPR);

    ctx.fillStyle = accentStyle === 'editorial' ? '#d4e2f2' : '#d8e3ee';
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(map.getCanvas(), 0, 0, W, H);

    const fontStack = '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';

    // Cluster nearby events (wider radius when > 6 offline events to keep giant bubbles spacious)
    const clusterRadius = mapped.length > 6 ? 44 : 32;
    const hubs: MappedHub[] = [];
    for (const item of mapped) {
      const pt = map.project([item.lng, item.lat]);
      const existing = hubs.find((h) => Math.hypot(h.x - pt.x, h.y - pt.y) < clusterRadius);
      if (existing) {
        existing.items.push(item);
        if (item.hiring) existing.hasHiring = true;
        if (item.friend) existing.hasFriend = true;
        if (item.precision === 'exact') existing.isAreaOnly = false;
      } else {
        hubs.push({
          lat: item.lat,
          lng: item.lng,
          x: pt.x,
          y: pt.y,
          items: [item],
          hasHiring: item.hiring,
          hasFriend: item.friend,
          isAreaOnly: item.precision === 'area',
        });
      }
    }

    // Bottom-right Legend (shifted left of floating Dock if rightReservePx > 0)
    const legendW = 304;
    const legendH = 96;
    const legendRight = usableRight - 16;
    const legendBox = { x1: legendRight - legendW, y1: H - legendH - 16, x2: legendRight, y2: H - 16 };

    // Bottom-left Online Box (extra bold readable fonts!)
    const shownOnline = onlineItems.slice(0, 3);
    const extraOnline = Math.max(0, onlineItems.length - shownOnline.length);
    const onlineRowH = 40;
    const onlineW = 352;
    const onlineH = onlineItems.length > 0 ? 48 + shownOnline.length * onlineRowH + (extraOnline > 0 ? 28 : 12) : 0;
    const onlineBox =
      onlineItems.length > 0
        ? { x1: 16, y1: H - onlineH - 16, x2: 16 + onlineW, y2: H - 16 }
        : null;

    // Build giant mobile-legible hub callout cards
    interface HubCardDesc {
      hub: MappedHub;
      w: number;
      h: number;
      shown: MappedItem[];
      extraCount: number;
      subText: string;
    }

    const cardDescs: HubCardDesc[] = hubs.map((h) => {
      const shown = h.items.slice(0, 2);
      const extraCount = Math.max(0, h.items.length - 2);
      const cardW = shown.length === 1 ? 344 : 368;
      const rowsH = shown.length === 1 ? 84 : shown.length * 70 + (extraCount > 0 ? 26 : 0);
      const cardH = Math.min(280, rowsH + 46);
      const firstLoc = h.items[0].locationLabel;
      const subText = h.items.length > 1 ? `${firstLoc} · 同地 ${h.items.length} 场` : firstLoc;
      return { hub: h, w: cardW, h: cardH, shown, extraCount, subText };
    });

    const cardOccupied: { x1: number; y1: number; x2: number; y2: number }[] = [
      { ...legendBox },
      ...(onlineBox ? [{ ...onlineBox }] : []),
      ...(rightReservePx > 0 ? [{ x1: usableRight, y1: 0, x2: W, y2: H }] : []),
      ...hubs.map((h) => ({ x1: h.x - 18, y1: h.y - 18, x2: h.x + 18, y2: h.y + 18 })),
    ];

    const placed: (HubCardDesc & { x: number; y: number })[] = [];
    const safePad = 16;
    const maxCardRight = usableRight - safePad;
    const rings = [86, 138, 198, 260, 326, 396];
    const angles = [
      -Math.PI / 2,
      Math.PI / 2,
      (-3 * Math.PI) / 4,
      -Math.PI / 4,
      (3 * Math.PI) / 4,
      Math.PI / 4,
      Math.PI,
      0,
      (-5 * Math.PI) / 6,
      -Math.PI / 6,
      (5 * Math.PI) / 6,
      Math.PI / 6,
    ];

    const sortedDescs = [...cardDescs].sort((a, b) => b.hub.items.length - a.hub.items.length);
    for (const c of sortedDescs) {
      let bestX = Math.max(safePad, Math.min(maxCardRight - c.w, Math.round(c.hub.x - c.w / 2)));
      let bestY = Math.max(safePad + 36, Math.min(H - c.h - safePad, Math.round(c.hub.y - c.h - 32)));
      let bestScore = Infinity;

      for (const dist of rings) {
        for (const ang of angles) {
          const cx = c.hub.x + Math.cos(ang) * dist - c.w / 2;
          const cy = c.hub.y + Math.sin(ang) * dist - c.h / 2;
          const tx = Math.max(safePad, Math.min(maxCardRight - c.w, Math.round(cx)));
          const ty = Math.max(safePad + 36, Math.min(H - c.h - safePad, Math.round(cy)));

          let penalty = Math.hypot(tx + c.w / 2 - c.hub.x, ty + c.h / 2 - c.hub.y);
          for (const b of cardOccupied) {
            const ox = Math.max(0, Math.min(tx + c.w + 12, b.x2) - Math.max(tx - 12, b.x1));
            const oy = Math.max(0, Math.min(ty + c.h + 12, b.y2) - Math.max(ty - 12, b.y1));
            if (ox > 0 && oy > 0) penalty += 20000 + ox * oy * 24;
          }
          if (penalty < bestScore) {
            bestScore = penalty;
            bestX = tx;
            bestY = ty;
          }
        }
        if (bestScore < 5000) break;
      }

      cardOccupied.push({ x1: bestX, y1: bestY, x2: bestX + c.w, y2: bestY + c.h });
      placed.push({ ...c, x: bestX, y: bestY });
    }

    const labelOccupied: { x1: number; y1: number; x2: number; y2: number }[] = [
      { ...legendBox },
      ...(onlineBox ? [{ ...onlineBox }] : []),
      ...(rightReservePx > 0 ? [{ x1: usableRight, y1: 0, x2: W, y2: H }] : []),
      ...placed.map((c) => ({ x1: c.x - 8, y1: c.y - 8, x2: c.x + c.w + 8, y2: c.y + c.h + 8 })),
    ];

    // Layer 2: MRT stations (larger 16px labels)
    const sortedMrts = [...MAP_MRT_STATIONS].sort((a, b) => a.priority - b.priority);
    ctx.font = `600 16px ${fontStack}`;
    for (const st of sortedMrts) {
      const pt = map.project([st.lng, st.lat]);
      if (pt.x < 18 || pt.x > usableRight - 24 || pt.y < 32 || pt.y > H - 24) continue;

      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = st.lineColor;
      ctx.fill();

      const tw = ctx.measureText(st.name).width;
      const box = { x1: pt.x + 8, y1: pt.y - 11, x2: pt.x + 16 + tw, y2: pt.y + 11 };
      if (
        !labelOccupied.some((b) => !(box.x2 < b.x1 || box.x1 > b.x2 || box.y2 < b.y1 || box.y1 > b.y2)) &&
        box.x2 < usableRight - 14
      ) {
        labelOccupied.push(box);
        ctx.lineWidth = 3.8;
        ctx.strokeStyle = 'rgba(255,255,255,0.94)';
        ctx.strokeText(st.name, pt.x + 10, pt.y + 5.5);
        ctx.fillStyle = '#475569';
        ctx.fillText(st.name, pt.x + 10, pt.y + 5.5);
      }
    }

    // Layer 3: Key District Landmarks (18px bold)
    ctx.font = `800 18px ${fontStack}`;
    for (const lm of DISTRICT_LABELS) {
      const pt = map.project([lm.lng, lm.lat]);
      if (pt.x < 34 || pt.x > usableRight - 34 || pt.y < 30 || pt.y > H - 30) continue;
      const lw = ctx.measureText(lm.label).width;
      const box = { x1: pt.x - lw / 2 - 4, y1: pt.y - 26, x2: pt.x + lw / 2 + 4, y2: pt.y - 6 };
      if (labelOccupied.some((b) => !(box.x2 < b.x1 || box.x1 > b.x2 || box.y2 < b.y1 || box.y1 > b.y2))) continue;
      labelOccupied.push(box);
      ctx.textAlign = 'center';
      ctx.lineWidth = 4.2;
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.strokeText(lm.label, pt.x, pt.y - 12);
      ctx.fillStyle = '#0f172a';
      ctx.fillText(lm.label, pt.x, pt.y - 12);
    }
    ctx.textAlign = 'left';

    // Leader lines
    for (const c of placed) {
      const nearX = Math.max(c.x, Math.min(c.hub.x, c.x + c.w));
      const nearY = Math.max(c.y, Math.min(c.hub.y, c.y + c.h));
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(c.hub.x, c.hub.y);
      ctx.lineTo(nearX, nearY);
      ctx.strokeStyle = c.hub.hasHiring ? '#1257fd' : '#141414';
      ctx.lineWidth = c.hub.hasHiring ? 2.8 : 2.4;
      if (c.hub.isAreaOnly) ctx.setLineDash([6, 4]);
      ctx.stroke();
      ctx.restore();
    }

    // Hub anchor pins
    for (const h of hubs) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(h.x, h.y, 15, 0, Math.PI * 2);
      ctx.fillStyle = h.hasHiring ? 'rgba(18, 87, 253, 0.24)' : 'rgba(20, 20, 20, 0.16)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(h.x, h.y, 9, 0, Math.PI * 2);
      ctx.fillStyle = h.hasHiring ? '#1257fd' : '#141414';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.restore();
    }

    // Layer 4: GIANT Mobile-First Aggregated Callout Cards
    for (const c of placed) {
      ctx.save();
      ctx.shadowColor = 'rgba(15, 23, 42, 0.16)';
      ctx.shadowBlur = 16;
      ctx.shadowOffsetY = 5;
      drawRoundedRect(ctx, c.x, c.y, c.w, c.h, 14);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.98)';
      ctx.fill();
      ctx.restore();

      ctx.save();
      drawRoundedRect(ctx, c.x, c.y, c.w, c.h, 14);
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = c.hub.hasHiring ? '#1257fd' : c.hub.isAreaOnly ? '#475569' : '#141414';
      if (c.hub.isAreaOnly) ctx.setLineDash([6, 4]);
      ctx.stroke();
      ctx.restore();

      let cursorY = c.y + 14;
      c.shown.forEach((it, rIdx) => {
        const bx = c.x + 14;
        const badgeText = String(it.index).padStart(2, '0');
        drawRoundedRect(ctx, bx, cursorY, 40, 29, 14.5);
        ctx.fillStyle = it.hiring ? '#1257fd' : '#141414';
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = `900 19px ${fontStack}`;
        ctx.textAlign = 'center';
        ctx.fillText(badgeText, bx + 20, cursorY + 21);
        ctx.textAlign = 'left';

        ctx.font = `800 19.5px ${fontStack}`;
        ctx.fillStyle = it.hiring ? '#1257fd' : '#334155';
        ctx.fillText(`${fmtShortMd(it.event.startAt)} ${fmtShortTime(it.event.startAt)}`, bx + 49, cursorY + 21);

        if (it.hiring) {
          drawRoundedRect(ctx, c.x + c.w - 64, cursorY + 1, 50, 26, 13);
          ctx.fillStyle = '#eef3ff';
          ctx.fill();
          ctx.fillStyle = '#1257fd';
          ctx.font = `900 17px ${fontStack}`;
          ctx.textAlign = 'center';
          ctx.fillText('在招', c.x + c.w - 39, cursorY + 20);
          ctx.textAlign = 'left';
        }

        // Giant activity title (26px single / 22.5px multi!)
        ctx.font = `900 ${c.shown.length === 1 ? 26 : 22.5}px ${fontStack}`;
        ctx.fillStyle = '#0a0a0a';
        ctx.fillText(truncText(ctx, it.shortTitle, c.w - 28), bx, cursorY + (c.shown.length === 1 ? 65 : 59));

        cursorY += c.shown.length === 1 ? 80 : 70;
        if (rIdx < c.shown.length - 1) {
          ctx.beginPath();
          ctx.moveTo(c.x + 14, cursorY - 6);
          ctx.lineTo(c.x + c.w - 14, cursorY - 6);
          ctx.strokeStyle = '#e2e8f0';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      });

      if (c.extraCount > 0) {
        ctx.font = `800 18px ${fontStack}`;
        ctx.fillStyle = '#1257fd';
        ctx.fillText(`+ 另有 ${c.extraCount} 场同地活动`, c.x + 14, cursorY + 14);
      }

      ctx.font = `700 19.5px ${fontStack}`;
      ctx.fillStyle = '#334155';
      ctx.fillText(truncText(ctx, `📍 ${c.subText}`, c.w - 28), c.x + 14, c.y + c.h - 15);
    }

    // Layer 5: Floating Bottom-Left "Online" Box (20px bold!)
    if (onlineBox && onlineItems.length > 0) {
      const ox = onlineBox.x1;
      const oy = onlineBox.y1;
      ctx.save();
      ctx.shadowColor = 'rgba(15, 23, 42, 0.16)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 4;
      drawRoundedRect(ctx, ox, oy, onlineW, onlineH, 14);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.98)';
      ctx.fill();
      ctx.restore();

      drawRoundedRect(ctx, ox, oy, onlineW, onlineH, 14);
      ctx.strokeStyle = '#141414';
      ctx.lineWidth = 2.4;
      ctx.stroke();

      ctx.save();
      drawRoundedRect(ctx, ox, oy, onlineW, 42, 12);
      ctx.fillStyle = '#141414';
      ctx.fill();
      ctx.fillRect(ox, oy + 24, onlineW, 18);
      ctx.restore();

      ctx.font = `900 20px ${fontStack}`;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(`💻 线上直播 · ${onlineItems.length} 场免通勤`, ox + 14, oy + 28.5);

      let ry = oy + 68;
      for (const item of shownOnline) {
        drawRoundedRect(ctx, ox + 14, ry - 20, 38, 28, 14);
        ctx.fillStyle = item.hiring ? '#1257fd' : '#141414';
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = `900 17.5px ${fontStack}`;
        ctx.textAlign = 'center';
        ctx.fillText(String(item.index).padStart(2, '0'), ox + 33, ry - 0.5);
        ctx.textAlign = 'left';

        ctx.font = `800 20.5px ${fontStack}`;
        ctx.fillStyle = '#0a0a0a';
        ctx.fillText(truncText(ctx, item.shortTitle, onlineW - 72), ox + 60, ry + 0.5);
        ry += onlineRowH;
      }
      if (extraOnline > 0) {
        ctx.font = `700 18px ${fontStack}`;
        ctx.fillStyle = '#475569';
        ctx.fillText(`+ 另有 ${extraOnline} 场线上活动`, ox + 14, ry - 4);
      }
    }

    // Layer 6: Bottom-right crisp legend (18px bold!)
    const lx = legendBox.x1;
    const ly = legendBox.y1;
    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.14)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 3;
    drawRoundedRect(ctx, lx, ly, legendW, legendH, 12);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.97)';
    ctx.fill();
    ctx.restore();
    drawRoundedRect(ctx, lx, ly, legendW, legendH, 12);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(lx + 22, ly + 30, 7.5, 0, Math.PI * 2);
    ctx.fillStyle = '#1257fd';
    ctx.fill();
    ctx.font = `800 18px ${fontStack}`;
    ctx.fillStyle = '#0f172a';
    ctx.fillText('在招公司', lx + 38, ly + 36);

    ctx.beginPath();
    ctx.arc(lx + 158, ly + 30, 7.5, 0, Math.PI * 2);
    ctx.fillStyle = '#141414';
    ctx.fill();
    ctx.fillText('社区活动', lx + 174, ly + 36);

    drawRoundedRect(ctx, lx + 14, ly + 56, 24, 16, 4);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#141414';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.font = `700 17px ${fontStack}`;
    ctx.fillStyle = '#334155';
    ctx.fillText('确定地址', lx + 46, ly + 70);

    ctx.save();
    drawRoundedRect(ctx, lx + 142, ly + 56, 24, 16, 4);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 2]);
    ctx.stroke();
    ctx.restore();
    ctx.fillText('区域待公布', lx + 174, ly + 70);

    // Subtle attribution top-left so right Dock edge stays spotless
    ctx.font = `600 13px ${fontStack}`;
    ctx.fillStyle = 'rgba(71, 85, 105, 0.85)';
    ctx.textAlign = 'left';
    ctx.fillText(
      focusMode !== 'island' ? '核心活动区放大 · © OpenFreeMap' : '新加坡全岛 · © OpenFreeMap',
      16,
      24,
    );

    return out.toDataURL('image/png');
  } finally {
    if (map) {
      try {
        map.remove();
      } catch {
        // ignore
      }
    }
    container.remove();
  }
}
