import React, { useEffect, useRef, useState } from 'react';
import {
  ClipboardCopy,
  ClipboardPaste,
  Eraser,
  Layers,
  Loader2,
  Minus,
  Plus,
  Redo2,
  RotateCcw,
  Scissors,
  Sparkles,
  Undo2,
  Upload,
  Wand2,
} from 'lucide-react';
import { preloadPassportBgEngine } from '../utils/bgRemoval';
import {
  PFIX_COLOR_GRADINGS,
  PFIX_PHOTO_EFFECTS,
  PFixColorGrading,
  PFixPhotoEffect,
  PFixSettings,
} from '../utils/pfixEngine';
import {
  DEFAULT_SKIN_FIX,
  SKIN_FIX_PRESETS,
  SkinFixSettings,
} from '../utils/skinFixEngine';

export type PFixInteractiveTool =
  | 'none'
  | 'patch'
  | 'blemish'
  | 'bg_erase'
  | 'bg_restore';

interface PFixPanelProps {
  hasTargetPhoto: boolean;
  targetName: string | null;
  settings: PFixSettings;
  canUndo: boolean;
  canRedo: boolean;
  hasCopied: boolean;
  isBusy: boolean;
  interactiveTool: PFixInteractiveTool;
  brushSize: number;
  brushFeather: number;
  onChangeInteractiveTool: (tool: PFixInteractiveTool) => void;
  onChangeBrushSize: (size: number) => void;
  onChangeBrushFeather: (feather: number) => void;
  onApplyPatch: (updater: (prev: PFixSettings) => PFixSettings, label?: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  onRevert: () => void;
  onCopy: () => void;
  onPaste: () => void;
  onBatchProcess: () => void;
  onLoadCubeLut: (file: File) => void;
  onApplySkinFix?: (settings: SkinFixSettings) => void;
}

const PFixPanelInner: React.FC<PFixPanelProps> = ({
  hasTargetPhoto,
  targetName,
  settings,
  canUndo,
  canRedo,
  hasCopied,
  isBusy,
  interactiveTool,
  brushSize,
  brushFeather,
  onChangeInteractiveTool,
  onChangeBrushSize,
  onChangeBrushFeather,
  onApplyPatch,
  onUndo,
  onRedo,
  onRevert,
  onCopy,
  onPaste,
  onBatchProcess,
  onLoadCubeLut,
  onApplySkinFix,
}) => {
  const [mode, setMode] = useState<'correction' | 'retouch' | 'bg' | 'skin'>('correction');
  const [skinSettings, setSkinSettings] = useState<SkinFixSettings>(DEFAULT_SKIN_FIX);
  const lutInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (mode === 'bg') {
      preloadPassportBgEngine();
    }
  }, [mode]);

  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

  const actionBtn =
    'px-2 py-1 text-[10.5px] font-medium rounded-[3px] bg-[#232329] hover:bg-[#2f2f38] active:bg-[#E5A93C] active:text-[#0D0D0F] border border-white/10 hover:border-[#E5A93C]/60 text-zinc-100 transition-colors whitespace-nowrap disabled:opacity-35 disabled:pointer-events-none';

  const matrixBtn =
    'px-1.5 py-0.5 text-[10px] font-mono-tabular font-semibold rounded-[2px] bg-[#202026] hover:bg-[#E5A93C] hover:text-[#0D0D0F] border border-white/10 text-zinc-200 transition-colors disabled:opacity-35 disabled:pointer-events-none';

  const disabled = !hasTargetPhoto;

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#141417] text-zinc-200 overflow-hidden">
      <input
        ref={lutInputRef}
        type="file"
        accept=".cube"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            onLoadCubeLut(f);
            e.target.value = '';
          }
        }}
      />

      {/* Top Mode Switcher & Utility Strip */}
      <div className="h-8 shrink-0 flex items-center justify-between gap-2 px-3 border-b border-white/8 bg-[#18181d] overflow-x-auto">
        <div className="flex items-center gap-1 shrink-0">
          {(
            [
              ['correction', 'Image Correction'],
              ['retouch', 'Retouching'],
              ['bg', 'BG Remove'],
              ['skin', 'Skin FIX'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setMode(id);
                if (id === 'correction' && interactiveTool !== 'patch') {
                  onChangeInteractiveTool('none');
                }
                if (id === 'retouch' && interactiveTool !== 'blemish') {
                  onChangeInteractiveTool('none');
                }
                if (id === 'bg' && interactiveTool !== 'bg_erase' && interactiveTool !== 'bg_restore') {
                  onChangeInteractiveTool('none');
                }
              }}
              className={`px-2.5 py-1 text-[10.5px] font-semibold rounded-[3px] border transition-colors whitespace-nowrap ${
                mode === id
                  ? 'bg-[#E5A93C] text-[#0D0D0F] border-[#E5A93C]'
                  : 'bg-[#121215] text-zinc-300 border-white/10 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}

          <span className="ml-2 text-[10px] font-mono-tabular text-zinc-400 truncate max-w-[180px]">
            {hasTargetPhoto ? `Target: ${targetName || 'Photo'}` : 'Select a photo layer'}
            {isBusy && ' · Processing…'}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={disabled || !canUndo}
            onClick={onUndo}
            className="flex items-center gap-1 px-2 py-0.5 text-[10px] rounded bg-[#202026] hover:bg-white/15 border border-white/10 text-zinc-200 disabled:opacity-35"
            title="Undo last P-Fix step on this photo"
          >
            <Undo2 className="w-3 h-3" /> Undo
          </button>
          <button
            type="button"
            disabled={disabled || !canRedo}
            onClick={onRedo}
            className="flex items-center gap-1 px-2 py-0.5 text-[10px] rounded bg-[#202026] hover:bg-white/15 border border-white/10 text-zinc-200 disabled:opacity-35"
            title="Redo last undone P-Fix step on this photo"
          >
            <Redo2 className="w-3 h-3" /> Redo
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={onRevert}
            className="flex items-center gap-1 px-2 py-0.5 text-[10px] rounded bg-[#202026] hover:bg-rose-500/25 border border-white/10 text-zinc-200 disabled:opacity-35"
            title="Revert all P-Fix edits back to original"
          >
            <RotateCcw className="w-3 h-3" /> Revert
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={onCopy}
            className="flex items-center gap-1 px-2 py-0.5 text-[10px] rounded bg-[#202026] hover:bg-white/15 border border-white/10 text-zinc-200 disabled:opacity-35"
          >
            <ClipboardCopy className="w-3 h-3" /> Copy
          </button>
          <button
            type="button"
            disabled={disabled || !hasCopied}
            onClick={onPaste}
            className="flex items-center gap-1 px-2 py-0.5 text-[10px] rounded bg-[#202026] hover:bg-white/15 border border-white/10 text-zinc-200 disabled:opacity-35"
          >
            <ClipboardPaste className="w-3 h-3" /> Paste
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={onBatchProcess}
            className="flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded bg-emerald-500/18 hover:bg-emerald-500/30 border border-emerald-500/35 text-emerald-300 disabled:opacity-35"
            title="Apply current P-Fix settings to all photos on this sheet"
          >
            <Layers className="w-3 h-3" /> Batch Process
          </button>
        </div>
      </div>

      {/* Mode Body */}
      {mode === 'correction' ? (
        <div className="flex-1 min-h-0 px-3 py-1.5 flex flex-col justify-between gap-1.5 overflow-x-auto overflow-y-auto">
          {/* Row 1: 7 Quick Action Buttons */}
          <div className="grid grid-cols-7 gap-1 min-w-[780px]">
            <button
              type="button"
              disabled={disabled}
              onClick={() =>
                onApplyPatch(
                  (p) => ({ ...p, oneClickFinish: clamp(p.oneClickFinish + 1, 0, 3) }),
                  'OneClick Finish'
                )
              }
              className={`${actionBtn} bg-[#E5A93C]/20 border-[#E5A93C]/45 text-[#f6cf7e] font-semibold`}
            >
              OneClick Finish
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() =>
                onApplyPatch((p) => ({ ...p, smooth: clamp(p.smooth + 28, 0, 100) }), 'Auto Smooth')
              }
              className={actionBtn}
            >
              Auto Smooth
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() =>
                onApplyPatch(
                  (p) => ({ ...p, autoLight: clamp(p.autoLight + 1, 0, 3) }),
                  'Auto Light'
                )
              }
              className={actionBtn}
            >
              Auto Light
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() =>
                onApplyPatch(
                  (p) => ({ ...p, autoColor: clamp(p.autoColor + 1, 0, 3) }),
                  'Auto Color'
                )
              }
              className={actionBtn}
            >
              Auto Color
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() =>
                onApplyPatch(
                  (p) => ({ ...p, brightness: clamp(p.brightness + 8, -100, 100) }),
                  'Light +'
                )
              }
              className={actionBtn}
            >
              Light +
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() =>
                onApplyPatch(
                  (p) => ({ ...p, brightness: clamp(p.brightness - 8, -100, 100) }),
                  'Light -'
                )
              }
              className={actionBtn}
            >
              Light -
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() =>
                onApplyPatch(
                  (p) => ({ ...p, shadows: clamp(p.shadows + 12, -100, 100) }),
                  'Shadow +'
                )
              }
              className={actionBtn}
            >
              Shadow +
            </button>
          </div>

          {/* Row 2: 7 Specialized Fix Buttons */}
          <div className="grid grid-cols-7 gap-1 min-w-[780px]">
            <button
              type="button"
              disabled={disabled}
              onClick={() =>
                onChangeInteractiveTool(interactiveTool === 'patch' ? 'none' : 'patch')
              }
              className={`${actionBtn} ${
                interactiveTool === 'patch'
                  ? '!bg-sky-500 !text-zinc-950 !border-sky-300 font-bold'
                  : ''
              }`}
              title="Interactive Spot/Patch Healing Brush ([ and ] resize)"
            >
              Patch Remove
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() =>
                onApplyPatch(
                  (p) => ({ ...p, underLightFix: clamp(p.underLightFix + 1, 0, 3) }),
                  'Under Light Fix'
                )
              }
              className={actionBtn}
            >
              Under Light Fix
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() =>
                onApplyPatch(
                  (p) => ({ ...p, overLightFix: clamp(p.overLightFix + 1, 0, 3) }),
                  'Over Light Fix'
                )
              }
              className={actionBtn}
            >
              Over Light Fix
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() =>
                onApplyPatch(
                  (p) => ({ ...p, photoBoost: clamp(p.photoBoost + 1, 0, 3) }),
                  'Photo Boost'
                )
              }
              className={actionBtn}
            >
              Photo Boost
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() =>
                onApplyPatch(
                  (p) => ({ ...p, noiseReduce: clamp(p.noiseReduce + 1, 0, 3) }),
                  'Noise Reduce'
                )
              }
              className={actionBtn}
            >
              Noise Reduce
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() =>
                onApplyPatch(
                  (p) => ({ ...p, faceLight: clamp(p.faceLight + 1, -3, 5) }),
                  'Face Light +'
                )
              }
              className={actionBtn}
            >
              Face Light
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={onBatchProcess}
              className={`${actionBtn} border-emerald-500/35 text-emerald-300`}
            >
              Batch Process
            </button>
          </div>

          {/* 5-Column Fine-Tuning Matrix */}
          <div className="flex items-stretch gap-2 min-w-[780px]">
            {/* 1. Exposure (2x3) */}
            <div className="bg-[#1a1a20] border border-white/8 rounded px-2 py-1 flex flex-col gap-1">
              <div className="text-[9px] uppercase tracking-wider text-zinc-400 font-semibold flex justify-between">
                <span>Exposure</span>
                <span className="font-mono-tabular text-[#E5A93C]">
                  {settings.exposure > 0 ? `+${settings.exposure}` : settings.exposure}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-0.5">
                {[1, 2, 3, -1, -2, -3].map((v) => (
                  <button
                    key={v}
                    type="button"
                    disabled={disabled}
                    onClick={() =>
                      onApplyPatch(
                        (p) => ({ ...p, exposure: clamp(p.exposure + v, -4, 4) }),
                        `Exposure ${v > 0 ? '+' : ''}${v}`
                      )
                    }
                    className={matrixBtn}
                  >
                    {v > 0 ? `+${v}` : v}
                  </button>
                ))}
              </div>
            </div>

            {/* 2. Color +/- (2x6 RGB & CMY) */}
            <div className="bg-[#1a1a20] border border-white/8 rounded px-2 py-1 flex flex-col gap-1 flex-1">
              <div className="text-[9px] uppercase tracking-wider text-zinc-400 font-semibold">
                Color +/- (RGB &amp; CMY)
              </div>
              <div className="grid grid-cols-6 gap-0.5">
                {(
                  [
                    ['R+', 'red', 6, 'text-rose-400'],
                    ['G+', 'green', 6, 'text-emerald-400'],
                    ['B+', 'blue', 6, 'text-sky-400'],
                    ['C+', 'cyan', 6, 'text-cyan-300'],
                    ['M+', 'magenta', 6, 'text-fuchsia-300'],
                    ['Y+', 'yellow', 6, 'text-yellow-300'],
                    ['R-', 'red', -6, 'text-rose-300/80'],
                    ['G-', 'green', -6, 'text-emerald-300/80'],
                    ['B-', 'blue', -6, 'text-sky-300/80'],
                    ['C-', 'cyan', -6, 'text-cyan-200/80'],
                    ['M-', 'magenta', -6, 'text-fuchsia-200/80'],
                    ['Y-', 'yellow', -6, 'text-yellow-200/80'],
                  ] as const
                ).map(([lbl, key, step, cls]) => (
                  <button
                    key={lbl}
                    type="button"
                    disabled={disabled}
                    onClick={() =>
                      onApplyPatch(
                        (p) => ({ ...p, [key]: clamp(p[key] + step, -60, 60) }),
                        `Color ${lbl}`
                      )
                    }
                    className={`${matrixBtn} ${cls}`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            {/* 3. Color Cast Remove (2x2) */}
            <div className="bg-[#1a1a20] border border-white/8 rounded px-2 py-1 flex flex-col gap-1">
              <div className="text-[9px] uppercase tracking-wider text-zinc-400 font-semibold">
                Cast Remove
              </div>
              <div className="grid grid-cols-2 gap-0.5">
                {(
                  [
                    ['Red', 'castRed', 'text-rose-300'],
                    ['Yellow', 'castYellow', 'text-yellow-300'],
                    ['Green', 'castGreen', 'text-emerald-300'],
                    ['Blue', 'castBlue', 'text-sky-300'],
                  ] as const
                ).map(([lbl, key, cls]) => (
                  <button
                    key={lbl}
                    type="button"
                    disabled={disabled}
                    onClick={() =>
                      onApplyPatch(
                        (p) => ({ ...p, [key]: clamp(p[key] + 1, 0, 5) }),
                        `Remove ${lbl} cast`
                      )
                    }
                    className={`${matrixBtn} ${cls}`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            {/* 4. Brght / Con / Sat +/- (2x3) */}
            <div className="bg-[#1a1a20] border border-white/8 rounded px-2 py-1 flex flex-col gap-1">
              <div className="text-[9px] uppercase tracking-wider text-zinc-400 font-semibold">
                Brght / Con / Sat
              </div>
              <div className="grid grid-cols-3 gap-0.5">
                {(
                  [
                    ['Bright+', 'brightness', 6],
                    ['Cont+', 'contrast', 8],
                    ['Sat+', 'saturation', 10],
                    ['Bright-', 'brightness', -6],
                    ['Cont-', 'contrast', -8],
                    ['Sat-', 'saturation', -10],
                  ] as const
                ).map(([lbl, key, step]) => (
                  <button
                    key={lbl}
                    type="button"
                    disabled={disabled}
                    onClick={() =>
                      onApplyPatch(
                        (p) => ({ ...p, [key]: clamp(p[key] + step, -100, 100) }),
                        lbl
                      )
                    }
                    className={matrixBtn}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            {/* 5. Color Temp (2x1) */}
            <div className="bg-[#1a1a20] border border-white/8 rounded px-2 py-1 flex flex-col gap-1">
              <div className="text-[9px] uppercase tracking-wider text-zinc-400 font-semibold flex justify-between gap-2">
                <span>Temp</span>
                <span className="font-mono-tabular text-[#E5A93C]">{settings.temperature}</span>
              </div>
              <div className="flex flex-col gap-0.5">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() =>
                    onApplyPatch(
                      (p) => ({ ...p, temperature: clamp(p.temperature + 10, -100, 100) }),
                      'Warm +'
                    )
                  }
                  className={`${matrixBtn} text-amber-300`}
                >
                  Warm +
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() =>
                    onApplyPatch(
                      (p) => ({ ...p, temperature: clamp(p.temperature - 10, -100, 100) }),
                      'Cool +'
                    )
                  }
                  className={`${matrixBtn} text-cyan-300`}
                >
                  Cool +
                </button>
              </div>
            </div>
          </div>

          {/* Bottom strip: Photo Effect, Color Grading, LUT */}
          <div className="flex items-center gap-3 min-w-[780px] text-[10.5px]">
            <label className="flex items-center gap-1.5">
              <span className="text-zinc-400">Photo Effect</span>
              <select
                disabled={disabled}
                value={settings.photoEffect}
                onChange={(e) =>
                  onApplyPatch(
                    (p) => ({ ...p, photoEffect: e.target.value as PFixPhotoEffect }),
                    'Photo Effect'
                  )
                }
                className="px-1.5 py-0.5 rounded bg-[#202026] border border-white/12 text-zinc-100 outline-none"
              >
                {PFIX_PHOTO_EFFECTS.map((fx) => (
                  <option key={fx.id} value={fx.id}>
                    {fx.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center gap-1.5">
              <span className="text-zinc-400">Color Grading</span>
              <select
                disabled={disabled}
                value={settings.colorGrading}
                onChange={(e) =>
                  onApplyPatch(
                    (p) => ({ ...p, colorGrading: e.target.value as PFixColorGrading }),
                    'Color Grading'
                  )
                }
                className="px-1.5 py-0.5 rounded bg-[#202026] border border-white/12 text-zinc-100 outline-none"
              >
                {PFIX_COLOR_GRADINGS.map((cg) => (
                  <option key={cg.id} value={cg.id}>
                    {cg.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                disabled={disabled}
                onClick={() => lutInputRef.current?.click()}
                className="flex items-center gap-1 px-2.5 py-0.5 rounded bg-[#22222a] hover:bg-[#E5A93C] hover:text-[#0D0D0F] border border-white/15 text-zinc-100 font-semibold disabled:opacity-35"
              >
                <Upload className="w-3 h-3" />
                {settings.lutName ? settings.lutName.slice(0, 16) : 'LUT (.cube)'}
              </button>
              {settings.lutName && (
                <>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={settings.lutIntensity}
                    onChange={(e) =>
                      onApplyPatch(
                        (p) => ({ ...p, lutIntensity: Number(e.target.value) }),
                        'LUT Intensity'
                      )
                    }
                    className="studio-slider w-20"
                  />
                  <span className="font-mono-tabular text-[10px] text-[#E5A93C] w-7">
                    {settings.lutIntensity}%
                  </span>
                  <button
                    type="button"
                    onClick={() => onApplyPatch((p) => ({ ...p, lutName: null }), 'Clear LUT')}
                    className="text-[10px] text-zinc-400 hover:text-rose-400"
                  >
                    Clear
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      ) : mode === 'retouch' ? (
        <div className="flex-1 min-h-0 px-4 py-2.5 grid grid-cols-3 gap-3 overflow-y-auto">
          {/* Portraiture Smooth */}
          <div className="bg-[#1a1a20] border border-white/8 rounded p-2.5 flex flex-col gap-2">
            <div className="flex items-center justify-between text-[11px] font-semibold">
              <span className="flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#E5A93C]" />
                Portraiture Smooth
              </span>
              <span className="font-mono-tabular text-[#E5A93C]">{settings.smooth}%</span>
            </div>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  ['Low', 25],
                  ['Medium', 55],
                  ['High', 85],
                ] as const
              ).map(([lbl, val]) => (
                <button
                  key={lbl}
                  type="button"
                  disabled={disabled}
                  onClick={() => onApplyPatch((p) => ({ ...p, smooth: val }), `Smooth ${lbl}`)}
                  className={`${matrixBtn} ${settings.smooth === val ? '!bg-[#E5A93C] !text-[#0D0D0F]' : ''}`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <input
              type="range"
              min={0}
              max={100}
              disabled={disabled}
              value={settings.smooth}
              onChange={(e) => onApplyPatch((p) => ({ ...p, smooth: Number(e.target.value) }), 'Smooth')}
              className="studio-slider w-full"
            />
          </div>

          {/* Skin Tone Evenness / Teeth & Eye Whiten / Sharpen */}
          <div className="bg-[#1a1a20] border border-white/8 rounded p-2.5 flex flex-col justify-between gap-2">
            {(
              [
                ['Skin Tone Evenness', 'skinEvenness', 12],
                ['Teeth & Eye Whiten', 'teethWhiten', 15],
                ['Sharpen / Eye Detail', 'sharpen', 12],
              ] as const
            ).map(([label, key, step]) => (
              <div key={key} className="flex items-center gap-2 text-[10.5px]">
                <span className="flex-1 truncate text-zinc-300">{label}</span>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() =>
                    onApplyPatch((p) => ({ ...p, [key]: clamp(p[key] - step, 0, 100) }), label)
                  }
                  className="p-1 rounded bg-[#24242c] hover:bg-[#E5A93C] hover:text-[#0D0D0F] disabled:opacity-35"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <span className="w-8 text-center font-mono-tabular text-[#E5A93C]">
                  {settings[key]}
                </span>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() =>
                    onApplyPatch((p) => ({ ...p, [key]: clamp(p[key] + step, 0, 100) }), label)
                  }
                  className="p-1 rounded bg-[#24242c] hover:bg-[#E5A93C] hover:text-[#0D0D0F] disabled:opacity-35"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>

          {/* Blemish / Pimple Heal Brush */}
          <div className="bg-[#1a1a20] border border-white/8 rounded p-2.5 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between">
              <button
                type="button"
                disabled={disabled}
                onClick={() =>
                  onChangeInteractiveTool(interactiveTool === 'blemish' ? 'none' : 'blemish')
                }
                className={`flex items-center gap-1.5 px-3 py-1 rounded text-[11px] font-semibold border transition-colors ${
                  interactiveTool === 'blemish'
                    ? 'bg-sky-500 text-zinc-950 border-sky-300'
                    : 'bg-[#24242c] text-zinc-100 border-white/15 hover:border-[#E5A93C]'
                }`}
              >
                <Wand2 className="w-3.5 h-3.5" />
                {interactiveTool === 'blemish' ? 'Healing Brush ON' : 'Blemish / Pimple Heal'}
              </button>
              <span className="text-[10px] font-mono-tabular text-zinc-400">
                {settings.healPatches.length} patch(es)
              </span>
            </div>
            <div className="flex items-center gap-2 text-[10.5px]">
              <span className="w-16 text-zinc-400">Brush Size</span>
              <button
                type="button"
                onClick={() => onChangeBrushSize(Math.max(8, brushSize - 6))}
                className="p-1 rounded bg-[#24242c] hover:bg-white/15"
              >
                <Minus className="w-3 h-3" />
              </button>
              <span className="flex-1 text-center font-mono-tabular text-zinc-100">
                {brushSize}px
              </span>
              <button
                type="button"
                onClick={() => onChangeBrushSize(Math.min(180, brushSize + 6))}
                className="p-1 rounded bg-[#24242c] hover:bg-white/15"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
            <div className="flex items-center gap-2 text-[10.5px]">
              <span className="w-16 text-zinc-400">Feather</span>
              <button
                type="button"
                onClick={() => onChangeBrushFeather(Math.max(0, brushFeather - 10))}
                className="p-1 rounded bg-[#24242c] hover:bg-white/15"
              >
                <Minus className="w-3 h-3" />
              </button>
              <span className="flex-1 text-center font-mono-tabular text-zinc-100">
                {brushFeather}%
              </span>
              <button
                type="button"
                onClick={() => onChangeBrushFeather(Math.min(100, brushFeather + 10))}
                className="p-1 rounded bg-[#24242c] hover:bg-white/15"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
          </div>
        </div>
      ) : mode === 'bg' ? (
        <div className="flex-1 min-h-0 px-4 py-3 flex items-center gap-4 flex-wrap overflow-y-auto">
          <button
            type="button"
            disabled={disabled || isBusy}
            onClick={() => onApplyPatch((p) => ({ ...p, bgRemoved: true }), 'Auto Remove BG')}
            className="flex items-center gap-2 px-4 py-2 rounded bg-[#E5A93C] hover:bg-[#f0b951] text-[#0D0D0F] text-xs font-bold disabled:opacity-45"
          >
            {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Scissors className="w-4 h-4" />}
            {isBusy ? 'Removing BG…' : 'Auto Remove BG'}
          </button>

          <button
            type="button"
            disabled={disabled || isBusy}
            onClick={() => onApplyPatch((p) => ({ ...p, bgRemoved: true }), 'Auto Remove BG (HD)')}
            title="Re-run at higher 1280px resolution for intricate hair or bridal dupatta edges"
            className="flex items-center gap-1.5 px-3 py-2 rounded bg-[#202026] hover:bg-white/15 border border-white/15 text-[#E5A93C] text-[11px] font-semibold disabled:opacity-35"
          >
            <Sparkles className="w-3.5 h-3.5" />
            HD Re-Cut
          </button>

          <div className="flex items-center gap-2 bg-[#1a1a20] border border-white/10 rounded px-3 py-1.5 text-[11px]">
            <span className="text-zinc-400">Tolerance</span>
            <input
              type="range"
              min={8}
              max={90}
              disabled={disabled}
              value={settings.bgTolerance}
              onChange={(e) =>
                onApplyPatch(
                  (p) => ({ ...p, bgTolerance: Number(e.target.value), bgRemoved: true }),
                  'BG Tolerance'
                )
              }
              className="studio-slider w-24"
            />
            <span className="font-mono-tabular text-[#E5A93C] w-7">{settings.bgTolerance}</span>
          </div>

          <div className="flex items-center gap-1.5 bg-[#1a1a20] border border-white/10 rounded px-2.5 py-1.5 text-[11px]">
            <span className="text-zinc-400 mr-1">Feather Edge</span>
            <button
              type="button"
              disabled={disabled}
              onClick={() =>
                onApplyPatch(
                  (p) => ({ ...p, bgFeather: clamp(p.bgFeather - 2, 0, 32) }),
                  'Feather -'
                )
              }
              className="p-1 rounded bg-[#24242c] hover:bg-white/15 disabled:opacity-35"
            >
              <Minus className="w-3 h-3" />
            </button>
            <span className="w-8 text-center font-mono-tabular text-[#E5A93C]">
              {settings.bgFeather}px
            </span>
            <button
              type="button"
              disabled={disabled}
              onClick={() =>
                onApplyPatch(
                  (p) => ({ ...p, bgFeather: clamp(p.bgFeather + 2, 0, 32) }),
                  'Feather +'
                )
              }
              className="p-1 rounded bg-[#24242c] hover:bg-white/15 disabled:opacity-35"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={disabled}
              onClick={() =>
                onChangeInteractiveTool(interactiveTool === 'bg_erase' ? 'none' : 'bg_erase')
              }
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-[11px] font-semibold border transition-colors ${
                interactiveTool === 'bg_erase'
                  ? 'bg-rose-500 text-white border-rose-300'
                  : 'bg-[#202026] text-zinc-200 border-white/12 hover:border-rose-400'
              }`}
            >
              <Eraser className="w-3.5 h-3.5" />
              Erase Brush
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() =>
                onChangeInteractiveTool(interactiveTool === 'bg_restore' ? 'none' : 'bg_restore')
              }
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-[11px] font-semibold border transition-colors ${
                interactiveTool === 'bg_restore'
                  ? 'bg-emerald-500 text-zinc-950 border-emerald-300'
                  : 'bg-[#202026] text-zinc-200 border-white/12 hover:border-emerald-400'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              Restore Brush
            </button>
          </div>

          <button
            type="button"
            disabled={disabled || (!settings.bgRemoved && settings.bgStrokes.length === 0)}
            onClick={() =>
              onApplyPatch(
                (p) => ({ ...p, bgRemoved: false, bgStrokes: [] }),
                'Restore Original BG'
              )
            }
            className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-white/8 hover:bg-white/15 border border-white/15 text-[11px] font-medium text-zinc-200 disabled:opacity-35"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Restore Original BG
          </button>
        </div>
      ) : (
        <div className="flex-1 min-h-0 px-3 py-1.5 flex flex-col gap-1.5 overflow-x-auto overflow-y-auto">
          {/* Top Presets & Actions Row */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1">
              <span className="text-[10px] font-semibold text-[#E5A93C] mr-1">Skin FIX:</span>
              {SKIN_FIX_PRESETS.map((pr) => (
                <button
                  key={pr.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => setSkinSettings((prev) => ({ ...prev, ...pr.patch }))}
                  className={actionBtn}
                >
                  {pr.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={disabled}
                onClick={() => setSkinSettings((prev) => ({ ...prev, showMask: !prev.showMask }))}
                className={`px-2 py-1 text-[10px] font-semibold rounded border transition-colors ${
                  skinSettings.showMask
                    ? 'bg-cyan-500/25 border-cyan-400 text-cyan-200'
                    : 'bg-[#202026] border-white/10 text-zinc-300 hover:bg-white/10'
                }`}
                title="Preview auto-detected YCbCr + HSV skin mask (protects eyes, hair, jewelry)"
              >
                {skinSettings.showMask ? 'Hide Mask' : 'Show Mask'}
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => setSkinSettings(DEFAULT_SKIN_FIX)}
                className={actionBtn}
              >
                Reset
              </button>
              <button
                type="button"
                disabled={disabled || isBusy}
                onClick={() => onApplySkinFix?.({ ...skinSettings, showMask: false })}
                className="flex items-center gap-1 px-3 py-1 text-[10.5px] font-semibold rounded bg-[#E5A93C] hover:bg-[#f0b951] text-[#0D0D0F] disabled:opacity-35"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {isBusy ? 'Smoothing…' : 'Apply Skin FIX'}
              </button>
            </div>
          </div>

          {/* Portraiture Controls Grid */}
          <div className="grid grid-cols-5 gap-x-3 gap-y-1.5 text-[10px] min-w-[760px]">
            {(
              [
                ['Fine', 'fine', 0, 100],
                ['Medium', 'medium', 0, 100],
                ['Large', 'large', 0, 100],
                ['Feather', 'feather', 0, 100],
                ['Opacity', 'maskOpacity', 0, 100],
                ['Threshold', 'threshold', 0, 100],
                ['Texture', 'texture', 0, 100],
                ['Warmth', 'warmth', -50, 50],
                ['Brightness', 'brightness', -50, 50],
                ['Contrast', 'contrast', -50, 50],
              ] as const
            ).map(([label, key, min, max]) => {
              const val = skinSettings[key];
              return (
                <div key={key} className="flex items-center gap-1 bg-[#1b1b20] px-1.5 py-1 rounded border border-white/8">
                  <span className="text-zinc-400 w-12 shrink-0 truncate">{label}</span>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() =>
                      setSkinSettings((p) => ({ ...p, [key]: clamp(p[key] - 5, min, max) }))
                    }
                    className={matrixBtn}
                  >
                    −
                  </button>
                  <input
                    type="range"
                    min={min}
                    max={max}
                    disabled={disabled}
                    value={val}
                    onChange={(e) =>
                      setSkinSettings((p) => ({ ...p, [key]: Number(e.target.value) }))
                    }
                    className="studio-slider flex-1 min-w-0"
                  />
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() =>
                      setSkinSettings((p) => ({ ...p, [key]: clamp(p[key] + 5, min, max) }))
                    }
                    className={matrixBtn}
                  >
                    +
                  </button>
                  <span className="w-7 text-right font-mono-tabular text-[#E5A93C] shrink-0">
                    {val}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export const PFixPanel = React.memo(PFixPanelInner);
