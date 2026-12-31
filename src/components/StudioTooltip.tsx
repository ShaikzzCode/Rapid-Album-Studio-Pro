import React, { useEffect, useRef, useState } from 'react';

interface TooltipState {
  text: string;
  left: number;
  top: number;
  placement: 'top' | 'bottom';
}

function splitTipShortcut(raw: string): { label: string; shortcut: string | null } {
  const trimmed = raw.trim();
  // Match trailing parenthesized short shortcut like "(Ctrl+Z)", "(L)", "(Shift+F5)"
  const m = trimmed.match(/^(.*?)\s*\(((?:Ctrl|Alt|Shift|Cmd|[A-Z0-9[\]])[A-Za-z0-9+\-/\s[\]]{0,16})\)$/);
  if (m && m[1].trim().length > 0 && !/^\d/.test(m[2])) {
    return { label: m[1].trim(), shortcut: m[2].trim() };
  }
  return { label: trimmed, shortcut: null };
}

/**
 * Lightweight global Photoshop-style hover tooltip engine.
 * Automatically upgrades every [title] and [data-tooltip] across the entire app
 * without adding React overhead to individual buttons or canvas layers.
 */
interface StudioTooltipProps {
  enabled?: boolean;
}

export const StudioTooltip: React.FC<StudioTooltipProps> = ({ enabled = true }) => {
  const [tip, setTip] = useState<TooltipState | null>(null);
  const timerRef = useRef<number | null>(null);
  const activeElRef = useRef<HTMLElement | null>(null);
  const tooltipElRef = useRef<HTMLDivElement>(null);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  useEffect(() => {
    if (!enabled) {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      setTip(null);
    }
  }, [enabled]);

  useEffect(() => {
    const clearTimer = () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    const restoreTitle = (el: HTMLElement | null) => {
      if (!el) return;
      const saved = el.getAttribute('data-studio-saved-title');
      if (saved !== null) {
        el.setAttribute('title', saved);
        el.removeAttribute('data-studio-saved-title');
      }
    };

    const hide = () => {
      clearTimer();
      restoreTitle(activeElRef.current);
      activeElRef.current = null;
      setTip(null);
    };

    const showFor = (el: HTMLElement, text: string) => {
      if (!enabledRef.current) return;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return;

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const placeBottom = rect.top < 46 || rect.bottom + 42 <= vh;
      const centerX = rect.left + rect.width / 2;
      const clampedX = Math.max(120, Math.min(vw - 120, centerX));
      const top = placeBottom ? Math.min(vh - 34, rect.bottom + 7) : Math.max(8, rect.top - 7);

      setTip({
        text,
        left: clampedX,
        top,
        placement: placeBottom ? 'bottom' : 'top',
      });
    };

    const onPointerOver = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || typeof target.closest !== 'function') return;
      const el = target.closest('[data-tooltip], [title], [data-studio-saved-title]') as HTMLElement | null;
      if (!el) {
        hide();
        return;
      }
      if (el === activeElRef.current) return;

      hide();
      const rawText =
        el.getAttribute('data-tooltip') ||
        el.getAttribute('title') ||
        el.getAttribute('data-studio-saved-title') ||
        '';
      const text = rawText.trim();
      if (!text) return;

      // Always suppress native OS tooltip so disabling tooltips turns off ALL tooltips cleanly
      const nativeTitle = el.getAttribute('title');
      if (nativeTitle !== null) {
        el.setAttribute('data-studio-saved-title', nativeTitle);
        el.removeAttribute('title');
      }

      activeElRef.current = el;
      if (!enabledRef.current) return;

      timerRef.current = window.setTimeout(() => {
        if (enabledRef.current && activeElRef.current === el && document.body.contains(el)) {
          showFor(el, text);
        }
      }, 260);
    };

    const onPointerOut = (e: PointerEvent) => {
      if (!activeElRef.current) return;
      const related = e.relatedTarget as Node | null;
      if (related && activeElRef.current.contains(related)) return;
      hide();
    };

    const onImmediateHide = () => hide();

    document.addEventListener('pointerover', onPointerOver, true);
    document.addEventListener('pointerout', onPointerOut, true);
    document.addEventListener('pointerdown', onImmediateHide, true);
    document.addEventListener('scroll', onImmediateHide, true);
    window.addEventListener('blur', onImmediateHide);
    window.addEventListener('keydown', onImmediateHide, true);

    return () => {
      hide();
      document.removeEventListener('pointerover', onPointerOver, true);
      document.removeEventListener('pointerout', onPointerOut, true);
      document.removeEventListener('pointerdown', onImmediateHide, true);
      document.removeEventListener('scroll', onImmediateHide, true);
      window.removeEventListener('blur', onImmediateHide);
      window.removeEventListener('keydown', onImmediateHide, true);
    };
  }, []);

  if (!enabled || !tip) return null;
  const { label, shortcut } = splitTipShortcut(tip.text);

  return (
    <div
      ref={tooltipElRef}
      role="tooltip"
      className="pointer-events-none fixed z-[9999] max-w-[240px] px-1.5 py-0.5 rounded bg-[#141418]/96 border border-white/15 shadow-[0_6px_18px_rgba(0,0,0,0.65)] text-[9px] leading-tight text-zinc-100 backdrop-blur-sm flex items-center gap-1"
      style={{
        left: tip.left,
        top: tip.top,
        transform:
          tip.placement === 'top' ? 'translate(-50%, -100%)' : 'translate(-50%, 0)',
      }}
    >
      <span className="break-words">{label}</span>
      {shortcut && (
        <span className="shrink-0 px-1 py-0 rounded bg-white/10 border border-white/10 text-[8px] font-mono-tabular text-[#E5A93C] font-semibold leading-tight">
          {shortcut}
        </span>
      )}
    </div>
  );
};
