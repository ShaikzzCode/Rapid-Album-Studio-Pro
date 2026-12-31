import React, { useEffect, useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { HueSaturationAdjustment } from '../types/album';

interface HueSaturationModalProps {
  open: boolean;
  layerName: string;
  initial: HueSaturationAdjustment;
  onLiveChange: (value: HueSaturationAdjustment | null) => void;
  onConfirm: (value: HueSaturationAdjustment) => void;
  onCancel: () => void;
}

const ZERO_HS: HueSaturationAdjustment = {
  hue: 0,
  saturation: 0,
  lightness: 0,
  colorize: false,
};

export const HueSaturationModal: React.FC<HueSaturationModalProps> = ({
  open,
  layerName,
  initial,
  onLiveChange,
  onConfirm,
  onCancel,
}) => {
  const [values, setValues] = useState<HueSaturationAdjustment>(initial);
  const [preview, setPreview] = useState(true);

  useEffect(() => {
    if (open) {
      setValues({
        hue: initial.hue ?? 0,
        saturation: initial.saturation ?? 0,
        lightness: initial.lightness ?? 0,
        colorize: Boolean(initial.colorize),
      });
      setPreview(true);
    }
  }, [open, initial]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      } else if (e.key === 'Enter' && (e.target as HTMLElement)?.tagName !== 'BUTTON') {
        e.preventDefault();
        onConfirm(values);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel, onConfirm, values]);

  if (!open) return null;

  const update = (patch: Partial<HueSaturationAdjustment>) => {
    const next = { ...values, ...patch };
    setValues(next);
    onLiveChange(preview ? next : initial);
  };

  const togglePreview = (checked: boolean) => {
    setPreview(checked);
    onLiveChange(checked ? values : null);
  };

  const handleReset = () => {
    setValues(ZERO_HS);
    if (preview) onLiveChange(ZERO_HS);
  };

  return (
    <div
      className="fixed top-20 right-[330px] z-50 w-[340px] bg-[#26262b] border border-white/20 rounded-md shadow-[0_20px_50px_rgba(0,0,0,0.82)] text-zinc-200 select-none"
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-3.5 py-2 border-b border-white/10 bg-[#1e1e23] rounded-t-md">
        <div className="flex flex-col min-w-0">
          <span className="text-xs font-semibold text-white">Hue/Saturation</span>
          <span className="text-[10px] text-zinc-400 truncate max-w-[240px]">
            Layer: {layerName}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={handleReset}
            title="Reset sliders"
            className="p-1 rounded text-zinc-400 hover:text-white hover:bg-white/10"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onCancel}
            title="Cancel (Esc)"
            className="p-1 rounded text-zinc-400 hover:text-white hover:bg-white/10"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Sliders */}
      <div className="p-3.5 space-y-3.5 text-[11px]">
        {/* Hue */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-zinc-300 font-medium">Hue</label>
            <div className="flex items-center gap-1">
              <input
                type="number"
                min={-180}
                max={180}
                value={values.hue}
                onChange={(e) =>
                  update({ hue: Math.max(-180, Math.min(180, Number(e.target.value) || 0)) })
                }
                className="w-14 px-1.5 py-0.5 text-[10.5px] font-mono-tabular bg-[#141417] border border-white/15 rounded text-right text-white outline-none focus:border-[#E5A93C]"
              />
              <span className="text-[10px] text-zinc-400 w-3">°</span>
            </div>
          </div>
          <div
            className="h-2.5 rounded-sm relative flex items-center"
            style={{
              background:
                'linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%)',
            }}
          >
            <input
              type="range"
              min={-180}
              max={180}
              value={values.hue}
              onChange={(e) => update({ hue: Number(e.target.value) })}
              className="w-full appearance-none bg-transparent cursor-pointer accent-white h-2.5"
            />
          </div>
        </div>

        {/* Saturation */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-zinc-300 font-medium">Saturation</label>
            <div className="flex items-center gap-1">
              <input
                type="number"
                min={-100}
                max={100}
                value={values.saturation}
                onChange={(e) =>
                  update({
                    saturation: Math.max(-100, Math.min(100, Number(e.target.value) || 0)),
                  })
                }
                className="w-14 px-1.5 py-0.5 text-[10.5px] font-mono-tabular bg-[#141417] border border-white/15 rounded text-right text-white outline-none focus:border-[#E5A93C]"
              />
              <span className="text-[10px] text-zinc-400 w-3">%</span>
            </div>
          </div>
          <div
            className="h-2.5 rounded-sm relative flex items-center"
            style={{
              background: 'linear-gradient(to right, #6b7280 0%, #e5a93c 55%, #ff2e55 100%)',
            }}
          >
            <input
              type="range"
              min={-100}
              max={100}
              value={values.saturation}
              onChange={(e) => update({ saturation: Number(e.target.value) })}
              className="w-full appearance-none bg-transparent cursor-pointer accent-white h-2.5"
            />
          </div>
        </div>

        {/* Lightness */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-zinc-300 font-medium">Lightness</label>
            <div className="flex items-center gap-1">
              <input
                type="number"
                min={-100}
                max={100}
                value={values.lightness}
                onChange={(e) =>
                  update({
                    lightness: Math.max(-100, Math.min(100, Number(e.target.value) || 0)),
                  })
                }
                className="w-14 px-1.5 py-0.5 text-[10.5px] font-mono-tabular bg-[#141417] border border-white/15 rounded text-right text-white outline-none focus:border-[#E5A93C]"
              />
              <span className="text-[10px] text-zinc-400 w-3">%</span>
            </div>
          </div>
          <div
            className="h-2.5 rounded-sm relative flex items-center"
            style={{
              background: 'linear-gradient(to right, #000000 0%, #808080 50%, #ffffff 100%)',
            }}
          >
            <input
              type="range"
              min={-100}
              max={100}
              value={values.lightness}
              onChange={(e) => update({ lightness: Number(e.target.value) })}
              className="w-full appearance-none bg-transparent cursor-pointer accent-white h-2.5"
            />
          </div>
        </div>

        {/* Options + Buttons */}
        <div className="flex items-center justify-between pt-1.5 border-t border-white/10">
          <div className="flex items-center gap-4">
            <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-zinc-300">
              <input
                type="checkbox"
                checked={Boolean(values.colorize)}
                onChange={(e) => update({ colorize: e.target.checked })}
                className="accent-[#E5A93C] w-3.5 h-3.5"
              />
              Colorize
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-zinc-300">
              <input
                type="checkbox"
                checked={preview}
                onChange={(e) => togglePreview(e.target.checked)}
                className="accent-[#E5A93C] w-3.5 h-3.5"
              />
              Preview
            </label>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            onClick={onCancel}
            className="px-3 py-1 text-[11px] rounded bg-white/8 hover:bg-white/15 text-zinc-200 border border-white/12 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={() => onConfirm(values)}
            className="px-4 py-1 text-[11px] font-semibold rounded bg-[#E5A93C] hover:bg-[#f0b951] text-[#0D0D0F] transition-colors"
          >
            OK
          </button>
        </div>
      </div>
    </div>
  );
};
