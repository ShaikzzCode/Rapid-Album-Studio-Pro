import React, { useEffect, useMemo, useRef } from 'react';
import { Trash2, Upload } from 'lucide-react';
import { BrushSettings, CustomBrushTip } from '../types/album';
import { BRUSH_PRESETS, generatePresetThumbDataUrl } from '../utils/brushEngine';

interface BrushSettingsPopupProps {
  open: boolean;
  x: number;
  y: number;
  settings: BrushSettings;
  customBrushes: CustomBrushTip[];
  canUseSelectedPngLayer?: boolean;
  onUseSelectedPngAsBrush?: () => void;
  onAddCustomBrushes: (files: FileList) => void;
  onDeleteCustomBrush: (id: string) => void;
  onChange: (patch: Partial<BrushSettings>) => void;
  onClose: () => void;
}

export const BrushSettingsPopup: React.FC<BrushSettingsPopupProps> = ({
  open,
  x,
  y,
  settings,
  customBrushes,
  canUseSelectedPngLayer = false,
  onUseSelectedPngAsBrush,
  onAddCustomBrushes,
  onDeleteCustomBrush,
  onChange,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const presetThumbs = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of BRUSH_PRESETS) {
      map[p.id] = generatePresetThumbDataUrl(p.id);
    }
    return map;
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const left = Math.min(Math.max(12, x), window.innerWidth - 310);
  const top = Math.min(Math.max(12, y), window.innerHeight - 540);

  return (
    <div
      className="fixed inset-0 z-50"
      onMouseDown={onClose}
      onContextMenu={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div
        style={{ left, top }}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        className="fixed w-[296px] max-h-[84vh] overflow-y-auto p-3.5 bg-[#1e1e23] border border-white/20 rounded-md shadow-[0_18px_45px_rgba(0,0,0,0.85)] space-y-3"
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-2">
          <span className="text-[11px] font-semibold text-white">Brush Settings</span>
          <span className="text-[10px] font-mono-tabular text-zinc-400">Shift+F5 · [ ]</span>
        </div>

        {/* Size (up to 2000px) */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-zinc-300">Size (Alt+R-Click Drag)</span>
            <div className="flex items-center gap-1">
              <input
                type="number"
                min={1}
                max={2000}
                value={settings.size}
                onChange={(e) =>
                  onChange({ size: Math.max(1, Math.min(2000, Number(e.target.value) || 1)) })
                }
                className="w-14 px-1 py-0.5 text-[10px] font-mono-tabular bg-[#111114] border border-white/15 rounded text-[#E5A93C] text-right outline-none"
              />
              <span className="text-[10px] text-zinc-400">px</span>
            </div>
          </div>
          <input
            type="range"
            min={1}
            max={2000}
            value={Math.min(2000, settings.size)}
            onChange={(e) => onChange({ size: Number(e.target.value) })}
            className="studio-slider w-full"
          />
        </div>

        {/* Hardness (real Photoshop solid inner core!) */}
        <label className="block space-y-1">
          <div className="flex justify-between text-[11px]">
            <span className="text-zinc-300">Hardness</span>
            <span className="font-mono-tabular text-[#E5A93C]">{settings.hardness}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={settings.hardness}
            onChange={(e) => onChange({ hardness: Number(e.target.value) })}
            className="studio-slider w-full"
          />
        </label>

        {/* Feather (extra outer soft falloff) */}
        <label className="block space-y-1">
          <div className="flex justify-between text-[11px]">
            <span className="text-zinc-300">Feather</span>
            <span className="font-mono-tabular text-[#E5A93C]">{settings.feather}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={settings.feather}
            onChange={(e) => onChange({ feather: Number(e.target.value) })}
            className="studio-slider w-full"
          />
        </label>

        {/* Opacity & Flow */}
        <div className="grid grid-cols-2 gap-2.5">
          <label className="block space-y-1">
            <div className="flex justify-between text-[10.5px]">
              <span className="text-zinc-300">Opacity</span>
              <span className="font-mono-tabular text-[#E5A93C]">{settings.opacity}%</span>
            </div>
            <input
              type="range"
              min={1}
              max={100}
              value={settings.opacity}
              onChange={(e) => onChange({ opacity: Number(e.target.value) })}
              className="studio-slider w-full"
            />
          </label>
          <label className="block space-y-1">
            <div className="flex justify-between text-[10.5px]">
              <span className="text-zinc-300">Flow</span>
              <span className="font-mono-tabular text-[#E5A93C]">{settings.flow}%</span>
            </div>
            <input
              type="range"
              min={1}
              max={100}
              value={settings.flow}
              onChange={(e) => onChange({ flow: Number(e.target.value) })}
              className="studio-slider w-full"
            />
          </label>
        </div>

        {/* Spacing & Brush Dynamics */}
        <label className="block space-y-1">
          <div className="flex justify-between text-[10.5px]">
            <span className="text-zinc-300">Spacing</span>
            <span className="font-mono-tabular text-zinc-200">{settings.spacing}%</span>
          </div>
          <input
            type="range"
            min={1}
            max={200}
            value={settings.spacing}
            onChange={(e) => onChange({ spacing: Number(e.target.value) })}
            className="studio-slider w-full"
          />
        </label>

        <div className="grid grid-cols-3 gap-2 pt-1.5 border-t border-white/8">
          <label className="block space-y-0.5">
            <div className="flex justify-between text-[9.5px]">
              <span className="text-zinc-400">Size Jitter</span>
              <span className="font-mono-tabular text-zinc-200">{settings.sizeJitter ?? 0}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={settings.sizeJitter ?? 0}
              onChange={(e) => onChange({ sizeJitter: Number(e.target.value) })}
              className="studio-slider w-full"
            />
          </label>
          <label className="block space-y-0.5">
            <div className="flex justify-between text-[9.5px]">
              <span className="text-zinc-400">Angle Jitter</span>
              <span className="font-mono-tabular text-zinc-200">{settings.angleJitter ?? 0}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={settings.angleJitter ?? 0}
              onChange={(e) => onChange({ angleJitter: Number(e.target.value) })}
              className="studio-slider w-full"
            />
          </label>
          <label className="block space-y-0.5">
            <div className="flex justify-between text-[9.5px]">
              <span className="text-zinc-400">Scatter</span>
              <span className="font-mono-tabular text-zinc-200">{settings.scatter ?? 0}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={200}
              value={settings.scatter ?? 0}
              onChange={(e) => onChange({ scatter: Number(e.target.value) })}
              className="studio-slider w-full"
            />
          </label>
        </div>
        <div className="flex items-center gap-4 text-[10px] text-zinc-300">
          <label className="flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={Boolean(settings.flipXJitter)}
              onChange={(e) => onChange({ flipXJitter: e.target.checked })}
              className="accent-[#E5A93C] w-3 h-3"
            />
            Flip X Jitter
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={Boolean(settings.flipYJitter)}
              onChange={(e) => onChange({ flipYJitter: e.target.checked })}
              className="accent-[#E5A93C] w-3 h-3"
            />
            Flip Y Jitter
          </label>
        </div>

        {/* Color */}
        <div className="flex items-center justify-between pt-2 border-t border-white/10">
          <span className="text-[11px] text-zinc-300">Color</span>
          <div className="flex items-center gap-1.5">
            {['#000000', '#ffffff', '#ef4444', '#E5A93C', '#38bdf8'].map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => onChange({ color: hex })}
                style={{ backgroundColor: hex }}
                className={`w-4 h-4 rounded-sm border ${
                  settings.color.toLowerCase() === hex.toLowerCase()
                    ? 'border-[#E5A93C] ring-1 ring-[#E5A93C]'
                    : 'border-white/30'
                }`}
                title={hex}
              />
            ))}
            <input
              type="color"
              value={settings.color}
              onChange={(e) => onChange({ color: e.target.value })}
              className="w-5 h-5 rounded border border-white/25 bg-transparent cursor-pointer"
            />
          </div>
        </div>

        {/* Built-in Brush Presets */}
        <div className="pt-2 border-t border-white/10 space-y-1.5">
          <div className="text-[10.5px] font-semibold text-zinc-300">Brush Presets</div>
          <div className="grid grid-cols-3 gap-1.5">
            {BRUSH_PRESETS.map((preset) => {
              const active = settings.presetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() =>
                    onChange({
                      presetId: preset.id,
                      hardness: preset.hardness,
                      feather: preset.feather,
                      spacing: preset.spacing,
                      flow: preset.flow,
                      customBrushId: undefined,
                      customBrushSrc: undefined,
                      customBrushName: undefined,
                    })
                  }
                  className={`flex flex-col items-center gap-1 p-1.5 rounded border transition-colors ${
                    active
                      ? 'border-[#E5A93C] bg-[#E5A93C]/18 text-white'
                      : 'border-white/10 bg-[#141417] text-zinc-400 hover:text-zinc-100 hover:bg-white/5'
                  }`}
                >
                  <img
                    src={presetThumbs[preset.id]}
                    alt={preset.name}
                    className="w-7 h-7 object-contain"
                  />
                  <span className="text-[9px] truncate w-full text-center">{preset.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Custom PNG Brush Tips */}
        <div className="pt-2 border-t border-white/10 space-y-2">
          <div className="flex items-center justify-between gap-1.5 flex-wrap">
            <span className="text-[10.5px] font-semibold text-zinc-300">Custom PNG Brushes</span>
            <div className="flex items-center gap-1">
              {canUseSelectedPngLayer && onUseSelectedPngAsBrush && (
                <button
                  type="button"
                  onClick={onUseSelectedPngAsBrush}
                  className="px-2 py-0.5 text-[10px] font-medium bg-sky-500/20 hover:bg-sky-500 text-sky-200 hover:text-zinc-950 border border-sky-400/40 rounded transition-colors"
                  title="Capture the currently selected PNG/Image layer as a reusable custom brush tip"
                >
                  Use Layer
                </button>
              )}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium bg-white/10 hover:bg-[#E5A93C] hover:text-[#0D0D0F] text-zinc-100 rounded transition-colors"
              >
                <Upload className="w-3 h-3" /> Load PNG
              </button>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onAddCustomBrushes(e.target.files);
                }
                e.target.value = '';
              }}
            />
          </div>

          <div className="grid grid-cols-2 gap-1 bg-[#111114] p-0.5 rounded border border-white/10 text-[9.5px]">
            <button
              type="button"
              onClick={() => onChange({ useCustomBrushColor: true })}
              className={`py-1 px-1.5 rounded-sm font-medium transition-colors ${
                settings.useCustomBrushColor
                  ? 'bg-[#E5A93C] text-[#0D0D0F]'
                  : 'text-zinc-400 hover:text-white'
              }`}
              title="Tints the PNG alpha silhouette with your Foreground Color"
            >
              Colorized Stamp
            </button>
            <button
              type="button"
              onClick={() => onChange({ useCustomBrushColor: false })}
              className={`py-1 px-1.5 rounded-sm font-medium transition-colors ${
                !settings.useCustomBrushColor
                  ? 'bg-[#E5A93C] text-[#0D0D0F]'
                  : 'text-zinc-400 hover:text-white'
              }`}
              title="Paints with original full-color RGBA PNG pixels"
            >
              Original Full-Color
            </button>
          </div>

          {customBrushes.length > 0 ? (
            <div className="grid grid-cols-3 gap-1.5">
              {customBrushes.map((cb) => {
                const active =
                  settings.presetId === 'custom' && settings.customBrushId === cb.id;
                return (
                  <div
                    key={cb.id}
                    className={`relative group flex flex-col items-center gap-1 p-1.5 rounded border cursor-pointer transition-colors ${
                      active
                        ? 'border-[#E5A93C] bg-[#E5A93C]/18 text-white'
                        : 'border-white/10 bg-[#141417] text-zinc-400 hover:bg-white/5'
                    }`}
                    onClick={() =>
                      onChange({
                        presetId: 'custom',
                        customBrushId: cb.id,
                        customBrushSrc: cb.src,
                        customBrushName: cb.name,
                      })
                    }
                    title={cb.name}
                  >
                    <img
                      src={cb.src}
                      alt={cb.name}
                      className="w-8 h-8 object-contain alpha-checker rounded-[2px]"
                    />
                    <span className="text-[8.5px] truncate w-full text-center">{cb.name}</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteCustomBrush(cb.id);
                      }}
                      className="absolute -top-1 -right-1 p-0.5 rounded-full bg-rose-600 text-white opacity-0 group-hover:opacity-100 transition-opacity"
                      title="Remove brush"
                    >
                      <Trash2 className="w-2.5 h-2.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-[10px] text-zinc-500 text-center py-2 border border-dashed border-white/10 rounded">
              Load any transparent .PNG to paint with it
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
