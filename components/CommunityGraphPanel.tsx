'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import type { Lang } from '@/lib/types';
import { getDict } from '@/lib/i18n';

export type CommunityCategory = 'builders' | 'hubs' | 'calendars';

export type CommunityUpcomingPreview = {
  id: string;
  title: string;
  dateLabel: string;
  url: string;
  isFree: boolean | null;
};

export type CommunityGraphNode = {
  id: string;
  name: string;
  shortName: string;
  monogram: string;
  category: CommunityCategory;
  url: string;
  avatarUrl?: string;
  avatarFit?: 'cover' | 'contain';
  aiFilter: boolean;
  desc: string;
  upcomingCount: number;
  upcomingEvents: CommunityUpcomingPreview[];
};

export type CommunityBridge = {
  fromId: string;
  toId: string;
  sharedCount: number;
};

type OrbitSlot = { x: number; y: number; orbit: 'inner' | 'outer' };
type FilterKey = 'all' | CommunityCategory;

const VIEW_W = 920;
const VIEW_H = 575;
const HUB = { x: 460, y: 288 };
const JOIN_ID = '__join__';
const HUB_ID = '__hub__';

const NODE_POSITIONS: Record<string, OrbitSlot> = {
  'ai-tinkerers-sg': { x: 262, y: 205, orbit: 'inner' },
  'lorong-ai': { x: 656, y: 192, orbit: 'inner' },
  'claude-sg': { x: 660, y: 368, orbit: 'inner' },
  'ai-at-singapore': { x: 268, y: 382, orbit: 'inner' },
  'gdg-singapore': { x: 118, y: 295, orbit: 'outer' },
  'gdg-cloud-singapore': { x: 352, y: 92, orbit: 'outer' },
  'notion-singapore': { x: 568, y: 78, orbit: 'outer' },
  sginnovate: { x: 806, y: 258, orbit: 'outer' },
  'luma-singapore': { x: 442, y: 488, orbit: 'outer' },
  'eventbrite-sg-ai': { x: 168, y: 142, orbit: 'outer' },
  'meetup-sg-ai': { x: 756, y: 130, orbit: 'outer' },
  'peatix-sg-ai': { x: 196, y: 454, orbit: 'outer' },
};

const JOIN_SLOT: OrbitSlot = { x: 768, y: 476, orbit: 'outer' };

const ORBITS = [
  { rx: 112, ry: 64, opacity: 0.24, primary: true },
  { rx: 236, ry: 134, opacity: 0.18, primary: true },
  { rx: 356, ry: 200, opacity: 0.15, primary: false },
  { rx: 436, ry: 246, opacity: 0.12, primary: false },
];

const MICRO_DOTS = [
  { cx: 362, cy: 258, r: 2.2, primary: true },
  { cx: 562, cy: 250, r: 1.9, primary: false },
  { cx: 488, cy: 222, r: 2.4, primary: true },
  { cx: 416, cy: 350, r: 1.8, primary: false },
  { cx: 204, cy: 288, r: 2.1, primary: true },
  { cx: 320, cy: 162, r: 1.7, primary: false },
  { cx: 598, cy: 148, r: 2.1, primary: true },
  { cx: 716, cy: 298, r: 1.8, primary: false },
  { cx: 616, cy: 424, r: 2.2, primary: true },
  { cx: 324, cy: 434, r: 1.7, primary: false },
  { cx: 170, cy: 184, r: 2.0, primary: false },
  { cx: 256, cy: 118, r: 1.6, primary: true },
  { cx: 468, cy: 64, r: 2.0, primary: false },
  { cx: 696, cy: 118, r: 1.8, primary: true },
  { cx: 822, cy: 172, r: 1.7, primary: false },
  { cx: 816, cy: 382, r: 2.1, primary: true },
  { cx: 158, cy: 430, r: 1.9, primary: false },
  { cx: 558, cy: 500, r: 1.8, primary: true },
];

const FILTER_ORDER: FilterKey[] = ['all', 'builders', 'hubs', 'calendars'];

function rayCurve(ax: number, ay: number, bx: number, by: number, bend = 0.14) {
  const dx = bx - ax;
  const dy = by - ay;
  const mx = (ax + bx) / 2;
  const my = (ay + by) / 2;
  const len = Math.hypot(dx, dy) || 1;
  const cx = mx + (-dy / len) * (len * bend);
  const cy = my + (dx / len) * (len * bend);
  // Midpoint on quadratic Bezier at t = 0.5
  const px = 0.25 * ax + 0.5 * cx + 0.25 * bx;
  const py = 0.25 * ay + 0.5 * cy + 0.25 * by;
  return { d: `M ${ax.toFixed(1)} ${ay.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${bx.toFixed(1)} ${by.toFixed(1)}`, px, py };
}

function resolveSlot(id: string, fallbackIdx: number, fallbackTotal: number): OrbitSlot {
  if (NODE_POSITIONS[id]) return NODE_POSITIONS[id];
  const angle = (fallbackIdx / Math.max(fallbackTotal, 1)) * Math.PI * 2 - Math.PI / 3;
  return {
    x: Math.round(HUB.x + Math.cos(angle) * 355),
    y: Math.round(HUB.y + Math.sin(angle) * 198),
    orbit: 'outer',
  };
}

export default function CommunityGraphPanel({
  lang,
  nodes,
  bridges,
}: {
  lang: Lang;
  nodes: CommunityGraphNode[];
  bridges: CommunityBridge[];
}) {
  const dict = getDict(lang);
  const g = dict.community.graph;
  const p = dict.community.partners;

  const [filter, setFilter] = useState<FilterKey>('all');
  const [selectedId, setSelectedId] = useState<string>(HUB_ID);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [failedAvatars, setFailedAvatars] = useState<Record<string, boolean>>({});

  const markAvatarFailed = (id: string) => {
    setFailedAvatars((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
  };

  const positionedNodes = useMemo(() => {
    const unknown = nodes.filter((n) => !NODE_POSITIONS[n.id]);
    return nodes.map((node) => {
      const idx = unknown.findIndex((u) => u.id === node.id);
      return {
        node,
        slot: resolveSlot(node.id, idx < 0 ? 0 : idx, unknown.length || 1),
      };
    });
  }, [nodes]);

  const slotById = useMemo(() => {
    const map = new Map<string, OrbitSlot>();
    positionedNodes.forEach(({ node, slot }) => map.set(node.id, slot));
    return map;
  }, [positionedNodes]);

  const nodeById = useMemo(() => {
    const map = new Map<string, CommunityGraphNode>();
    nodes.forEach((n) => map.set(n.id, n));
    return map;
  }, [nodes]);

  const activeNode = selectedId !== HUB_ID && selectedId !== JOIN_ID ? nodeById.get(selectedId) ?? null : null;
  const focusId = hoveredId ?? (selectedId !== HUB_ID ? selectedId : null);

  const relatedBridges = useMemo(() => {
    if (!activeNode) return [];
    return bridges
      .filter((b) => b.fromId === activeNode.id || b.toId === activeNode.id)
      .map((b) => ({
        otherId: b.fromId === activeNode.id ? b.toId : b.fromId,
        sharedCount: b.sharedCount,
      }))
      .filter((r) => nodeById.has(r.otherId))
      .sort((a, b) => b.sharedCount - a.sharedCount);
  }, [activeNode, bridges, nodeById]);

  const isVisible = (node: CommunityGraphNode) => filter === 'all' || node.category === filter;

  return (
    <div className="card overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] bg-white px-4 py-3.5 sm:px-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[15px] font-semibold tracking-tight sm:text-base">{g.title}</h2>
            <span className="badge badge-primary">{g.nodeCount(nodes.length)}</span>
          </div>
          <p className="mt-0.5 text-xs text-muted">{g.subtitle}</p>
        </div>

        <div className="tabs h-8 flex-wrap" role="group" aria-label={g.title}>
          {FILTER_ORDER.map((key) => {
            const pressed = filter === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={pressed}
                onClick={() => setFilter(key)}
                className="tab px-2.5 text-xs"
              >
                {g.filters[key]}
              </button>
            );
          })}
        </div>
      </div>

      {/* Orbital Constellation Stage */}
      <div className="overflow-x-auto no-scrollbar">
        <div className="orbit-stage relative aspect-[920/575] min-w-[680px] w-full select-none">
          <svg
            viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
            className="pointer-events-none absolute inset-0 h-full w-full"
            aria-hidden
          >
            {/* Tilted Concentric Elliptical Orbits */}
            <g transform={`rotate(-12 ${HUB.x} ${HUB.y})`}>
              {ORBITS.map((o) => (
                <ellipse
                  key={`${o.rx}-${o.ry}`}
                  cx={HUB.x}
                  cy={HUB.y}
                  rx={o.rx}
                  ry={o.ry}
                  fill="none"
                  stroke={o.primary ? '#1257FD' : '#94a3b8'}
                  strokeOpacity={o.opacity}
                  strokeWidth={o.primary ? 1.15 : 1}
                />
              ))}
            </g>

            {/* Ambient Constellation Micro-Dots */}
            {MICRO_DOTS.map((dot, idx) => (
              <circle
                key={idx}
                cx={dot.cx}
                cy={dot.cy}
                r={dot.r}
                fill={dot.primary ? '#1257FD' : '#94a3b8'}
                fillOpacity={dot.primary ? 0.36 : 0.4}
              />
            ))}

            {/* Shared-Event Bridge Arcs */}
            {bridges.map((bridge) => {
              const a = slotById.get(bridge.fromId);
              const b = slotById.get(bridge.toId);
              if (!a || !b) return null;
              const nodeA = nodeById.get(bridge.fromId);
              const nodeB = nodeById.get(bridge.toId);
              if (!nodeA || !nodeB) return null;
              const pairVisible = isVisible(nodeA) && isVisible(nodeB);
              const highlighted = focusId === bridge.fromId || focusId === bridge.toId;
              const { d } = rayCurve(a.x, a.y, b.x, b.y, 0.16);
              return (
                <path
                  key={`${bridge.fromId}-${bridge.toId}`}
                  d={d}
                  fill="none"
                  stroke={highlighted ? '#1257FD' : '#64748b'}
                  strokeOpacity={!pairVisible ? 0.05 : highlighted ? 0.65 : 0.16}
                  strokeWidth={highlighted ? 1.6 : 1}
                  strokeDasharray="2 5"
                />
              );
            })}

            {/* Dashed Curved Rays from Hub to Community Nodes */}
            {positionedNodes.map(({ node, slot }, idx) => {
              const visible = isVisible(node);
              const highlighted = focusId === node.id;
              const bend = idx % 2 === 0 ? 0.12 : -0.12;
              const { d, px, py } = rayCurve(HUB.x, HUB.y, slot.x, slot.y, bend);
              const strokeOpacity = !visible ? 0.08 : highlighted ? 0.92 : focusId ? 0.16 : 0.36;
              return (
                <g key={node.id}>
                  <path
                    d={d}
                    fill="none"
                    stroke={highlighted ? '#1257FD' : '#64748b'}
                    strokeOpacity={strokeOpacity}
                    strokeWidth={highlighted ? 2 : 1.15}
                    strokeDasharray={highlighted ? 'none' : '4 5'}
                  />
                  {visible && (
                    <circle
                      cx={px}
                      cy={py}
                      r={highlighted ? 3.5 : 2.1}
                      fill={highlighted ? '#1257FD' : '#94a3b8'}
                      fillOpacity={highlighted ? 1 : focusId ? 0.2 : 0.55}
                      className={highlighted ? 'orbit-dot-pulse' : undefined}
                    />
                  )}
                </g>
              );
            })}

            {/* Ray to Open Partner Slot */}
            {(() => {
              const highlighted = focusId === JOIN_ID;
              const { d, px, py } = rayCurve(HUB.x, HUB.y, JOIN_SLOT.x, JOIN_SLOT.y, 0.14);
              return (
                <g>
                  <path
                    d={d}
                    fill="none"
                    stroke="#1257FD"
                    strokeOpacity={highlighted ? 0.85 : focusId ? 0.16 : 0.32}
                    strokeWidth={highlighted ? 1.8 : 1.1}
                    strokeDasharray="3 5"
                  />
                  <circle
                    cx={px}
                    cy={py}
                    r={highlighted ? 3.2 : 1.9}
                    fill="#1257FD"
                    fillOpacity={highlighted ? 0.95 : 0.4}
                  />
                </g>
              );
            })()}
          </svg>

          {/* Center Hub Node */}
          <button
            type="button"
            onClick={() => setSelectedId(HUB_ID)}
            onMouseEnter={() => setHoveredId(HUB_ID)}
            onMouseLeave={() => setHoveredId(null)}
            onFocus={() => setHoveredId(HUB_ID)}
            onBlur={() => setHoveredId(null)}
            style={{ left: `${(HUB.x / VIEW_W) * 100}%`, top: `${(HUB.y / VIEW_H) * 100}%` }}
            className={`orbit-node ${selectedId === HUB_ID ? 'orbit-node--active' : ''}`}
            aria-pressed={selectedId === HUB_ID}
          >
            <span className="orbit-hub">
              <img
                src="/stay-sg-logo.png"
                alt="Stay SG · SG AI Oasis"
                className="h-12 w-12 object-contain"
              />
            </span>
            <span className="orbit-pill orbit-pill--hub">{g.hubName}</span>
          </button>

          {/* 9 Community Nodes */}
          {positionedNodes.map(({ node, slot }) => {
            const visible = isVisible(node);
            const active = selectedId === node.id;
            return (
              <button
                key={node.id}
                type="button"
                onClick={() => setSelectedId(node.id)}
                onMouseEnter={() => setHoveredId(node.id)}
                onMouseLeave={() => setHoveredId(null)}
                onFocus={() => setHoveredId(node.id)}
                onBlur={() => setHoveredId(null)}
                style={{ left: `${(slot.x / VIEW_W) * 100}%`, top: `${(slot.y / VIEW_H) * 100}%` }}
                className={`orbit-node ${active ? 'orbit-node--active' : ''} ${!visible ? 'orbit-node--dimmed' : ''}`}
                aria-pressed={active}
                title={node.name}
              >
                <span
                  className={`orbit-avatar ${
                    slot.orbit === 'inner' ? 'orbit-avatar--inner' : 'orbit-avatar--outer'
                  } orbit-avatar--${node.category}`}
                >
                  <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-white">
                    {node.avatarUrl && !failedAvatars[node.id] ? (
                      <img
                        src={node.avatarUrl}
                        alt={node.name}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        onError={() => markAvatarFailed(node.id)}
                        className={
                          node.avatarFit === 'contain'
                            ? 'h-full w-full bg-white object-contain p-1.5'
                            : 'h-full w-full object-cover'
                        }
                      />
                    ) : (
                      <span>{node.monogram}</span>
                    )}
                  </span>
                  {node.upcomingCount > 0 && (
                    <span className="orbit-count-badge" aria-label={g.upcomingBadge(node.upcomingCount)}>
                      {node.upcomingCount}
                    </span>
                  )}
                </span>
                <span className="orbit-pill">{node.shortName}</span>
              </button>
            );
          })}

          {/* Open Partner Slot Node */}
          <button
            type="button"
            onClick={() => setSelectedId(JOIN_ID)}
            onMouseEnter={() => setHoveredId(JOIN_ID)}
            onMouseLeave={() => setHoveredId(null)}
            onFocus={() => setHoveredId(JOIN_ID)}
            onBlur={() => setHoveredId(null)}
            style={{ left: `${(JOIN_SLOT.x / VIEW_W) * 100}%`, top: `${(JOIN_SLOT.y / VIEW_H) * 100}%` }}
            className={`orbit-node ${selectedId === JOIN_ID ? 'orbit-node--active' : ''}`}
            aria-pressed={selectedId === JOIN_ID}
          >
            <span className="orbit-avatar orbit-avatar--join" aria-hidden>
              +
            </span>
            <span className="orbit-pill orbit-pill--join">{g.joinLabel}</span>
          </button>
        </div>
      </div>

      {/* Mobile Swipe Hint */}
      <p className="border-t border-[var(--border)] bg-[#fafafa] px-4 py-1.5 text-[11px] text-muted sm:hidden">
        {g.mobileHint}
      </p>

      {/* Quick Jump Strip (Keyboard & Touch Friendly) */}
      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto border-t border-[var(--border)] bg-white px-4 py-2.5 sm:flex-wrap sm:overflow-visible sm:px-5">
        <button
          type="button"
          onClick={() => setSelectedId(HUB_ID)}
          className={`kw-chip shrink-0 ${selectedId === HUB_ID ? 'kw-chip--selected' : ''}`}
        >
          {g.hubName}
        </button>
        {nodes.map((node) => {
          const active = selectedId === node.id;
          const dimmed = !isVisible(node);
          return (
            <button
              key={node.id}
              type="button"
              onClick={() => setSelectedId(node.id)}
              className={`kw-chip shrink-0 ${active ? 'kw-chip--selected' : ''} ${dimmed ? 'opacity-45' : ''}`}
            >
              <span>{node.shortName}</span>
              {node.upcomingCount > 0 && (
                <span className={`tabular-nums text-[10px] ${active ? 'text-white/85' : 'text-[var(--primary)]'}`}>
                  {node.upcomingCount}
                </span>
              )}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setSelectedId(JOIN_ID)}
          className={`kw-chip shrink-0 ${selectedId === JOIN_ID ? 'kw-chip--selected' : 'kw-chip--relevant'}`}
        >
          {g.joinLabel}
        </button>
      </div>

      {/* Docked Bottom Inspector */}
      <div className="border-t border-[var(--border)] bg-[#fafafa] p-4 sm:p-5">
        {activeNode ? (
          <div className="grid gap-5 md:grid-cols-12">
            <div className="min-w-0 md:col-span-6">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`orbit-avatar orbit-avatar--outer orbit-avatar--${activeNode.category} !h-10 !w-10 shrink-0 !text-[11px]`}>
                  <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-white">
                    {activeNode.avatarUrl && !failedAvatars[activeNode.id] ? (
                      <img
                        src={activeNode.avatarUrl}
                        alt={activeNode.name}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        onError={() => markAvatarFailed(activeNode.id)}
                        className={
                          activeNode.avatarFit === 'contain'
                            ? 'h-full w-full bg-white object-contain p-1'
                            : 'h-full w-full object-cover'
                        }
                      />
                    ) : (
                      <span>{activeNode.monogram}</span>
                    )}
                  </span>
                </span>
                <div className="min-w-0">
                  <h3 className="truncate text-base font-semibold leading-tight">{activeNode.name}</h3>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <span className="badge badge-primary">{g.filters[activeNode.category]}</span>
                    <span className="badge badge-muted">
                      {activeNode.aiFilter ? p.sourceAiLabel : p.sourceOpenLabel}
                    </span>
                    {activeNode.upcomingCount > 0 && (
                      <span className="badge">{g.upcomingBadge(activeNode.upcomingCount)}</span>
                    )}
                  </div>
                </div>
              </div>

              <p className="mt-3 text-[13px] leading-relaxed text-muted">{activeNode.desc}</p>

              {relatedBridges.length > 0 && (
                <div className="mt-3.5">
                  <p className="text-[11px] font-medium text-muted">{g.bridgeHeading}</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {relatedBridges.map((rel) => {
                      const other = nodeById.get(rel.otherId);
                      if (!other) return null;
                      return (
                        <button
                          key={rel.otherId}
                          type="button"
                          onClick={() => setSelectedId(other.id)}
                          className="kw-chip !h-6 !px-2.5 !text-[11px]"
                        >
                          {other.shortName} · {rel.sharedCount}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <a
                  href={activeNode.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-primary btn-sm"
                >
                  {g.visitCalendar} ↗
                </a>
                <Link href={`/${lang}/events`} className="btn btn-sm">
                  {g.browseEvents} →
                </Link>
                <button
                  type="button"
                  onClick={() => setSelectedId(HUB_ID)}
                  className="link ml-1 text-xs font-medium"
                >
                  {g.resetHub}
                </button>
              </div>
            </div>

            <div className="min-w-0 md:col-span-6">
              <p className="text-xs font-semibold text-[var(--foreground)]">{g.upcomingHeading}</p>
              {activeNode.upcomingEvents.length > 0 ? (
                <ul className="mt-2.5 space-y-2">
                  {activeNode.upcomingEvents.map((ev) => (
                    <li key={ev.id}>
                      <a
                        href={ev.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group flex items-start justify-between gap-2.5 rounded-md border border-[var(--border)] bg-white px-3 py-2 text-[13px] transition-colors hover:border-[#c7d9fe] hover:bg-[#f8faff]"
                      >
                        <div className="min-w-0">
                          <span className="font-mono text-[11px] font-medium text-[var(--primary)]">
                            {ev.dateLabel}
                          </span>
                          <p className="mt-0.5 line-clamp-2 font-medium leading-snug text-[var(--foreground)] group-hover:text-[var(--primary)]">
                            {ev.title}
                          </p>
                        </div>
                        <span className="shrink-0 text-xs text-muted group-hover:text-[var(--primary)]">↗</span>
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="mt-2.5 rounded-md border border-dashed border-[var(--border)] bg-white px-3.5 py-4 text-[13px] text-muted">
                  {g.noUpcoming}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
              <div className="max-w-2xl">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="badge badge-primary">
                    {selectedId === JOIN_ID ? g.joinShort : g.hubTag}
                  </span>
                  <h3 className="text-base font-semibold">
                    {selectedId === JOIN_ID ? p.joinTitle : p.title}
                  </h3>
                </div>
                <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
                  {selectedId === JOIN_ID ? p.joinBody : g.hubLead}
                </p>
              </div>
              <a
                href={p.joinHref}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-primary btn-sm shrink-0"
              >
                {p.joinBtn}
              </a>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {p.tracks.map((track) => (
                <div key={track.tag} className="flex flex-col justify-between rounded-lg border border-[var(--border)] bg-white p-3.5">
                  <div>
                    <span className="text-[11px] font-semibold text-[var(--primary)]">{track.tag}</span>
                    <h4 className="mt-1 text-sm font-semibold">{track.title}</h4>
                    <p className="mt-1 text-xs leading-relaxed text-muted">{track.body}</p>
                  </div>
                  <div className="mt-2.5">
                    <Link href={track.href} className="link text-xs font-medium">
                      {track.cta}
                    </Link>
                  </div>
                </div>
              ))}
            </div>

            <p className="text-[11px] text-muted">{p.disclaimer}</p>
          </div>
        )}
      </div>
    </div>
  );
}
