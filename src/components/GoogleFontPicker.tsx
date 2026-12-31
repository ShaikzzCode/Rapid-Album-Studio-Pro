import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Clock, Search } from 'lucide-react';
import {
  getRecentFonts,
  loadGoogleFont,
  preloadWeddingFonts,
  pushRecentFont,
  WEDDING_FONT_CATEGORIES,
} from '../utils/googleFonts';

interface GoogleFontPickerProps {
  value: string;
  onChange: (fontFamily: string) => void;
}

export const GoogleFontPicker: React.FC<GoogleFontPickerProps> = ({ value, onChange }) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [recentFonts, setRecentFonts] = useState<string[]>(() => getRecentFonts());
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number; width: number }>({
    top: 72,
    left: 16,
    width: 288,
  });

  // Preload all 50 curated wedding fonts once so dropdown previews are instant!
  useEffect(() => {
    preloadWeddingFonts();
  }, []);

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const menuWidth = 288;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - menuWidth - 8));
    const maxTop = Math.max(8, window.innerHeight - 380);
    const top = Math.min(rect.bottom + 4, maxTop);
    setMenuPos({ top, left, width: menuWidth });
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const onScrollOrResize = () => updatePosition();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, updatePosition]);

  const filteredCategories = useMemo(() => {
    const q = query.trim().toLowerCase();
    return WEDDING_FONT_CATEGORIES.map((cat) => ({
      ...cat,
      fonts: q ? cat.fonts.filter((f) => f.toLowerCase().includes(q)) : cat.fonts,
    })).filter((cat) => cat.fonts.length > 0);
  }, [query]);

  const allFlatMatch = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return WEDDING_FONT_CATEGORIES.some((c) => c.fonts.some((f) => f.toLowerCase() === q));
  }, [query]);

  const applyFont = (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    loadGoogleFont(trimmed);
    setRecentFonts(pushRecentFont(trimmed));
    onChange(trimmed);
    setOpen(false);
    setQuery('');
  };

  return (
    <div className="relative shrink-0">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          preloadWeddingFonts();
          if (!open) updatePosition();
          setOpen((v) => !v);
        }}
        title="Font Family — 50 curated luxury wedding album fonts preloaded"
        className="flex items-center justify-between gap-2 min-w-[168px] max-w-[196px] px-2.5 py-1 text-[11px] bg-[#111114] border border-white/15 rounded text-zinc-100 hover:border-[#E5A93C] transition-colors"
      >
        <span className="truncate text-[12px]" style={{ fontFamily: `"${value}", sans-serif` }}>
          {value || 'Select Font'}
        </span>
        <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
      </button>

      {open &&
        createPortal(
          <>
            <div
              className="fixed inset-0 z-[99998]"
              onMouseDown={() => setOpen(false)}
              onContextMenu={(e) => {
                e.preventDefault();
                setOpen(false);
              }}
            />
            <div
              style={{
                position: 'fixed',
                top: menuPos.top,
                left: menuPos.left,
                width: menuPos.width,
                zIndex: 99999,
                maxHeight: 360,
              }}
              onMouseDown={(e) => e.stopPropagation()}
              className="flex flex-col bg-[#1a1a1f] border border-white/15 rounded-md shadow-[0_20px_56px_rgba(0,0,0,0.88)] overflow-hidden"
            >
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (query.trim()) applyFont(query.trim());
                }}
                className="shrink-0 flex items-center gap-1.5 px-2.5 py-2 border-b border-white/10 bg-[#131317]"
              >
                <Search className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                <input
                  autoFocus
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search 50 wedding fonts (or type any)…"
                  className="flex-1 bg-transparent text-xs text-white outline-none placeholder:text-zinc-500"
                />
              </form>

              <div className="flex-1 overflow-y-auto py-1 divide-y divide-white/[0.04]">
                {query.trim() && !allFlatMatch && (
                  <button
                    type="button"
                    onClick={() => applyFont(query.trim())}
                    className="w-full px-3 py-1.5 text-left text-xs text-[#E5A93C] hover:bg-[#E5A93C]/15"
                  >
                    Load Google Font: <strong>“{query.trim()}”</strong>
                  </button>
                )}

                {/* Pinned Recent Fonts */}
                {!query.trim() && recentFonts.length > 0 && (
                  <div className="py-1">
                    <div className="px-3 py-0.5 text-[9.5px] uppercase tracking-wider text-zinc-500 font-semibold flex items-center gap-1">
                      <Clock className="w-2.5 h-2.5 text-[#E5A93C]" />
                      Recent Fonts
                    </div>
                    {recentFonts.map((font) => (
                      <button
                        key={`rec-${font}`}
                        type="button"
                        onMouseEnter={() => loadGoogleFont(font)}
                        onClick={() => applyFont(font)}
                        className={`w-full px-3 py-1 text-left flex items-center justify-between hover:bg-white/10 transition-colors ${
                          font === value ? 'bg-[#E5A93C]/18 text-[#E5A93C]' : 'text-zinc-200'
                        }`}
                      >
                        <span
                          className="text-[15px] leading-snug truncate"
                          style={{ fontFamily: `"${font}", sans-serif` }}
                        >
                          {font}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {/* 3 Curated Categories */}
                {filteredCategories.map((cat) => (
                  <div key={cat.id} className="py-1">
                    <div className="px-3 py-1 text-[9.5px] uppercase tracking-wider text-[#E5A93C]/85 font-semibold bg-[#131317]/70">
                      {cat.label} ({cat.fonts.length})
                    </div>
                    {cat.fonts.map((font) => (
                      <button
                        key={font}
                        type="button"
                        onMouseEnter={() => loadGoogleFont(font)}
                        onClick={() => applyFont(font)}
                        className={`w-full px-3 py-1.5 text-left flex items-center justify-between hover:bg-white/10 transition-colors ${
                          font === value ? 'bg-[#E5A93C]/18 text-[#E5A93C]' : 'text-zinc-200'
                        }`}
                      >
                        <span
                          className={
                            cat.id === 'calligraphy'
                              ? 'text-[18px] leading-tight truncate'
                              : 'text-[14px] leading-snug truncate'
                          }
                          style={{ fontFamily: `"${font}", sans-serif` }}
                        >
                          {font}
                        </span>
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </>,
          document.body
        )}
    </div>
  );
};
