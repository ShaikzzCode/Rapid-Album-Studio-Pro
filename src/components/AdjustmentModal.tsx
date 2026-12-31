import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, RotateCcw } from 'lucide-react';
import { AdjustmentLayerConfig, AdjustmentType, AlbumLayer } from '../types/album';
import {
  Histogram256,
  buildCurveLut256,
  computeImageHistogram256,
} from '../utils/adjustmentLut';

interface AdjustmentModalProps {
  layer: AlbumLayer | null;
  previewImageSrc?: string | null;
  open: boolean;
  onClose: () => void;
  onUpdate: (next: AdjustmentLayerConfig) => void;
}

export const ADJUSTMENT_LABELS: Record<AdjustmentType, string> = {
  'brightness-contrast': 'Brightness / Contrast',
  levels: 'Levels',
  curves: 'Curves',
  exposure: 'Exposure',
  vibrance: 'Vibrance',
  'hue-saturation': 'Hue / Saturation',
  'color-balance': 'Color Balance',
  'black-white': 'Black & White',
  'photo-filter': 'Photo Filter',
};

const CURVE_PRESETS: Array<{ label: string; pts: Array<{ x: number; y: number }> }> = [
  {
    label: 'Linear',
    pts: [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ],
  },
  {
    label: 'Med Contrast',
    pts: [
      { x: 0, y: 0 },
      { x: 0.25, y: 0.21 },
      { x: 0.5, y: 0.5 },
      { x: 0.75, y: 0.79 },
      { x: 1, y: 1 },
    ],
  },
  {
    label: 'Strong Contrast',
    pts: [
      { x: 0, y: 0 },
      { x: 0.25, y: 0.16 },
      { x: 0.5, y: 0.5 },
      { x: 0.75, y: 0.84 },
      { x: 1, y: 1 },
    ],
  },
  {
    label: 'Cross Process',
    pts: [
      { x: 0, y: 0.08 },
      { x: 0.28, y: 0.2 },
      { x: 0.72, y: 0.82 },
      { x: 1, y: 0.94 },
    ],
  },
];

const PHOTO_FILTER_PRESETS: Array<{
  id: 'warming85' | 'cooling80' | 'sepia';
  label: string;
  color: string;
}> = [
  { id: 'warming85', label: 'Warming (85)', color: '#EC8A00' },
  { id: 'cooling80', label: 'Cooling (80)', color: '#006DFF' },
  { id: 'sepia', label: 'Sepia', color: '#AC7A33' },
];

const HistogramBackdrop: React.FC<{
  hist: Histogram256 | null;
  channel?: 'rgb' | 'r' | 'g' | 'b';
  width: number;
  height: number;
}> = ({ hist, channel = 'rgb', width, height }) => {
  const path = useMemo(() => {
    if (!hist) return '';
    const arr =
      channel === 'r' ? hist.r : channel === 'g' ? hist.g : channel === 'b' ? hist.b : hist.lum;
    let d = `M 0 ${height}`;
    for (let i = 0; i < 256; i++) {
      const x = (i / 255) * width;
      const y = height - (arr[i] / Math.max(1, hist.maxBin)) * (height * 0.9);
      d += ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
    }
    return `${d} L ${width} ${height} Z`;
  }, [hist, channel, width, height]);

  if (!path) return null;
  const fill =
    channel === 'r'
      ? 'rgba(248,113,113,0.32)'
      : channel === 'g'
      ? 'rgba(74,222,128,0.3)'
      : channel === 'b'
      ? 'rgba(96,165,250,0.32)'
      : 'rgba(212,212,216,0.22)';
  return <path d={path} fill={fill} />;
};

export const AdjustmentModal: React.FC<AdjustmentModalProps> = ({
  layer,
  previewImageSrc,
  open,
  onClose,
  onUpdate,
}) => {
  const [hist, setHist] = useState<Histogram256 | null>(null);
  const [cbZone, setCbZone] = useState<'cbShadows' | 'cbMidtones' | 'cbHighlights'>('cbMidtones');
  const [dragCurveIdx, setDragCurveIdx] = useState<number | null>(null);
  const curveSvgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    if (!open || !previewImageSrc) {
      setHist(null);
      return;
    }
    let cancelled = false;
    void computeImageHistogram256(previewImageSrc).then((h) => {
      if (!cancelled) setHist(h);
    });
    return () => {
      cancelled = true;
    };
  }, [open, previewImageSrc]);

  if (!open || !layer || !layer.adjustment) return null;
  const adj = layer.adjustment;
  const patch = (p: Partial<AdjustmentLayerConfig>) => onUpdate({ ...adj, ...p });

  const curvesCh = adj.curvesChannel || 'rgb';
  const curveKey =
    curvesCh === 'r'
      ? 'curvePointsR'
      : curvesCh === 'g'
      ? 'curvePointsG'
      : curvesCh === 'b'
      ? 'curvePointsB'
      : 'curvePoints';

  const curvePts = adj[curveKey] || [
    { x: 0, y: 0 },
    { x: 1, y: 1 },
  ];

  const curveLut = buildCurveLut256(curvePts);
  const curveSvgPath = Array.from({ length: 65 }, (_, i) => {
    const xi = Math.min(255, Math.round((i / 64) * 255));
    const px = (xi / 255) * 256;
    const py = (1 - curveLut[xi] / 255) * 256;
    return `${i === 0 ? 'M' : 'L'} ${px.toFixed(1)} ${py.toFixed(1)}`;
  }).join(' ');

  const curveStrokeColor =
    curvesCh === 'r'
      ? '#f87171'
      : curvesCh === 'g'
      ? '#4ade80'
      : curvesCh === 'b'
      ? '#60a5fa'
      : '#E5A93C';

  const updateCurveAtPointer = (clientX: number, clientY: number, idx: number) => {
    const svg = curveSvgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / rect.height));
    const next = curvePts.map((pt) => ({ ...pt }));
    if (idx === 0) {
      next[0] = { x: Math.min(0.4, x), y };
    } else if (idx === next.length - 1) {
      next[idx] = { x: Math.max(0.6, x), y };
    } else {
      const minX = next[idx - 1].x + 0.02;
      const maxX = next[idx + 1].x - 0.02;
      next[idx] = { x: Math.max(minX, Math.min(maxX, x)), y };
    }
    patch({ [curveKey]: next });
  };

  const handleCurveDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / rect.height));
    // Hit test existing point
    for (let i = 0; i < curvePts.length; i++) {
      if (Math.hypot(curvePts[i].x - x, curvePts[i].y - y) < 0.055) {
        setDragCurveIdx(i);
        e.currentTarget.setPointerCapture(e.pointerId);
        return;
      }
    }
    // Insert new control point (up to 10)
    if (curvePts.length >= 10) return;
    const next = [...curvePts, { x, y }].sort((a, b) => a.x - b.x);
    const insertedIdx = next.findIndex((p) => p.x === x && p.y === y);
    patch({ [curveKey]: next });
    setDragCurveIdx(insertedIdx >= 0 ? insertedIdx : null);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleReset = () => {
    if (adj.kind === 'brightness-contrast') patch({ brightness: 0, contrast: 0 });
    else if (adj.kind === 'levels')
      patch({ blackPoint: 0, gamma: 1, whitePoint: 255, outBlackPoint: 0, outWhitePoint: 255 });
    else if (adj.kind === 'curves') patch({ [curveKey]: [{ x: 0, y: 0 }, { x: 1, y: 1 }] });
    else if (adj.kind === 'exposure') patch({ exposure: 0, offset: 0, expGamma: 1 });
    else if (adj.kind === 'vibrance') patch({ vibrance: 0, vibranceSaturation: 0 });
    else if (adj.kind === 'hue-saturation') patch({ hue: 0, saturation: 0, lightness: 0, colorize: false });
    else if (adj.kind === 'color-balance')
      patch({ cbShadows: [0, 0, 0], cbMidtones: [0, 0, 0], cbHighlights: [0, 0, 0] });
    else if (adj.kind === 'photo-filter') patch({ filterPreset: 'warming85', filterColor: '#EC8A00', filterDensity: 25 });
  };

  return (
    <div
      className="fixed inset-0 z-[9980] pointer-events-none flex items-start justify-end p-4 pt-12 pr-[300px]"
    >
      <div className="pointer-events-auto w-[304px] rounded-md bg-[#252526] border border-white/15 shadow-2xl overflow-hidden text-zinc-100 select-none">
        <div className="h-[28px] px-2.5 bg-[#1E1E1E] border-b border-white/10 flex items-center justify-between">
          <div className="text-[11px] font-semibold tracking-tight text-zinc-100">
            Properties · {ADJUSTMENT_LABELS[adj.kind]}
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleReset}
              title="Reset adjustment"
              className="p-0.5 text-zinc-400 hover:text-white rounded hover:bg-white/10"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Close Properties"
              className="p-0.5 text-zinc-400 hover:text-white rounded hover:bg-white/10"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="p-3 space-y-2.5 text-[11px]">
          {adj.kind === 'brightness-contrast' && (
            <>
              <label className="block space-y-1">
                <div className="flex justify-between">
                  <span className="text-zinc-300">Brightness</span>
                  <span className="font-mono-tabular text-[#E5A93C]">{adj.brightness ?? 0}</span>
                </div>
                <input
                  type="range"
                  min={-150}
                  max={150}
                  value={adj.brightness ?? 0}
                  onChange={(e) => patch({ brightness: Number(e.target.value) })}
                  className="studio-slider w-full"
                />
              </label>
              <label className="block space-y-1">
                <div className="flex justify-between">
                  <span className="text-zinc-300">Contrast</span>
                  <span className="font-mono-tabular text-[#E5A93C]">{adj.contrast ?? 0}</span>
                </div>
                <input
                  type="range"
                  min={-100}
                  max={100}
                  value={adj.contrast ?? 0}
                  onChange={(e) => patch({ contrast: Number(e.target.value) })}
                  className="studio-slider w-full"
                />
              </label>
              <button
                type="button"
                onClick={() => patch({ brightness: 8, contrast: 22 })}
                className="w-full py-1 rounded text-[11px] bg-[#2D2D30] hover:bg-white/10 border border-white/10 text-zinc-200"
              >
                Auto
              </button>
            </>
          )}

          {adj.kind === 'levels' && (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-400">Channel</span>
                <select
                  value={adj.levelsChannel || 'rgb'}
                  onChange={(e) =>
                    patch({ levelsChannel: e.target.value as 'rgb' | 'r' | 'g' | 'b' })
                  }
                  className="bg-[#1E1E1E] border border-white/15 rounded px-2 py-0.5 text-[11px] text-zinc-100 outline-none"
                >
                  <option value="rgb">RGB</option>
                  <option value="r">Red</option>
                  <option value="g">Green</option>
                  <option value="b">Blue</option>
                </select>
              </div>
              <div className="rounded border border-white/15 bg-[#121214] overflow-hidden">
                <svg width="100%" height={78} viewBox="0 0 256 78" preserveAspectRatio="none">
                  <HistogramBackdrop hist={hist} channel={adj.levelsChannel || 'rgb'} width={256} height={78} />
                  <line
                    x1={adj.blackPoint ?? 0}
                    y1={0}
                    x2={adj.blackPoint ?? 0}
                    y2={78}
                    stroke="#94a3b8"
                    strokeWidth={1}
                  />
                  <line
                    x1={adj.whitePoint ?? 255}
                    y1={0}
                    x2={adj.whitePoint ?? 255}
                    y2={78}
                    stroke="#ffffff"
                    strokeWidth={1}
                  />
                </svg>
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                <label className="space-y-0.5">
                  <span className="text-zinc-400">Black</span>
                  <input
                    type="number"
                    min={0}
                    max={253}
                    value={adj.blackPoint ?? 0}
                    onChange={(e) => patch({ blackPoint: Math.max(0, Math.min(253, Number(e.target.value) || 0)) })}
                    className="w-full px-1.5 py-0.5 bg-[#1E1E1E] border border-white/15 rounded font-mono-tabular"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-zinc-400">Gamma</span>
                  <input
                    type="number"
                    min={0.1}
                    max={9.99}
                    step={0.05}
                    value={(adj.gamma ?? 1).toFixed(2)}
                    onChange={(e) => patch({ gamma: Math.max(0.1, Math.min(9.99, Number(e.target.value) || 1)) })}
                    className="w-full px-1.5 py-0.5 bg-[#1E1E1E] border border-white/15 rounded font-mono-tabular"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-zinc-400">White</span>
                  <input
                    type="number"
                    min={2}
                    max={255}
                    value={adj.whitePoint ?? 255}
                    onChange={(e) => patch({ whitePoint: Math.max(2, Math.min(255, Number(e.target.value) || 255)) })}
                    className="w-full px-1.5 py-0.5 bg-[#1E1E1E] border border-white/15 rounded font-mono-tabular"
                  />
                </label>
              </div>
              <input
                type="range"
                min={0}
                max={253}
                value={adj.blackPoint ?? 0}
                onChange={(e) => patch({ blackPoint: Number(e.target.value) })}
                className="studio-slider w-full"
                title="Input Black Point"
              />
              <input
                type="range"
                min={0.2}
                max={4.0}
                step={0.02}
                value={adj.gamma ?? 1}
                onChange={(e) => patch({ gamma: Number(e.target.value) })}
                className="studio-slider w-full"
                title="Midtone Gamma"
              />
              <input
                type="range"
                min={2}
                max={255}
                value={adj.whitePoint ?? 255}
                onChange={(e) => patch({ whitePoint: Number(e.target.value) })}
                className="studio-slider w-full"
                title="Input White Point"
              />
              <div className="pt-1 border-t border-white/10 space-y-1">
                <div className="flex justify-between text-[10px] text-zinc-400">
                  <span>Output Levels</span>
                  <span className="font-mono-tabular">
                    {adj.outBlackPoint ?? 0} – {adj.outWhitePoint ?? 255}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="range"
                    min={0}
                    max={255}
                    value={adj.outBlackPoint ?? 0}
                    onChange={(e) => patch({ outBlackPoint: Number(e.target.value) })}
                    className="studio-slider w-full"
                  />
                  <input
                    type="range"
                    min={0}
                    max={255}
                    value={adj.outWhitePoint ?? 255}
                    onChange={(e) => patch({ outWhitePoint: Number(e.target.value) })}
                    className="studio-slider w-full"
                  />
                </div>
              </div>
            </>
          )}

          {adj.kind === 'curves' && (
            <div className="space-y-2 flex flex-col items-center">
              <div className="w-full flex items-center justify-between gap-2">
                <select
                  value={curvesCh}
                  onChange={(e) =>
                    patch({ curvesChannel: e.target.value as 'rgb' | 'r' | 'g' | 'b' })
                  }
                  className="bg-[#1E1E1E] border border-white/15 rounded px-2 py-0.5 text-[11px] outline-none"
                >
                  <option value="rgb">RGB</option>
                  <option value="r">Red</option>
                  <option value="g">Green</option>
                  <option value="b">Blue</option>
                </select>
                <div className="flex items-center gap-1 flex-wrap justify-end">
                  {CURVE_PRESETS.map((pr) => (
                    <button
                      key={pr.label}
                      type="button"
                      onClick={() => patch({ [curveKey]: pr.pts.map((p) => ({ ...p })) })}
                      className="px-1.5 py-0.5 rounded bg-[#2D2D30] hover:bg-white/10 border border-white/10 text-[9.5px] text-zinc-300"
                    >
                      {pr.label.replace(' Contrast', '')}
                    </button>
                  ))}
                </div>
              </div>
              <svg
                ref={curveSvgRef}
                width={256}
                height={256}
                viewBox="0 0 256 256"
                onPointerDown={handleCurveDown}
                onPointerMove={(e) => {
                  if (dragCurveIdx !== null) updateCurveAtPointer(e.clientX, e.clientY, dragCurveIdx);
                }}
                onPointerUp={() => setDragCurveIdx(null)}
                onPointerCancel={() => setDragCurveIdx(null)}
                className="bg-[#121214] border border-white/15 rounded cursor-crosshair touch-none"
              >
                <HistogramBackdrop hist={hist} channel={curvesCh} width={256} height={256} />
                {[64, 128, 192].map((g) => (
                  <React.Fragment key={g}>
                    <line x1={g} y1={0} x2={g} y2={256} stroke="rgba(255,255,255,0.08)" />
                    <line x1={0} y1={g} x2={256} y2={g} stroke="rgba(255,255,255,0.08)" />
                  </React.Fragment>
                ))}
                <line x1={0} y1={256} x2={256} y2={0} stroke="rgba(255,255,255,0.22)" strokeDasharray="3 3" />
                <path d={curveSvgPath} fill="none" stroke={curveStrokeColor} strokeWidth={2} />
                {curvePts.map((p, i) => (
                  <circle
                    key={i}
                    cx={p.x * 256}
                    cy={(1 - p.y) * 256}
                    r={4.5}
                    fill="#1E1E1E"
                    stroke={curveStrokeColor}
                    strokeWidth={1.8}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      if (i > 0 && i < curvePts.length - 1) {
                        patch({ [curveKey]: curvePts.filter((_, k) => k !== i) });
                      }
                    }}
                  />
                ))}
              </svg>
              <div className="text-[10px] text-zinc-500">
                Click grid to add point · Drag to shape · Double-click point to remove
              </div>
            </div>
          )}

          {adj.kind === 'exposure' && (
            <>
              <label className="block space-y-1">
                <div className="flex justify-between">
                  <span>Exposure</span>
                  <span className="font-mono-tabular text-[#E5A93C]">{(adj.exposure ?? 0).toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={-5}
                  max={5}
                  step={0.05}
                  value={adj.exposure ?? 0}
                  onChange={(e) => patch({ exposure: Number(e.target.value) })}
                  className="studio-slider w-full"
                />
              </label>
              <label className="block space-y-1">
                <div className="flex justify-between">
                  <span>Offset</span>
                  <span className="font-mono-tabular text-[#E5A93C]">{(adj.offset ?? 0).toFixed(3)}</span>
                </div>
                <input
                  type="range"
                  min={-0.5}
                  max={0.5}
                  step={0.005}
                  value={adj.offset ?? 0}
                  onChange={(e) => patch({ offset: Number(e.target.value) })}
                  className="studio-slider w-full"
                />
              </label>
              <label className="block space-y-1">
                <div className="flex justify-between">
                  <span>Gamma Correction</span>
                  <span className="font-mono-tabular text-[#E5A93C]">{(adj.expGamma ?? 1).toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={9.99}
                  step={0.05}
                  value={adj.expGamma ?? 1}
                  onChange={(e) => patch({ expGamma: Number(e.target.value) })}
                  className="studio-slider w-full"
                />
              </label>
            </>
          )}

          {adj.kind === 'vibrance' && (
            <>
              <label className="block space-y-1">
                <div className="flex justify-between">
                  <span>Vibrance</span>
                  <span className="font-mono-tabular text-[#E5A93C]">{adj.vibrance ?? 0}</span>
                </div>
                <input
                  type="range"
                  min={-100}
                  max={100}
                  value={adj.vibrance ?? 0}
                  onChange={(e) => patch({ vibrance: Number(e.target.value) })}
                  className="studio-slider w-full"
                />
              </label>
              <label className="block space-y-1">
                <div className="flex justify-between">
                  <span>Saturation</span>
                  <span className="font-mono-tabular text-[#E5A93C]">{adj.vibranceSaturation ?? 0}</span>
                </div>
                <input
                  type="range"
                  min={-100}
                  max={100}
                  value={adj.vibranceSaturation ?? 0}
                  onChange={(e) => patch({ vibranceSaturation: Number(e.target.value) })}
                  className="studio-slider w-full"
                />
              </label>
            </>
          )}

          {adj.kind === 'hue-saturation' && (
            <>
              <select
                value={adj.hueRange || 'master'}
                onChange={(e) =>
                  patch({
                    hueRange: e.target.value as NonNullable<AdjustmentLayerConfig['hueRange']>,
                  })
                }
                className="w-full bg-[#1E1E1E] border border-white/15 rounded px-2 py-1 text-[11px] outline-none"
              >
                <option value="master">Master</option>
                <option value="reds">Reds</option>
                <option value="yellows">Yellows</option>
                <option value="greens">Greens</option>
                <option value="cyans">Cyans</option>
                <option value="blues">Blues</option>
                <option value="magentas">Magentas</option>
              </select>
              <label className="block space-y-1">
                <div className="flex justify-between">
                  <span>Hue</span>
                  <span className="font-mono-tabular text-[#E5A93C]">{adj.hue ?? 0}°</span>
                </div>
                <input
                  type="range"
                  min={-180}
                  max={180}
                  value={adj.hue ?? 0}
                  onChange={(e) => patch({ hue: Number(e.target.value) })}
                  className="studio-slider w-full"
                />
              </label>
              <label className="block space-y-1">
                <div className="flex justify-between">
                  <span>Saturation</span>
                  <span className="font-mono-tabular text-[#E5A93C]">{adj.saturation ?? 0}</span>
                </div>
                <input
                  type="range"
                  min={-100}
                  max={100}
                  value={adj.saturation ?? 0}
                  onChange={(e) => patch({ saturation: Number(e.target.value) })}
                  className="studio-slider w-full"
                />
              </label>
              <label className="block space-y-1">
                <div className="flex justify-between">
                  <span>Lightness</span>
                  <span className="font-mono-tabular text-[#E5A93C]">{adj.lightness ?? 0}</span>
                </div>
                <input
                  type="range"
                  min={-100}
                  max={100}
                  value={adj.lightness ?? 0}
                  onChange={(e) => patch({ lightness: Number(e.target.value) })}
                  className="studio-slider w-full"
                />
              </label>
              <label className="flex items-center gap-2 text-[11px] text-zinc-300 pt-0.5">
                <input
                  type="checkbox"
                  checked={Boolean(adj.colorize)}
                  onChange={(e) => patch({ colorize: e.target.checked })}
                />
                <span>Colorize</span>
              </label>
            </>
          )}

          {adj.kind === 'color-balance' && (
            <>
              <div className="grid grid-cols-3 gap-1 bg-[#1E1E1E] p-0.5 rounded border border-white/10">
                {(
                  [
                    ['cbShadows', 'Shadows'],
                    ['cbMidtones', 'Midtones'],
                    ['cbHighlights', 'Highlights'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setCbZone(key)}
                    className={`py-0.5 rounded text-[10.5px] ${
                      cbZone === key
                        ? 'bg-[#2D2D30] text-[#E5A93C] font-medium'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {(['Cyan–Red', 'Magenta–Green', 'Yellow–Blue'] as const).map((ch, idx) => {
                const vals = adj[cbZone] || [0, 0, 0];
                return (
                  <label key={ch} className="block space-y-1">
                    <div className="flex justify-between text-[10.5px]">
                      <span className="text-zinc-300">{ch}</span>
                      <span className="font-mono-tabular text-[#E5A93C]">{vals[idx]}</span>
                    </div>
                    <input
                      type="range"
                      min={-100}
                      max={100}
                      value={vals[idx]}
                      onChange={(e) => {
                        const next: [number, number, number] = [...vals] as [number, number, number];
                        next[idx] = Number(e.target.value);
                        patch({ [cbZone]: next });
                      }}
                      className="studio-slider w-full"
                    />
                  </label>
                );
              })}
              <label className="flex items-center gap-2 text-[11px] text-zinc-300 pt-0.5">
                <input
                  type="checkbox"
                  checked={adj.preserveLuminosity !== false}
                  onChange={(e) => patch({ preserveLuminosity: e.target.checked })}
                />
                <span>Preserve Luminosity</span>
              </label>
            </>
          )}

          {adj.kind === 'black-white' && (
            <div className="text-[11px] text-zinc-400 leading-snug">
              Converts layers underneath into studio monochrome while preserving all original pixels.
            </div>
          )}

          {adj.kind === 'photo-filter' && (
            <>
              <div className="flex items-center gap-1">
                {PHOTO_FILTER_PRESETS.map((pr) => (
                  <button
                    key={pr.id}
                    type="button"
                    onClick={() => patch({ filterPreset: pr.id, filterColor: pr.color })}
                    className={`flex-1 py-1 px-1 rounded text-[10px] border ${
                      adj.filterPreset === pr.id
                        ? 'border-[#E5A93C] bg-[#E5A93C]/15 text-[#E5A93C]'
                        : 'border-white/10 bg-[#2D2D30] text-zinc-300 hover:bg-white/10'
                    }`}
                  >
                    {pr.label.split(' ')[0]}
                  </button>
                ))}
              </div>
              <label className="flex items-center justify-between">
                <span>Color</span>
                <input
                  type="color"
                  value={adj.filterColor || '#EC8A00'}
                  onChange={(e) => patch({ filterPreset: 'custom', filterColor: e.target.value })}
                  className="w-7 h-5 rounded border border-white/25 bg-transparent"
                />
              </label>
              <label className="block space-y-1">
                <div className="flex justify-between">
                  <span>Density</span>
                  <span className="font-mono-tabular text-[#E5A93C]">{adj.filterDensity ?? 25}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={adj.filterDensity ?? 25}
                  onChange={(e) => patch({ filterDensity: Number(e.target.value) })}
                  className="studio-slider w-full"
                />
              </label>
            </>
          )}
        </div>

        <div className="px-3 py-1.5 bg-[#1E1E1E] border-t border-white/10 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1 rounded text-[11px] font-semibold bg-[#E5A93C] hover:bg-[#f0b951] text-[#0D0D0F]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

/** Converts an AdjustmentLayerConfig into a fast GPU CSS filter string applied over layers below */
export function adjustmentToCssFilter(adj?: AdjustmentLayerConfig | null): string {
  if (!adj) return 'none';
  if (adj.kind === 'brightness-contrast') {
    const b = 1 + (adj.brightness ?? 0) / 150;
    const c = 1 + (adj.contrast ?? 0) / 100;
    return `brightness(${Math.max(0.08, b).toFixed(3)}) contrast(${Math.max(0.08, c).toFixed(3)})`;
  }
  if (adj.kind === 'levels') {
    const bp = adj.blackPoint ?? 0;
    const wp = Math.max(bp + 2, adj.whitePoint ?? 255);
    const gamma = Math.max(0.1, adj.gamma ?? 1);
    const span = Math.max(12, wp - bp);
    const c = Math.max(0.2, Math.min(4.0, 255 / span));
    const ob = (adj.outBlackPoint ?? 0) / 255;
    const ow = (adj.outWhitePoint ?? 255) / 255;
    const outScale = Math.max(0.2, ow - ob + 0.01);
    const b = Math.max(0.2, Math.min(3.5, Math.pow(gamma, 0.72) * outScale * (1 - (bp / 510))));
    return `brightness(${b.toFixed(3)}) contrast(${c.toFixed(3)})`;
  }
  if (adj.kind === 'curves') {
    const lut = buildCurveLut256(adj.curvePoints);
    const mid = lut[128] / 255;
    const lo = lut[64] / 255;
    const hi = lut[192] / 255;
    const b = Math.max(0.3, Math.min(2.4, 1 + (mid - 0.5) * 1.65));
    const c = Math.max(0.35, Math.min(2.6, 1 + (hi - lo - 0.5) * 1.9));
    return `brightness(${b.toFixed(3)}) contrast(${c.toFixed(3)})`;
  }
  if (adj.kind === 'exposure') {
    const offBoost = 1 + (adj.offset ?? 0) * 1.2;
    const b = Math.pow(2, adj.exposure ?? 0) * Math.pow(Math.max(0.1, adj.expGamma ?? 1), 0.5) * offBoost;
    return `brightness(${Math.max(0.08, Math.min(5, b)).toFixed(3)})`;
  }
  if (adj.kind === 'vibrance') {
    const v = (adj.vibrance ?? 0) * 0.75 + (adj.vibranceSaturation ?? 0);
    const s = Math.max(0, 1 + v / 100);
    return `saturate(${s.toFixed(3)})`;
  }
  if (adj.kind === 'hue-saturation') {
    const h = adj.hue ?? 0;
    const s = 1 + (adj.saturation ?? 0) / 100;
    const l = 1 + (adj.lightness ?? 0) / 100;
    const base = adj.colorize ? 'sepia(1) ' : '';
    return `${base}hue-rotate(${h}deg) saturate(${Math.max(0, s).toFixed(3)}) brightness(${Math.max(0.08, l).toFixed(3)})`;
  }
  if (adj.kind === 'color-balance') {
    const mid = adj.cbMidtones || [0, 0, 0];
    const hueShift = (mid[0] - mid[2]) * 0.25;
    const satBoost = 1 + Math.max(Math.abs(mid[0]), Math.abs(mid[1]), Math.abs(mid[2])) / 220;
    return `hue-rotate(${hueShift.toFixed(1)}deg) saturate(${satBoost.toFixed(3)})`;
  }
  if (adj.kind === 'black-white') {
    return 'grayscale(1) contrast(1.06)';
  }
  if (adj.kind === 'photo-filter') {
    const d = (adj.filterDensity ?? 25) / 100;
    if (adj.filterPreset === 'cooling80') {
      return `hue-rotate(${(-18 * d).toFixed(1)}deg) saturate(${(1 + d * 0.25).toFixed(3)})`;
    }
    return `sepia(${(d * 0.85).toFixed(3)}) saturate(${(1 + d * 0.35).toFixed(3)})`;
  }
  return 'none';
}
