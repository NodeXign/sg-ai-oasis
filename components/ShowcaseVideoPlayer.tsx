'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';

export type ShowcaseChapter = {
  seconds: number;
  timeLabel: string;
  title: string;
  subtitle: string;
  href: string;
};

export default function ShowcaseVideoPlayer({
  videoSrc,
  posterSrc,
  chapters,
  jumpHint,
  openPageLabel,
}: {
  videoSrc: string;
  posterSrc: string;
  chapters: ShowcaseChapter[];
  jumpHint: string;
  openPageLabel: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [activeIndex, setActiveIndex] = useState<number>(0);

  const handleTimeUpdate = () => {
    const el = videoRef.current;
    if (!el) return;
    const t = el.currentTime;
    let nextIdx = 0;
    for (let i = 0; i < chapters.length; i += 1) {
      if (t >= chapters[i].seconds - 0.15) nextIdx = i;
    }
    setActiveIndex(nextIdx);
  };

  const handleJump = (seconds: number, idx: number) => {
    const el = videoRef.current;
    setActiveIndex(idx);
    if (!el) return;
    el.currentTime = seconds;
    const p = el.play();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  };

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-neutral-950 shadow-[0_12px_36px_rgba(15,23,42,0.08)]">
        <div className="aspect-video w-full bg-neutral-950">
          <video
            ref={videoRef}
            src={videoSrc}
            poster={posterSrc}
            controls
            playsInline
            preload="metadata"
            onTimeUpdate={handleTimeUpdate}
            className="h-full w-full object-contain"
          />
        </div>
      </div>

      <div className="space-y-2.5">
        <p className="text-xs text-muted">{jumpHint}</p>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
          {chapters.map((ch, idx) => {
            const isActive = idx === activeIndex;
            return (
              <div
                key={`${ch.timeLabel}-${ch.href}`}
                className={`card flex flex-col justify-between p-3 transition-colors ${
                  isActive
                    ? 'border-[#1257FD] bg-[#eef3ff]/65 shadow-[0_0_0_1px_rgba(18,87,253,0.18)]'
                    : 'hover:bg-[#fafafa]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleJump(ch.seconds, idx)}
                  className="text-left"
                >
                  <span
                    className={`inline-block font-mono text-[11px] font-semibold tabular-nums ${
                      isActive ? 'text-[#1257FD]' : 'text-muted'
                    }`}
                  >
                    {ch.timeLabel}
                  </span>
                  <span className="mt-1 block text-[13px] font-semibold leading-snug text-[var(--foreground)]">
                    {ch.title}
                  </span>
                  <span className="mt-0.5 block text-[11px] leading-relaxed text-muted">
                    {ch.subtitle}
                  </span>
                </button>
                <Link
                  href={ch.href}
                  className="mt-2.5 inline-flex items-center gap-1 text-[11px] font-medium text-[#1257FD] hover:underline"
                >
                  <span>{openPageLabel}</span>
                  <span aria-hidden>→</span>
                </Link>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
