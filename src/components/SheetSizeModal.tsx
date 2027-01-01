import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { SheetSpec } from '../types/album';
import { SHEET_SPECS } from '../data/demoLibrary';

interface SheetSizeModalProps {
  open: boolean;
  mode?: 'resize' | 'new';
  spec: SheetSpec;
  onClose: () => void;
  onApply: (nextSpec: SheetSpec) => void;
  onCreateNew?: (
    title: string,
    spec: SheetSpec,
    bgColor: string,
    randomBg?: boolean
  ) => void;
  defaultNewWidth?: number;
  defaultNewHeight?: number;
  defaultNewDpi?: number;
  defaultTitle?: string;
}

export const SheetSizeModal: React.FC<SheetSizeModalProps> = ({
  open,
  mode = 'resize',
  spec,
  onClose,
  onApply,
  onCreateNew,
  defaultNewWidth,
  defaultNewHeight,
  defaultNewDpi,
  defaultTitle,
}) => {
  const [title, setTitle] = useState(defaultTitle || 'Untitled-1');
  const [widthIn, setWidthIn] = useState(spec.widthInches);
  const [heightIn, setHeightIn] = useState(spec.heightInches);
  const [dpi, setDpi] = useState(spec.dpi);
  const [bgColor, setBgColor] = useState('#ffffff');
  const [randomBg, setRandomBg] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem('rapidalbum_random_bg');
      return raw === null ? true : raw === '1';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    if (open) {
      if (mode === 'new') {
        setTitle(defaultTitle || 'Untitled-1');
        setWidthIn(defaultNewWidth && defaultNewWidth > 0 ? defaultNewWidth : 36);
        setHeightIn(defaultNewHeight && defaultNewHeight > 0 ? defaultNewHeight : 12);
        setDpi(defaultNewDpi && defaultNewDpi >= 72 ? defaultNewDpi : 250);
        setBgColor('#ffffff');
      } else {
        setWidthIn(spec.widthInches);
        setHeightIn(spec.heightInches);
        setDpi(spec.dpi);
      }
      try {
        const raw = localStorage.getItem('rapidalbum_random_bg');
        if (raw !== null) setRandomBg(raw === '1');
      } catch {
        // ignore
      }
    }
  }, [open, spec, mode, defaultNewWidth, defaultNewHeight, defaultNewDpi]);

  if (!open) return null;

  const pxW = Math.round(Math.max(1, widthIn) * Math.max(72, dpi));
  const pxH = Math.round(Math.max(1, heightIn) * Math.max(72, dpi));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const w = Math.max(1, Number(widthIn) || 36);
    const h = Math.max(1, Number(heightIn) || 12);
    const r = Math.max(72, Math.min(600, Number(dpi) || 250));
    const ratio = w / h;
    const workHeight = 600;
    const workWidth = Math.max(600, Math.round(workHeight * ratio));

    const nextSpec: SheetSpec = {
      id: `${w}x${h}-${r}`,
      label: `${w}×${h} in @ ${r} DPI`,
      widthInches: w,
      heightInches: h,
      dpi: r,
      workWidth,
      workHeight,
    };

    if (mode === 'new' && onCreateNew) {
      onCreateNew(title.trim() || 'Untitled Spread', nextSpec, bgColor, randomBg);
    } else {
      onApply(nextSpec);
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-[2px]">
      <form
        onSubmit={submit}
        className="w-[400px] max-w-[94vw] bg-[#1e1e23] border border-white/15 rounded-lg shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
          <h3 className="text-sm font-semibold text-white">
            {mode === 'new' ? 'Create New Empty PSD' : 'Sheet Size & DPI'}{' '}
            {mode === 'resize' && (
              <span className="text-[10px] font-mono-tabular text-zinc-400 ml-1">Ctrl+Alt+I</span>
            )}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-zinc-400 hover:text-white rounded hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          {mode === 'new' && (
            <label className="block space-y-1">
              <span className="text-[11px] text-zinc-400">PSD Sheet Name</span>
              <input
                type="text"
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Reception Spread 01"
                className="w-full px-2.5 py-1.5 text-xs bg-[#121215] border border-white/15 rounded text-white outline-none focus:border-[#E5A93C]"
              />
            </label>
          )}

          {/* Quick Presets */}
          <div className="flex flex-wrap gap-1.5">
            {SHEET_SPECS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  setWidthIn(preset.widthInches);
                  setHeightIn(preset.heightInches);
                  setDpi(preset.dpi);
                }}
                className={`px-2 py-1 text-[10px] font-mono-tabular rounded border transition-colors ${
                  widthIn === preset.widthInches &&
                  heightIn === preset.heightInches &&
                  dpi === preset.dpi
                    ? 'border-[#E5A93C] bg-[#E5A93C]/20 text-[#E5A93C]'
                    : 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
                }`}
              >
                {preset.widthInches}×{preset.heightInches} @ {preset.dpi}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-3">
            <label className="space-y-1">
              <span className="text-[11px] text-zinc-400">Width (in)</span>
              <input
                type="number"
                step="0.1"
                min="1"
                max="120"
                value={widthIn}
                onChange={(e) => setWidthIn(parseFloat(e.target.value) || 0)}
                className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-[#121215] border border-white/15 rounded text-white outline-none focus:border-[#E5A93C]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-zinc-400">Height (in)</span>
              <input
                type="number"
                step="0.1"
                min="1"
                max="120"
                value={heightIn}
                onChange={(e) => setHeightIn(parseFloat(e.target.value) || 0)}
                className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-[#121215] border border-white/15 rounded text-white outline-none focus:border-[#E5A93C]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-zinc-400">Resolution (DPI)</span>
              <input
                type="number"
                min="72"
                max="600"
                value={dpi}
                onChange={(e) => setDpi(parseInt(e.target.value, 10) || 250)}
                className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-[#121215] border border-white/15 rounded text-white outline-none focus:border-[#E5A93C]"
              />
            </label>
          </div>

          {mode === 'new' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-zinc-400">Background Color</span>
                <div className="flex items-center gap-1.5">
                  {['#ffffff', '#0d0d0f', '#f4f1ea', '#1e293b'].map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setBgColor(hex)}
                      style={{ backgroundColor: hex }}
                      className={`w-5 h-5 rounded-sm border ${
                        bgColor.toLowerCase() === hex
                          ? 'border-[#E5A93C] ring-1 ring-[#E5A93C]'
                          : 'border-white/25'
                      }`}
                    />
                  ))}
                  <input
                    type="color"
                    value={bgColor}
                    onChange={(e) => setBgColor(e.target.value)}
                    className="w-6 h-5 rounded border border-white/25 bg-transparent cursor-pointer"
                  />
                </div>
              </div>

              <label className="flex items-center justify-between gap-2 px-2.5 py-2 rounded bg-[#121215] border border-white/10 cursor-pointer select-none hover:border-white/20 transition-colors">
                <div>
                  <div className="text-[11.5px] font-medium text-zinc-100">Random BG</div>
                  <div className="text-[10px] text-zinc-400">
                    Auto-fit a random image from loaded Assets → Backgrounds folder
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={randomBg}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setRandomBg(checked);
                    try {
                      localStorage.setItem('rapidalbum_random_bg', checked ? '1' : '0');
                    } catch {
                      // ignore
                    }
                    try {
                      void window.rapidElectron?.saveAppSettings?.({ randomBg: checked });
                    } catch {
                      // ignore
                    }
                  }}
                  className="accent-[#E5A93C] w-4 h-4 shrink-0 cursor-pointer"
                />
              </label>
            </div>
          )}

          <div className="px-3 py-2 rounded bg-[#121215] border border-white/8 text-[11px] font-mono-tabular text-zinc-300 flex items-center justify-between">
            <span>Export Dimensions</span>
            <span className="text-[#E5A93C] font-semibold">
              {pxW} × {pxH} px
            </span>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 px-4 py-3 bg-[#16161a] border-t border-white/10">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs text-zinc-300 hover:text-white rounded hover:bg-white/10"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-1.5 text-xs font-semibold bg-[#E5A93C] hover:bg-[#f0b951] text-[#0D0D0F] rounded"
          >
            {mode === 'new' ? 'Create Sheet' : 'Apply Size'}
          </button>
        </div>
      </form>
    </div>
  );
};
