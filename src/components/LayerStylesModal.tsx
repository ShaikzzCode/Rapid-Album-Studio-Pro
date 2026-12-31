import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import {
  AlbumLayer,
  BlendMode,
  LayerColorOverlay,
  LayerGlow,
  LayerGradientOverlay,
  LayerShadow,
  LayerStroke,
  PHOTOSHOP_BLEND_MODE_GROUPS,
  StrokePosition,
} from '../types/album';

interface LayerStylesModalProps {
  layer: AlbumLayer | null;
  open: boolean;
  onClose: () => void;
  onApply: (patch: Partial<AlbumLayer>) => void;
}

type StyleTab = 'shadow' | 'outerGlow' | 'innerGlow' | 'stroke' | 'colorOverlay' | 'gradientOverlay';

export const LayerStylesModal: React.FC<LayerStylesModalProps> = ({
  layer,
  open,
  onClose,
  onApply,
}) => {
  const [tab, setTab] = useState<StyleTab>('shadow');

  const initialStroke: LayerStroke = useMemo(
    () => layer?.stroke || { enabled: false, width: 4, color: '#ffffff', position: 'inside' },
    [layer]
  );
  const initialShadow: LayerShadow = useMemo(
    () =>
      layer?.shadow || {
        enabled: false,
        blur: 18,
        offsetX: 0,
        offsetY: 8,
        color: '#000000',
        opacity: 45,
      },
    [layer]
  );
  const initialOuterGlow: LayerGlow = useMemo(
    () => layer?.outerGlow || { enabled: false, color: '#E5A93C', opacity: 70, blur: 24, spread: 10 },
    [layer]
  );
  const initialInnerGlow: LayerGlow = useMemo(
    () => layer?.innerGlow || { enabled: false, color: '#ffffff', opacity: 50, blur: 16, spread: 0 },
    [layer]
  );
  const initialColorOverlay: LayerColorOverlay = useMemo(
    () =>
      layer?.colorOverlay || {
        enabled: false,
        color: '#E5A93C',
        opacity: 60,
        blendMode: 'normal',
      },
    [layer]
  );
  const initialGradOverlay: LayerGradientOverlay = useMemo(
    () =>
      layer?.gradientOverlay || {
        enabled: false,
        startColor: '#000000',
        endColor: 'rgba(0,0,0,0)',
        angle: 180,
        opacity: 60,
        blendMode: 'normal',
      },
    [layer]
  );

  if (!open || !layer) return null;

  const tabs: Array<{ id: StyleTab; label: string; enabled: boolean }> = [
    { id: 'shadow', label: 'Drop Shadow', enabled: initialShadow.enabled },
    { id: 'outerGlow', label: 'Outer Glow', enabled: initialOuterGlow.enabled },
    { id: 'innerGlow', label: 'Inner Glow', enabled: initialInnerGlow.enabled },
    { id: 'stroke', label: 'Stroke', enabled: initialStroke.enabled },
    { id: 'colorOverlay', label: 'Color Overlay', enabled: initialColorOverlay.enabled },
    { id: 'gradientOverlay', label: 'Gradient Overlay', enabled: initialGradOverlay.enabled },
  ];

  return (
    <div
      className="fixed inset-0 z-[9980] bg-black/55 flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-[500px] max-w-[95vw] rounded-lg bg-[#1b1b20] border border-white/15 shadow-2xl overflow-hidden text-zinc-100">
        <div className="px-4 py-2.5 bg-[#141418] border-b border-white/10 flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold">Layer Style (fx)</div>
            <div className="text-[10px] text-zinc-400 truncate max-w-[360px]">{layer.name}</div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-zinc-400 hover:text-white rounded hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex min-h-[290px]">
          {/* Left Styles List */}
          <div className="w-40 shrink-0 border-r border-white/10 bg-[#151519] py-2">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`w-full px-3 py-1.5 flex items-center gap-2 text-left text-[11px] transition-colors ${
                  tab === t.id
                    ? 'bg-[#E5A93C]/20 text-white font-semibold border-l-2 border-[#E5A93C]'
                    : 'text-zinc-300 hover:bg-white/5 border-l-2 border-transparent'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    t.enabled ? 'bg-[#E5A93C]' : 'bg-zinc-600'
                  }`}
                />
                <span className="truncate">{t.label}</span>
              </button>
            ))}
          </div>

          {/* Right Controls */}
          <div className="flex-1 p-4 space-y-3 text-[11px]">
            {tab === 'shadow' && (
              <>
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="flex items-center gap-2 font-semibold">
                    <input
                      type="checkbox"
                      checked={initialShadow.enabled}
                      onChange={(e) =>
                        onApply({
                          shadow: { ...initialShadow, enabled: e.target.checked },
                          effectsModified: true,
                        })
                      }
                      className="accent-[#E5A93C]"
                    />
                    Enable Drop Shadow
                  </span>
                  <input
                    type="color"
                    value={initialShadow.color}
                    onChange={(e) =>
                      onApply({
                        shadow: { ...initialShadow, color: e.target.value, enabled: true },
                        effectsModified: true,
                      })
                    }
                    className="w-6 h-5 rounded border border-white/20 bg-transparent"
                  />
                </label>
                <div className="space-y-2">
                  <label className="block space-y-1">
                    <div className="flex justify-between">
                      <span>Opacity</span>
                      <span className="font-mono-tabular text-[#E5A93C]">{initialShadow.opacity}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={initialShadow.opacity}
                      onChange={(e) =>
                        onApply({
                          shadow: { ...initialShadow, opacity: Number(e.target.value), enabled: true },
                          effectsModified: true,
                        })
                      }
                      className="studio-slider w-full"
                    />
                  </label>
                  <label className="block space-y-1">
                    <div className="flex justify-between">
                      <span>Blur / Size</span>
                      <span className="font-mono-tabular text-[#E5A93C]">{initialShadow.blur}px</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={initialShadow.blur}
                      onChange={(e) =>
                        onApply({
                          shadow: { ...initialShadow, blur: Number(e.target.value), enabled: true },
                          effectsModified: true,
                        })
                      }
                      className="studio-slider w-full"
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block space-y-1">
                      <div className="flex justify-between">
                        <span>Offset X</span>
                        <span className="font-mono-tabular">{initialShadow.offsetX}px</span>
                      </div>
                      <input
                        type="range"
                        min={-80}
                        max={80}
                        value={initialShadow.offsetX}
                        onChange={(e) =>
                          onApply({
                            shadow: { ...initialShadow, offsetX: Number(e.target.value), enabled: true },
                            effectsModified: true,
                          })
                        }
                        className="studio-slider w-full"
                      />
                    </label>
                    <label className="block space-y-1">
                      <div className="flex justify-between">
                        <span>Offset Y</span>
                        <span className="font-mono-tabular">{initialShadow.offsetY}px</span>
                      </div>
                      <input
                        type="range"
                        min={-80}
                        max={80}
                        value={initialShadow.offsetY}
                        onChange={(e) =>
                          onApply({
                            shadow: { ...initialShadow, offsetY: Number(e.target.value), enabled: true },
                            effectsModified: true,
                          })
                        }
                        className="studio-slider w-full"
                      />
                    </label>
                  </div>
                </div>
              </>
            )}

            {tab === 'outerGlow' && (
              <>
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="flex items-center gap-2 font-semibold">
                    <input
                      type="checkbox"
                      checked={initialOuterGlow.enabled}
                      onChange={(e) =>
                        onApply({
                          outerGlow: { ...initialOuterGlow, enabled: e.target.checked },
                          effectsModified: true,
                        })
                      }
                      className="accent-[#E5A93C]"
                    />
                    Enable Outer Glow
                  </span>
                  <input
                    type="color"
                    value={initialOuterGlow.color}
                    onChange={(e) =>
                      onApply({
                        outerGlow: { ...initialOuterGlow, color: e.target.value, enabled: true },
                        effectsModified: true,
                      })
                    }
                    className="w-6 h-5 rounded border border-white/20 bg-transparent"
                  />
                </label>
                <label className="block space-y-1">
                  <div className="flex justify-between">
                    <span>Opacity</span>
                    <span className="font-mono-tabular text-[#E5A93C]">{initialOuterGlow.opacity}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={initialOuterGlow.opacity}
                    onChange={(e) =>
                      onApply({
                        outerGlow: { ...initialOuterGlow, opacity: Number(e.target.value), enabled: true },
                        effectsModified: true,
                      })
                    }
                    className="studio-slider w-full"
                  />
                </label>
                <label className="block space-y-1">
                  <div className="flex justify-between">
                    <span>Size / Blur</span>
                    <span className="font-mono-tabular text-[#E5A93C]">{initialOuterGlow.blur}px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={120}
                    value={initialOuterGlow.blur}
                    onChange={(e) =>
                      onApply({
                        outerGlow: { ...initialOuterGlow, blur: Number(e.target.value), enabled: true },
                        effectsModified: true,
                      })
                    }
                    className="studio-slider w-full"
                  />
                </label>
              </>
            )}

            {tab === 'innerGlow' && (
              <>
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="flex items-center gap-2 font-semibold">
                    <input
                      type="checkbox"
                      checked={initialInnerGlow.enabled}
                      onChange={(e) =>
                        onApply({
                          innerGlow: { ...initialInnerGlow, enabled: e.target.checked },
                          effectsModified: true,
                        })
                      }
                      className="accent-[#E5A93C]"
                    />
                    Enable Inner Glow
                  </span>
                  <input
                    type="color"
                    value={initialInnerGlow.color}
                    onChange={(e) =>
                      onApply({
                        innerGlow: { ...initialInnerGlow, color: e.target.value, enabled: true },
                        effectsModified: true,
                      })
                    }
                    className="w-6 h-5 rounded border border-white/20 bg-transparent"
                  />
                </label>
                <label className="block space-y-1">
                  <div className="flex justify-between">
                    <span>Opacity</span>
                    <span className="font-mono-tabular text-[#E5A93C]">{initialInnerGlow.opacity}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={initialInnerGlow.opacity}
                    onChange={(e) =>
                      onApply({
                        innerGlow: { ...initialInnerGlow, opacity: Number(e.target.value), enabled: true },
                        effectsModified: true,
                      })
                    }
                    className="studio-slider w-full"
                  />
                </label>
                <label className="block space-y-1">
                  <div className="flex justify-between">
                    <span>Size / Blur</span>
                    <span className="font-mono-tabular text-[#E5A93C]">{initialInnerGlow.blur}px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={initialInnerGlow.blur}
                    onChange={(e) =>
                      onApply({
                        innerGlow: { ...initialInnerGlow, blur: Number(e.target.value), enabled: true },
                        effectsModified: true,
                      })
                    }
                    className="studio-slider w-full"
                  />
                </label>
              </>
            )}

            {tab === 'stroke' && (
              <>
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="flex items-center gap-2 font-semibold">
                    <input
                      type="checkbox"
                      checked={initialStroke.enabled}
                      onChange={(e) =>
                        onApply({
                          stroke: { ...initialStroke, enabled: e.target.checked },
                          effectsModified: true,
                        })
                      }
                      className="accent-[#E5A93C]"
                    />
                    Enable Stroke
                  </span>
                  <input
                    type="color"
                    value={initialStroke.color}
                    onChange={(e) =>
                      onApply({
                        stroke: { ...initialStroke, color: e.target.value, enabled: true },
                        effectsModified: true,
                      })
                    }
                    className="w-6 h-5 rounded border border-white/20 bg-transparent"
                  />
                </label>
                <label className="block space-y-1">
                  <div className="flex justify-between">
                    <span>Size</span>
                    <span className="font-mono-tabular text-[#E5A93C]">{initialStroke.width}px</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={60}
                    value={initialStroke.width}
                    onChange={(e) =>
                      onApply({
                        stroke: { ...initialStroke, width: Number(e.target.value), enabled: true },
                        effectsModified: true,
                      })
                    }
                    className="studio-slider w-full"
                  />
                </label>
                <div className="space-y-1">
                  <div className="text-zinc-400 text-[10px]">Position</div>
                  <div className="flex items-center gap-3">
                    {(['inside', 'center', 'outside'] as StrokePosition[]).map((pos) => (
                      <label key={pos} className="flex items-center gap-1.5 capitalize cursor-pointer">
                        <input
                          type="radio"
                          name="fx-stroke-pos"
                          checked={(initialStroke.position || 'inside') === pos}
                          onChange={() =>
                            onApply({
                              stroke: { ...initialStroke, position: pos, enabled: true },
                              effectsModified: true,
                            })
                          }
                          className="accent-[#E5A93C]"
                        />
                        {pos}
                      </label>
                    ))}
                  </div>
                </div>
              </>
            )}

            {tab === 'colorOverlay' && (
              <>
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="flex items-center gap-2 font-semibold">
                    <input
                      type="checkbox"
                      checked={initialColorOverlay.enabled}
                      onChange={(e) =>
                        onApply({
                          colorOverlay: { ...initialColorOverlay, enabled: e.target.checked },
                          effectsModified: true,
                        })
                      }
                      className="accent-[#E5A93C]"
                    />
                    Enable Color Overlay
                  </span>
                  <input
                    type="color"
                    value={initialColorOverlay.color}
                    onChange={(e) =>
                      onApply({
                        colorOverlay: { ...initialColorOverlay, color: e.target.value, enabled: true },
                        effectsModified: true,
                      })
                    }
                    className="w-6 h-5 rounded border border-white/20 bg-transparent"
                  />
                </label>
                <label className="block space-y-1">
                  <div className="flex justify-between">
                    <span>Opacity</span>
                    <span className="font-mono-tabular text-[#E5A93C]">{initialColorOverlay.opacity}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={initialColorOverlay.opacity}
                    onChange={(e) =>
                      onApply({
                        colorOverlay: {
                          ...initialColorOverlay,
                          opacity: Number(e.target.value),
                          enabled: true,
                        },
                        effectsModified: true,
                      })
                    }
                    className="studio-slider w-full"
                  />
                </label>
                <label className="flex items-center justify-between gap-2">
                  <span>Blend Mode</span>
                  <select
                    value={initialColorOverlay.blendMode}
                    onChange={(e) =>
                      onApply({
                        colorOverlay: {
                          ...initialColorOverlay,
                          blendMode: e.target.value as BlendMode,
                          enabled: true,
                        },
                        effectsModified: true,
                      })
                    }
                    className="bg-[#111115] border border-white/15 rounded px-2 py-1 text-[11px]"
                  >
                    {PHOTOSHOP_BLEND_MODE_GROUPS.map((grp) => (
                      <optgroup key={grp.label} label={grp.label}>
                        {grp.modes.map((m) => (
                          <option key={m.value} value={m.value}>
                            {m.label}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </label>
              </>
            )}

            {tab === 'gradientOverlay' && (
              <>
                <label className="flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={initialGradOverlay.enabled}
                    onChange={(e) =>
                      onApply({
                        gradientOverlay: { ...initialGradOverlay, enabled: e.target.checked },
                        effectsModified: true,
                      })
                    }
                    className="accent-[#E5A93C]"
                  />
                  Enable Gradient Overlay
                </label>
                <div className="flex items-center gap-4">
                  <label className="flex items-center gap-2">
                    <span>Start</span>
                    <input
                      type="color"
                      value={initialGradOverlay.startColor.startsWith('#') ? initialGradOverlay.startColor : '#000000'}
                      onChange={(e) =>
                        onApply({
                          gradientOverlay: {
                            ...initialGradOverlay,
                            startColor: e.target.value,
                            enabled: true,
                          },
                          effectsModified: true,
                        })
                      }
                      className="w-6 h-5 rounded border border-white/20 bg-transparent"
                    />
                  </label>
                  <label className="flex items-center gap-2">
                    <span>End</span>
                    <input
                      type="color"
                      value={initialGradOverlay.endColor.startsWith('#') ? initialGradOverlay.endColor : '#ffffff'}
                      onChange={(e) =>
                        onApply({
                          gradientOverlay: {
                            ...initialGradOverlay,
                            endColor: e.target.value,
                            enabled: true,
                          },
                          effectsModified: true,
                        })
                      }
                      className="w-6 h-5 rounded border border-white/20 bg-transparent"
                    />
                  </label>
                </div>
                <label className="block space-y-1">
                  <div className="flex justify-between">
                    <span>Angle</span>
                    <span className="font-mono-tabular text-[#E5A93C]">{initialGradOverlay.angle}°</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={360}
                    value={initialGradOverlay.angle}
                    onChange={(e) =>
                      onApply({
                        gradientOverlay: {
                          ...initialGradOverlay,
                          angle: Number(e.target.value),
                          enabled: true,
                        },
                        effectsModified: true,
                      })
                    }
                    className="studio-slider w-full"
                  />
                </label>
                <label className="block space-y-1">
                  <div className="flex justify-between">
                    <span>Opacity</span>
                    <span className="font-mono-tabular text-[#E5A93C]">{initialGradOverlay.opacity}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={initialGradOverlay.opacity}
                    onChange={(e) =>
                      onApply({
                        gradientOverlay: {
                          ...initialGradOverlay,
                          opacity: Number(e.target.value),
                          enabled: true,
                        },
                        effectsModified: true,
                      })
                    }
                    className="studio-slider w-full"
                  />
                </label>
              </>
            )}
          </div>
        </div>

        <div className="px-4 py-2.5 bg-[#141418] border-t border-white/10 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1 rounded text-xs font-semibold bg-[#E5A93C] hover:bg-[#f0b951] text-[#0D0D0F]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
