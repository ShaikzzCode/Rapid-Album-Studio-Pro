import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LayoutGrid } from 'lucide-react';
import { ThemeColors } from '../types/album';

import heroAlbumImg from '../assets/images/splash_hero_album_1798558660558.jpg';
import bridePortraitImg from '../assets/images/splash_bride_portrait_1798558659514.jpg';
import studioSpreadImg from '../assets/images/splash_studio_spread_1798558661208.jpg';

const SPLASH_DURATION_MS = 10_000;
const EXIT_FADE_MS = 480;

const LOADING_PHASES: Array<{ until: number; label: string }> = [
  { until: 0.2, label: 'Initializing print canvas engine' },
  { until: 0.4, label: 'Applying active studio theme palette' },
  { until: 0.6, label: 'Calibrating Free Transform controls' },
  { until: 0.8, label: 'Preparing Smart Objects & clipping masks' },
  { until: 0.96, label: 'Warming full-resolution export pipeline' },
  { until: 1.01, label: 'Workspace ready' },
];

const SHOWCASE_SLIDES = [
  {
    src: heroAlbumImg,
    title: '36×12 Lay-Flat Spreads',
    meta: '300 DPI · Layered PSD',
  },
  {
    src: bridePortraitImg,
    title: 'Precision Masking & Retouch',
    meta: 'Non-destructive workflow',
  },
  {
    src: studioSpreadImg,
    title: 'Smart Objects & Fast Layouts',
    meta: 'Print-lab ready output',
  },
];

interface SplashScreenProps {
  open: boolean;
  themeColors: ThemeColors;
  themeLabel?: string;
  onComplete: () => void;
}

function isLightColor(hex: string): boolean {
  const clean = hex.trim().replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return false;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLin = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const lum = 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
  return lum > 0.52;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({
  open,
  themeColors,
  themeLabel,
  onComplete,
}) => {
  const [progress, setProgress] = useState(0); // 0..1
  const [exiting, setExiting] = useState(false);
  const finishedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const isLightTheme = useMemo(() => isLightColor(themeColors.bg), [themeColors.bg]);
  const accentInk = useMemo(
    () => (isLightColor(themeColors.accent) ? '#0d0d0f' : '#ffffff'),
    [themeColors.accent]
  );

  const triggerExit = useMemo(
    () => () => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      setProgress(1);
      setExiting(true);
      window.setTimeout(() => {
        onCompleteRef.current();
      }, EXIT_FADE_MS);
    },
    []
  );

  useEffect(() => {
    if (!open) return;
    finishedRef.current = false;
    setExiting(false);
    setProgress(0);

    const startTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      if (finishedRef.current) return;
      const elapsed = now - startTime;
      const raw = Math.min(1, Math.max(0, elapsed / SPLASH_DURATION_MS));
      setProgress(raw);

      if (raw >= 1) {
        triggerExit();
        return;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [open, triggerExit]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        triggerExit();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, triggerExit]);

  if (!open) return null;

  const percent = Math.min(100, Math.round(progress * 100));
  const secondsLeft = Math.max(0, Math.ceil((1 - progress) * (SPLASH_DURATION_MS / 1000)));
  const activePhase =
    LOADING_PHASES.find((p) => progress <= p.until) ||
    LOADING_PHASES[LOADING_PHASES.length - 1];
  const slideIndex = Math.min(
    SHOWCASE_SLIDES.length - 1,
    Math.floor(progress * SHOWCASE_SLIDES.length)
  );
  const activeSlide = SHOWCASE_SLIDES[slideIndex];

  // Progress inside current 3.33s slide for gentle slow-drift Ken Burns feel
  const slideSpan = 1 / SHOWCASE_SLIDES.length;
  const slideLocal = Math.min(1, Math.max(0, (progress - slideIndex * slideSpan) / slideSpan));

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading RapidAlbum Studio"
      className="fixed inset-0 z-[100000] flex items-center justify-center p-5 sm:p-8 overflow-hidden select-none"
      style={{
        backgroundColor: 'var(--t-bg)',
        color: 'var(--t-text)',
        opacity: exiting ? 0 : 1,
        transform: exiting ? 'scale(1.015)' : 'scale(1)',
        transition: `opacity ${EXIT_FADE_MS}ms cubic-bezier(0.22, 1, 0.36, 1), transform ${EXIT_FADE_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`,
        pointerEvents: exiting ? 'none' : 'auto',
      }}
    >
      {/* Subtle architectural dot canvas + theme aura */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage: 'radial-gradient(var(--t-dot) 1px, transparent 1px)',
          backgroundSize: '22px 22px',
          opacity: 0.9,
        }}
      />
      <div
        className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 w-[920px] h-[520px] rounded-full blur-[120px]"
        style={{
          background:
            'radial-gradient(circle, color-mix(in srgb, var(--t-accent) 22%, transparent) 0%, transparent 70%)',
        }}
      />
      <div
        className="pointer-events-none absolute -bottom-40 right-1/4 w-[680px] h-[420px] rounded-full blur-[120px]"
        style={{
          background:
            'radial-gradient(circle, color-mix(in srgb, var(--t-accent) 12%, transparent) 0%, transparent 70%)',
        }}
      />

      {/* Centered Photoshop-style Split Launch Card */}
      <div
        className="relative w-full max-w-[820px] rounded-[12px] overflow-hidden border grid grid-cols-1 md:grid-cols-12"
        style={{
          backgroundColor: 'var(--t-panel)',
          borderColor: 'var(--t-border)',
          boxShadow: isLightTheme
            ? '0 32px 80px rgba(0, 0, 0, 0.16), 0 4px 16px rgba(0, 0, 0, 0.08)'
            : '0 36px 90px rgba(0, 0, 0, 0.72), 0 0 0 1px rgba(255, 255, 255, 0.04)',
        }}
      >
        {/* Top Accent Hairline Progress Trace */}
        <div
          className="pointer-events-none absolute top-0 left-0 right-0 h-[2px] z-20"
          style={{ backgroundColor: 'color-mix(in srgb, var(--t-border) 70%, transparent)' }}
        >
          <div
            className="h-full"
            style={{
              width: `${percent}%`,
              backgroundColor: 'var(--t-accent)',
              boxShadow: '0 0 12px color-mix(in srgb, var(--t-accent) 70%, transparent)',
              transition: 'width 90ms linear',
            }}
          />
        </div>

        {/* Left Column: Brand Identity + 10s Loading Engine */}
        <div
          className="md:col-span-6 p-8 sm:p-10 flex flex-col justify-between min-h-[370px] sm:min-h-[430px]"
          style={{
            background:
              'linear-gradient(160deg, var(--t-panel-elevated) 0%, var(--t-panel) 65%, var(--t-panel-alt) 100%)',
          }}
        >
          {/* Top Brand Mark */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div
                className="w-10 h-10 rounded-[8px] flex items-center justify-center border shrink-0"
                style={{
                  backgroundColor: 'var(--t-accent)',
                  borderColor: 'var(--t-accent)',
                  color: accentInk,
                  boxShadow:
                    '0 8px 24px color-mix(in srgb, var(--t-accent) 32%, transparent)',
                }}
              >
                <LayoutGrid className="w-5 h-5 stroke-[2.1]" />
              </div>
              <div className="flex flex-col">
                <span
                  className="text-[10.5px] font-semibold uppercase tracking-[0.2em]"
                  style={{ color: 'var(--t-accent)' }}
                >
                  Studio Edition
                </span>
                <span
                  className="text-[11px] font-mono-tabular"
                  style={{ color: 'var(--t-text-muted)' }}
                >
                  36×12 · 300 DPI
                </span>
              </div>
            </div>
          </div>

          {/* Center Title */}
          <div className="my-8">
            <h1
              className="font-serif-editorial font-semibold tracking-[-0.02em] leading-[0.98]"
              style={{
                fontSize: 'clamp(2.5rem, 4.4vw, 3.35rem)',
                color: 'var(--t-text)',
              }}
            >
              RapidAlbum
              <span className="block" style={{ color: 'var(--t-accent)' }}>
                Studio
              </span>
            </h1>
            <p
              className="mt-4 text-[13.5px] leading-relaxed max-w-[30ch]"
              style={{ color: 'var(--t-text-muted)' }}
            >
              Precision lay-flat wedding album design, clipping layouts, and layered PSD production.
            </p>
          </div>

          {/* Bottom 10-Second Progress Console */}
          <div className="space-y-3">
            <div className="flex items-end justify-between gap-3">
              <span
                className="text-[12px] font-medium truncate"
                style={{ color: 'var(--t-text)' }}
              >
                {activePhase.label}…
              </span>
              <span
                className="font-mono-tabular text-[12.5px] font-semibold shrink-0"
                style={{ color: 'var(--t-accent)' }}
              >
                {percent}%
              </span>
            </div>

            {/* Smooth Theme-Colored Progress Track */}
            <div
              className="relative h-[6px] w-full rounded-full overflow-hidden"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--t-text-muted) 20%, transparent)',
              }}
            >
              <div
                className="h-full rounded-full relative overflow-hidden"
                style={{
                  width: `${percent}%`,
                  background:
                    'linear-gradient(90deg, color-mix(in srgb, var(--t-accent) 82%, var(--t-text)) 0%, var(--t-accent) 100%)',
                  transition: 'width 90ms linear',
                }}
              />
            </div>

            <div className="flex items-center justify-between pt-1">
              <span
                className="text-[11px] font-mono-tabular"
                style={{ color: 'var(--t-text-muted)' }}
              >
                {exiting
                  ? 'Opening studio…'
                  : `Starting in ${secondsLeft}s`}
              </span>
              <button
                type="button"
                onClick={triggerExit}
                className="text-[11px] font-medium px-2.5 py-1 rounded-[4px] border transition-colors cursor-pointer hover:brightness-110"
                style={{
                  borderColor: 'var(--t-border)',
                  color: 'var(--t-text)',
                  backgroundColor: 'color-mix(in srgb, var(--t-panel-elevated) 75%, transparent)',
                }}
              >
                Skip ({secondsLeft}s)
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: Crossfading Editorial Wedding Showcase */}
        <div
          className="md:col-span-6 relative min-h-[260px] md:min-h-[430px] overflow-hidden"
          style={{ backgroundColor: 'var(--t-canvas-bg)' }}
        >
          {SHOWCASE_SLIDES.map((slide, idx) => {
            const isActive = idx === slideIndex;
            return (
              <img
                key={slide.title}
                src={slide.src}
                alt={slide.title}
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover"
                style={{
                  opacity: isActive ? 1 : 0,
                  transform: isActive
                    ? `scale(${1 + slideLocal * 0.055})`
                    : 'scale(1.06)',
                  transition: 'opacity 700ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              />
            );
          })}

          {/* Rich Measured Scrim for Crisp Caption Legibility */}
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'linear-gradient(to top, rgba(0,0,0,0.84) 0%, rgba(0,0,0,0.28) 46%, rgba(0,0,0,0.12) 100%)',
            }}
          />

          {/* Slide Caption & 3-Step Indicator Bars */}
          <div className="absolute inset-x-0 bottom-0 p-6 sm:p-7 flex flex-col gap-3 text-[#f4f4f5]">
            <div className="flex items-center gap-1.5">
              {SHOWCASE_SLIDES.map((s, idx) => {
                const isDone = idx < slideIndex;
                const isCurr = idx === slideIndex;
                return (
                  <div
                    key={s.title}
                    className="h-[2.5px] flex-1 rounded-full overflow-hidden bg-white/25"
                  >
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: isDone ? '100%' : isCurr ? `${Math.round(slideLocal * 100)}%` : '0%',
                        backgroundColor: 'var(--t-accent)',
                        transition: 'width 90ms linear',
                      }}
                    />
                  </div>
                );
              })}
            </div>

            <div>
              <div className="font-serif-editorial text-2xl leading-tight tracking-wide">
                {activeSlide.title}
              </div>
              <div className="text-[11.5px] font-mono-tabular opacity-80 mt-1">
                {activeSlide.meta}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
