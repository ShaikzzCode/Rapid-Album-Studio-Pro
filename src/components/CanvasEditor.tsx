import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Box,
  Check,
  ChevronDown,
  FileImage,
  FlipHorizontal,
  FolderOpen,
  Maximize2,
  Move,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  ActiveSelectionMask,
  AlbumLayer,
  AlbumSheet,
  BlendMode,
  BrushSettings,
  BrushStrokePath,
  GuideLine,
  MaskShape,
  PhotoItem,
  SelectionCombineOp,
  SelectionPoint,
  ShapeToolOptions,
  StudioAsset,
  ToolMode,
  blendModeToCss,
} from '../types/album';
import { computeFittedImageRect, renderBrushStrokesToContext } from '../utils/psdEngine';
import { onBrushTipLoaded } from '../utils/brushEngine';
import {
  computePerspectiveMatrix3d,
  defaultQuadCorners,
  isPerspectiveIdentity,
} from '../utils/homography';
import {
  TransformBox,
  TransformSession,
  createTransformSession,
  getHandleCursorForDir,
  getTransformHandlePoints,
  hitTestTransformSession,
  solveTransformDrag,
  startTransformDrag,
} from '../utils/freeTransformEngine';
import { adjustmentToCssFilter } from './AdjustmentModal';
import {
  buildEllipsePoints,
  buildRectPoints,
  combineSelection,
  pointInSelectionMask,
  selectionPointsToSvgD,
} from '../utils/selectionEngine';
import { buildUnifiedAlphaMaskDataUrl } from '../utils/maskEngine';
import {
  magicWandSelect,
  quickSelectBrush,
  selectObjectInRect,
} from '../utils/smartSelectEngine';
import type { PFixInteractiveTool } from './PFixPanel';

export interface OpenDocTab {
  id: string;
  title: string;
  isEmpty?: boolean;
  isSmartObject?: boolean;
  filePath?: string;
  savedAt?: number;
  isDirty?: boolean;
}

const DocTabItem = React.memo<{
  doc: OpenDocTab;
  isActive: boolean;
  onSwitch: (id: string) => void;
  onClose: (id: string) => void;
  tabZoomBadgeRef?: React.RefObject<HTMLSpanElement | null>;
  initialPct?: string;
}>(({ doc, isActive, onSwitch, onClose, tabZoomBadgeRef, initialPct }) => (
  <button
    data-doc-tab-id={doc.id}
    onClick={() => onSwitch(doc.id)}
    title={doc.filePath ? `${doc.title}\n${doc.filePath}` : doc.title}
    style={{ contain: 'layout style' }}
    className={`group flex items-center gap-1.5 h-full px-2.5 text-[11px] rounded-t-[3px] max-w-[290px] shrink-0 border-x transition-colors ${
      isActive
        ? 'bg-[#1f1f24] border-t-2 border-t-[#E5A93C] border-x-white/10 text-zinc-100'
        : 'bg-[#18181c] border-t-2 border-t-transparent border-x-white/5 text-zinc-400 hover:text-zinc-200 hover:bg-[#1c1c22]'
    }`}
  >
    <FileImage
      className={`w-3 h-3 shrink-0 ${
        doc.isSmartObject
          ? 'text-sky-400'
          : isActive
          ? 'text-[#E5A93C]'
          : 'text-zinc-500'
      }`}
    />
    {doc.isSmartObject && (
      <span className="text-[9px] font-mono-tabular font-bold px-1 rounded bg-sky-500/20 text-sky-300 border border-sky-400/30 shrink-0">
        SO
      </span>
    )}
    <span className="truncate font-medium">
      {doc.title}
      {doc.isDirty && (
        <span className="ml-1 text-[#E5A93C] font-bold" title="Unsaved changes">
          *
        </span>
      )}
    </span>
    {doc.savedAt && !doc.isDirty && (
      <span className="text-[9px] font-mono-tabular px-1 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shrink-0">
        Saved
      </span>
    )}
    {isActive && (
      <span
        ref={tabZoomBadgeRef}
        className="text-[9px] font-mono-tabular text-zinc-400 shrink-0"
      >
        {initialPct}
      </span>
    )}
    <span
      role="button"
      tabIndex={-1}
      onClick={(e) => {
        e.stopPropagation();
        onClose(doc.id);
      }}
      title={`Close ${doc.title}`}
      className="ml-0.5 p-0.5 rounded text-zinc-500 hover:text-white hover:bg-white/15 shrink-0"
    >
      <X className="w-2.5 h-2.5" />
    </span>
  </button>
));
DocTabItem.displayName = 'DocTabItem';

interface CanvasEditorProps {
  sheet: AlbumSheet;
  openDocs: OpenDocTab[];
  activeDocId: string;
  hasPsdContent: boolean;
  tool: ToolMode;
  brushSettings: BrushSettings;
  zoomMode: 'fit' | 'custom';
  zoomPercent: number;
  selectedLayerIds: string[];
  selectedClipTarget: 'slot' | 'photo';
  cropEditLayerId: string | null;
  showGuides: boolean;
  showRulers: boolean;
  onSwitchDoc: (id: string) => void;
  onCloseDoc: (id: string) => void;
  onSelectLayer: (id: string | null, mode?: 'single' | 'toggle') => void;
  onEnterCropEdit: (id: string | null) => void;
  onUpdateLayer: (id: string, patch: Partial<AlbumLayer>, commitHistory?: boolean) => void;
  onMoveLayersBatch: (moves: Array<{ id: string; x: number; y: number }>, commitHistory?: boolean) => void;
  onCommitHistory: () => void;
  onAddBrushStroke: (stroke: BrushStrokePath) => void;
  onAddMaskBrushStroke: (layerId: string, stroke: BrushStrokePath, target?: 'slot' | 'photo') => void;
  onOpenBrushPopup: (x: number, y: number) => void;
  onAddGuide: (orientation: 'v' | 'h', position: number) => void;
  onUpdateGuide: (id: string, position: number) => void;
  onRemoveGuide: (id: string) => void;
  onOpenContextMenu: (x: number, y: number, layerId: string, stackedIds: string[]) => void;
  onDropPhotoOnSlot: (slotId: string, photoId: string) => void;
  onDropExternalImageOnSlot?: (slotId: string, src: string, name: string) => void;
  onDropPhotoOnBrushLayer: (brushLayerId: string, photoId: string) => void;
  onDropPhotoNewLayer: (photoId: string, x: number, y: number) => void;
  onDropExternalImage: (src: string, name: string, x: number, y: number) => void;
  onDropAssetOnCanvas: (asset: StudioAsset, x: number, y: number, targetLayerId?: string | null) => void;
  onDropExternalPsd: (files: File[]) => void;
  onDropPsdOnActiveCanvas?: (files: File[]) => void;
  onDropFilesOnTabBar?: (files: File[]) => void;
  onOpenPsdFolder: () => void;
  onOpenPhotosFolder: () => void;
  onZoomStep: (delta: number) => void;
  onZoomAt: (nextPercent: number) => void;
  photosById: Map<string, PhotoItem>;
  assetsById: Map<string, StudioAsset>;
  activeGroupIds?: string[];
  activeGroupKey?: string | null;
  transformSyncNonce?: number;
  onTransformGroup?: (
    updates: Array<{
      id: string;
      x: number;
      y: number;
      width: number;
      height: number;
      fontSize?: number;
      textScaleX?: number;
      textScaleY?: number;
      lockedRect?: { x: number; y: number; width: number; height: number };
    }>,
    commit: boolean
  ) => void;
  pfixInteractiveTool?: PFixInteractiveTool;
  pfixBrushSize?: number;
  pfixBrushFeather?: number;
  onPFixHealPatch?: (xNorm: number, yNorm: number, radiusNorm: number) => void;
  onPFixBgStroke?: (
    mode: 'erase' | 'restore',
    points: Array<{ x: number; y: number }>,
    radiusNorm: number
  ) => void;
  onPickColor?: (hex: string) => void;
  onSaveSmartObject?: (docId: string) => void;
  isSmartObjectDoc?: boolean;
  selectionPath?: SelectionPoint[] | null;
  onChangeSelectionPath?: (pts: SelectionPoint[] | null) => void;
  activeSelectionMask?: ActiveSelectionMask | null;
  onChangeSelectionMask?: (mask: ActiveSelectionMask | null) => void;
  onLiveMaskThumb?: (layerId: string, dataUrl: string) => void;
  selectionFeather?: number;
  onChangeSelectionFeather?: (px: number) => void;
  onFillSelection?: () => void;
  onApplyPatchTransfer?: (
    layerId: string,
    targetPoints: SelectionPoint[],
    srcOffsetX: number,
    srcOffsetY: number
  ) => void;
  onApplySpotHeal?: (
    layerId: string,
    strokePoints: Array<{ x: number; y: number }>,
    radiusPx: number
  ) => void;
  guidesLocked?: boolean;
  snapEnabled?: boolean;
  previewBlendMode?: BlendMode | null;
  soloMaskLayerId?: string | null;
  rubylithVisible?: boolean;
  selectionCombineOp?: SelectionCombineOp;
  onChangeSelectionCombineOp?: (op: SelectionCombineOp) => void;
  onInvertSelection?: () => void;
  onLayerViaCopy?: () => void;
  onLayerViaCut?: () => void;
  onOpenFillDialog?: () => void;
  onOpenStrokeDialog?: () => void;
  onEnterFreeTransform?: () => void;
  onChangeBrushSettings?: (patch: Partial<BrushSettings>) => void;
  onDeleteInsideSelection?: () => void;
  activeEditTarget?: 'layer' | 'mask';
  autoSelect?: boolean;
  autoSelectTarget?: 'layer' | 'group';
  wandOptions?: {
    sampleSize: 1 | 3 | 5 | 11;
    tolerance: number;
    contiguous: boolean;
    antiAlias: boolean;
    sampleAllLayers?: boolean;
    autoEnhance?: boolean;
    objectFinder?: boolean;
  };
  onRubberBandSelect?: (ids: string[], mode: 'replace' | 'add' | 'subtract') => void;
  onSelectClipPhoto?: (slotId: string) => void;
  shapeOptions?: ShapeToolOptions;
  onCreateShapeLayer?: (
    rect: { x: number; y: number; width: number; height: number; rotation?: number },
    options: ShapeToolOptions
  ) => void;
  onEditSmartObjectContents?: (layerId: string) => void;
  onRasterizeSmartObject?: (layerId: string) => void;
  onRefreshCanvas?: () => void;
  rapidWorkPsds?: Array<{ name: string; path: string; size?: number; mtime?: number }>;
  onOpenRapidWorkPsd?: (filePath: string, fileName: string) => void;
  onRefreshRapidWorkList?: () => void;
}

type HandleDir = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

interface InteractionState {
  mode: 'move' | 'pan_inner' | 'photo_move' | 'group_move';
  layerId: string;
  startClientX: number;
  startClientY: number;
  origLayer: AlbumLayer;
  origPhotoRect?: { x: number; y: number; width: number; height: number };
  origLayersMap?: Map<string, { x: number; y: number }>;
  origGroupBounds?: { x: number; y: number; width: number; height: number };
  origGroupLayers?: Map<
    string,
    {
      x: number;
      y: number;
      width: number;
      height: number;
      lockedRect?: { x: number; y: number; width: number; height: number };
    }
  >;
  dragDomEls?: HTMLElement[];
  selDomEls?: HTMLElement[];
  photoDomEls?: HTMLElement[];
  pendingCommit?:
    | { kind: 'layer'; id: string; patch: Partial<AlbumLayer> }
    | { kind: 'batch'; moves: Array<{ id: string; x: number; y: number }> }
    | { kind: 'group'; updates: Array<{ id: string; patch: Partial<AlbumLayer> }> };
  hasDragged?: boolean;
  changed?: boolean;
}

function pointInPolygon(x: number, y: number, pts: SelectionPoint[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i].x;
    const yi = pts[i].y;
    const xj = pts[j].x;
    const yj = pts[j].y;
    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function selectionPointsToSvgPath(pts: SelectionPoint[], ox = 0, oy = 0): string {
  if (pts.length === 0) return '';
  let d = `M ${(pts[0].x + ox).toFixed(1)} ${(pts[0].y + oy).toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    d += ` L ${(pts[i].x + ox).toFixed(1)} ${(pts[i].y + oy).toFixed(1)}`;
  }
  if (pts.length >= 3) d += ' Z';
  return d;
}

function rgbToHex(r: number, g: number, b: number): string {
  const h = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}

// Bounded LRU decoded image cache shared across eyedropper, brush canvases, masks, and smart select
const MAX_DECODED_IMG_CACHE = 60;
const decodedImgCache = new Map<string, HTMLImageElement>();
const decodedImgPending = new Map<string, Promise<HTMLImageElement | null>>();

function touchDecodedImgCache(src: string, img: HTMLImageElement) {
  decodedImgCache.delete(src);
  decodedImgCache.set(src, img);
  while (decodedImgCache.size > MAX_DECODED_IMG_CACHE) {
    const oldestKey = decodedImgCache.keys().next().value;
    if (oldestKey === undefined) break;
    decodedImgCache.delete(oldestKey);
  }
}

function getCachedImgSync(src: string): HTMLImageElement | null {
  const existing = decodedImgCache.get(src);
  if (existing && existing.complete && existing.naturalWidth > 0) {
    touchDecodedImgCache(src, existing);
    return existing;
  }
  if (!existing && !decodedImgPending.has(src)) {
    void getCachedImgAsync(src);
  }
  return null;
}

function getCachedImgAsync(src: string): Promise<HTMLImageElement | null> {
  const existing = decodedImgCache.get(src);
  if (existing && existing.complete && existing.naturalWidth > 0) {
    touchDecodedImgCache(src, existing);
    return Promise.resolve(existing);
  }
  const inflight = decodedImgPending.get(src);
  if (inflight) return inflight;
  const p = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    if (!src.startsWith('blob:') && !src.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    const done = (ok: boolean) => {
      decodedImgPending.delete(src);
      if (ok && img.naturalWidth > 0) {
        touchDecodedImgCache(src, img);
        resolve(img);
      } else {
        resolve(null);
      }
    };
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {}).finally(() => done(true));
      } else {
        done(true);
      }
    };
    img.onerror = () => done(false);
    img.src = src;
  });
  decodedImgPending.set(src, p);
  return p;
}

function getClippedPhotoSheetRect(
  layer: AlbumLayer
): { x: number; y: number; width: number; height: number } | null {
  const cp = layer.clippedPhoto;
  if (!cp) return null;
  if (cp.lockedRect) {
    return { ...cp.lockedRect };
  }
  const f = computeFittedImageRect(
    cp.naturalWidth,
    cp.naturalHeight,
    layer.width,
    layer.height,
    cp.fitMode,
    cp.scale,
    cp.panX,
    cp.panY
  );
  return {
    x: layer.x + f.offsetX,
    y: layer.y + f.offsetY,
    width: f.drawW,
    height: f.drawH,
  };
}

function shallowCloneLayer(layer: AlbumLayer): AlbumLayer {
  return {
    ...layer,
    stroke: { ...layer.stroke },
    shadow: { ...layer.shadow },
    clippedPhoto: layer.clippedPhoto ? { ...layer.clippedPhoto } : layer.clippedPhoto,
  };
}

function hexToRgba(hex: string | undefined, alpha: number): string {
  const clean = (hex || '#000000').replace('#', '');
  const r = parseInt(clean.slice(0, 2) || '0', 16) || 0;
  const g = parseInt(clean.slice(2, 4) || '0', 16) || 0;
  const b = parseInt(clean.slice(4, 6) || '0', 16) || 0;
  return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, alpha))})`;
}

function maskCssStyle(
  maskShape: MaskShape,
  cornerRadius = 0,
  maskUrl?: string
): React.CSSProperties {
  if (maskUrl) {
    const safeUrl = maskUrl.replace(/"/g, '\\"');
    return {
      WebkitMaskImage: `url("${safeUrl}")`,
      maskImage: `url("${safeUrl}")`,
      WebkitMaskSize: '100% 100%',
      maskSize: '100% 100%',
      WebkitMaskRepeat: 'no-repeat',
      maskRepeat: 'no-repeat',
      WebkitMaskPosition: 'center',
      maskPosition: 'center',
      WebkitMaskMode: 'alpha',
      maskMode: 'alpha',
    } as React.CSSProperties;
  }
  const radStyle: React.CSSProperties = cornerRadius > 0 ? { borderRadius: cornerRadius } : {};
  switch (maskShape) {
    case 'rounded':
      return { borderRadius: cornerRadius > 0 ? cornerRadius : '10%' };
    case 'arch':
      return { borderRadius: '9999px 9999px 0 0' };
    case 'oval':
      return { borderRadius: '50%' };
    case 'diamond':
      return { clipPath: 'polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)' };
    case 'soft_edges':
      return {
        ...radStyle,
        WebkitMaskImage: 'radial-gradient(ellipse at center, #000 54%, transparent 100%)',
        maskImage: 'radial-gradient(ellipse at center, #000 54%, transparent 100%)',
      };
    default:
      return radStyle;
  }
}

function hueSatToCssFilter(hs?: AlbumLayer['hueSat']): string | undefined {
  if (!hs) return undefined;
  if (!hs.hue && !hs.saturation && !hs.lightness && !hs.colorize) return undefined;
  if (hs.colorize) {
    return `grayscale(100%) sepia(100%) hue-rotate(${hs.hue - 38}deg) saturate(${Math.max(
      0,
      100 + hs.saturation * 2.5
    )}%) brightness(${Math.max(0, 100 + hs.lightness)}%)`;
  }
  return `hue-rotate(${hs.hue}deg) saturate(${Math.max(
    0,
    100 + hs.saturation
  )}%) brightness(${Math.max(0, 100 + hs.lightness)}%)`;
}

const BrushLayerCanvas: React.FC<{
  strokes: BrushStrokePath[];
  width: number;
  height: number;
  opacity?: number;
  blendMode?: React.CSSProperties['mixBlendMode'];
  tipTick?: number;
}> = React.memo(({ strokes, width, height, opacity = 1, blendMode = 'normal', tipTick = 0 }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    if (strokes.length > 0) {
      renderBrushStrokesToContext(ctx, strokes, 1, 1);
    }
  }, [strokes, width, height, tipTick]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      className="absolute inset-0 w-full h-full pointer-events-none"
      style={{ opacity, mixBlendMode: blendMode }}
    />
  );
});

const BrushableImageCanvas: React.FC<{
  src: string;
  strokes: BrushStrokePath[];
  width: number;
  height: number;
  tipTick?: number;
}> = React.memo(({ src, strokes, width, height, tipTick = 0 }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [imgLoaded, setImgLoaded] = useState(0);

  useEffect(() => {
    let active = true;
    const sync = getCachedImgSync(src);
    if (sync) {
      imgRef.current = sync;
      setImgLoaded((n) => n + 1);
      return;
    }
    getCachedImgAsync(src).then((img) => {
      if (!active || !img) return;
      imgRef.current = img;
      setImgLoaded((n) => n + 1);
    });
    return () => {
      active = false;
    };
  }, [src]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const cw = Math.max(2, Math.round(width));
    const ch = Math.max(2, Math.round(height));
    if (canvas.width !== cw) canvas.width = cw;
    if (canvas.height !== ch) canvas.height = ch;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, cw, ch);
    const img = imgRef.current;
    if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
      const r = computeFittedImageRect(img.naturalWidth, img.naturalHeight, cw, ch, 'contain');
      ctx.drawImage(img, r.offsetX, r.offsetY, r.drawW, r.drawH);
    }
    if (strokes.length > 0) {
      renderBrushStrokesToContext(ctx, strokes, 1, 1);
    }
  }, [src, strokes, width, height, imgLoaded, tipTick]);

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-full pointer-events-none block"
    />
  );
});

function buildBrushSilhouetteMaskUrl(
  width: number,
  height: number,
  strokes: BrushStrokePath[]
): string | null {
  if (width <= 0 || height <= 0 || strokes.length === 0) return null;
  const maxDim = 2048;
  const scale = Math.min(1, maxDim / Math.max(width, height));
  const cw = Math.max(2, Math.round(width * scale));
  const ch = Math.max(2, Math.round(height * scale));
  const c = document.createElement('canvas');
  c.width = cw;
  c.height = ch;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  renderBrushStrokesToContext(ctx, strokes, scale, scale);
  return c.toDataURL('image/png');
}

const BrushSilhouetteClipWrapper: React.FC<{
  strokes: BrushStrokePath[];
  workWidth: number;
  workHeight: number;
  tipTick: number;
  children: React.ReactNode;
}> = React.memo(({ strokes, workWidth, workHeight, tipTick, children }) => {
  const maskUrl = useMemo(
    () => buildBrushSilhouetteMaskUrl(workWidth, workHeight, strokes),
    [workWidth, workHeight, strokes, tipTick]
  );
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        ...(maskUrl
          ? {
              WebkitMaskImage: `url(${maskUrl})`,
              maskImage: `url(${maskUrl})`,
              WebkitMaskSize: '100% 100%',
              maskSize: '100% 100%',
              WebkitMaskRepeat: 'no-repeat',
              maskRepeat: 'no-repeat',
            }
          : {}),
      }}
    >
      {children}
    </div>
  );
});

function buildLayerMaskDataUrl(
  width: number,
  height: number,
  inverted: boolean,
  strokes: BrushStrokePath[]
): string | null {
  if (width <= 0 || height <= 0) return null;
  // Fast-path: pure reveal-all white mask with zero strokes requires no offscreen work
  if (!inverted && strokes.length === 0) return null;
  const maxDim = 2048;
  const scale = Math.min(1, maxDim / Math.max(width, height));
  const cw = Math.max(1, Math.round(width * scale));
  const ch = Math.max(1, Math.round(height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = inverted ? '#000000' : '#ffffff';
  ctx.fillRect(0, 0, cw, ch);
  if (strokes.length > 0) {
    renderBrushStrokesToContext(ctx, strokes, scale, scale);
  }
  const img = ctx.getImageData(0, 0, cw, ch);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const lum = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
    d[i] = 255;
    d[i + 1] = 255;
    d[i + 2] = 255;
    d[i + 3] = lum;
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL('image/png');
}

const PhotoMaskedImg: React.FC<{
  layer: AlbumLayer;
  cp: NonNullable<AlbumLayer['clippedPhoto']>;
  fitted: ReturnType<typeof computeFittedImageRect>;
  tipTick: number;
}> = React.memo(({ layer, cp, fitted, tipTick }) => {
  const pm = layer.photoMask;
  const maskUrl = useMemo(() => {
    if (!pm?.enabled) return null;
    return buildLayerMaskDataUrl(
      layer.width,
      layer.height,
      Boolean(pm.inverted),
      pm.strokes || []
    );
  }, [pm?.enabled, pm?.inverted, pm?.strokes, layer.width, layer.height, tipTick]);

  // If a BG-removed (P-Fix) duplicate layer sits above, hide the original pixels cleanly
  // while keeping the clip_box mask/frame 100% intact!
  if (cp.pfixBgHidesOriginal) return null;

  const photoMaskCss: React.CSSProperties | undefined = maskUrl
    ? {
        WebkitMaskImage: `url(${maskUrl})`,
        maskImage: `url(${maskUrl})`,
        WebkitMaskSize: '100% 100%',
        maskSize: '100% 100%',
        WebkitMaskRepeat: 'no-repeat',
        maskRepeat: 'no-repeat',
      }
    : undefined;

  // Decouple clipped photo orientation from parent clip_box flip/rotation!
  // Base stencil flips/rotates freely while the photo inside stays independent & upright.
  const counterFlipX = layer.flipX ? -1 : 1;
  const counterFlipY = layer.flipY ? -1 : 1;
  const counterRot = layer.rotation ? -layer.rotation : 0;
  const hasParentAffine = Boolean(layer.flipX || layer.flipY || Math.abs(counterRot) > 0.01);

  return (
    <div
      className="absolute inset-0 pointer-events-none"
      style={{
        ...photoMaskCss,
        ...(hasParentAffine
          ? {
              transform: `scale(${counterFlipX}, ${counterFlipY}) rotate(${counterRot}deg)`,
              transformOrigin: 'center center',
            }
          : undefined),
      }}
    >
      <img
        src={cp.pfixPreviewSrc || cp.src}
        alt={cp.photoName}
        draggable={false}
        decoding="async"
        data-clip-photo-id={layer.id}
        data-pan-img={layer.id}
        referrerPolicy="no-referrer"
        className="pointer-events-none absolute max-w-none"
        style={{
          width: fitted.drawW,
          height: fitted.drawH,
          left: fitted.offsetX,
          top: fitted.offsetY,
          transform: `scale(${cp.flipX ? -1 : 1}, ${cp.flipY ? -1 : 1})`,
        }}
      />
    </div>
  );
});

const MaskedLayerShell: React.FC<{
  layer: AlbumLayer;
  children: (maskCss: React.CSSProperties | undefined) => React.ReactNode;
}> = React.memo(({ layer, children }) => {
  const [unifiedUrl, setUnifiedUrl] = useState<string | null>(() => {
    if (!layer.hasLayerMask || layer.type === 'background' || layer.layerMaskEnabled === false) {
      return null;
    }
    if (!layer.layerMaskSrc && !layer.layerMaskInverted && !(layer.maskBrushStrokes?.length)) {
      return null;
    }
    if (!layer.layerMaskSrc) {
      return buildLayerMaskDataUrl(
        layer.width,
        layer.height,
        Boolean(layer.layerMaskInverted),
        layer.maskBrushStrokes || []
      );
    }
    return null;
  });

  const strokesKey = layer.maskBrushStrokes?.length || 0;
  useEffect(() => {
    let cancelled = false;
    if (!layer.hasLayerMask || layer.type === 'background' || layer.layerMaskEnabled === false) {
      setUnifiedUrl(null);
      return;
    }
    if (!layer.layerMaskSrc) {
      const sync = buildLayerMaskDataUrl(
        layer.width,
        layer.height,
        Boolean(layer.layerMaskInverted),
        layer.maskBrushStrokes || []
      );
      setUnifiedUrl(sync);
      return;
    }
    // Unified composite: ALWAYS merge layerMaskSrc (AI BG removal / loaded mask) + painted maskBrushStrokes!
    void buildUnifiedAlphaMaskDataUrl(
      layer.width,
      layer.height,
      Boolean(layer.layerMaskInverted),
      layer.layerMaskSrc,
      layer.maskBrushStrokes || [],
      2048
    ).then((url) => {
      if (!cancelled) setUnifiedUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [
    layer.hasLayerMask,
    layer.layerMaskEnabled,
    layer.layerMaskSrc,
    layer.layerMaskInverted,
    layer.maskBrushStrokes,
    strokesKey,
    layer.width,
    layer.height,
    layer.type,
  ]);

  const isUnlinked = layer.layerMaskLinked === false;
  const offX = isUnlinked ? layer.layerMaskOffsetX || 0 : 0;
  const offY = isUnlinked ? layer.layerMaskOffsetY || 0 : 0;
  const maskCss: React.CSSProperties | undefined = unifiedUrl
    ? ({
        WebkitMaskImage: `url(${unifiedUrl})`,
        maskImage: `url(${unifiedUrl})`,
        WebkitMaskSize: '100% 100%',
        maskSize: '100% 100%',
        WebkitMaskRepeat: 'no-repeat',
        maskRepeat: 'no-repeat',
        WebkitMaskPosition: `${offX}px ${offY}px`,
        maskPosition: `${offX}px ${offY}px`,
        WebkitMaskMode: 'alpha',
        maskMode: 'alpha',
      } as React.CSSProperties)
    : undefined;

  return <>{children(maskCss)}</>;
});

function renderZeroShiftStrokeOverlay(layer: AlbumLayer): React.ReactNode {
  if (!layer.stroke.enabled || layer.stroke.width <= 0 || layer.maskUrl) return null;
  const w = layer.stroke.width;
  const color = layer.stroke.color;
  const pos = layer.stroke.position || 'inside';

  if (layer.maskShape === 'diamond') {
    const swPct = Math.max(0.5, (w / Math.max(1, Math.min(layer.width, layer.height))) * 100);
    return (
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 w-full h-full overflow-visible"
      >
        <polygon
          points="50,0 100,50 50,100 0,50"
          fill="none"
          stroke={color}
          strokeWidth={pos === 'center' ? swPct : swPct * 1.4}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    );
  }

  const insetVal = pos === 'outside' ? -w : pos === 'center' ? -(w / 2) : 0;
  let borderRadius: string | number | undefined;
  switch (layer.maskShape) {
    case 'rounded': {
      const base = layer.cornerRadius > 0 ? layer.cornerRadius : 24;
      borderRadius = pos === 'outside' ? base + w : pos === 'center' ? base + w / 2 : base;
      break;
    }
    case 'arch':
      borderRadius = '9999px 9999px 0 0';
      break;
    case 'oval':
      borderRadius = '50%';
      break;
    default:
      if (layer.cornerRadius > 0) {
        borderRadius =
          pos === 'outside'
            ? layer.cornerRadius + w
            : pos === 'center'
            ? layer.cornerRadius + w / 2
            : layer.cornerRadius;
      }
      break;
  }

  return (
    <div
      className="pointer-events-none absolute box-border"
      style={{
        left: insetVal,
        top: insetVal,
        right: insetVal,
        bottom: insetVal,
        borderWidth: w,
        borderStyle: 'solid',
        borderColor: color,
        borderRadius,
      }}
    />
  );
}

function buildMaskStrokeFilter(layer: AlbumLayer): string | undefined {
  if (!layer.stroke.enabled || layer.stroke.width <= 0 || !layer.maskUrl) return undefined;
  const r = Math.max(1, Math.min(8, Math.round(layer.stroke.width * 0.65)));
  const c = layer.stroke.color;
  return `drop-shadow(${r}px 0 0 ${c}) drop-shadow(-${r}px 0 0 ${c}) drop-shadow(0 ${r}px 0 ${c}) drop-shadow(0 -${r}px 0 ${c})`;
}

function hitTestBrushLayer(layer: AlbumLayer, lx: number, ly: number): boolean {
  if (layer.type !== 'brush' || !layer.visible || !layer.brushStrokes?.length) return false;
  for (const s of layer.brushStrokes) {
    if (s.isEraser) continue;
    const pad = Math.max(18, s.size / 2 + 8);
    for (const p of s.points) {
      if (Math.hypot(p.x - lx, p.y - ly) <= pad) return true;
    }
  }
  return false;
}

function extractExternalImageFromDataTransfer(
  dt: DataTransfer
): { src: string; name: string } | null {
  const html = dt.getData('text/html');
  if (html) {
    const match = html.match(/<img[^>]+src=["']([^"']+)["']/i);
    if (match && match[1]) {
      const src = match[1].replace(/&amp;/g, '&');
      const altMatch = html.match(/alt=["']([^"']+)["']/i);
      const fallback = src.split('/').pop()?.split('?')[0] || 'browser-image.png';
      return { src, name: (altMatch?.[1] || fallback).slice(0, 60) };
    }
  }
  const uriList = dt.getData('text/uri-list') || dt.getData('text/plain');
  if (uriList) {
    const firstUrl = uriList
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l && !l.startsWith('#') && /^(https?:|data:image\/)/i.test(l));
    if (firstUrl) {
      const fallback = firstUrl.startsWith('data:')
        ? 'pasted-image.png'
        : firstUrl.split('/').pop()?.split('?')[0] || 'web-image.png';
      return { src: firstUrl, name: fallback.slice(0, 60) };
    }
  }
  return null;
}

const HANDLE_SPECS: Array<[HandleDir, string]> = [
  ['nw', '0% 0%'],
  ['n', '50% 0%'],
  ['ne', '100% 0%'],
  ['e', '100% 50%'],
  ['se', '100% 100%'],
  ['s', '50% 100%'],
  ['sw', '0% 100%'],
  ['w', '0% 50%'],
];

const HANDLE_CURSORS: Record<HandleDir, string> = {
  nw: 'nwse-resize',
  n: 'ns-resize',
  ne: 'nesw-resize',
  e: 'ew-resize',
  se: 'nwse-resize',
  s: 'ns-resize',
  sw: 'nesw-resize',
  w: 'ew-resize',
};

export const CanvasEditor: React.FC<CanvasEditorProps> = React.memo(({
  sheet,
  openDocs,
  activeDocId,
  hasPsdContent,
  tool,
  brushSettings,
  zoomMode,
  zoomPercent,
  selectedLayerIds,
  selectedClipTarget,
  cropEditLayerId,
  showGuides,
  showRulers,
  onSwitchDoc,
  onCloseDoc,
  onSelectLayer,
  onEnterCropEdit,
  onUpdateLayer,
  onMoveLayersBatch,
  onCommitHistory,
  onAddBrushStroke,
  onAddMaskBrushStroke,
  onOpenBrushPopup,
  onAddGuide,
  onUpdateGuide,
  onRemoveGuide,
  onOpenContextMenu,
  onDropPhotoOnSlot,
  onDropExternalImageOnSlot,
  onDropPhotoOnBrushLayer,
  onDropPhotoNewLayer,
  onDropExternalImage,
  onDropAssetOnCanvas,
  onDropExternalPsd,
  onDropPsdOnActiveCanvas,
  onDropFilesOnTabBar,
  onOpenPsdFolder,
  onOpenPhotosFolder,
  onZoomStep,
  onZoomAt,
  photosById,
  assetsById,
  activeGroupIds = [],
  activeGroupKey = null,
  transformSyncNonce = 0,
  onTransformGroup,
  pfixInteractiveTool = 'none',
  pfixBrushSize = 32,
  pfixBrushFeather = 55,
  onPFixHealPatch,
  onPFixBgStroke,
  onPickColor,
  onSaveSmartObject,
  isSmartObjectDoc = false,
  selectionPath = null,
  onChangeSelectionPath,
  activeSelectionMask = null,
  onChangeSelectionMask,
  onLiveMaskThumb,
  selectionFeather = 0,
  onChangeSelectionFeather,
  onFillSelection,
  onApplyPatchTransfer,
  onApplySpotHeal,
  guidesLocked = false,
  snapEnabled = true,
  previewBlendMode = null,
  soloMaskLayerId = null,
  rubylithVisible = false,
  selectionCombineOp = 'replace',
  onInvertSelection,
  onLayerViaCopy,
  onLayerViaCut,
  onOpenFillDialog,
  onOpenStrokeDialog,
  onEnterFreeTransform,
  onChangeBrushSettings,
  activeEditTarget = 'layer',
  autoSelect = true,
  autoSelectTarget = 'layer',
  wandOptions = { sampleSize: 1, tolerance: 32, contiguous: true, antiAlias: true },
  onRubberBandSelect,
  onSelectClipPhoto,
  shapeOptions,
  onCreateShapeLayer,
  onEditSmartObjectContents,
  onRasterizeSmartObject,
  onRefreshCanvas,
  rapidWorkPsds = [],
  onOpenRapidWorkPsd,
  onRefreshRapidWorkList,
}) => {
  const viewportRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const rulerHInnerRef = useRef<HTMLDivElement>(null);
  const rulerVInnerRef = useRef<HTMLDivElement>(null);
  const zoomBadgeRef = useRef<HTMLSpanElement>(null);
  const tabZoomBadgeRef = useRef<HTMLSpanElement>(null);
  const liveBrushCanvasRef = useRef<HTMLCanvasElement>(null);
  const liveLassoUnderPathRef = useRef<SVGPathElement>(null);
  const liveLassoPathRef = useRef<SVGPathElement>(null);
  const livePatchGhostRef = useRef<SVGPathElement>(null);
  const sampleCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const activeStrokeRef = useRef<BrushStrokePath | null>(null);
  const spotHealStrokeRef = useRef<Array<{ x: number; y: number }> | null>(null);
  const activeLassoRef = useRef<SelectionPoint[] | null>(null);
  const activeLassoOpRef = useRef<SelectionCombineOp>('replace');
  const shapeStartRef = useRef<{ x: number; y: number } | null>(null);
  const quickSelectStrokeRef = useRef<Array<{ x: number; y: number }> | null>(null);
  const objectSelectStartRef = useRef<{ x: number; y: number; combineOp: SelectionCombineOp } | null>(null);
  const rubberBandRef = useRef<{
    startClientX: number;
    startClientY: number;
    startLogX: number;
    startLogY: number;
    mode: 'replace' | 'add' | 'subtract';
  } | null>(null);
  const rubberBandElRef = useRef<HTMLDivElement | null>(null);
  const lastSnapRef = useRef<{ v: number | null; h: number | null }>({ v: null, h: null });
  const activePatchDragRef = useRef<{
    startX: number;
    startY: number;
    points: SelectionPoint[];
    dx: number;
    dy: number;
  } | null>(null);
  const activePFixBgStrokeRef = useRef<{
    mode: 'erase' | 'restore';
    points: Array<{ x: number; y: number }>;
    photoRect: { x: number; y: number; width: number; height: number };
    radiusNorm: number;
  } | null>(null);
  const lastHealPtRef = useRef<{ x: number; y: number } | null>(null);
  const pendingFtUpdatesRef = useRef<Array<{ id: string; patch: Partial<AlbumLayer> }> | null>(null);
  const ftPreviewElsRef = useRef<Map<string, HTMLElement>>(new Map());
  const ftClipPhotoElsRef = useRef<Map<string, HTMLElement>>(new Map());

  // Per-document/tab independent GPU pan/zoom camera dictionary (ZERO React re-renders during zoom/pan!)
  const viewRef = useRef({ x: 40, y: 40, scale: 0.5 });
  const camerasByDocIdRef = useRef<
    Record<string, { x: number; y: number; scale: number; mode: 'fit' | 'custom' }>
  >({});
  const zoomSyncTimerRef = useRef<number | null>(null);
  const lastReportedZoomRef = useRef<number | null>(null);
  const lastDocIdRef = useRef<string>(activeDocId);

  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [dragHoverSlotId, setDragHoverSlotId] = useState<string | null>(null);
  const [isDragOverSheet, setIsDragOverSheet] = useState(false);
  const [isSpaceHeld, setIsSpaceHeld] = useState(false);
  const [isAltHeld, setIsAltHeld] = useState(false);
  const [isZHeld, setIsZHeld] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [tabListOpen, setTabListOpen] = useState(false);
  const [tabListQuery, setTabListQuery] = useState('');
  const tabBarScrollRef = useRef<HTMLDivElement>(null);
  const maskThumbTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!activeDocId || !tabBarScrollRef.current) return;
    const activeBtn = tabBarScrollRef.current.querySelector<HTMLElement>(
      `[data-doc-tab-id="${CSS.escape(activeDocId)}"]`
    );
    activeBtn?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [activeDocId, openDocs.length]);
  const maskPreviewRafRef = useRef<number | null>(null);
  const [pickedSwatch, setPickedSwatch] = useState<{ hex: string; x: number; y: number } | null>(null);
  const pickedTimerRef = useRef<number | null>(null);
  const [draggingGuide, setDraggingGuide] = useState<{
    id: string | 'new';
    orientation: 'v' | 'h';
    position: number;
  } | null>(null);
  const [snapGuides, setSnapGuides] = useState<{ v: number | null; h: number | null }>({
    v: null,
    h: null,
  });
  const [brushTipTick, setBrushTipTick] = useState(0);
  const [selectionMenu, setSelectionMenu] = useState<{ x: number; y: number } | null>(null);
  const [featherModal, setFeatherModal] = useState<{ open: boolean; value: string }>({
    open: false,
    value: '10',
  });
  const [smartObjectGuardLayerId, setSmartObjectGuardLayerId] = useState<string | null>(null);
  const [rulerUnits, setRulerUnits] = useState<'in' | 'px'>('in');
  const cursorReadoutRef = useRef<HTMLSpanElement | null>(null);
  const transformHudElRef = useRef<HTMLDivElement | null>(null);
  const brushHudElRef = useRef<HTMLDivElement | null>(null);
  const brushHudLabelRef = useRef<HTMLSpanElement | null>(null);
  const [patchPreview, setPatchPreview] = useState<{
    src: string;
    x: number;
    y: number;
    w: number;
    h: number;
    dx: number;
    dy: number;
  } | null>(null);
  const marqueeStartRef = useRef<{
    x: number;
    y: number;
    lastPtX: number;
    lastPtY: number;
    kind: 'rect' | 'ellipse';
    combineOp: SelectionCombineOp;
  } | null>(null);
  const polyLassoRef = useRef<SelectionPoint[]>([]);
  const lastBrushPtRef = useRef<{ x: number; y: number } | null>(null);
  const brushResizeDragRef = useRef<{
    startX: number;
    startY: number;
    origSize: number;
    origHardness: number;
  } | null>(null);
  const scrubbyZoomRef = useRef<{
    startX: number;
    startY: number;
    origScale: number;
    anchorX: number;
    anchorY: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => onBrushTipLoaded(() => setBrushTipTick((t) => t + 1)), []);

  useEffect(() => {
    if (!selectionPath || selectionPath.length < 3) {
      setSelectionMenu(null);
    }
  }, [selectionPath]);

  useEffect(() => {
    if (!selectionPath || selectionPath.length < 3) return;
    const onFeatherShortcut = (e: KeyboardEvent) => {
      if (e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && e.key === 'F6') {
        e.preventDefault();
        setSelectionMenu(null);
        setFeatherModal({
          open: true,
          value: String(selectionFeather > 0 ? selectionFeather : 15),
        });
      }
    };
    window.addEventListener('keydown', onFeatherShortcut);
    return () => window.removeEventListener('keydown', onFeatherShortcut);
  }, [selectionPath, selectionFeather]);

  useEffect(() => {
    if (!featherModal.open) return;
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        setFeatherModal((m) => ({ ...m, open: false }));
      }
    };
    window.addEventListener('keydown', onEscape, true);
    return () => window.removeEventListener('keydown', onEscape, true);
  }, [featherModal.open]);

  useEffect(() => {
    if (!selectionMenu) return;
    const onClose = () => setSelectionMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectionMenu(null);
    };
    window.addEventListener('pointerdown', onClose);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onClose);
      window.removeEventListener('keydown', onKey);
    };
  }, [selectionMenu]);

  const interactionRef = useRef<InteractionState | null>(null);
  const transformSessionRef = useRef<TransformSession | null>(null);
  const [transformBoxUi, setTransformBoxUi] = useState<TransformBox | null>(null);
  const panRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const brushCursorRef = useRef<HTMLDivElement>(null);
  const pfixCursorRef = useRef<HTMLDivElement>(null);
  const rafMoveRef = useRef<number | null>(null);

  // Strict FreeTransformEngine session lifecycle: active ONLY when tool === 'transform' (Ctrl+T)!
  useEffect(() => {
    if (tool !== 'transform') {
      transformSessionRef.current = null;
      setTransformBoxUi(null);
      return;
    }
    const existing = transformSessionRef.current;
    const wantPhotoOnly = selectedClipTarget === 'photo' && selectedLayerIds.length === 1;
    const sameTargets =
      existing &&
      Boolean(existing.photoOnly) === wantPhotoOnly &&
      existing.targetIds.length === selectedLayerIds.length &&
      existing.targetIds.every((id) => selectedLayerIds.includes(id));
    if (sameTargets && existing) {
      // Keep active session synced with background tight-alpha trim on entry, without clobbering multi-layer/quad boxes mid-session
      if (
        !existing.activeDrag &&
        !existing.isMulti &&
        !existing.photoOnly &&
        (!existing.curBox.corners ||
          isPerspectiveIdentity(existing.curBox.w, existing.curBox.h, existing.curBox.corners))
      ) {
        const refreshed = createTransformSession(sheet.layers, selectedLayerIds, selectedClipTarget);
        if (refreshed) {
          transformSessionRef.current = refreshed;
          setTransformBoxUi({ ...refreshed.curBox });
        }
      }
      return;
    }
    const session = createTransformSession(sheet.layers, selectedLayerIds, selectedClipTarget);
    transformSessionRef.current = session;
    setTransformBoxUi(session ? { ...session.curBox } : null);
  }, [tool, selectedLayerIds, selectedClipTarget, sheet.layers]);

  // Force Free Transform gizmo to re-measure after external context-menu flips/rotations on groups
  useEffect(() => {
    if (tool !== 'transform' || transformSyncNonce === 0) return;
    const session = createTransformSession(sheet.layers, selectedLayerIds, selectedClipTarget);
    transformSessionRef.current = session;
    setTransformBoxUi(session ? { ...session.curBox } : null);
  }, [transformSyncNonce]);

  // Arrow-key nudging strictly for the active Free Transform (Ctrl+T) target(s): 1px normal, 10px with Shift
  useEffect(() => {
    if (tool !== 'transform') return;
    const onTransformArrowKey = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (
        el &&
        (el.tagName === 'INPUT' ||
          el.tagName === 'TEXTAREA' ||
          el.tagName === 'SELECT' ||
          el.isContentEditable)
      ) {
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const step = e.shiftKey ? 10 : 1;
      let ndx = 0;
      let ndy = 0;
      if (e.key === 'ArrowLeft') ndx = -step;
      else if (e.key === 'ArrowRight') ndx = step;
      else if (e.key === 'ArrowUp') ndy = -step;
      else if (e.key === 'ArrowDown') ndy = step;
      if (ndx === 0 && ndy === 0) return;

      const session = transformSessionRef.current;
      if (!session || session.targetIds.length === 0) return;

      e.preventDefault();
      e.stopPropagation();

      session.curBox = {
        ...session.curBox,
        x: session.curBox.x + ndx,
        y: session.curBox.y + ndy,
      };
      setTransformBoxUi({ ...session.curBox });

      const cur = refs.current;
      const byId = new Map(cur.sheet.layers.map((l) => [l.id, l]));

      if (session.photoOnly && session.targetIds.length === 1) {
        const target = byId.get(session.targetIds[0]);
        if (target && target.type === 'clip_box' && target.clippedPhoto && !target.locked) {
          const cp = target.clippedPhoto;
          const baseRect = cp.lockedRect
            ? { ...cp.lockedRect }
            : getClippedPhotoSheetRect(target);
          if (baseRect) {
            cur.onUpdateLayer(
              target.id,
              {
                clippedPhoto: {
                  ...cp,
                  lockedRect: {
                    x: Math.round(baseRect.x + ndx),
                    y: Math.round(baseRect.y + ndy),
                    width: Math.max(4, Math.round(baseRect.width)),
                    height: Math.max(4, Math.round(baseRect.height)),
                  },
                },
              },
              true
            );
          }
        }
        return;
      }

      const moves: Array<{ id: string; x: number; y: number }> = [];
      for (const id of session.targetIds) {
        const target = byId.get(id);
        if (!target || target.locked || target.type === 'background') continue;
        if (target.type === 'brush' && target.brushStrokes?.length) {
          cur.onUpdateLayer(
            target.id,
            {
              x: Math.round(target.x + ndx),
              y: Math.round(target.y + ndy),
              brushStrokes: target.brushStrokes.map((st) => ({
                ...st,
                points: st.points.map((p) => ({ x: p.x + ndx, y: p.y + ndy })),
              })),
            },
            true
          );
        } else {
          moves.push({ id: target.id, x: Math.round(target.x + ndx), y: Math.round(target.y + ndy) });
        }
      }
      if (moves.length > 0) {
        cur.onMoveLayersBatch(moves, true);
      }
    };
    window.addEventListener('keydown', onTransformArrowKey);
    return () => window.removeEventListener('keydown', onTransformArrowKey);
  }, [tool]);
  const { workWidth, workHeight, widthInches, heightInches } = sheet.spec;
  const isPaintTool = tool === 'brush' || tool === 'eraser' || tool === 'spot_heal';
  const isSelectionTool =
    tool === 'lasso' ||
    tool === 'lasso_poly' ||
    tool === 'marquee_rect' ||
    tool === 'marquee_ellipse' ||
    tool === 'patch' ||
    tool === 'object_select' ||
    tool === 'quick_select' ||
    tool === 'magic_wand';
  const isPFixBrush = pfixInteractiveTool !== 'none';

  const primarySelectedId = selectedLayerIds[selectedLayerIds.length - 1] || null;

  // Imperatively push GPU transform directly to DOM (0 React re-renders!) and persist per-tab camera
  const applyViewTransform = useCallback(
    (x: number, y: number, scale: number, modeOverride?: 'fit' | 'custom') => {
      const clampedScale = Math.max(0.05, Math.min(32, scale));
      viewRef.current = { x, y, scale: clampedScale };
      const docKey = lastDocIdRef.current;
      if (docKey) {
        const prevMode = camerasByDocIdRef.current[docKey]?.mode ?? 'custom';
        camerasByDocIdRef.current[docKey] = {
          x,
          y,
          scale: clampedScale,
          mode: modeOverride ?? prevMode,
        };
      }
      const invScale = 1 / clampedScale;

      if (stageRef.current) {
        stageRef.current.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${clampedScale.toFixed(5)})`;
        stageRef.current.style.setProperty('--inv-scale', invScale.toFixed(4));
        stageRef.current.style.imageRendering = clampedScale >= 2 ? 'pixelated' : 'auto';
      }
      if (rulerHInnerRef.current) {
        rulerHInnerRef.current.style.transform = `translate3d(${x.toFixed(1)}px, 0, 0)`;
        rulerHInnerRef.current.style.width = `${(workWidth * clampedScale).toFixed(1)}px`;
      }
      if (rulerVInnerRef.current) {
        rulerVInnerRef.current.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0)`;
        rulerVInnerRef.current.style.height = `${(workHeight * clampedScale).toFixed(1)}px`;
      }
      const pctStr = `${Math.round(clampedScale * 100)}%`;
      if (zoomBadgeRef.current) zoomBadgeRef.current.textContent = pctStr;
      if (tabZoomBadgeRef.current) tabZoomBadgeRef.current.textContent = pctStr;
      if (brushCursorRef.current) {
        const d = Math.max(6, brushSettings.size * clampedScale);
        brushCursorRef.current.style.width = `${d}px`;
        brushCursorRef.current.style.height = `${d}px`;
      }
      if (pfixCursorRef.current) {
        const d = Math.max(10, pfixBrushSize * clampedScale);
        pfixCursorRef.current.style.width = `${d}px`;
        pfixCursorRef.current.style.height = `${d}px`;
      }
    },
    [workWidth, workHeight, brushSettings.size, pfixBrushSize]
  );

  const centerSheetAtScale = useCallback(
    (scale: number, modeOverride?: 'fit' | 'custom') => {
      const vp = viewportRef.current;
      if (!vp) return;
      const rect = vp.getBoundingClientRect();
      const x = (rect.width - workWidth * scale) / 2;
      const y = (rect.height - workHeight * scale) / 2;
      applyViewTransform(x, y, scale, modeOverride);
    },
    [workWidth, workHeight, applyViewTransform]
  );

  const computeFitScale = useCallback(() => {
    const vp = viewportRef.current;
    if (!vp) return 0.5;
    const rect = vp.getBoundingClientRect();
    const availW = Math.max(80, rect.width - 80);
    const availH = Math.max(80, rect.height - 80);
    return Math.max(0.05, Math.min(availW / workWidth, availH / workHeight, isSmartObjectDoc ? 8 : 1.4));
  }, [workWidth, workHeight, isSmartObjectDoc]);

  // Independent per-tab camera restore on doc switch & fit on resize (when active tab is in fit mode)
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const doFit = () => {
      const s = computeFitScale();
      centerSheetAtScale(s, 'fit');
    };
    const prevDocId = lastDocIdRef.current;
    const docChanged = prevDocId !== activeDocId;
    if (docChanged) {
      // Save outgoing tab's exact zoom/pan before switching
      if (prevDocId) {
        const curCam = viewRef.current;
        const prevMode = camerasByDocIdRef.current[prevDocId]?.mode ?? 'custom';
        camerasByDocIdRef.current[prevDocId] = {
          x: curCam.x,
          y: curCam.y,
          scale: curCam.scale,
          mode: prevMode,
        };
      }
      lastDocIdRef.current = activeDocId;
      const saved = camerasByDocIdRef.current[activeDocId];
      if (saved) {
        // Restore this tab's exact independent zoom & pan immediately!
        applyViewTransform(saved.x, saved.y, saved.scale, saved.mode);
      } else {
        doFit();
      }
    } else if (zoomMode === 'fit') {
      doFit();
    } else if (activeDocId && !camerasByDocIdRef.current[activeDocId]) {
      doFit();
    }
    const ro = new ResizeObserver(() => {
      if (refs.current.zoomMode === 'fit') {
        const s = computeFitScale();
        centerSheetAtScale(s, 'fit');
      } else {
        // Re-apply transform so rulers stay aligned without jumping scale
        const v = viewRef.current;
        applyViewTransform(v.x, v.y, v.scale);
      }
    });
    ro.observe(vp);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workWidth, workHeight, activeDocId, zoomMode]);

  // Sync external zoomPercent changes (toolbar +/-/Fit/preset) anchored at viewport center
  useEffect(() => {
    if (zoomMode === 'fit') return;
    if (lastReportedZoomRef.current === zoomPercent) {
      lastReportedZoomRef.current = null;
      return;
    }
    const vp = viewportRef.current;
    if (!vp) return;
    const nextScale = Math.max(0.1, Math.min(8, zoomPercent / 100));
    const v = viewRef.current;
    if (Math.abs(nextScale - v.scale) < 0.002) return;
    const rect = vp.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const lx = (cx - v.x) / v.scale;
    const ly = (cy - v.y) / v.scale;
    applyViewTransform(cx - lx * nextScale, cy - ly * nextScale, nextScale, 'custom');
  }, [zoomPercent, zoomMode, applyViewTransform]);

  // Warm eyedropper image cache lazily for fast Alt+Click sampling
  useEffect(() => {
    if (!isAltHeld) return;
    for (const l of sheet.layers) {
      if (!l.visible) continue;
      if (l.type === 'background' && l.bgImageSrc) getCachedImgSync(l.bgImageSrc);
      if (l.type === 'image' && (l.pfixPreviewSrc || l.imageSrc)) {
        getCachedImgSync(l.pfixPreviewSrc || l.imageSrc!);
      }
      if (l.type === 'clip_box' && l.clippedPhoto && !l.clippedPhoto.pfixBgHidesOriginal) {
        getCachedImgSync(l.clippedPhoto.pfixPreviewSrc || l.clippedPhoto.src);
      }
    }
  }, [isAltHeld, sheet.layers]);

  // Spacebar hand-pan & Alt eyedropper listeners
  useEffect(() => {
    const isEditable = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      return Boolean(
        el &&
          (el.tagName === 'INPUT' ||
            el.tagName === 'TEXTAREA' ||
            el.tagName === 'SELECT' ||
            el.isContentEditable)
      );
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Alt') {
        e.preventDefault();
        if (!e.repeat) setIsAltHeld(true);
      }
      if (e.code === 'Space' && !isEditable(e.target)) {
        e.preventDefault();
        if (!e.repeat) setIsSpaceHeld(true);
      }
      if (e.code === 'KeyZ' && !e.ctrlKey && !e.metaKey && !isEditable(e.target)) {
        if (!e.repeat) setIsZHeld(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Alt') {
        setIsAltHeld(false);
      }
      if (e.code === 'Space') {
        setIsSpaceHeld(false);
        setIsPanning(false);
        panRef.current = null;
      }
      if (e.code === 'KeyZ') {
        setIsZHeld(false);
      }
    };
    const onBlur = () => {
      setIsSpaceHeld(false);
      setIsAltHeld(false);
      setIsZHeld(false);
      setIsPanning(false);
      panRef.current = null;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  // Keep latest values in refs so window listeners attach ONCE (60fps!)
  const refs = useRef({
    sheet,
    zoomMode,
    showGuides,
    selectedLayerIds,
    selectedClipTarget,
    draggingGuide,
    workWidth,
    workHeight,
    tool,
    isSpaceHeld,
    isAltHeld,
    isZHeld,
    selectionPath,
    activeSelectionMask,
    onUpdateLayer,
    onMoveLayersBatch,
    onCommitHistory,
    onAddBrushStroke,
    onAddMaskBrushStroke,
    onAddGuide,
    onUpdateGuide,
    onRemoveGuide,
    onZoomAt,
    onTransformGroup,
    pfixInteractiveTool,
    pfixBrushSize,
    pfixBrushFeather,
    onPFixHealPatch,
    onPFixBgStroke,
    onPickColor,
    onChangeSelectionPath,
    onChangeSelectionMask,
    onLiveMaskThumb,
    onApplyPatchTransfer,
    onApplySpotHeal,
    brushSettings,
    applyViewTransform,
    guidesLocked,
    snapEnabled,
    onChangeBrushSettings,
    activeEditTarget,
    selectionCombineOp,
    widthInches,
    heightInches,
    autoSelect,
    autoSelectTarget,
    wandOptions,
    onRubberBandSelect,
    onSelectClipPhoto,
    shapeOptions,
    onCreateShapeLayer,
  });
  refs.current = {
    sheet,
    zoomMode,
    showGuides,
    selectedLayerIds,
    selectedClipTarget,
    draggingGuide,
    workWidth,
    workHeight,
    tool,
    isSpaceHeld,
    isAltHeld,
    isZHeld,
    selectionPath,
    activeSelectionMask,
    onUpdateLayer,
    onMoveLayersBatch,
    onCommitHistory,
    onAddBrushStroke,
    onAddMaskBrushStroke,
    onAddGuide,
    onUpdateGuide,
    onRemoveGuide,
    onZoomAt,
    onTransformGroup,
    pfixInteractiveTool,
    pfixBrushSize,
    pfixBrushFeather,
    onPFixHealPatch,
    onPFixBgStroke,
    onPickColor,
    onChangeSelectionPath,
    onChangeSelectionMask,
    onLiveMaskThumb,
    onApplyPatchTransfer,
    onApplySpotHeal,
    brushSettings,
    applyViewTransform,
    guidesLocked,
    snapEnabled,
    onChangeBrushSettings,
    activeEditTarget,
    selectionCombineOp,
    widthInches,
    heightInches,
    autoSelect,
    autoSelectTarget,
    wandOptions,
    onRubberBandSelect,
    onSelectClipPhoto,
    shapeOptions,
    onCreateShapeLayer,
  };

  // Native non-passive wheel handler:
  //   Alt + Scroll  = smooth cursor-anchored GPU zoom (0 React re-renders!)
  //   Ctrl + Scroll = horizontal pan left/right
  //   Shift + Scroll OR normal Scroll = vertical pan up/down
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();

      const v = viewRef.current;

      if (e.altKey) {
        const vpRect = vp.getBoundingClientRect();
        const cursorX = e.clientX - vpRect.left;
        const cursorY = e.clientY - vpRect.top;
        const logicalX = (cursorX - v.x) / v.scale;
        const logicalY = (cursorY - v.y) / v.scale;
        const factor = e.deltaY < 0 ? 1.11 : 1 / 1.11;
        const nextScale = Math.max(0.12, Math.min(6, v.scale * factor));
        if (Math.abs(nextScale - v.scale) < 0.0005) return;

        const nextX = cursorX - logicalX * nextScale;
        const nextY = cursorY - logicalY * nextScale;
        refs.current.applyViewTransform(nextX, nextY, nextScale, 'custom');

        const wheelDocId = lastDocIdRef.current;
        if (zoomSyncTimerRef.current !== null) {
          window.clearTimeout(zoomSyncTimerRef.current);
        }
        zoomSyncTimerRef.current = window.setTimeout(() => {
          zoomSyncTimerRef.current = null;
          if (lastDocIdRef.current !== wheelDocId) return;
          const pct = Math.max(12, Math.min(600, Math.round(viewRef.current.scale * 100)));
          lastReportedZoomRef.current = pct;
          refs.current.onZoomAt(pct);
        }, 160);
        return;
      }

      if (e.ctrlKey || e.metaKey) {
        const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
        refs.current.applyViewTransform(v.x - delta * 0.95, v.y, v.scale);
        return;
      }

      if (e.shiftKey) {
        const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
        refs.current.applyViewTransform(v.x, v.y - delta * 0.95, v.scale);
        return;
      }

      refs.current.applyViewTransform(v.x - e.deltaX * 0.95, v.y - e.deltaY * 0.95, v.scale);
    };

    vp.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      vp.removeEventListener('wheel', handleWheel);
      if (zoomSyncTimerRef.current !== null) window.clearTimeout(zoomSyncTimerRef.current);
    };
  }, []);

  const toLogical = (clientX: number, clientY: number) => {
    const vp = viewportRef.current;
    if (!vp) return { x: 0, y: 0 };
    const rect = vp.getBoundingClientRect();
    const v = viewRef.current;
    return {
      x: (clientX - rect.left - v.x) / v.scale,
      y: (clientY - rect.top - v.y) / v.scale,
    };
  };

  // Instant 1×1 offscreen compositor for Alt+Click eyedropper color sampling
  const sampleColorAt = (clientX: number, clientY: number) => {
    const pt = toLogical(clientX, clientY);
    const lx = pt.x;
    const ly = pt.y;
    if (!sampleCanvasRef.current) {
      sampleCanvasRef.current = document.createElement('canvas');
      sampleCanvasRef.current.width = 1;
      sampleCanvasRef.current.height = 1;
    }
    const c = sampleCanvasRef.current;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = '#18181b';
    ctx.fillRect(0, 0, 1, 1);

    for (const l of refs.current.sheet.layers) {
      if (!l.visible || l.opacity <= 0) continue;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, l.opacity / 100));
      if (l.type === 'background') {
        if (l.bgColor) {
          ctx.fillStyle = l.bgColor;
          ctx.fillRect(0, 0, 1, 1);
        }
        if (l.bgImageSrc) {
          const img = getCachedImgSync(l.bgImageSrc);
          if (img) {
            const fit = computeFittedImageRect(
              img.naturalWidth,
              img.naturalHeight,
              workWidth,
              workHeight,
              'cover'
            );
            try {
              ctx.drawImage(img, fit.offsetX - lx, fit.offsetY - ly, fit.drawW, fit.drawH);
            } catch {
              // ignore tainted image
            }
          }
        }
      } else if (l.type === 'image') {
        if (lx >= l.x && lx <= l.x + l.width && ly >= l.y && ly <= l.y + l.height) {
          const src = l.pfixPreviewSrc || l.imageSrc;
          if (src) {
            const img = getCachedImgSync(src);
            if (img) {
              try {
                ctx.drawImage(img, l.x - lx, l.y - ly, l.width, l.height);
              } catch {
                // ignore tainted image
              }
            }
          } else if (l.shapeFillColor) {
            ctx.fillStyle = l.shapeFillColor;
            ctx.fillRect(0, 0, 1, 1);
          }
        }
      } else if (l.type === 'clip_box') {
        if (lx >= l.x && lx <= l.x + l.width && ly >= l.y && ly <= l.y + l.height) {
          const cp = l.clippedPhoto;
          if (cp && !cp.pfixBgHidesOriginal) {
            const img = getCachedImgSync(cp.pfixPreviewSrc || cp.src);
            if (img) {
              const r = cp.lockedRect
                ? {
                    offsetX: cp.lockedRect.x - l.x,
                    offsetY: cp.lockedRect.y - l.y,
                    drawW: cp.lockedRect.width,
                    drawH: cp.lockedRect.height,
                  }
                : computeFittedImageRect(
                    cp.naturalWidth,
                    cp.naturalHeight,
                    l.width,
                    l.height,
                    cp.fitMode,
                    cp.scale,
                    cp.panX,
                    cp.panY
                  );
              try {
                ctx.drawImage(img, l.x + r.offsetX - lx, l.y + r.offsetY - ly, r.drawW, r.drawH);
              } catch {
                // ignore tainted image
              }
            }
          } else if (l.shapeFillColor || l.boxFillColor) {
            ctx.fillStyle = l.shapeFillColor || l.boxFillColor || '#232329';
            ctx.fillRect(0, 0, 1, 1);
          }
        }
      }
      ctx.restore();
    }

    try {
      const px = ctx.getImageData(0, 0, 1, 1).data;
      const hex = rgbToHex(px[0], px[1], px[2]);
      refs.current.onPickColor?.(hex);
      setPickedSwatch({ hex, x: clientX, y: clientY });
      if (pickedTimerRef.current !== null) window.clearTimeout(pickedTimerRef.current);
      pickedTimerRef.current = window.setTimeout(() => setPickedSwatch(null), 900);
    } catch {
      // canvas tainted by CORS image
    }
  };

  const alphaHitCacheRef = useRef<
    Map<string, { w: number; h: number; data: Uint8ClampedArray } | 'loading' | 'error'>
  >(new Map());

  const getAlphaAtNorm = (url: string, nx: number, ny: number): boolean => {
    const cache = alphaHitCacheRef.current;
    const entry = cache.get(url);
    if (!entry) {
      cache.set(url, 'loading');
      const img = new Image();
      if (!url.startsWith('blob:') && !url.startsWith('data:')) img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const maxDim = 128;
          const sc = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
          const cw = Math.max(2, Math.round((img.naturalWidth || 1) * sc));
          const ch = Math.max(2, Math.round((img.naturalHeight || 1) * sc));
          const c = document.createElement('canvas');
          c.width = cw;
          c.height = ch;
          const ctx = c.getContext('2d', { willReadFrequently: true });
          if (!ctx) {
            cache.set(url, 'error');
            return;
          }
          ctx.drawImage(img, 0, 0, cw, ch);
          const data = ctx.getImageData(0, 0, cw, ch).data;
          cache.set(url, { w: cw, h: ch, data });
        } catch {
          cache.set(url, 'error');
        }
      };
      img.onerror = () => cache.set(url, 'error');
      img.src = url;
      return true;
    }
    if (entry === 'loading' || entry === 'error') return true;
    const px = Math.max(0, Math.min(entry.w - 1, Math.floor(nx * entry.w)));
    const py = Math.max(0, Math.min(entry.h - 1, Math.floor(ny * entry.h)));
    return entry.data[(py * entry.w + px) * 4 + 3] > 0;
  };

  const toLayerLocalNorm = (
    l: AlbumLayer,
    lx: number,
    ly: number
  ): { nx: number; ny: number } | null => {
    if (l.width <= 0 || l.height <= 0) return null;
    let tx = lx;
    let ty = ly;
    if (l.rotation) {
      const cx = l.x + l.width / 2;
      const cy = l.y + l.height / 2;
      const rad = (-l.rotation * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const dx = lx - cx;
      const dy = ly - cy;
      tx = cx + dx * cos - dy * sin;
      ty = cy + dx * sin + dy * cos;
    }
    const nx = (tx - l.x) / l.width;
    const ny = (ty - l.y) / l.height;
    if (nx < 0 || nx > 1 || ny < 0 || ny > 1) return null;
    return { nx, ny };
  };

  const hitTestLayerAlpha = (l: AlbumLayer, lx: number, ly: number): boolean => {
    if (l.type === 'background') return false;
    if (l.type === 'brush') return hitTestBrushLayer(l, lx, ly);
    const norm = toLayerLocalNorm(l, lx, ly);
    if (!norm) return false;
    if (l.hasLayerMask && l.layerMaskEnabled !== false && l.layerMaskSrc) {
      if (!getAlphaAtNorm(l.layerMaskSrc, norm.nx, norm.ny)) return false;
    }
    if (l.maskUrl) {
      if (!getAlphaAtNorm(l.maskUrl, norm.nx, norm.ny)) return false;
    }
    const imgUrl =
      l.type === 'image'
        ? l.pfixPreviewSrc || l.imageSrc
        : l.type === 'clip_box'
        ? l.originalShapeSrc
        : undefined;
    if (imgUrl && !l.isClipContainer && l.type === 'image') {
      if (!getAlphaAtNorm(imgUrl, norm.nx, norm.ny)) return false;
    } else if (l.type === 'clip_box' && l.originalShapeSrc && (!l.isShapeLayer || !l.shapeModified)) {
      if (!getAlphaAtNorm(l.originalShapeSrc, norm.nx, norm.ny)) return false;
    }
    return true;
  };

  // Strict Photoshop 2025 top-to-bottom single-click hit-tester: stops on the FIRST visible hit!
  // For a clipped image (isClippingMask), requires BOTH clippedImage alpha > 0 AND base box alpha > 0,
  // returning ONLY the clipped image (never the base placeholder RAPID_CLIP_BOX).
  const findTopVisibleLayerAtPoint = (lx: number, ly: number): AlbumLayer | null => {
    for (let i = sheet.layers.length - 1; i >= 0; i--) {
      const l = sheet.layers[i];
      if (!l.visible || l.locked || l.type === 'background') continue;
      if (l.isClippingMask) {
        let base: AlbumLayer | null = null;
        for (let j = i - 1; j >= 0; j--) {
          const cand = sheet.layers[j];
          if (cand.type === 'background') break;
          base = cand;
          if (!cand.isClippingMask) break;
        }
        if (!base || !base.visible) continue;
        if (hitTestLayerAlpha(base, lx, ly) && hitTestLayerAlpha(l, lx, ly)) {
          return l;
        }
        continue;
      }
      if (hitTestLayerAlpha(l, lx, ly)) {
        return l;
      }
    }
    return null;
  };

  const getLayersAtPoint = (lx: number, ly: number): AlbumLayer[] => {
    const hitSet = new Set<string>();
    const pointInLayer = (l: AlbumLayer): boolean => {
      if (l.type === 'background') return true;
      if (l.type === 'brush') return hitTestBrushLayer(l, lx, ly);
      let tx = lx;
      let ty = ly;
      if (l.rotation) {
        const cx = l.x + l.width / 2;
        const cy = l.y + l.height / 2;
        const rad = (-l.rotation * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const dx = lx - cx;
        const dy = ly - cy;
        tx = cx + dx * cos - dy * sin;
        ty = cy + dx * sin + dy * cos;
      }
      return tx >= l.x && tx <= l.x + l.width && ty >= l.y && ty <= l.y + l.height;
    };

    for (let i = sheet.layers.length - 1; i >= 0; i--) {
      const l = sheet.layers[i];
      if (!l.visible) continue;
      if (pointInLayer(l)) {
        hitSet.add(l.id);
        if (l.isClippingMask) {
          for (let j = i - 1; j >= 0; j--) {
            const base = sheet.layers[j];
            if (base.type === 'background') break;
            hitSet.add(base.id);
            if (!base.isClippingMask) break;
          }
        }
      }
    }

    const hits: AlbumLayer[] = [];
    for (let i = sheet.layers.length - 1; i >= 0; i--) {
      const l = sheet.layers[i];
      if (hitSet.has(l.id)) hits.push(l);
    }
    return hits;
  };

  // ONE-TIME global pointermove/pointerup listeners with rAF throttling (silky 60fps!)
  useEffect(() => {
    let latestMoveEvent: PointerEvent | null = null;

    const processPointerMove = () => {
      rafMoveRef.current = null;
      const e = latestMoveEvent;
      if (!e) return;
      const cur = refs.current;

      // HIGHEST PRIORITY: Dedicated Photoshop 2025 FreeTransformEngine (60fps DOM preview, commit on pointerup!)
      const ftSession = transformSessionRef.current;
      if (ftSession && ftSession.activeDrag) {
        const pt = toLogical(e.clientX, e.clientY);
        const solved = solveTransformDrag(
          ftSession,
          pt.x,
          pt.y,
          { shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey },
          12
        );
        if (solved) {
          setTransformBoxUi({ ...solved.nextBox });
          if (transformHudElRef.current) {
            transformHudElRef.current.style.display = 'block';
            transformHudElRef.current.style.transform = `translate3d(${e.clientX + 16}px, ${e.clientY + 16}px, 0)`;
            transformHudElRef.current.textContent = solved.hudText;
          }
          pendingFtUpdatesRef.current = solved.layerUpdates;
          const sheetEl = sheetRef.current;
          if (sheetEl) {
            for (const u of solved.layerUpdates) {
              let el = ftPreviewElsRef.current.get(u.id);
              if (!el || !el.isConnected) {
                el = sheetEl.querySelector<HTMLElement>(`[data-layer-id="${CSS.escape(u.id)}"]`) || undefined;
                if (el) ftPreviewElsRef.current.set(u.id, el);
              }
              if (el) {
                if (u.patch.x !== undefined) el.style.left = `${u.patch.x}px`;
                if (u.patch.y !== undefined) el.style.top = `${u.patch.y}px`;
                if (u.patch.width !== undefined) el.style.width = `${u.patch.width}px`;
                if (u.patch.height !== undefined) el.style.height = `${u.patch.height}px`;
                if (
                  u.patch.rotation !== undefined ||
                  u.patch.flipX !== undefined ||
                  u.patch.flipY !== undefined
                ) {
                  const base = cur.sheet.layers.find((l) => l.id === u.id);
                  const rot = u.patch.rotation ?? base?.rotation ?? 0;
                  const fx = (u.patch.flipX ?? base?.flipX) ? -1 : 1;
                  const fy = (u.patch.flipY ?? base?.flipY) ? -1 : 1;
                  el.style.transform = `rotate(${rot}deg)${fx < 0 || fy < 0 ? ` scale(${fx}, ${fy})` : ''}`;
                }
              }
              if (u.patch.clippedPhoto?.lockedRect) {
                const base = cur.sheet.layers.find((l) => l.id === u.id);
                if (base) {
                  let clipEl = ftClipPhotoElsRef.current.get(u.id);
                  if (!clipEl || !clipEl.isConnected) {
                    clipEl =
                      sheetEl.querySelector<HTMLElement>(
                        `[data-clip-photo-id="${CSS.escape(u.id)}"]`
                      ) || undefined;
                    if (clipEl) ftClipPhotoElsRef.current.set(u.id, clipEl);
                  }
                  if (clipEl) {
                    const lr = u.patch.clippedPhoto.lockedRect;
                    clipEl.style.transition = 'none';
                    clipEl.style.left = `${lr.x - base.x}px`;
                    clipEl.style.top = `${lr.y - base.y}px`;
                    clipEl.style.width = `${lr.width}px`;
                    clipEl.style.height = `${lr.height}px`;
                  }
                }
              }
            }
          }
        }
        return;
      }

      if (brushResizeDragRef.current) {
        const br = brushResizeDragRef.current;
        const dx = e.clientX - br.startX;
        const dy = e.clientY - br.startY;
        const nextSize = Math.max(1, Math.min(2000, Math.round(br.origSize + dx * 1.5)));
        const nextHard = Math.max(0, Math.min(100, Math.round(br.origHardness - dy * 0.5)));
        if (brushHudElRef.current) {
          const diam = Math.max(8, nextSize * viewRef.current.scale);
          brushHudElRef.current.style.display = 'flex';
          brushHudElRef.current.style.left = `${br.startX}px`;
          brushHudElRef.current.style.top = `${br.startY}px`;
          brushHudElRef.current.style.width = `${diam}px`;
          brushHudElRef.current.style.height = `${diam}px`;
        }
        if (brushHudLabelRef.current) {
          brushHudLabelRef.current.textContent = `${nextSize}px · ${nextHard}%`;
        }
        cur.onChangeBrushSettings?.({ size: nextSize, hardness: nextHard });
        return;
      }

      if (scrubbyZoomRef.current) {
        const sz = scrubbyZoomRef.current;
        const dx = e.clientX - sz.startX;
        const dy = e.clientY - sz.startY;
        const delta = dx + dy * 0.45;
        if (Math.hypot(dx, dy) > 3) sz.moved = true;
        if (sz.moved) {
          const factor = Math.pow(1.008, delta);
          const nextScale = Math.max(0.1, Math.min(16, sz.origScale * factor));
          const vp = viewportRef.current;
          if (vp) {
            const vpRect = vp.getBoundingClientRect();
            const cx = sz.anchorX - vpRect.left;
            const cy = sz.anchorY - vpRect.top;
            const v = viewRef.current;
            const lx = (cx - v.x) / v.scale;
            const ly = (cy - v.y) / v.scale;
            refs.current.applyViewTransform(cx - lx * nextScale, cy - ly * nextScale, nextScale);
          }
        }
        return;
      }

      if (cur.draggingGuide) {
        const pt = toLogical(e.clientX, e.clientY);
        const pos = cur.draggingGuide.orientation === 'v' ? Math.round(pt.x) : Math.round(pt.y);
        setDraggingGuide({ ...cur.draggingGuide, position: pos });
        if (cur.draggingGuide.id !== 'new') {
          cur.onUpdateGuide(cur.draggingGuide.id, pos);
        }
        return;
      }

      if (shapeStartRef.current) {
        const ss = shapeStartRef.current;
        const pt = toLogical(e.clientX, e.clientY);
        const kind = cur.shapeOptions?.kind || 'rect';
        let dx = pt.x - ss.x;
        let dy = pt.y - ss.y;
        let liveD = '';

        if (kind === 'line') {
          let ex = pt.x;
          let ey = pt.y;
          if (e.shiftKey) {
            const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
            const len = Math.hypot(dx, dy);
            dx = Math.cos(angle) * len;
            dy = Math.sin(angle) * len;
          }
          const sx = e.altKey ? ss.x - dx : ss.x;
          const sy = e.altKey ? ss.y - dy : ss.y;
          ex = ss.x + dx;
          ey = ss.y + dy;
          liveD = `M ${sx.toFixed(1)} ${sy.toFixed(1)} L ${ex.toFixed(1)} ${ey.toFixed(1)}`;
        } else {
          if (e.shiftKey) {
            const s = Math.max(Math.abs(dx), Math.abs(dy));
            dx = dx < 0 ? -s : s;
            dy = dy < 0 ? -s : s;
          }
          const rx = e.altKey ? ss.x - Math.abs(dx) : Math.min(ss.x, ss.x + dx);
          const ry = e.altKey ? ss.y - Math.abs(dy) : Math.min(ss.y, ss.y + dy);
          const rw = e.altKey ? Math.abs(dx) * 2 : Math.abs(dx);
          const rh = e.altKey ? Math.abs(dy) * 2 : Math.abs(dy);
          if (kind === 'ellipse') {
            const cx = rx + rw / 2;
            const cy = ry + rh / 2;
            const rxE = Math.max(0.5, rw / 2);
            const ryE = Math.max(0.5, rh / 2);
            liveD = `M ${(cx - rxE).toFixed(1)} ${cy.toFixed(1)} A ${rxE.toFixed(1)} ${ryE.toFixed(1)} 0 1 0 ${(cx + rxE).toFixed(1)} ${cy.toFixed(1)} A ${rxE.toFixed(1)} ${ryE.toFixed(1)} 0 1 0 ${(cx - rxE).toFixed(1)} ${cy.toFixed(1)} Z`;
          } else {
            const rectPts = buildRectPoints(rx, ry, rx + rw, ry + rh);
            liveD = selectionPointsToSvgPath(rectPts);
          }
        }
        if (liveLassoUnderPathRef.current) liveLassoUnderPathRef.current.setAttribute('d', liveD);
        if (liveLassoPathRef.current) liveLassoPathRef.current.setAttribute('d', liveD);
        return;
      }

      if (rubberBandRef.current) {
        const rb = rubberBandRef.current;
        const left = Math.min(rb.startClientX, e.clientX);
        const top = Math.min(rb.startClientY, e.clientY);
        const width = Math.abs(e.clientX - rb.startClientX);
        const height = Math.abs(e.clientY - rb.startClientY);
        if (rubberBandElRef.current) {
          rubberBandElRef.current.style.display = 'block';
          rubberBandElRef.current.style.left = `${left}px`;
          rubberBandElRef.current.style.top = `${top}px`;
          rubberBandElRef.current.style.width = `${Math.max(1, width)}px`;
          rubberBandElRef.current.style.height = `${Math.max(1, height)}px`;
        }
        return;
      }

      if (objectSelectStartRef.current) {
        const os = objectSelectStartRef.current;
        const pt = toLogical(e.clientX, e.clientY);
        const rx = Math.min(os.x, pt.x);
        const ry = Math.min(os.y, pt.y);
        const rw = Math.abs(pt.x - os.x);
        const rh = Math.abs(pt.y - os.y);
        const rectPts = buildRectPoints(rx, ry, rx + rw, ry + rh);
        activeLassoRef.current = rectPts;
        const liveD = selectionPointsToSvgPath(rectPts);
        if (liveLassoUnderPathRef.current) liveLassoUnderPathRef.current.setAttribute('d', liveD);
        if (liveLassoPathRef.current) liveLassoPathRef.current.setAttribute('d', liveD);
        return;
      }

      if (quickSelectStrokeRef.current) {
        const pt = toLogical(e.clientX, e.clientY);
        const pts = quickSelectStrokeRef.current;
        const prev = pts[pts.length - 1];
        if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) >= 4) {
          pts.push({ x: pt.x, y: pt.y });
          const liveCanvas = liveBrushCanvasRef.current;
          if (liveCanvas) {
            const ctx = liveCanvas.getContext('2d');
            if (ctx) {
              ctx.fillStyle = 'rgba(56, 151, 240, 0.35)';
              ctx.beginPath();
              ctx.arc(pt.x, pt.y, Math.max(4, cur.brushSettings.size / 2), 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
        return;
      }

      if (marqueeStartRef.current) {
        const ms = marqueeStartRef.current;
        const pt = toLogical(e.clientX, e.clientY);
        // Exact Photoshop Spacebar + Drag repositions the marquee anchor mid-draw!
        if (cur.isSpaceHeld) {
          ms.x += pt.x - ms.lastPtX;
          ms.y += pt.y - ms.lastPtY;
        }
        ms.lastPtX = pt.x;
        ms.lastPtY = pt.y;
        let x0 = ms.x;
        let y0 = ms.y;
        let w = pt.x - x0;
        let h = pt.y - y0;
        if (e.shiftKey) {
          const s = Math.max(Math.abs(w), Math.abs(h));
          w = w < 0 ? -s : s;
          h = h < 0 ? -s : s;
        }
        if (e.altKey) {
          x0 = ms.x - w;
          y0 = ms.y - h;
          w *= 2;
          h *= 2;
        }
        const rx = Math.min(x0, x0 + w);
        const ry = Math.min(y0, y0 + h);
        const rw = Math.abs(w);
        const rh = Math.abs(h);
        const pts =
          ms.kind === 'ellipse'
            ? buildEllipsePoints(rx, ry, rx + rw, ry + rh, 64)
            : buildRectPoints(rx, ry, rx + rw, ry + rh);
        activeLassoRef.current = pts;
        const liveD = selectionPointsToSvgPath(pts);
        if (liveLassoUnderPathRef.current) liveLassoUnderPathRef.current.setAttribute('d', liveD);
        if (liveLassoPathRef.current) liveLassoPathRef.current.setAttribute('d', liveD);
        const wIn = (rw / Math.max(1, cur.workWidth)) * cur.widthInches;
        const hIn = (rh / Math.max(1, cur.workHeight)) * cur.heightInches;
        if (transformHudElRef.current) {
          transformHudElRef.current.style.display = 'block';
          transformHudElRef.current.style.transform = `translate3d(${e.clientX + 16}px, ${e.clientY + 16}px, 0)`;
          transformHudElRef.current.textContent = `W: ${wIn.toFixed(2)} in  H: ${hIn.toFixed(2)} in`;
        }
        return;
      }

      if (activePatchDragRef.current) {
        const pd = activePatchDragRef.current;
        const pt = toLogical(e.clientX, e.clientY);
        pd.dx = pt.x - pd.startX;
        pd.dy = pt.y - pd.startY;
        if (livePatchGhostRef.current) {
          livePatchGhostRef.current.setAttribute(
            'd',
            selectionPointsToSvgPath(pd.points, pd.dx, pd.dy)
          );
        }
        setPatchPreview((prev) => (prev ? { ...prev, dx: pd.dx, dy: pd.dy } : null));
        return;
      }

      if (activeLassoRef.current) {
        const pt = toLogical(e.clientX, e.clientY);
        const pts = activeLassoRef.current;
        const prev = pts[pts.length - 1];
        if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) >= 4) {
          pts.push({ x: pt.x, y: pt.y });
          const liveD = selectionPointsToSvgPath(pts);
          if (liveLassoUnderPathRef.current) {
            liveLassoUnderPathRef.current.setAttribute('d', liveD);
          }
          if (liveLassoPathRef.current) {
            liveLassoPathRef.current.setAttribute('d', liveD);
          }
        }
        return;
      }

      if (activePFixBgStrokeRef.current) {
        const pt = toLogical(e.clientX, e.clientY);
        const stBg = activePFixBgStrokeRef.current;
        const r = stBg.photoRect;
        const nx = Math.max(0, Math.min(1, (pt.x - r.x) / Math.max(1, r.width)));
        const ny = Math.max(0, Math.min(1, (pt.y - r.y) / Math.max(1, r.height)));
        const prev = stBg.points[stBg.points.length - 1];
        stBg.points.push({ x: nx, y: ny });
        const liveCanvas = liveBrushCanvasRef.current;
        if (liveCanvas) {
          const ctx = liveCanvas.getContext('2d');
          if (ctx) {
            ctx.save();
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.lineWidth = Math.max(4, cur.pfixBrushSize);
            ctx.strokeStyle =
              stBg.mode === 'erase' ? 'rgba(244, 63, 94, 0.45)' : 'rgba(16, 185, 129, 0.45)';
            ctx.beginPath();
            if (prev) {
              ctx.moveTo(r.x + prev.x * r.width, r.y + prev.y * r.height);
            } else {
              ctx.moveTo(r.x + nx * r.width, r.y + ny * r.height);
            }
            ctx.lineTo(r.x + nx * r.width, r.y + ny * r.height);
            ctx.stroke();
            ctx.restore();
          }
        }
        return;
      }

      if (spotHealStrokeRef.current) {
        const pt = toLogical(e.clientX, e.clientY);
        const pts = spotHealStrokeRef.current;
        const prevPt = pts[pts.length - 1];
        pts.push({ x: pt.x, y: pt.y });
        const liveCanvas = liveBrushCanvasRef.current;
        if (liveCanvas) {
          const ctx = liveCanvas.getContext('2d');
          if (ctx) {
            ctx.save();
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
            ctx.lineWidth = Math.max(4, cur.brushSettings?.size ?? 40);
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.beginPath();
            if (prevPt) ctx.moveTo(prevPt.x, prevPt.y);
            else ctx.moveTo(pt.x, pt.y);
            ctx.lineTo(pt.x, pt.y);
            ctx.stroke();
            ctx.restore();
          }
        }
        return;
      }

      if (activeStrokeRef.current) {
        const pt = toLogical(e.clientX, e.clientY);
        const s = activeStrokeRef.current;
        const prevPt = s.points[s.points.length - 1];
        s.points.push({ x: pt.x, y: pt.y });
        const isMaskEdit = cur.activeEditTarget === 'mask';
        const drawNow = () => {
          const liveCanvas = liveBrushCanvasRef.current;
          if (liveCanvas) {
            const ctx = liveCanvas.getContext('2d');
            if (ctx) {
              ctx.save();
              const selD =
                cur.activeSelectionMask?.paths.length
                  ? cur.activeSelectionMask.paths.map((p) => selectionPointsToSvgPath(p.points)).join(' ')
                  : cur.selectionPath?.length && cur.selectionPath.length >= 3
                  ? selectionPointsToSvgPath(cur.selectionPath)
                  : '';
              if (selD) {
                try {
                  ctx.clip(new Path2D(selD));
                } catch {
                  // Ignore invalid Path2D
                }
              }
              const colLower = (s.color || '#000000').toLowerCase();
              const isDarkHide =
                colLower === '#000000' || colLower === '#000' || s.isEraser;
              const previewStroke: BrushStrokePath = isMaskEdit
                ? {
                    ...s,
                    isEraser: false,
                    color: isDarkHide ? '#f43f5e' : '#22d3ee',
                    opacity: Math.min(0.42, Math.max(0.18, s.opacity * 0.65)),
                    points: prevPt ? [prevPt, { x: pt.x, y: pt.y }] : [{ x: pt.x, y: pt.y }],
                  }
                : {
                    ...s,
                    isEraser: false,
                    color: s.isEraser ? '#ff5f6d' : s.color,
                    opacity: s.isEraser ? Math.min(0.45, s.opacity) : s.opacity,
                    points: prevPt ? [prevPt, { x: pt.x, y: pt.y }] : [{ x: pt.x, y: pt.y }],
                  };
              renderBrushStrokesToContext(ctx, [previewStroke], 1, 1);
              ctx.restore();
            }
          }
        };
        if (maskPreviewRafRef.current) cancelAnimationFrame(maskPreviewRafRef.current);
        maskPreviewRafRef.current = requestAnimationFrame(drawNow);

        // Debounced live 64x64 grayscale mask thumbnail sync in LayersPanel (~80ms)
        if (isMaskEdit && cur.onLiveMaskThumb) {
          const primaryId = cur.selectedLayerIds[cur.selectedLayerIds.length - 1];
          const primary = cur.sheet.layers.find((l) => l.id === primaryId);
          if (primary && primary.hasLayerMask && !maskThumbTimerRef.current) {
            maskThumbTimerRef.current = window.setTimeout(() => {
              maskThumbTimerRef.current = null;
              const tc = document.createElement('canvas');
              tc.width = 64;
              tc.height = 64;
              const tctx = tc.getContext('2d');
              if (!tctx) return;
              tctx.fillStyle = primary.layerMaskInverted ? '#000000' : '#ffffff';
              tctx.fillRect(0, 0, 64, 64);
              const drawStrokes = () => {
                const sx = 64 / Math.max(1, primary.width);
                const sy = 64 / Math.max(1, primary.height);
                if (primary.maskBrushStrokes?.length) {
                  renderBrushStrokesToContext(tctx, primary.maskBrushStrokes, sx, sy);
                }
                if (activeStrokeRef.current) {
                  const localPts = activeStrokeRef.current.points.map((p) => ({
                    x: p.x - primary.x,
                    y: p.y - primary.y,
                  }));
                  renderBrushStrokesToContext(
                    tctx,
                    [{ ...activeStrokeRef.current, points: localPts }],
                    sx,
                    sy
                  );
                }
                cur.onLiveMaskThumb?.(primary.id, tc.toDataURL('image/png'));
              };
              if (primary.layerMaskSrc) {
                const cachedMask = getCachedImgSync(primary.layerMaskSrc);
                if (cachedMask) {
                  tctx.drawImage(cachedMask, 0, 0, 64, 64);
                  drawStrokes();
                } else {
                  getCachedImgAsync(primary.layerMaskSrc).then((img) => {
                    if (img) tctx.drawImage(img, 0, 0, 64, 64);
                    drawStrokes();
                  });
                }
              } else {
                drawStrokes();
              }
            }, 80);
          }
        }
        return;
      }

      const st = interactionRef.current;
      if (!st) return;

      // 4px screen-space deadzone prevents clicking an image from EVER shifting/snapping it!
      if (!st.hasDragged) {
        if (Math.hypot(e.clientX - st.startClientX, e.clientY - st.startClientY) < 4) {
          return;
        }
        st.hasDragged = true;
      }

      const scale = viewRef.current.scale;
      const dx = (e.clientX - st.startClientX) / scale;
      const dy = (e.clientY - st.startClientY) / scale;
      const mods = { shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey };
      st.changed = true;

      if (st.mode === 'move') {
        let nx = st.origLayer.x + dx;
        let ny = st.origLayer.y + dy;
        let vGuide: number | null = null;
        let hGuide: number | null = null;
        const snapThresh = 6 / scale;
        const vTargets: number[] = [];
        const hTargets: number[] = [];
        if (cur.snapEnabled) {
          vTargets.push(0, cur.workWidth / 2, cur.workWidth);
          hTargets.push(0, cur.workHeight / 2, cur.workHeight);
          if (cur.showGuides) {
            cur.sheet.guides.forEach((g: GuideLine) => {
              if (g.orientation === 'v') vTargets.push(g.position);
              else hTargets.push(g.position);
            });
          }
          // Smart Guides: snap to adjacent visible layers' edges & centers
          cur.sheet.layers.forEach((l: AlbumLayer) => {
            if (!l.visible || l.type === 'background' || l.id === st.layerId) return;
            vTargets.push(l.x, l.x + l.width / 2, l.x + l.width);
            hTargets.push(l.y, l.y + l.height / 2, l.y + l.height);
          });
        }

        const cx = nx + st.origLayer.width / 2;
        for (const t of vTargets) {
          if (Math.abs(cx - t) < snapThresh) {
            nx = t - st.origLayer.width / 2;
            vGuide = t;
            break;
          }
          if (Math.abs(nx - t) < snapThresh) {
            nx = t;
            vGuide = t;
            break;
          }
          if (Math.abs(nx + st.origLayer.width - t) < snapThresh) {
            nx = t - st.origLayer.width;
            vGuide = t;
            break;
          }
        }

        const cy = ny + st.origLayer.height / 2;
        for (const t of hTargets) {
          if (Math.abs(cy - t) < snapThresh) {
            ny = t - st.origLayer.height / 2;
            hGuide = t;
            break;
          }
          if (Math.abs(ny - t) < snapThresh) {
            ny = t;
            hGuide = t;
            break;
          }
          if (Math.abs(ny + st.origLayer.height - t) < snapThresh) {
            ny = t - st.origLayer.height;
            hGuide = t;
            break;
          }
        }

        const appliedDx = Math.round(nx) - st.origLayer.x;
        const appliedDy = Math.round(ny) - st.origLayer.y;
        if (lastSnapRef.current.v !== vGuide || lastSnapRef.current.h !== hGuide) {
          lastSnapRef.current = { v: vGuide, h: hGuide };
          setSnapGuides({ v: vGuide, h: hGuide });
        }

        if (st.origLayersMap && st.origLayersMap.size > 1) {
          const moves: Array<{ id: string; x: number; y: number }> = [];
          st.origLayersMap.forEach((origPos, id) => {
            moves.push({ id, x: Math.round(origPos.x + appliedDx), y: Math.round(origPos.y + appliedDy) });
          });
          if (st.dragDomEls) {
            for (const el of st.dragDomEls) el.style.translate = `${appliedDx}px ${appliedDy}px`;
          }
          if (st.selDomEls) {
            for (const el of st.selDomEls) el.style.translate = `${appliedDx}px ${appliedDy}px`;
          }
          st.pendingCommit = { kind: 'batch', moves };
        } else {
          const origCp = st.origLayer.clippedPhoto;
          // If mask is UNLINKED and Mask Thumbnail is focused, move ONLY the mask offset independently!
          if (
            cur.activeEditTarget === 'mask' &&
            st.origLayer.hasLayerMask &&
            st.origLayer.layerMaskLinked === false
          ) {
            st.pendingCommit = {
              kind: 'layer',
              id: st.layerId,
              patch: {
                layerMaskOffsetX: Math.round((st.origLayer.layerMaskOffsetX || 0) + appliedDx),
                layerMaskOffsetY: Math.round((st.origLayer.layerMaskOffsetY || 0) + appliedDy),
              },
            };
            return;
          }
          if (st.dragDomEls) {
            for (const el of st.dragDomEls) el.style.translate = `${appliedDx}px ${appliedDy}px`;
          }
          if (st.selDomEls) {
            for (const el of st.selDomEls) el.style.translate = `${appliedDx}px ${appliedDy}px`;
          }
          if (st.origLayer.type === 'clip_box' && origCp && st.photoDomEls) {
            for (const el of st.photoDomEls) el.style.translate = `${-appliedDx}px ${-appliedDy}px`;
          }
          const movePatch: Partial<AlbumLayer> = { x: Math.round(nx), y: Math.round(ny) };
          if (st.origLayer.type === 'clip_box' && origCp) {
            const frozenRect = st.origPhotoRect || getClippedPhotoSheetRect(st.origLayer);
            if (frozenRect) {
              movePatch.clippedPhoto = {
                ...origCp,
                lockedRect: { ...frozenRect },
              };
            }
          }
          st.pendingCommit = { kind: 'layer', id: st.layerId, patch: movePatch };
        }
      } else if (st.mode === 'group_move' && st.origGroupLayers && st.origGroupLayers.size > 0) {
        const appliedDx = Math.round(dx);
        const appliedDy = Math.round(dy);
        if (st.dragDomEls) {
          for (const el of st.dragDomEls) el.style.translate = `${appliedDx}px ${appliedDy}px`;
        }
        if (st.selDomEls) {
          for (const el of st.selDomEls) el.style.translate = `${appliedDx}px ${appliedDy}px`;
        }
        const updates: Array<{ id: string; patch: Partial<AlbumLayer> }> = [];
        st.origGroupLayers.forEach((orig, id) => {
          const patch: Partial<AlbumLayer> = {
            x: Math.round(orig.x + appliedDx),
            y: Math.round(orig.y + appliedDy),
          };
          const liveLayer = cur.sheet.layers.find((l) => l.id === id);
          if (liveLayer && liveLayer.type === 'clip_box' && liveLayer.clippedPhoto && orig.lockedRect) {
            patch.clippedPhoto = {
              ...liveLayer.clippedPhoto,
              lockedRect: {
                x: Math.round(orig.lockedRect.x + appliedDx),
                y: Math.round(orig.lockedRect.y + appliedDy),
                width: orig.lockedRect.width,
                height: orig.lockedRect.height,
              },
            };
          }
          updates.push({ id, patch });
        });
        st.pendingCommit = { kind: 'group', updates };
      } else if (st.mode === 'photo_move' && st.origLayer.clippedPhoto && st.origPhotoRect) {
        const origCp = st.origLayer.clippedPhoto;
        if (st.photoDomEls) {
          for (const el of st.photoDomEls) el.style.translate = `${dx}px ${dy}px`;
        }
        if (st.selDomEls) {
          for (const el of st.selDomEls) el.style.translate = `${dx}px ${dy}px`;
        }
        st.pendingCommit = {
          kind: 'layer',
          id: st.layerId,
          patch: {
            clippedPhoto: {
              ...origCp,
              lockedRect: {
                x: Math.round(st.origPhotoRect.x + dx),
                y: Math.round(st.origPhotoRect.y + dy),
                width: st.origPhotoRect.width,
                height: st.origPhotoRect.height,
              },
            },
          },
        };
      } else if (st.mode === 'pan_inner' && st.origLayer.clippedPhoto) {
        const panDx = dx / Math.max(1, st.origLayer.width);
        const panDy = dy / Math.max(1, st.origLayer.height);
        if (st.photoDomEls) {
          for (const el of st.photoDomEls) el.style.translate = `${dx}px ${dy}px`;
        }
        st.pendingCommit = {
          kind: 'layer',
          id: st.layerId,
          patch: {
            clippedPhoto: {
              ...st.origLayer.clippedPhoto,
              panX: Math.max(-1.2, Math.min(1.2, st.origLayer.clippedPhoto.panX + panDx)),
              panY: Math.max(-1.2, Math.min(1.2, st.origLayer.clippedPhoto.panY + panDy)),
            },
          },
        };
      } else if (st.mode === 'pan_inner' && st.origLayer.type === 'image') {
        const baseCrop = st.origLayer.imageCrop || {
          scale: 1,
          panX: 0,
          panY: 0,
          fitMode: 'cover' as const,
        };
        const panDx = dx / Math.max(1, st.origLayer.width);
        const panDy = dy / Math.max(1, st.origLayer.height);
        if (st.photoDomEls) {
          for (const el of st.photoDomEls) el.style.translate = `${dx}px ${dy}px`;
        }
        st.pendingCommit = {
          kind: 'layer',
          id: st.layerId,
          patch: {
            imageCrop: {
              ...baseCrop,
              panX: Math.max(-1.2, Math.min(1.2, baseCrop.panX + panDx)),
              panY: Math.max(-1.2, Math.min(1.2, baseCrop.panY + panDy)),
            },
          },
        };
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      // Zero-latency GPU Spacebar/Middle-click hand pan (direct transform, 0 React re-renders!)
      if (panRef.current) {
        const nextX = panRef.current.origX + (e.clientX - panRef.current.startX);
        const nextY = panRef.current.origY + (e.clientY - panRef.current.startY);
        refs.current.applyViewTransform(nextX, nextY, viewRef.current.scale);
        return;
      }

      const activePaint =
        (refs.current.tool === 'brush' ||
          refs.current.tool === 'eraser' ||
          refs.current.tool === 'spot_heal') &&
        !refs.current.isSpaceHeld &&
        !refs.current.isAltHeld;
      if (brushCursorRef.current && activePaint) {
        const vp = viewportRef.current;
        const inside = vp ? vp.contains(e.target as Node) : false;
        brushCursorRef.current.style.opacity = inside ? '1' : '0';
        brushCursorRef.current.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0) translate(-50%, -50%)`;
      } else if (brushCursorRef.current) {
        brushCursorRef.current.style.opacity = '0';
      }

      const activePFix =
        refs.current.pfixInteractiveTool !== 'none' &&
        !refs.current.isSpaceHeld &&
        !refs.current.isAltHeld;
      if (pfixCursorRef.current && activePFix) {
        const vp = viewportRef.current;
        const inside = vp ? vp.contains(e.target as Node) : false;
        pfixCursorRef.current.style.opacity = inside ? '1' : '0';
        pfixCursorRef.current.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0) translate(-50%, -50%)`;
      } else if (pfixCursorRef.current) {
        pfixCursorRef.current.style.opacity = '0';
      }

      latestMoveEvent = e;
      if (rafMoveRef.current === null) {
        rafMoveRef.current = requestAnimationFrame(processPointerMove);
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (rafMoveRef.current !== null) {
        cancelAnimationFrame(rafMoveRef.current);
        rafMoveRef.current = null;
      }
      if (panRef.current) {
        panRef.current = null;
        setIsPanning(false);
        return;
      }
      const cur = refs.current;

      // HIGHEST PRIORITY: Finish active FreeTransformEngine drag and commit once to React state
      if (transformSessionRef.current?.activeDrag) {
        transformSessionRef.current.activeDrag = null;
        if (transformHudElRef.current) transformHudElRef.current.style.display = 'none';
        const pending = pendingFtUpdatesRef.current;
        pendingFtUpdatesRef.current = null;
        ftPreviewElsRef.current.clear();
        ftClipPhotoElsRef.current.forEach((clipEl) => {
          clipEl.style.transition = '';
        });
        ftClipPhotoElsRef.current.clear();
        if (pending && pending.length > 0) {
          for (const u of pending) {
            cur.onUpdateLayer(u.id, u.patch, false);
          }
          cur.onCommitHistory();
        }
        return;
      }

      if (brushResizeDragRef.current) {
        brushResizeDragRef.current = null;
        if (brushHudElRef.current) brushHudElRef.current.style.display = 'none';
        return;
      }

      if (scrubbyZoomRef.current) {
        const sz = scrubbyZoomRef.current;
        scrubbyZoomRef.current = null;
        if (!sz.moved) {
          const factor = 1.25;
          const nextScale = Math.max(0.1, Math.min(16, sz.origScale * factor));
          const vp = viewportRef.current;
          if (vp) {
            const vpRect = vp.getBoundingClientRect();
            const cx = sz.anchorX - vpRect.left;
            const cy = sz.anchorY - vpRect.top;
            const v = viewRef.current;
            const lx = (cx - v.x) / v.scale;
            const ly = (cy - v.y) / v.scale;
            refs.current.applyViewTransform(cx - lx * nextScale, cy - ly * nextScale, nextScale, 'custom');
          }
        }
        const pct = Math.max(10, Math.min(1600, Math.round(viewRef.current.scale * 100)));
        lastReportedZoomRef.current = pct;
        refs.current.onZoomAt(pct);
        return;
      }

      if (transformHudElRef.current) transformHudElRef.current.style.display = 'none';

      if (cur.draggingGuide) {
        const max = cur.draggingGuide.orientation === 'v' ? cur.workWidth : cur.workHeight;
        if (cur.draggingGuide.position < 0 || cur.draggingGuide.position > max) {
          if (cur.draggingGuide.id !== 'new') cur.onRemoveGuide(cur.draggingGuide.id);
        } else if (cur.draggingGuide.id === 'new') {
          cur.onAddGuide(cur.draggingGuide.orientation, cur.draggingGuide.position);
        }
        setDraggingGuide(null);
        return;
      }

      if (activePatchDragRef.current) {
        const pd = activePatchDragRef.current;
        activePatchDragRef.current = null;
        setPatchPreview(null);
        if (livePatchGhostRef.current) livePatchGhostRef.current.setAttribute('d', '');
        if (Math.hypot(pd.dx, pd.dy) >= 4 && cur.onApplyPatchTransfer) {
          const primaryId = cur.selectedLayerIds[cur.selectedLayerIds.length - 1];
          const primary = cur.sheet.layers.find((l) => l.id === primaryId);
          const target =
            primary && (primary.type === 'image' || (primary.type === 'clip_box' && primary.clippedPhoto))
              ? primary
              : [...cur.sheet.layers]
                  .reverse()
                  .find((l) => l.visible && (l.type === 'image' || (l.type === 'clip_box' && l.clippedPhoto)));
          if (target) {
            cur.onApplyPatchTransfer(target.id, pd.points, pd.dx, pd.dy);
          }
        }
        return;
      }

      if (shapeStartRef.current) {
        const ss = shapeStartRef.current;
        shapeStartRef.current = null;
        if (liveLassoUnderPathRef.current) liveLassoUnderPathRef.current.setAttribute('d', '');
        if (liveLassoPathRef.current) liveLassoPathRef.current.setAttribute('d', '');
        const pt = toLogical(e.clientX, e.clientY);
        const kind = cur.shapeOptions?.kind || 'rect';
        let dx = pt.x - ss.x;
        let dy = pt.y - ss.y;
        if (kind === 'line') {
          if (e.shiftKey) {
            const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
            const len = Math.hypot(dx, dy);
            dx = Math.cos(angle) * len;
            dy = Math.sin(angle) * len;
          }
          const sx = e.altKey ? ss.x - dx : ss.x;
          const sy = e.altKey ? ss.y - dy : ss.y;
          const ex = ss.x + dx;
          const ey = ss.y + dy;
          const length = Math.hypot(ex - sx, ey - sy);
          if (length >= 8 && cur.shapeOptions && cur.onCreateShapeLayer) {
            const midX = (sx + ex) / 2;
            const midY = (sy + ey) / 2;
            const thickness = Math.max(12, Math.round((cur.shapeOptions.strokeWidth || 4) * 2 + 8));
            const rotDeg = (Math.atan2(ey - sy, ex - sx) * 180) / Math.PI;
            cur.onCreateShapeLayer(
              {
                x: midX - length / 2,
                y: midY - thickness / 2,
                width: length,
                height: thickness,
                rotation: Math.round(rotDeg * 10) / 10,
              },
              cur.shapeOptions
            );
          }
          return;
        }
        if (e.shiftKey) {
          const s = Math.max(Math.abs(dx), Math.abs(dy));
          dx = dx < 0 ? -s : s;
          dy = dy < 0 ? -s : s;
        }
        const rx = e.altKey ? ss.x - Math.abs(dx) : Math.min(ss.x, ss.x + dx);
        const ry = e.altKey ? ss.y - Math.abs(dy) : Math.min(ss.y, ss.y + dy);
        const rw = e.altKey ? Math.abs(dx) * 2 : Math.abs(dx);
        const rh = e.altKey ? Math.abs(dy) * 2 : Math.abs(dy);
        if (rw >= 6 && rh >= 6 && cur.shapeOptions && cur.onCreateShapeLayer) {
          cur.onCreateShapeLayer(
            {
              x: rx,
              y: ry,
              width: rw,
              height: rh,
            },
            cur.shapeOptions
          );
        }
        return;
      }

      if (rubberBandRef.current) {
        const rb = rubberBandRef.current;
        rubberBandRef.current = null;
        if (rubberBandElRef.current) rubberBandElRef.current.style.display = 'none';
        const dist = Math.hypot(e.clientX - rb.startClientX, e.clientY - rb.startClientY);
        if (dist >= 4) {
          const endLog = toLogical(e.clientX, e.clientY);
          const rx0 = Math.min(rb.startLogX, endLog.x);
          const ry0 = Math.min(rb.startLogY, endLog.y);
          const rx1 = Math.max(rb.startLogX, endLog.x);
          const ry1 = Math.max(rb.startLogY, endLog.y);
          const hits: string[] = [];
          for (const l of cur.sheet.layers) {
            if (!l.visible || l.locked || l.type === 'background') continue;
            const lx0 = l.x;
            const ly0 = l.y;
            const lx1 = l.x + l.width;
            const ly1 = l.y + l.height;
            if (lx1 >= rx0 && lx0 <= rx1 && ly1 >= ry0 && ly0 <= ry1) {
              hits.push(l.id);
            }
          }
          cur.onRubberBandSelect?.(hits, rb.mode);
        } else {
          onSelectLayer(null, 'single');
        }
        return;
      }

      if (objectSelectStartRef.current) {
        const os = objectSelectStartRef.current;
        objectSelectStartRef.current = null;
        activeLassoRef.current = null;
        if (liveLassoUnderPathRef.current) liveLassoUnderPathRef.current.setAttribute('d', '');
        if (liveLassoPathRef.current) liveLassoPathRef.current.setAttribute('d', '');
        const endPt = toLogical(e.clientX, e.clientY);
        const rx = Math.min(os.x, endPt.x);
        const ry = Math.min(os.y, endPt.y);
        const rw = Math.abs(endPt.x - os.x);
        const rh = Math.abs(endPt.y - os.y);
        if (rw >= 6 && rh >= 6) {
          const primaryId = cur.selectedLayerIds[cur.selectedLayerIds.length - 1];
          const target =
            cur.sheet.layers.find((l) => l.id === primaryId && (l.type === 'image' || (l.type === 'clip_box' && l.clippedPhoto))) ||
            [...cur.sheet.layers].reverse().find((l) => l.visible && (l.type === 'image' || (l.type === 'clip_box' && l.clippedPhoto)));
          if (target) {
            const srcUrl =
              target.type === 'clip_box' && target.clippedPhoto
                ? target.clippedPhoto.pfixPreviewSrc || target.clippedPhoto.src
                : target.pfixPreviewSrc || target.imageSrc;
            if (srcUrl) {
              getCachedImgAsync(srcUrl).then((img) => {
                if (!img) return;
                const c = document.createElement('canvas');
                c.width = img.naturalWidth;
                c.height = img.naturalHeight;
                c.getContext('2d')?.drawImage(img, 0, 0);
                const layerRect = { x: target.x, y: target.y, width: target.width, height: target.height };
                const poly = selectObjectInRect(c, { x: rx, y: ry, width: rw, height: rh }, layerRect);
                c.width = 0;
                c.height = 0;
                if (poly.length >= 3) {
                  const nextMask = combineSelection(cur.activeSelectionMask || null, poly, 'freehand', os.combineOp);
                  cur.onChangeSelectionMask?.(nextMask);
                  cur.onChangeSelectionPath?.(poly);
                }
              });
            }
          }
        }
        return;
      }

      if (quickSelectStrokeRef.current) {
        const stroke = quickSelectStrokeRef.current;
        quickSelectStrokeRef.current = null;
        const liveCanvas = liveBrushCanvasRef.current;
        if (liveCanvas) {
          const ctx = liveCanvas.getContext('2d');
          if (ctx) ctx.clearRect(0, 0, liveCanvas.width, liveCanvas.height);
        }
        if (stroke.length > 0) {
          const primaryId = cur.selectedLayerIds[cur.selectedLayerIds.length - 1];
          const target =
            cur.sheet.layers.find((l) => l.id === primaryId && (l.type === 'image' || (l.type === 'clip_box' && l.clippedPhoto))) ||
            [...cur.sheet.layers].reverse().find((l) => l.visible && (l.type === 'image' || (l.type === 'clip_box' && l.clippedPhoto)));
          if (target) {
            const srcUrl =
              target.type === 'clip_box' && target.clippedPhoto
                ? target.clippedPhoto.pfixPreviewSrc || target.clippedPhoto.src
                : target.pfixPreviewSrc || target.imageSrc;
            if (srcUrl) {
              const effOp: SelectionCombineOp =
                e.shiftKey && e.altKey ? 'intersect' : e.shiftKey ? 'add' : e.altKey ? 'subtract' : cur.selectionCombineOp || 'replace';
              getCachedImgAsync(srcUrl).then((img) => {
                if (!img) return;
                const c = document.createElement('canvas');
                c.width = img.naturalWidth;
                c.height = img.naturalHeight;
                c.getContext('2d')?.drawImage(img, 0, 0);
                const layerRect = { x: target.x, y: target.y, width: target.width, height: target.height };
                const poly = quickSelectBrush(c, stroke, layerRect, Math.max(8, cur.brushSettings.size / 2));
                c.width = 0;
                c.height = 0;
                if (poly.length >= 3) {
                  const nextMask = combineSelection(cur.activeSelectionMask || null, poly, 'freehand', effOp);
                  cur.onChangeSelectionMask?.(nextMask);
                  cur.onChangeSelectionPath?.(poly);
                }
              });
            }
          }
        }
        return;
      }

      if (marqueeStartRef.current) {
        const ms = marqueeStartRef.current;
        marqueeStartRef.current = null;
        const pts = activeLassoRef.current;
        activeLassoRef.current = null;
        if (liveLassoUnderPathRef.current) liveLassoUnderPathRef.current.setAttribute('d', '');
        if (liveLassoPathRef.current) liveLassoPathRef.current.setAttribute('d', '');
        if (pts && pts.length >= 3) {
          const nextMask = combineSelection(cur.activeSelectionMask || null, pts, ms.kind, ms.combineOp);
          cur.onChangeSelectionMask?.(nextMask);
          if (ms.combineOp === 'replace') {
            cur.onChangeSelectionPath?.(pts);
          } else if (nextMask) {
            // Keep selectionPath pointing to latest added path for patch/fill backwards compat
            const firstAdd = nextMask.paths.find((p) => p.op === 'add');
            cur.onChangeSelectionPath?.(firstAdd ? firstAdd.points : pts);
          }
        }
        return;
      }

      if (activeLassoRef.current) {
        const pts = activeLassoRef.current;
        const effOp = activeLassoOpRef.current || cur.selectionCombineOp || 'replace';
        activeLassoRef.current = null;
        activeLassoOpRef.current = 'replace';
        if (liveLassoUnderPathRef.current) liveLassoUnderPathRef.current.setAttribute('d', '');
        if (liveLassoPathRef.current) liveLassoPathRef.current.setAttribute('d', '');
        if (pts.length >= 3) {
          const nextMask = combineSelection(
            cur.activeSelectionMask || null,
            pts,
            'freehand',
            effOp
          );
          cur.onChangeSelectionMask?.(nextMask);
          if (effOp === 'replace') {
            cur.onChangeSelectionPath?.(pts);
          } else if (nextMask) {
            const firstAdd = nextMask.paths.find((p) => p.op === 'add');
            cur.onChangeSelectionPath?.(firstAdd ? firstAdd.points : null);
          }
        } else if (effOp === 'replace') {
          cur.onChangeSelectionMask?.(null);
          cur.onChangeSelectionPath?.(null);
        }
        return;
      }

      if (activePFixBgStrokeRef.current) {
        const finishedBg = activePFixBgStrokeRef.current;
        activePFixBgStrokeRef.current = null;
        const liveCanvas = liveBrushCanvasRef.current;
        if (liveCanvas) {
          const ctx = liveCanvas.getContext('2d');
          if (ctx) ctx.clearRect(0, 0, liveCanvas.width, liveCanvas.height);
        }
        if (finishedBg.points.length > 0 && cur.onPFixBgStroke) {
          cur.onPFixBgStroke(finishedBg.mode, finishedBg.points, finishedBg.radiusNorm);
        }
        return;
      }

      if (spotHealStrokeRef.current) {
        const pts = spotHealStrokeRef.current;
        spotHealStrokeRef.current = null;
        const liveCanvas = liveBrushCanvasRef.current;
        if (liveCanvas) {
          const ctx = liveCanvas.getContext('2d');
          if (ctx) ctx.clearRect(0, 0, liveCanvas.width, liveCanvas.height);
        }
        if (pts.length > 0 && cur.onApplySpotHeal) {
          const primaryId = cur.selectedLayerIds[cur.selectedLayerIds.length - 1];
          const primary = cur.sheet.layers.find((l) => l.id === primaryId);
          const target =
            primary && (primary.type === 'image' || (primary.type === 'clip_box' && primary.clippedPhoto))
              ? primary
              : [...cur.sheet.layers]
                  .reverse()
                  .find((l) => l.visible && (l.type === 'image' || (l.type === 'clip_box' && l.clippedPhoto)));
          if (target) {
            cur.onApplySpotHeal(target.id, pts, Math.max(4, (cur.brushSettings?.size ?? 40) / 2));
          }
        }
        return;
      }

      if (activeStrokeRef.current) {
        const finished = activeStrokeRef.current;
        activeStrokeRef.current = null;
        const liveCanvas = liveBrushCanvasRef.current;
        if (liveCanvas) {
          const ctx = liveCanvas.getContext('2d');
          if (ctx) ctx.clearRect(0, 0, liveCanvas.width, liveCanvas.height);
        }
        const primaryId = cur.selectedLayerIds[cur.selectedLayerIds.length - 1];
        const primary = cur.sheet.layers.find((l) => l.id === primaryId);
        if (
          primary &&
          cur.selectedClipTarget === 'photo' &&
          primary.type === 'clip_box' &&
          primary.clippedPhoto &&
          primary.photoMask?.enabled
        ) {
          const cx = primary.x + primary.width / 2;
          const cy = primary.y + primary.height / 2;
          const invRad = -((primary.rotation || 0) * Math.PI) / 180;
          const cosI = Math.cos(invRad);
          const sinI = Math.sin(invRad);
          const localStroke: BrushStrokePath = {
            ...finished,
            color: finished.isEraser ? '#000000' : finished.color,
            isEraser: false,
            points: finished.points.map((p) => {
              const dxp = p.x - cx;
              const dyp = p.y - cy;
              return {
                x: dxp * cosI - dyp * sinI + primary.width / 2,
                y: dxp * sinI + dyp * cosI + primary.height / 2,
              };
            }),
          };
          cur.onAddMaskBrushStroke(primary.id, localStroke, 'photo');
        } else if (
          primary &&
          primary.hasLayerMask &&
          primary.type !== 'background' &&
          cur.activeEditTarget === 'mask'
        ) {
          const cx = primary.x + primary.width / 2;
          const cy = primary.y + primary.height / 2;
          const invRad = -((primary.rotation || 0) * Math.PI) / 180;
          const cosI = Math.cos(invRad);
          const sinI = Math.sin(invRad);
          const localStroke: BrushStrokePath = {
            ...finished,
            color: finished.isEraser ? '#000000' : finished.color,
            isEraser: false,
            points: finished.points.map((p) => {
              const dxp = p.x - cx;
              const dyp = p.y - cy;
              return {
                x: dxp * cosI - dyp * sinI + primary.width / 2,
                y: dxp * sinI + dyp * cosI + primary.height / 2,
              };
            }),
          };
          cur.onAddMaskBrushStroke(primary.id, localStroke, 'slot');
          if (maskThumbTimerRef.current) {
            window.clearTimeout(maskThumbTimerRef.current);
            maskThumbTimerRef.current = null;
          }
          if (maskPreviewRafRef.current) {
            cancelAnimationFrame(maskPreviewRafRef.current);
            maskPreviewRafRef.current = null;
          }
          if (cur.onLiveMaskThumb) {
            const tc = document.createElement('canvas');
            tc.width = 64;
            tc.height = 64;
            const tctx = tc.getContext('2d');
            if (tctx) {
              tctx.fillStyle = primary.layerMaskInverted ? '#000000' : '#ffffff';
              tctx.fillRect(0, 0, 64, 64);
              const finishThumb = () => {
                const sx = 64 / Math.max(1, primary.width);
                const sy = 64 / Math.max(1, primary.height);
                const allStrokes = [...(primary.maskBrushStrokes || []), localStroke];
                renderBrushStrokesToContext(tctx, allStrokes, sx, sy);
                cur.onLiveMaskThumb?.(primary.id, tc.toDataURL('image/png'));
              };
              if (primary.layerMaskSrc) {
                const cachedMask = getCachedImgSync(primary.layerMaskSrc);
                if (cachedMask) {
                  tctx.drawImage(cachedMask, 0, 0, 64, 64);
                  finishThumb();
                } else {
                  getCachedImgAsync(primary.layerMaskSrc).then((img) => {
                    if (img) tctx.drawImage(img, 0, 0, 64, 64);
                    finishThumb();
                  });
                }
              } else {
                finishThumb();
              }
            }
          }
        } else {
          cur.onAddBrushStroke(finished);
        }
        return;
      }

      const st = interactionRef.current;
      interactionRef.current = null;
      if (st) {
        if (st.dragDomEls) {
          for (const el of st.dragDomEls) el.style.translate = '';
        }
        if (st.selDomEls) {
          for (const el of st.selDomEls) el.style.translate = '';
        }
        if (st.photoDomEls) {
          for (const el of st.photoDomEls) el.style.translate = '';
        }
        const commit = st.pendingCommit;
        if (commit) {
          if (commit.kind === 'batch') {
            cur.onMoveLayersBatch(commit.moves, true);
          } else if (commit.kind === 'layer') {
            cur.onUpdateLayer(commit.id, commit.patch, true);
          } else if (commit.kind === 'group') {
            for (const u of commit.updates) {
              cur.onUpdateLayer(u.id, u.patch, false);
            }
            cur.onCommitHistory();
          }
        } else if (st.changed) {
          cur.onCommitHistory();
        }
      }
      if (lastSnapRef.current.v !== null || lastSnapRef.current.h !== null) {
        lastSnapRef.current = { v: null, h: null };
        setSnapGuides({ v: null, h: null });
      }
    };

    // Re-evaluate active FreeTransformEngine drag immediately when Shift / Alt / Ctrl changes mid-drag
    const handleModKeyRefresh = (e: KeyboardEvent) => {
      if (e.key !== 'Shift' && e.key !== 'Alt' && e.key !== 'Control' && e.key !== 'Meta') return;
      if ((!transformSessionRef.current?.activeDrag && !interactionRef.current) || !latestMoveEvent) return;
      const synthetic = new PointerEvent('pointermove', {
        clientX: latestMoveEvent.clientX,
        clientY: latestMoveEvent.clientY,
        shiftKey: e.shiftKey,
        altKey: e.altKey,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
      });
      latestMoveEvent = synthetic;
      if (rafMoveRef.current === null) {
        rafMoveRef.current = requestAnimationFrame(processPointerMove);
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    window.addEventListener('keydown', handleModKeyRefresh);
    window.addEventListener('keyup', handleModKeyRefresh);
    return () => {
      if (rafMoveRef.current !== null) cancelAnimationFrame(rafMoveRef.current);
      if (pickedTimerRef.current !== null) window.clearTimeout(pickedTimerRef.current);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
      window.removeEventListener('keydown', handleModKeyRefresh);
      window.removeEventListener('keyup', handleModKeyRefresh);
    };
  }, []);

  const beginViewportPan = (e: React.PointerEvent) => {
    const isMiddle = e.button === 1;
    if ((!isSpaceHeld || e.button !== 0) && !isMiddle) return false;
    e.preventDefault();
    e.stopPropagation();
    panRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: viewRef.current.x,
      origY: viewRef.current.y,
    };
    setIsPanning(true);
    return true;
  };

  const getActivePFixPhotoRect = (): { x: number; y: number; width: number; height: number } | null => {
    const target = sheet.layers.find((l) => l.id === primarySelectedId);
    if (!target) return null;
    if (target.type === 'clip_box' && target.clippedPhoto) {
      return getClippedPhotoSheetRect(target);
    }
    if (target.type === 'image' && target.imageSrc) {
      return { x: target.x, y: target.y, width: target.width, height: target.height };
    }
    return null;
  };

  const beginLayerDrag = (e: React.PointerEvent, clickedLayer: AlbumLayer) => {
    // HIGHEST PRIORITY: While FreeTransformEngine session is active, route ALL pointer drags exclusively to it!
    if (transformSessionRef.current && e.button === 0) {
      const pt = toLogical(e.clientX, e.clientY);
      const hit = hitTestTransformSession(
        transformSessionRef.current.curBox,
        pt.x,
        pt.y,
        viewRef.current.scale
      );
      if (hit) {
        e.preventDefault();
        e.stopPropagation();
        startTransformDrag(transformSessionRef.current, hit, pt.x, pt.y, sheet.layers);
        return;
      }
      return;
    }
    if (beginViewportPan(e)) return;
    if (e.button !== 0) return;

    // Photoshop Alt+Click Eyedropper color picker!
    if (e.altKey && tool !== 'zoom') {
      e.preventDefault();
      e.stopPropagation();
      sampleColorAt(e.clientX, e.clientY);
      return;
    }

    if (isPaintTool || isPFixBrush || isSelectionTool) return;
    if (tool === 'zoom') {
      e.stopPropagation();
      onZoomStep(e.altKey ? -20 : 20);
      return;
    }

    e.stopPropagation();
    const isAdditive = e.shiftKey || e.ctrlKey || e.metaKey;
    const clickPt = toLogical(e.clientX, e.clientY);

    // Exact Photoshop 2025 single-click rule (Move Tool [V] without Shift/Ctrl):
    // Top-to-bottom hit-test stops on FIRST visible hit — clipped image wins strictly over base RAPID_CLIP_BOX!
    const topHit =
      tool === 'move' && autoSelect && !isAdditive
        ? findTopVisibleLayerAtPoint(clickPt.x, clickPt.y)
        : null;
    const layer = topHit || clickedLayer;

    if (editingTextId && editingTextId !== layer.id) setEditingTextId(null);

    const alreadySelected = selectedLayerIds.includes(layer.id);
    const hasClippedBaseSelected =
      layer.isClippingMask &&
      selectedLayerIds.length > 1 &&
      (() => {
        const idx = sheet.layers.findIndex((l) => l.id === layer.id);
        for (let j = idx - 1; j >= 0; j--) {
          const cand = sheet.layers[j];
          if (cand.type === 'background') break;
          if (selectedLayerIds.includes(cand.id)) return true;
          if (!cand.isClippingMask) break;
        }
        return false;
      })();

    let singleClippedOverride = false;

    // Item 11: When Auto-Select is UNCHECKED in Move tool, dragging moves active selected layer(s) without switching selection!
    if (tool === 'move' && !autoSelect && !isAdditive && selectedLayerIds.length > 0) {
      // keep existing selectedLayerIds
    } else if (isAdditive) {
      onSelectLayer(layer.id, 'toggle');
    } else if (tool === 'move' && autoSelect && layer.isClippingMask) {
      // STRICT RULE: Single-clicking a clipped image ALWAYS selects ONLY [clippedImage.id], never the base box!
      singleClippedOverride = true;
      if (!alreadySelected || selectedLayerIds.length !== 1 || hasClippedBaseSelected) {
        onSelectLayer(layer.id, 'single');
      }
    } else if (
      tool === 'move' &&
      autoSelect &&
      (!alreadySelected || selectedLayerIds.length > 1 || selectedClipTarget !== 'photo') &&
      layer.type === 'clip_box' &&
      layer.clippedPhoto &&
      onSelectClipPhoto
    ) {
      // STRICT RULE: Clicking a clipped photo inside a clip_box selects ONLY the clipped photo (ahead of group auto-select!)
      const pRect = getClippedPhotoSheetRect(layer);
      const insidePhoto =
        pRect &&
        clickPt.x >= pRect.x &&
        clickPt.x <= pRect.x + pRect.width &&
        clickPt.y >= pRect.y &&
        clickPt.y <= pRect.y + pRect.height;
      if (insidePhoto) {
        onSelectClipPhoto(layer.id);
        if (!layer.locked && layer.clippedPhoto) {
          const sheetEl = sheetRef.current;
          interactionRef.current = {
            mode: 'photo_move',
            layerId: layer.id,
            startClientX: e.clientX,
            startClientY: e.clientY,
            origLayer: shallowCloneLayer(layer),
            origPhotoRect: pRect,
            photoDomEls: sheetEl
              ? Array.from(sheetEl.querySelectorAll<HTMLElement>(`[data-clip-photo-id="${CSS.escape(layer.id)}"]`))
              : [],
            selDomEls: sheetEl
              ? Array.from(sheetEl.querySelectorAll<HTMLElement>(`[data-sel-photo="${CSS.escape(layer.id)}"]`))
              : [],
          };
          return;
        }
      } else if (!alreadySelected) {
        onSelectLayer(layer.id, 'single');
      }
    } else if (
      tool === 'move' &&
      autoSelect &&
      !alreadySelected &&
      autoSelectTarget === 'group' &&
      layer.psdGroupPath &&
      layer.psdGroupPath.length > 0
    ) {
      const grp = layer.psdGroupPath[0];
      const grpIds = sheet.layers
        .filter((l) => l.visible && !l.locked && l.type !== 'background' && l.psdGroupPath?.[0] === grp)
        .map((l) => l.id);
      if (grpIds.length > 0 && onRubberBandSelect) {
        onRubberBandSelect(grpIds, 'replace');
      } else {
        onSelectLayer(layer.id, 'single');
      }
    } else if (!alreadySelected) {
      onSelectLayer(layer.id, 'single');
    }

    if (
      cropEditLayerId === layer.id &&
      ((layer.type === 'clip_box' && layer.clippedPhoto) ||
        (layer.type === 'image' && layer.imageSrc))
    ) {
      const sheetEl = sheetRef.current;
      interactionRef.current = {
        mode: 'pan_inner',
        layerId: layer.id,
        startClientX: e.clientX,
        startClientY: e.clientY,
        origLayer: shallowCloneLayer(layer),
        photoDomEls: sheetEl
          ? Array.from(sheetEl.querySelectorAll<HTMLElement>(`[data-pan-img="${CSS.escape(layer.id)}"]`))
          : [],
      };
      return;
    }

    if (cropEditLayerId && cropEditLayerId !== layer.id) onEnterCropEdit(null);
    if (layer.locked || layer.type === 'background') return;

    if (
      alreadySelected &&
      !isAdditive &&
      selectedLayerIds.length === 1 &&
      selectedClipTarget === 'photo' &&
      layer.type === 'clip_box' &&
      layer.clippedPhoto
    ) {
      const pRect = getClippedPhotoSheetRect(layer);
      if (pRect) {
        const sheetEl = sheetRef.current;
        interactionRef.current = {
          mode: 'photo_move',
          layerId: layer.id,
          startClientX: e.clientX,
          startClientY: e.clientY,
          origLayer: shallowCloneLayer(layer),
          origPhotoRect: pRect,
          photoDomEls: sheetEl
            ? Array.from(sheetEl.querySelectorAll<HTMLElement>(`[data-clip-photo-id="${CSS.escape(layer.id)}"]`))
            : [],
          selDomEls: sheetEl
            ? Array.from(sheetEl.querySelectorAll<HTMLElement>(`[data-sel-photo="${CSS.escape(layer.id)}"]`))
            : [],
        };
        return;
      }
    }

    const moveIds =
      singleClippedOverride
        ? [layer.id]
        : alreadySelected && !isAdditive
        ? selectedLayerIds
        : [layer.id];
    const origLayersMap = new Map<string, { x: number; y: number }>();
    for (const id of moveIds) {
      const target = sheet.layers.find((l) => l.id === id);
      if (target && !target.locked && target.type !== 'background') {
        origLayersMap.set(target.id, { x: target.x, y: target.y });
      }
    }

    const sheetEl = sheetRef.current;
    const dragDomEls: HTMLElement[] = [];
    const selDomEls: HTMLElement[] = [];
    if (sheetEl) {
      origLayersMap.forEach((_v, id) => {
        const escaped = CSS.escape(id);
        const layerEl = sheetEl.querySelector<HTMLElement>(`[data-layer-id="${escaped}"]`);
        if (layerEl) dragDomEls.push(layerEl);
        const selEl = sheetEl.querySelector<HTMLElement>(`[data-sel-id="${escaped}"]`);
        if (selEl) selDomEls.push(selEl);
      });
    }
    const photoDomEls =
      sheetEl && origLayersMap.size === 1 && layer.type === 'clip_box' && layer.clippedPhoto
        ? Array.from(sheetEl.querySelectorAll<HTMLElement>(`[data-clip-photo-id="${CSS.escape(layer.id)}"]`))
        : undefined;

    interactionRef.current = {
      mode: 'move',
      layerId: layer.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origLayer: shallowCloneLayer(layer),
      origPhotoRect:
        layer.type === 'clip_box' && layer.clippedPhoto
          ? getClippedPhotoSheetRect(layer) || undefined
          : undefined,
      origLayersMap,
      dragDomEls,
      selDomEls,
      photoDomEls,
    };
  };

  const handleSheetPointerDown = (e: React.PointerEvent) => {
    if (beginViewportPan(e)) return;

    // Alt+Right-Click+Drag: real Photoshop Brush Size (L/R) & Hardness (U/D) live preview!
    if (isPaintTool && e.altKey && e.button === 2) {
      e.preventDefault();
      e.stopPropagation();
      brushResizeDragRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        origSize: brushSettings.size,
        origHardness: brushSettings.hardness,
      };
      if (brushHudElRef.current) {
        const diam = Math.max(8, brushSettings.size * viewRef.current.scale);
        brushHudElRef.current.style.display = 'flex';
        brushHudElRef.current.style.left = `${e.clientX}px`;
        brushHudElRef.current.style.top = `${e.clientY}px`;
        brushHudElRef.current.style.width = `${diam}px`;
        brushHudElRef.current.style.height = `${diam}px`;
      }
      if (brushHudLabelRef.current) {
        brushHudLabelRef.current.textContent = `${brushSettings.size}px · ${brushSettings.hardness}%`;
      }
      return;
    }

    // Zoom tool (Z) OR temporary Z hold Scrubby Zoom: Click zoom in, Alt+Click zoom out, drag right/down IN, left/up OUT!
    if ((tool === 'zoom' || isZHeld) && e.button === 0) {
      e.stopPropagation();
      if (e.altKey) {
        const v = viewRef.current;
        const nextScale = Math.max(0.1, v.scale / 1.25);
        const vp = viewportRef.current;
        if (vp) {
          const vpRect = vp.getBoundingClientRect();
          const cx = e.clientX - vpRect.left;
          const cy = e.clientY - vpRect.top;
          const lx = (cx - v.x) / v.scale;
          const ly = (cy - v.y) / v.scale;
          applyViewTransform(cx - lx * nextScale, cy - ly * nextScale, nextScale);
          onZoomAt(Math.round(nextScale * 100));
        }
        return;
      }
      scrubbyZoomRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        origScale: viewRef.current.scale,
        anchorX: e.clientX,
        anchorY: e.clientY,
        moved: false,
      };
      return;
    }

    // Marquee (M), Polygonal Lasso (Shift+L), Freehand Lasso (L), and Patch (J) Tools
    // CRITICAL: Must run BEFORE Alt+Click Eyedropper so Alt+Drag performs Boolean SUBTRACT!
    if (isSelectionTool && e.button === 0) {
      e.stopPropagation();
      const pt = toLogical(e.clientX, e.clientY);
      const effectiveOp: SelectionCombineOp =
        e.shiftKey && e.altKey
          ? 'intersect'
          : e.shiftKey
          ? 'add'
          : e.altKey
          ? 'subtract'
          : selectionCombineOp || 'replace';
      if (
        tool === 'patch' &&
        !e.shiftKey &&
        !e.altKey &&
        (pointInSelectionMask(pt.x, pt.y, activeSelectionMask || null, selectionPath) ||
          (selectionPath && selectionPath.length >= 3 && pointInPolygon(pt.x, pt.y, selectionPath)))
      ) {
        const primaryForPatch = sheet.layers.find(
          (l) => l.id === selectedLayerIds[selectedLayerIds.length - 1]
        );
        if (
          activeEditTarget !== 'mask' &&
          primaryForPatch &&
          (primaryForPatch.isSmartObject ||
            (primaryForPatch.type === 'clip_box' && primaryForPatch.clippedPhoto?.isSmartObject))
        ) {
          setSmartObjectGuardLayerId(primaryForPatch.id);
          return;
        }
        activePatchDragRef.current = {
          startX: pt.x,
          startY: pt.y,
          points: selectionPath || activeSelectionMask?.paths[0]?.points || [],
          dx: 0,
          dy: 0,
        };
        const primaryId = selectedLayerIds[selectedLayerIds.length - 1];
        const primary = sheet.layers.find((l) => l.id === primaryId);
        const target =
          primary && (primary.type === 'image' || (primary.type === 'clip_box' && primary.clippedPhoto))
            ? primary
            : [...sheet.layers]
                .reverse()
                .find((l) => l.visible && (l.type === 'image' || (l.type === 'clip_box' && l.clippedPhoto)));
        if (target) {
          const src =
            target.type === 'image'
              ? target.nativeSrc || target.pfixOriginalSrc || target.imageSrc
              : target.clippedPhoto?.nativeSrc || target.clippedPhoto?.pfixOriginalSrc || target.clippedPhoto?.src;
          if (src) {
            setPatchPreview({
              src,
              x: target.x,
              y: target.y,
              w: target.width,
              h: target.height,
              dx: 0,
              dy: 0,
            });
          }
        }
        return;
      }
      if (tool === 'magic_wand') {
        const primaryId = selectedLayerIds[selectedLayerIds.length - 1];
        const target =
          sheet.layers.find((l) => l.id === primaryId && (l.type === 'image' || (l.type === 'clip_box' && l.clippedPhoto))) ||
          [...sheet.layers].reverse().find((l) => l.visible && (l.type === 'image' || (l.type === 'clip_box' && l.clippedPhoto)));
        if (target) {
          const srcUrl =
            target.type === 'clip_box' && target.clippedPhoto
              ? target.clippedPhoto.pfixPreviewSrc || target.clippedPhoto.src
              : target.pfixPreviewSrc || target.imageSrc;
          if (srcUrl) {
            const img = new Image();
            if (!srcUrl.startsWith('blob:') && !srcUrl.startsWith('data:')) img.crossOrigin = 'anonymous';
            img.onload = () => {
              const c = document.createElement('canvas');
              c.width = img.naturalWidth;
              c.height = img.naturalHeight;
              c.getContext('2d')?.drawImage(img, 0, 0);
              const layerRect = { x: target.x, y: target.y, width: target.width, height: target.height };
              const poly = magicWandSelect(c, pt.x, pt.y, layerRect, {
                sampleSize: wandOptions.sampleSize,
                tolerance: wandOptions.tolerance,
                contiguous: wandOptions.contiguous,
                antiAlias: wandOptions.antiAlias,
              });
              if (poly.length >= 3) {
                const nextMask = combineSelection(activeSelectionMask || null, poly, 'freehand', effectiveOp);
                onChangeSelectionMask?.(nextMask);
                onChangeSelectionPath?.(poly);
              }
            };
            img.src = srcUrl;
          }
        }
        return;
      }
      if (tool === 'object_select') {
        objectSelectStartRef.current = { x: pt.x, y: pt.y, combineOp: effectiveOp };
        activeLassoRef.current = [{ x: pt.x, y: pt.y }];
        return;
      }
      if (tool === 'quick_select') {
        quickSelectStrokeRef.current = [{ x: pt.x, y: pt.y }];
        const liveCanvas = liveBrushCanvasRef.current;
        if (liveCanvas) {
          if (liveCanvas.width !== workWidth) liveCanvas.width = workWidth;
          if (liveCanvas.height !== workHeight) liveCanvas.height = workHeight;
          const ctx = liveCanvas.getContext('2d');
          if (ctx) {
            ctx.clearRect(0, 0, workWidth, workHeight);
            ctx.fillStyle = 'rgba(56, 151, 240, 0.35)';
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, Math.max(4, brushSettings.size / 2), 0, Math.PI * 2);
            ctx.fill();
          }
        }
        return;
      }
      if (tool === 'marquee_rect' || tool === 'marquee_ellipse') {
        marqueeStartRef.current = {
          x: pt.x,
          y: pt.y,
          lastPtX: pt.x,
          lastPtY: pt.y,
          kind: tool === 'marquee_ellipse' ? 'ellipse' : 'rect',
          combineOp: effectiveOp,
        };
        activeLassoRef.current = [{ x: pt.x, y: pt.y }];
        return;
      }
      if (tool === 'lasso_poly') {
        const pts = [...polyLassoRef.current];
        if (pts.length >= 3 && Math.hypot(pt.x - pts[0].x, pt.y - pts[0].y) < 16 / viewRef.current.scale) {
          polyLassoRef.current = [];
          if (liveLassoUnderPathRef.current) liveLassoUnderPathRef.current.setAttribute('d', '');
          if (liveLassoPathRef.current) liveLassoPathRef.current.setAttribute('d', '');
          const polyOp = activeLassoOpRef.current || effectiveOp;
          activeLassoOpRef.current = 'replace';
          const nextMask = combineSelection(activeSelectionMask || null, pts, 'freehand', polyOp);
          onChangeSelectionMask?.(nextMask);
          if (polyOp === 'replace') {
            onChangeSelectionPath?.(pts);
          } else if (nextMask) {
            const firstAdd = nextMask.paths.find((p) => p.op === 'add');
            onChangeSelectionPath?.(firstAdd ? firstAdd.points : null);
          }
          return;
        }
        if (pts.length === 0) activeLassoOpRef.current = effectiveOp;
        pts.push({ x: pt.x, y: pt.y });
        polyLassoRef.current = pts;
        const liveD = selectionPointsToSvgPath(pts);
        if (liveLassoUnderPathRef.current) liveLassoUnderPathRef.current.setAttribute('d', liveD);
        if (liveLassoPathRef.current) liveLassoPathRef.current.setAttribute('d', liveD);
        return;
      }
      activeLassoOpRef.current = effectiveOp;
      activeLassoRef.current = [{ x: pt.x, y: pt.y }];
      const startD = selectionPointsToSvgPath(activeLassoRef.current);
      if (liveLassoUnderPathRef.current) {
        liveLassoUnderPathRef.current.setAttribute('d', startD);
      }
      if (liveLassoPathRef.current) {
        liveLassoPathRef.current.setAttribute('d', startD);
      }
      return;
    }

    if (tool === 'shape' && e.button === 0) {
      e.stopPropagation();
      const pt = toLogical(e.clientX, e.clientY);
      shapeStartRef.current = { x: pt.x, y: pt.y };
      return;
    }

    // Alt+Click Eyedropper anywhere on sheet (runs AFTER selection tools so Alt+Drag subtracts!)
    if (e.altKey && e.button === 0) {
      e.preventDefault();
      e.stopPropagation();
      sampleColorAt(e.clientX, e.clientY);
      return;
    }

    if (isPFixBrush && e.button === 0) {
      e.stopPropagation();
      const photoRect = getActivePFixPhotoRect();
      if (!photoRect) return;
      const pt = toLogical(e.clientX, e.clientY);
      const nx = Math.max(0, Math.min(1, (pt.x - photoRect.x) / Math.max(1, photoRect.width)));
      const ny = Math.max(0, Math.min(1, (pt.y - photoRect.y) / Math.max(1, photoRect.height)));
      const maxDim = Math.max(1, Math.max(photoRect.width, photoRect.height));
      const radiusNorm = Math.max(0.008, Math.min(0.2, (pfixBrushSize / 2) / maxDim));
      if (pfixInteractiveTool === 'patch' || pfixInteractiveTool === 'blemish') {
        lastHealPtRef.current = { x: nx, y: ny };
        onPFixHealPatch?.(nx, ny, radiusNorm);
      } else if (pfixInteractiveTool === 'bg_erase' || pfixInteractiveTool === 'bg_restore') {
        const mode = pfixInteractiveTool === 'bg_erase' ? 'erase' : 'restore';
        activePFixBgStrokeRef.current = {
          mode,
          points: [{ x: nx, y: ny }],
          photoRect,
          radiusNorm,
        };
        const liveCanvas = liveBrushCanvasRef.current;
        if (liveCanvas) {
          if (liveCanvas.width !== workWidth) liveCanvas.width = workWidth;
          if (liveCanvas.height !== workHeight) liveCanvas.height = workHeight;
          const ctx = liveCanvas.getContext('2d');
          if (ctx) {
            ctx.clearRect(0, 0, workWidth, workHeight);
            ctx.fillStyle =
              mode === 'erase' ? 'rgba(244, 63, 94, 0.45)' : 'rgba(16, 185, 129, 0.45)';
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, Math.max(3, pfixBrushSize / 2), 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      return;
    }

    if (tool === 'spot_heal' && e.button === 0) {
      e.stopPropagation();
      const primaryForHeal = sheet.layers.find(
        (l) => l.id === selectedLayerIds[selectedLayerIds.length - 1]
      );
      if (
        activeEditTarget !== 'mask' &&
        primaryForHeal &&
        (primaryForHeal.isSmartObject ||
          (primaryForHeal.type === 'clip_box' && primaryForHeal.clippedPhoto?.isSmartObject))
      ) {
        setSmartObjectGuardLayerId(primaryForHeal.id);
        return;
      }
      const pt = toLogical(e.clientX, e.clientY);
      spotHealStrokeRef.current = [{ x: pt.x, y: pt.y }];
      const liveCanvas = liveBrushCanvasRef.current;
      if (liveCanvas) {
        if (liveCanvas.width !== workWidth) liveCanvas.width = workWidth;
        if (liveCanvas.height !== workHeight) liveCanvas.height = workHeight;
        const ctx = liveCanvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, workWidth, workHeight);
          ctx.fillStyle = 'rgba(56, 189, 248, 0.45)';
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, Math.max(3, brushSettings.size / 2), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      return;
    }

    if (isPaintTool && e.button === 0) {
      e.stopPropagation();
      const primaryForPaint = sheet.layers.find(
        (l) => l.id === selectedLayerIds[selectedLayerIds.length - 1]
      );
      if (
        activeEditTarget !== 'mask' &&
        primaryForPaint &&
        (primaryForPaint.isSmartObject ||
          (primaryForPaint.type === 'clip_box' && primaryForPaint.clippedPhoto?.isSmartObject))
      ) {
        setSmartObjectGuardLayerId(primaryForPaint.id);
        return;
      }
      const pt = toLogical(e.clientX, e.clientY);
      const strokePoints =
        e.shiftKey && lastBrushPtRef.current
          ? [lastBrushPtRef.current, { x: pt.x, y: pt.y }]
          : [{ x: pt.x, y: pt.y }];
      lastBrushPtRef.current = { x: pt.x, y: pt.y };
      const stroke: BrushStrokePath = {
        id: `str-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        points: strokePoints,
        size: brushSettings.size,
        opacity: brushSettings.opacity / 100,
        hardness: brushSettings.hardness,
        feather: brushSettings.feather,
        flow: (brushSettings.flow ?? 100) / 100,
        spacing: brushSettings.spacing,
        sizeJitter: brushSettings.sizeJitter,
        angleJitter: brushSettings.angleJitter,
        scatter: brushSettings.scatter,
        flipXJitter: brushSettings.flipXJitter,
        flipYJitter: brushSettings.flipYJitter,
        color: brushSettings.color,
        isEraser: tool === 'eraser',
        presetId: brushSettings.presetId,
        customBrushSrc: brushSettings.customBrushSrc,
        useCustomBrushColor: brushSettings.useCustomBrushColor,
      };
      activeStrokeRef.current = stroke;
      const liveCanvas = liveBrushCanvasRef.current;
      if (liveCanvas) {
        if (liveCanvas.width !== workWidth) liveCanvas.width = workWidth;
        if (liveCanvas.height !== workHeight) liveCanvas.height = workHeight;
        const ctx = liveCanvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, workWidth, workHeight);
          ctx.save();
          if (selectionSvgD) {
            try {
              ctx.clip(new Path2D(selectionSvgD));
            } catch {
              // ignore invalid path
            }
          }
          renderBrushStrokesToContext(
            ctx,
            [
              {
                ...stroke,
                isEraser: false,
                color: stroke.isEraser ? '#ff5f6d' : stroke.color,
                opacity: stroke.isEraser ? Math.min(0.45, stroke.opacity) : stroke.opacity,
              },
            ],
            1,
            1
          );
          ctx.restore();
        }
      }
    }
  };

  const handleContextMenu = (e: React.MouseEvent, fallbackLayerId?: string) => {
    e.preventDefault();
    e.stopPropagation();
    const pt = toLogical(e.clientX, e.clientY);
    // Photoshop-style right-click inside active Lasso/Patch selection opens Selection menu (Feather, Fill, Deselect)
    if (
      selectionPath &&
      selectionPath.length >= 3 &&
      (isSelectionTool || pointInPolygon(pt.x, pt.y, selectionPath))
    ) {
      setSelectionMenu({ x: e.clientX, y: e.clientY });
      return;
    }
    if (isPaintTool) {
      onOpenBrushPopup(e.clientX, e.clientY);
      return;
    }
    const hasActiveGroup = activeGroupIds.length > 0;
    const isMultiTransform = tool === 'transform' && selectedLayerIds.length > 1;
    const preserveMultiSelection = hasActiveGroup || isMultiTransform;

    const stacked = getLayersAtPoint(pt.x, pt.y);
    let chosenId = fallbackLayerId || stacked[0]?.id || sheet.layers[0]?.id;
    if (!chosenId) return;

    if (preserveMultiSelection) {
      const groupIdSet = new Set(hasActiveGroup ? activeGroupIds : selectedLayerIds);
      const validMemberId =
        (fallbackLayerId && groupIdSet.has(fallbackLayerId) ? fallbackLayerId : null) ||
        stacked.find((l) => groupIdSet.has(l.id))?.id ||
        (primarySelectedId && groupIdSet.has(primarySelectedId) ? primarySelectedId : null) ||
        sheet.layers.find((l) => groupIdSet.has(l.id) && l.type !== 'background')?.id ||
        null;
      if (validMemberId) {
        chosenId = validMemberId;
      }
    } else if (!selectedLayerIds.includes(chosenId)) {
      onSelectLayer(chosenId, 'single');
    }
    onOpenContextMenu(
      e.clientX,
      e.clientY,
      chosenId,
      stacked.map((l) => l.id)
    );
  };

  const beginPhotoMove = (e: React.PointerEvent, layer: AlbumLayer) => {
    if (beginViewportPan(e)) return;
    e.stopPropagation();
    if (layer.locked || !layer.clippedPhoto) return;
    const pRect = getClippedPhotoSheetRect(layer);
    if (!pRect) return;
    const sheetEl = sheetRef.current;
    interactionRef.current = {
      mode: 'photo_move',
      layerId: layer.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origLayer: shallowCloneLayer(layer),
      origPhotoRect: pRect,
      photoDomEls: sheetEl
        ? Array.from(sheetEl.querySelectorAll<HTMLElement>(`[data-clip-photo-id="${CSS.escape(layer.id)}"]`))
        : [],
      selDomEls: sheetEl
        ? Array.from(sheetEl.querySelectorAll<HTMLElement>(`[data-sel-photo="${CSS.escape(layer.id)}"]`))
        : [],
    };
  };

  const selectedLayer = sheet.layers.find((l) => l.id === primarySelectedId) || null;
  const selectedSet = new Set(selectedLayerIds);
  const cropLayer = sheet.layers.find((l) => l.id === cropEditLayerId) || null;

  const multiTransformActive =
    tool === 'transform' &&
    (!activeGroupIds || activeGroupIds.length === 0) &&
    selectedLayerIds.length > 1;

  const groupMemberLayers = useMemo(() => {
    if (activeGroupIds && activeGroupIds.length > 0) {
      const idSet = new Set(activeGroupIds);
      return sheet.layers.filter(
        (l) => idSet.has(l.id) && l.visible && l.type !== 'background'
      );
    }
    if (multiTransformActive) {
      const idSet = new Set(selectedLayerIds);
      return sheet.layers.filter(
        (l) => idSet.has(l.id) && l.visible && l.type !== 'background'
      );
    }
    return [];
  }, [activeGroupIds, multiTransformActive, selectedLayerIds, sheet.layers]);

  const groupBounds = useMemo(() => {
    if (groupMemberLayers.length === 0) return null;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const l of groupMemberLayers) {
      minX = Math.min(minX, l.x);
      minY = Math.min(minY, l.y);
      maxX = Math.max(maxX, l.x + l.width);
      maxY = Math.max(maxY, l.y + l.height);
    }
    if (!isFinite(minX)) return null;
    return { x: minX, y: minY, width: Math.max(16, maxX - minX), height: Math.max(16, maxY - minY) };
  }, [groupMemberLayers]);

  const beginGroupMove = (e: React.PointerEvent) => {
    if (beginViewportPan(e)) return;
    if (e.button !== 0 || !groupBounds || groupMemberLayers.length === 0) return;
    e.stopPropagation();
    const origGroupLayers = new Map<
      string,
      {
        x: number;
        y: number;
        width: number;
        height: number;
        lockedRect?: { x: number; y: number; width: number; height: number };
      }
    >();
    for (const l of groupMemberLayers) {
      if (l.locked) continue;
      const pRect = l.type === 'clip_box' && l.clippedPhoto ? getClippedPhotoSheetRect(l) : null;
      origGroupLayers.set(l.id, {
        x: l.x,
        y: l.y,
        width: l.width,
        height: l.height,
        ...(pRect ? { lockedRect: pRect } : {}),
      });
    }
    if (origGroupLayers.size === 0) return;
    const sheetEl = sheetRef.current;
    const dragDomEls: HTMLElement[] = [];
    const selDomEls: HTMLElement[] = [];
    if (sheetEl) {
      origGroupLayers.forEach((_v, id) => {
        const layerEl = sheetEl.querySelector<HTMLElement>(`[data-layer-id="${CSS.escape(id)}"]`);
        if (layerEl) dragDomEls.push(layerEl);
      });
      const grpSel = sheetEl.querySelector<HTMLElement>('[data-sel-group="1"]');
      if (grpSel) selDomEls.push(grpSel);
    }
    interactionRef.current = {
      mode: 'group_move',
      layerId: groupMemberLayers[0].id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origLayer: shallowCloneLayer(groupMemberLayers[0]),
      origGroupBounds: { ...groupBounds },
      origGroupLayers,
      dragDomEls,
      selDomEls,
    };
  };

  const handleSheetDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOverSheet(false);
    setDragHoverSlotId(null);

    if (!viewportRef.current) return;
    const pt = toLogical(e.clientX, e.clientY);

    const droppedFiles = Array.from(e.dataTransfer.files || []);
    const mediaFiles = droppedFiles.filter(
      (f) => /\.(psd|jpe?g|png|webp|avif)$/i.test(f.name) || f.type.startsWith('image/')
    );
    // Only open as new tab(s) when dropped onto an EMPTY workspace (zero open docs).
    // When any sheet/PSD tab is active, images place into it and PSDs prompt to place as layers!
    if (mediaFiles.length > 0 && openDocs.length === 0 && onDropFilesOnTabBar) {
      onDropFilesOnTabBar(mediaFiles);
      return;
    }
    const psdFiles = droppedFiles.filter((f) => /\.psd$/i.test(f.name));
    if (psdFiles.length > 0) {
      if (openDocs.length > 0 && onDropPsdOnActiveCanvas) {
        onDropPsdOnActiveCanvas(psdFiles);
      } else {
        onDropExternalPsd(psdFiles);
      }
      return;
    }
    const imgFiles = droppedFiles.filter(
      (f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|avif)$/i.test(f.name)
    );
    if (imgFiles.length > 0) {
      for (const f of imgFiles) {
        const url = URL.createObjectURL(f);
        onDropExternalImage(url, f.name, pt.x, pt.y);
      }
      return;
    }

    const photoId = e.dataTransfer.getData('application/x-rapid-photo');
    if (photoId && photosById.has(photoId)) {
      const hitSlot = getLayersAtPoint(pt.x, pt.y).find((l) => l.type === 'clip_box');
      if (hitSlot) {
        onDropPhotoOnSlot(hitSlot.id, photoId);
        return;
      }
      const hitBrush = [...sheet.layers]
        .reverse()
        .find((l) => hitTestBrushLayer(l, pt.x, pt.y));
      if (hitBrush) {
        onDropPhotoOnBrushLayer(hitBrush.id, photoId);
        return;
      }
      onDropPhotoNewLayer(photoId, pt.x, pt.y);
      return;
    }

    const assetId = e.dataTransfer.getData('application/x-rapid-asset');
    if (assetId && assetsById.has(assetId)) {
      const asset = assetsById.get(assetId)!;
      const hitNonBg = getLayersAtPoint(pt.x, pt.y).find(
        (l) => l.type === 'clip_box' || l.type === 'image'
      );
      onDropAssetOnCanvas(asset, pt.x, pt.y, hitNonBg?.id ?? primarySelectedId);
      return;
    }

    const ext = extractExternalImageFromDataTransfer(e.dataTransfer);
    if (ext) {
      onDropExternalImage(ext.src, ext.name, pt.x, pt.y);
    }
  };

  const selectionSvgD = useMemo(() => {
    if (activeSelectionMask && activeSelectionMask.paths.length > 0) {
      return activeSelectionMask.paths
        .map((sp) => selectionPointsToSvgD(sp.points))
        .filter(Boolean)
        .join(' ');
    }
    return selectionPath && selectionPath.length >= 3 ? selectionPointsToSvgPath(selectionPath) : '';
  }, [activeSelectionMask, selectionPath]);

  const viewportCursor = isSpaceHeld
    ? isPanning
      ? 'cursor-grabbing'
      : 'cursor-grab'
    : tool === 'zoom' || isZHeld
    ? isAltHeld
      ? 'cursor-zoom-out'
      : 'cursor-zoom-in'
    : isAltHeld && !isSelectionTool
    ? 'cursor-eyedropper'
    : isPaintTool || isPFixBrush
    ? 'cursor-none'
    : tool === 'lasso'
    ? 'cursor-lasso'
    : tool === 'patch'
    ? 'cursor-patch'
    : isSelectionTool
    ? 'cursor-crosshair'
    : '';

  const initialPct = `${Math.round(viewRef.current.scale * 100)}%`;

  // Position a handle square at exact edge with constant screen-space size via CSS var(--inv-scale)
  const handleBoxStyle = (pos: string, cursor: string, bg: string, sizePx = 10): React.CSSProperties => {
    const [px, py] = pos.split(' ');
    return {
      left: px,
      top: py,
      width: sizePx,
      height: sizePx,
      cursor,
      backgroundColor: bg,
      transform: `translate(-50%, -50%) scale(var(--inv-scale, 1))`,
    };
  };

  return (
    <div className="relative flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden bg-[#111113]">
      {/* Multi-PSD & Smart Object Open Document Tab Bar (Drop images/PSD here to open at native res!) */}
      <div className="h-7 shrink-0 flex items-center bg-[#141417] border-b border-white/10 select-none relative">
        <div
          ref={tabBarScrollRef}
          onWheel={(e) => {
            if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && tabBarScrollRef.current) {
              tabBarScrollRef.current.scrollLeft += e.deltaY;
            }
          }}
          onDragOver={(e) => {
            if (e.dataTransfer?.types?.includes('Files')) {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'copy';
              e.currentTarget.setAttribute('data-tab-drop', '1');
            }
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              e.currentTarget.removeAttribute('data-tab-drop');
            }
          }}
          onDrop={(e) => {
            e.currentTarget.removeAttribute('data-tab-drop');
            const files = Array.from(e.dataTransfer?.files || []);
            if (files.length === 0) return;
            e.preventDefault();
            e.stopPropagation();
            if (onDropFilesOnTabBar) {
              onDropFilesOnTabBar(files);
            } else {
              onDropExternalPsd(files.filter((f) => /\.psd$/i.test(f.name)));
            }
          }}
          className="flex-1 min-w-0 h-full flex items-center gap-0.5 data-[tab-drop=1]:bg-[#E5A93C]/12 px-1.5 overflow-x-auto no-scrollbar transition-colors"
          title="Drop JPG, PNG, WebP, or PSD files here to open in a new tab at original resolution (scroll wheel to browse tabs)"
        >
          {openDocs.map((doc) => {
            const isActive = doc.id === activeDocId;
            return (
              <DocTabItem
                key={doc.id}
                doc={doc}
                isActive={isActive}
                onSwitch={onSwitchDoc}
                onClose={onCloseDoc}
                tabZoomBadgeRef={isActive ? tabZoomBadgeRef : undefined}
                initialPct={isActive ? initialPct : undefined}
              />
            );
          })}
          {openDocs.length === 0 && (
            <span className="text-[10px] font-mono-tabular text-zinc-500 px-2">
              No sheet open · Drop .PSD / image here or on workspace, or press Ctrl+N
            </span>
          )}
        </div>

        {/* Fast Tab Switcher & Count + Rapid Work PSD Browser (handles up to 100 open PSDs effortlessly) */}
        {(openDocs.length > 0 || rapidWorkPsds.length > 0) && (
          <div className="relative shrink-0 h-full flex items-center gap-1 pr-1.5 pl-1 border-l border-white/10 bg-[#141417]">
            <button
              type="button"
              onClick={() => {
                setTabListOpen((v) => {
                  const next = !v;
                  if (next) onRefreshRapidWorkList?.();
                  return next;
                });
                setTabListQuery('');
              }}
              title={`Browse open tabs (${openDocs.length}/100) & Rapid Work PSDs`}
              className={`h-5 px-1.5 rounded text-[10px] font-mono-tabular flex items-center gap-1 transition-colors ${
                tabListOpen
                  ? 'bg-[#E5A93C] text-[#0D0D0F] font-semibold'
                  : 'text-zinc-300 hover:bg-white/10'
              }`}
            >
              <span>{openDocs.length}/100</span>
              <ChevronDown className="w-3 h-3" />
            </button>
            {isSmartObjectDoc && onSaveSmartObject && (
              <button
                onClick={() => onSaveSmartObject(activeDocId)}
                title="Save changes back to parent sheet (Ctrl+S)"
                className="flex items-center gap-1 px-2.5 py-0.5 h-5 text-[10px] font-semibold bg-sky-500 hover:bg-sky-400 text-zinc-950 rounded shrink-0 transition-colors"
              >
                <Save className="w-3 h-3" />
                Save SO (Ctrl+S)
              </button>
            )}
            {tabListOpen && (
              <>
                <div
                  className="fixed inset-0 z-[740]"
                  onClick={() => setTabListOpen(false)}
                />
                <div className="absolute right-0 top-full mt-0.5 z-[750] w-80 rounded-md bg-[#1e1e24] border border-white/15 shadow-2xl overflow-hidden flex flex-col max-h-96">
                  <div className="p-2 border-b border-white/10 bg-[#16161b] flex items-center gap-1.5">
                    <Search className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                    <input
                      type="text"
                      autoFocus
                      value={tabListQuery}
                      onChange={(e) => setTabListQuery(e.target.value)}
                      placeholder="Search open tabs or Rapid Work PSDs…"
                      className="flex-1 min-w-0 bg-transparent text-[11px] text-white placeholder:text-zinc-500 outline-none"
                    />
                    {tabListQuery && (
                      <button
                        type="button"
                        onClick={() => setTabListQuery('')}
                        className="text-zinc-500 hover:text-white"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                    {onRefreshRapidWorkList && (
                      <button
                        type="button"
                        onClick={() => onRefreshRapidWorkList()}
                        title="Refresh Rapid Work PSD list"
                        className="p-0.5 rounded text-zinc-400 hover:text-[#E5A93C] hover:bg-white/10"
                      >
                        <RefreshCw className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                  <div className="flex-1 overflow-y-auto py-1">
                    {openDocs.length > 0 && (
                      <div className="px-2 py-1 text-[9.5px] font-semibold uppercase tracking-wider text-zinc-500">
                        Open Tabs ({openDocs.length}/100)
                      </div>
                    )}
                    {openDocs
                      .filter((d) =>
                        tabListQuery.trim()
                          ? d.title.toLowerCase().includes(tabListQuery.trim().toLowerCase())
                          : true
                      )
                      .map((d) => {
                        const active = d.id === activeDocId;
                        return (
                          <div
                            key={`jump-${d.id}`}
                            className={`group flex items-center gap-1 px-2 py-1 text-[11px] ${
                              active
                                ? 'bg-[#E5A93C]/20 text-[#E5A93C] font-medium'
                                : 'text-zinc-200 hover:bg-white/8'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                onSwitchDoc(d.id);
                                setTabListOpen(false);
                              }}
                              className="flex-1 min-w-0 text-left truncate flex items-center gap-1.5"
                            >
                              <FileImage className="w-3 h-3 shrink-0 opacity-75" />
                              <span className="truncate">{d.title}</span>
                              {d.isDirty && (
                                <span className="text-[#E5A93C] font-bold shrink-0">*</span>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onCloseDoc(d.id);
                              }}
                              title={`Close ${d.title}`}
                              className="p-0.5 rounded text-zinc-500 hover:text-rose-400 hover:bg-white/10 shrink-0"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        );
                      })}
                    {(() => {
                      const q = tabListQuery.trim().toLowerCase();
                      const filteredDisk = rapidWorkPsds.filter((f) =>
                        q ? f.name.toLowerCase().includes(q) : true
                      );
                      if (filteredDisk.length === 0) return null;
                      return (
                        <div className="mt-1 pt-1 border-t border-white/10">
                          <div className="px-2 py-1 text-[9.5px] font-semibold uppercase tracking-wider text-zinc-500 flex items-center justify-between">
                            <span>Rapid Work Folder ({filteredDisk.length})</span>
                          </div>
                          {filteredDisk.map((file) => {
                            const stem = file.name.replace(/\.psd$/i, '').toLowerCase();
                            const openMatch = openDocs.find(
                              (d) =>
                                d.title.replace(/\.psd$/i, '').toLowerCase() === stem ||
                                d.title.toLowerCase() === file.name.toLowerCase()
                            );
                            return (
                              <button
                                key={`rw-${file.path}`}
                                type="button"
                                onClick={() => {
                                  if (openMatch) {
                                    onSwitchDoc(openMatch.id);
                                  } else {
                                    onOpenRapidWorkPsd?.(file.path, file.name);
                                  }
                                  setTabListOpen(false);
                                }}
                                className="w-full flex items-center gap-1.5 px-2 py-1 text-[11px] text-left text-zinc-200 hover:bg-white/8"
                              >
                                <FolderOpen className="w-3 h-3 shrink-0 text-[#E5A93C]/80" />
                                <span className="flex-1 min-w-0 truncate">{file.name}</span>
                                <span
                                  className={`text-[9px] px-1.5 py-0.5 rounded font-medium shrink-0 ${
                                    openMatch
                                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                      : 'bg-white/8 text-zinc-400 border border-white/10'
                                  }`}
                                >
                                  {openMatch ? 'Open' : 'Unopened'}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Top Ruler (GPU-synced directly to viewport transform) */}
      {showRulers && (
        <div className="h-5 shrink-0 flex bg-[#1a1a1e] border-b border-white/10 select-none overflow-hidden">
          <button
            type="button"
            onClick={() => setRulerUnits((u) => (u === 'in' ? 'px' : 'in'))}
            title={`Ruler units: ${rulerUnits.toUpperCase()} (click to switch Inches / Pixels)`}
            className="w-5 shrink-0 border-r border-white/10 bg-[#141417] text-[7px] font-mono-tabular text-zinc-400 hover:text-white flex items-center justify-center"
          >
            {rulerUnits}
          </button>
          <div
            onPointerDown={(e) => {
              const pt = toLogical(e.clientX, e.clientY);
              setDraggingGuide({ id: 'new', orientation: 'h', position: Math.round(pt.y) });
            }}
            title="Drag down to add a horizontal guide"
            className="flex-1 relative overflow-hidden cursor-row-resize"
          >
            <div
              ref={rulerHInnerRef}
              className="absolute inset-y-0 left-0 will-change-transform"
              style={{ width: workWidth * viewRef.current.scale }}
            >
              {Array.from({ length: Math.floor(widthInches) + 1 }).map((_, idx) => {
                const pct = (idx / widthInches) * 100;
                const major = idx % 2 === 0;
                return (
                  <div
                    key={idx}
                    style={{ left: `${pct}%` }}
                    className="absolute bottom-0 flex flex-col items-center -translate-x-1/2"
                  >
                    {major && (
                      <span className="text-[8px] font-mono-tabular text-zinc-400 leading-none mb-0.5">
                        {idx}
                      </span>
                    )}
                    <div className={`w-px bg-zinc-500 ${major ? 'h-2' : 'h-1'}`} />
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Left Ruler (GPU-synced directly to viewport transform) */}
        {showRulers && (
          <div
            onPointerDown={(e) => {
              const pt = toLogical(e.clientX, e.clientY);
              setDraggingGuide({ id: 'new', orientation: 'v', position: Math.round(pt.x) });
            }}
            title="Drag right to add a vertical guide"
            className="w-5 shrink-0 bg-[#1a1a1e] border-r border-white/10 relative overflow-hidden cursor-col-resize select-none"
          >
            <div
              ref={rulerVInnerRef}
              className="absolute inset-x-0 top-0 will-change-transform"
              style={{ height: workHeight * viewRef.current.scale }}
            >
              {Array.from({ length: Math.floor(heightInches) + 1 }).map((_, idx) => {
                const pct = (idx / heightInches) * 100;
                const major = idx % 2 === 0;
                return (
                  <div
                    key={idx}
                    style={{ top: `${pct}%` }}
                    className="absolute right-0 flex items-center -translate-y-1/2"
                  >
                    {major && (
                      <span className="text-[7px] font-mono-tabular text-zinc-400 leading-none mr-0.5">
                        {idx}
                      </span>
                    )}
                    <div className={`h-px bg-zinc-500 ${major ? 'w-2' : 'w-1'}`} />
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Locked GPU Viewport — ZERO scrollbars, ZERO layout thrash, ZERO UI shake! */}
        <div
          ref={viewportRef}
          className={`relative flex-1 min-w-0 min-h-0 overflow-hidden canvas-workspace-bg select-none ${viewportCursor} ${
            openDocs.length === 0 && isDragOverSheet ? 'ring-2 ring-inset ring-[#E5A93C]/70' : ''
          }`}
          style={{ contain: 'strict' }}
          onPointerEnter={(e) => {
            if (brushCursorRef.current && isPaintTool && !isSpaceHeld && !isAltHeld) {
              brushCursorRef.current.style.opacity = '1';
              brushCursorRef.current.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0) translate(-50%, -50%)`;
            }
          }}
          onPointerMove={(e) => {
            if (showRulers && cursorReadoutRef.current) {
              const pt = toLogical(e.clientX, e.clientY);
              cursorReadoutRef.current.textContent = `X:${Math.round(pt.x)} Y:${Math.round(pt.y)}`;
            }
          }}
          onPointerLeave={() => {
            if (brushCursorRef.current) brushCursorRef.current.style.opacity = '0';
            if (pfixCursorRef.current) pfixCursorRef.current.style.opacity = '0';
            if (cursorReadoutRef.current) cursorReadoutRef.current.textContent = '';
          }}
          onPointerDown={(e) => {
            // HIGHEST PRIORITY: FreeTransformEngine intercepts ALL clicks when transformSession is active!
            if (transformSessionRef.current && e.button === 0) {
              const pt = toLogical(e.clientX, e.clientY);
              const hit = hitTestTransformSession(
                transformSessionRef.current.curBox,
                pt.x,
                pt.y,
                viewRef.current.scale
              );
              if (hit) {
                e.preventDefault();
                e.stopPropagation();
                startTransformDrag(transformSessionRef.current, hit, pt.x, pt.y, sheet.layers);
                return;
              }
              e.stopPropagation();
              return;
            }
            if (beginViewportPan(e)) return;
            if (e.altKey && e.button === 0 && tool !== 'zoom') {
              e.preventDefault();
              sampleColorAt(e.clientX, e.clientY);
              return;
            }
            if (isPaintTool || isPFixBrush || isSelectionTool) return;
            if (tool === 'move' && autoSelect && e.button === 0) {
              const pt = toLogical(e.clientX, e.clientY);
              rubberBandRef.current = {
                startClientX: e.clientX,
                startClientY: e.clientY,
                startLogX: pt.x,
                startLogY: pt.y,
                mode: e.shiftKey ? 'add' : e.altKey ? 'subtract' : 'replace',
              };
              if (rubberBandElRef.current) {
                rubberBandElRef.current.style.display = 'block';
                rubberBandElRef.current.style.left = `${e.clientX}px`;
                rubberBandElRef.current.style.top = `${e.clientY}px`;
                rubberBandElRef.current.style.width = '1px';
                rubberBandElRef.current.style.height = '1px';
              }
              setEditingTextId(null);
              if (cropEditLayerId) onEnterCropEdit(null);
              return;
            }
            onSelectLayer(null, 'single');
            setEditingTextId(null);
            if (cropEditLayerId) onEnterCropEdit(null);
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOverSheet(true);
          }}
          onDragLeave={() => setIsDragOverSheet(false)}
          onDrop={handleSheetDrop}
        >
          {/* Sharp Native-Resolution Pan/Zoom Stage (no permanent willChange avoids blurry GPU tile stretch on zoom!) */}
          <div
            ref={stageRef}
            className={`absolute left-0 top-0 origin-top-left ${openDocs.length === 0 ? 'hidden' : ''}`}
            style={{
              width: workWidth,
              height: workHeight,
              transform: `translate3d(${viewRef.current.x}px, ${viewRef.current.y}px, 0) scale(${viewRef.current.scale})`,
              imageRendering: viewRef.current.scale >= 2 ? 'pixelated' : 'auto',
              ['--inv-scale' as string]: `${1 / viewRef.current.scale}`,
            }}
          >
            {/* Logical Sheet */}
            <div
              ref={sheetRef}
              onPointerDown={handleSheetPointerDown}
              onContextMenu={(e) => handleContextMenu(e)}
              className={`relative w-full h-full shadow-[0_24px_70px_rgba(0,0,0,0.7)] overflow-hidden ${
                isDragOverSheet ? 'ring-2 ring-[#E5A93C]' : 'ring-1 ring-white/15'
              }`}
              style={{
                backgroundColor: isSmartObjectDoc ? 'transparent' : '#18181b',
                backgroundImage: isSmartObjectDoc
                  ? 'linear-gradient(45deg, #2b2b30 25%, transparent 25%), linear-gradient(-45deg, #2b2b30 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #2b2b30 75%), linear-gradient(-45deg, transparent 75%, #2b2b30 75%)'
                  : undefined,
                backgroundSize: isSmartObjectDoc ? '24px 24px' : undefined,
                backgroundPosition: isSmartObjectDoc ? '0 0, 0 12px, 12px -12px, -12px 0' : undefined,
              }}
            >
              {sheet.layers.map((layer, index) => {
                if (!layer.visible) return null;

                const isCroppingThis = cropEditLayerId === layer.id;
                const isDimmedByCrop = Boolean(cropEditLayerId && cropEditLayerId !== layer.id);
                const maskStyle = maskCssStyle(
                  layer.maskShape,
                  layer.cornerRadius,
                  layer.maskUrl
                );

                let prevLayer: AlbumLayer | null = null;
                if (layer.isClippingMask && index > 0) {
                  for (let j = index - 1; j >= 0; j--) {
                    const candidate = sheet.layers[j];
                    if (candidate.type === 'background') break;
                    prevLayer = candidate;
                    if (!candidate.isClippingMask) break;
                  }
                }
                if (prevLayer && !prevLayer.visible) return null;

                const shadowRgba = hexToRgba(layer.shadow.color, layer.shadow.opacity / 100);
                const maskStrokeFilter = buildMaskStrokeFilter(layer);
                const shadowFilter =
                  layer.shadow.enabled && (layer.maskUrl || layer.type === 'text')
                    ? `drop-shadow(${layer.shadow.offsetX}px ${layer.shadow.offsetY}px ${Math.max(1, layer.shadow.blur / 2)}px ${shadowRgba})`
                    : undefined;
                const hueSatFilter = hueSatToCssFilter(layer.hueSat);
                const combinedFilter =
                  [hueSatFilter, maskStrokeFilter, shadowFilter].filter(Boolean).join(' ') || undefined;

                const effectiveBlend =
                  previewBlendMode && selectedLayerIds.includes(layer.id)
                    ? previewBlendMode
                    : layer.blendMode;
                const outerGlowShadow = layer.outerGlow?.enabled
                  ? `0 0 ${layer.outerGlow.blur}px ${layer.outerGlow.spread || 0}px ${hexToRgba(
                      layer.outerGlow.color,
                      layer.outerGlow.opacity / 100
                    )}`
                  : null;
                const innerGlowShadow = layer.innerGlow?.enabled
                  ? `inset 0 0 ${layer.innerGlow.blur}px ${layer.innerGlow.spread || 0}px ${hexToRgba(
                      layer.innerGlow.color,
                      layer.innerGlow.opacity / 100
                    )}`
                  : null;
                const dropShadowStr =
                  layer.shadow.enabled && !layer.maskUrl && layer.type !== 'text'
                    ? `${layer.shadow.offsetX}px ${layer.shadow.offsetY}px ${layer.shadow.blur}px ${shadowRgba}`
                    : null;
                const combinedBoxShadow =
                  [dropShadowStr, outerGlowShadow, innerGlowShadow].filter(Boolean).join(', ') ||
                  undefined;
                const perspTransform =
                  layer.perspectiveCorners &&
                  !isPerspectiveIdentity(layer.width, layer.height, layer.perspectiveCorners)
                    ? computePerspectiveMatrix3d(
                        layer.width,
                        layer.height,
                        layer.perspectiveCorners.nw,
                        layer.perspectiveCorners.ne,
                        layer.perspectiveCorners.se,
                        layer.perspectiveCorners.sw
                      )
                    : null;

                const commonBoxStyle: React.CSSProperties = {
                  position: 'absolute',
                  left: prevLayer ? layer.x - prevLayer.x : layer.x,
                  top: prevLayer ? layer.y - prevLayer.y : layer.y,
                  width: layer.width,
                  height: layer.height,
                  opacity: isDimmedByCrop ? (layer.opacity / 100) * 0.35 : layer.opacity / 100,
                  mixBlendMode: blendModeToCss(effectiveBlend),
                  transform: perspTransform
                    ? perspTransform
                    : `rotate(${layer.rotation}deg) scale(${layer.flipX ? -1 : 1}, ${
                        layer.flipY ? -1 : 1
                      })`,
                  transformOrigin: perspTransform ? '0 0' : 'center center',
                  boxShadow: combinedBoxShadow,
                  filter: combinedFilter,
                  cursor: isSpaceHeld
                    ? isPanning
                      ? 'grabbing'
                      : 'grab'
                    : isAltHeld && tool !== 'zoom'
                    ? 'inherit'
                    : isPaintTool
                    ? 'none'
                    : isSelectionTool
                    ? 'crosshair'
                    : isCroppingThis
                    ? 'grab'
                    : layer.locked || layer.type === 'background'
                    ? 'default'
                    : 'move',
                  pointerEvents: isPaintTool || isPFixBrush || isSpaceHeld || isSelectionTool ? 'none' : 'auto',
                };

                const co = layer.colorOverlay;
                const hasColorOverlay = Boolean(co?.enabled && (co.opacity ?? 0) > 0);

                const content = (() => {
                  if (layer.type === 'background') {
                    return (
                      <div
                        key={layer.id}
                        onPointerDown={(e) => beginLayerDrag(e, layer)}
                        onContextMenu={(e) => handleContextMenu(e, layer.id)}
                        className="absolute inset-0"
                        style={{
                          backgroundColor: layer.bgColor || '#ffffff',
                          backgroundImage: layer.bgImageSrc
                            ? `url(${layer.bgImageSrc})`
                            : layer.bgGradient,
                          backgroundSize: 'cover',
                          backgroundPosition: 'center',
                          opacity: isDimmedByCrop ? (layer.opacity / 100) * 0.45 : layer.opacity / 100,
                        }}
                      >
                        {hasColorOverlay && co && (
                          <div
                            className="absolute inset-0 pointer-events-none"
                            style={{
                              backgroundColor: co.color,
                              opacity: co.opacity / 100,
                              mixBlendMode: blendModeToCss(co.blendMode),
                            }}
                          />
                        )}
                      </div>
                    );
                  }

                  if (layer.type === 'adjustment' && layer.adjustment) {
                    const cssFilter = adjustmentToCssFilter(layer.adjustment);
                    return (
                      <div
                        key={layer.id}
                        className="pointer-events-none absolute inset-0"
                        style={{
                          opacity: layer.opacity / 100,
                          backdropFilter: cssFilter,
                          WebkitBackdropFilter: cssFilter,
                        }}
                      />
                    );
                  }

                  if (layer.type === 'brush') {
                    return (
                      <BrushLayerCanvas
                        key={layer.id}
                        strokes={layer.brushStrokes || []}
                        width={workWidth}
                        height={workHeight}
                        opacity={layer.opacity / 100}
                        blendMode={blendModeToCss(
                          previewBlendMode && selectedLayerIds.includes(layer.id)
                            ? previewBlendMode
                            : layer.blendMode
                        )}
                        tipTick={brushTipTick}
                      />
                    );
                  }

                  if (layer.type === 'clip_box') {
                    const isDropTarget = dragHoverSlotId === layer.id;
                    const cp = layer.clippedPhoto;
                    const fitted = cp
                      ? cp.lockedRect
                        ? {
                            offsetX: cp.lockedRect.x - layer.x,
                            offsetY: cp.lockedRect.y - layer.y,
                            drawW: cp.lockedRect.width,
                            drawH: cp.lockedRect.height,
                          }
                        : computeFittedImageRect(
                            cp.naturalWidth,
                            cp.naturalHeight,
                            layer.width,
                            layer.height,
                            cp.fitMode,
                            cp.scale,
                            cp.panX,
                            cp.panY
                          )
                      : null;

                    return (
                      <MaskedLayerShell key={layer.id} layer={layer}>
                        {(layerMaskCss) => (
                          <div
                            data-layer-id={layer.id}
                            style={{ ...commonBoxStyle, ...(cp ? undefined : layerMaskCss) }}
                            onPointerDown={(e) => beginLayerDrag(e, layer)}
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              if (cp) {
                                onSelectLayer(layer.id, 'single');
                                onEnterCropEdit(layer.id);
                              }
                            }}
                            onWheel={(e) => {
                              if (!isCroppingThis || !cp || e.altKey || e.ctrlKey || e.shiftKey) return;
                              e.preventDefault();
                              e.stopPropagation();
                              const delta = e.deltaY < 0 ? 0.08 : -0.08;
                              const nextScale = Math.max(0.4, Math.min(3.5, cp.scale + delta));
                              onUpdateLayer(layer.id, {
                                clippedPhoto: { ...cp, scale: Number(nextScale.toFixed(2)) },
                              });
                            }}
                            onDragOver={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setDragHoverSlotId(layer.id);
                            }}
                            onDragLeave={() => {
                              if (dragHoverSlotId === layer.id) setDragHoverSlotId(null);
                            }}
                            onDrop={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setDragHoverSlotId(null);
                              setIsDragOverSheet(false);
                              const droppedFiles = Array.from(e.dataTransfer.files || []);
                              const psdFiles = droppedFiles.filter((f) => /\.psd$/i.test(f.name));
                              if (psdFiles.length > 0) {
                                if (openDocs.length > 0 && onDropPsdOnActiveCanvas) {
                                  onDropPsdOnActiveCanvas(psdFiles);
                                } else {
                                  onDropExternalPsd(psdFiles);
                                }
                                return;
                              }
                              const imgFile = droppedFiles.find(
                                (f) =>
                                  f.type.startsWith('image/') ||
                                  /\.(jpe?g|png|webp|avif)$/i.test(f.name)
                              );
                              if (imgFile) {
                                const url = URL.createObjectURL(imgFile);
                                if (onDropExternalImageOnSlot) {
                                  onDropExternalImageOnSlot(layer.id, url, imgFile.name);
                                } else {
                                  onDropExternalImage(url, imgFile.name, layer.x + layer.width / 2, layer.y + layer.height / 2);
                                }
                                return;
                              }
                              const photoId = e.dataTransfer.getData('application/x-rapid-photo');
                              if (photoId) {
                                onDropPhotoOnSlot(layer.id, photoId);
                                return;
                              }
                              const assetId = e.dataTransfer.getData('application/x-rapid-asset');
                              if (assetId && assetsById.has(assetId)) {
                                onDropAssetOnCanvas(assetsById.get(assetId)!, layer.x, layer.y, layer.id);
                                return;
                              }
                              const ext = extractExternalImageFromDataTransfer(e.dataTransfer);
                              if (ext) {
                                if (onDropExternalImageOnSlot) {
                                  onDropExternalImageOnSlot(layer.id, ext.src, ext.name);
                                } else {
                                  onDropExternalImage(ext.src, ext.name, layer.x + layer.width / 2, layer.y + layer.height / 2);
                                }
                              }
                            }}
                            onContextMenu={(e) => handleContextMenu(e, layer.id)}
                          >
                            <div
                              className={`relative w-full h-full overflow-hidden ${
                                !cp && !layer.originalShapeSrc && !layer.maskUrl && !layer.stroke.enabled
                                  ? 'border border-dashed border-white/30'
                                  : ''
                              }`}
                              style={{
                                backgroundColor:
                                  cp || layer.originalShapeSrc || layer.maskUrl
                                    ? 'transparent'
                                    : layer.shapeFillColor || layer.boxFillColor || '#232329',
                                ...maskStyle,
                              }}
                            >
                              {cp && fitted ? (
                                <>
                                  {!layer.maskUrl && layer.originalShapeSrc && (!layer.isShapeLayer || !layer.shapeModified) ? (
                                    <img
                                      src={layer.originalShapeSrc}
                                      alt=""
                                      draggable={false}
                                      className="pointer-events-none absolute inset-0 w-full h-full object-fill"
                                      style={layerMaskCss}
                                    />
                                  ) : !layer.maskUrl && (layer.shapeFillColor || layer.boxFillColor) ? (
                                    <div
                                      className="pointer-events-none absolute inset-0"
                                      style={{
                                        backgroundColor: layer.shapeFillColor || layer.boxFillColor,
                                        ...layerMaskCss,
                                      }}
                                    />
                                  ) : null}
                                  <PhotoMaskedImg
                                    layer={layer}
                                    cp={cp}
                                    fitted={fitted}
                                    tipTick={brushTipTick}
                                  />
                                </>
                              ) : layer.maskUrl ? (
                                <div
                                  className="w-full h-full flex flex-col items-center justify-center text-zinc-200/80"
                                  style={{
                                    backgroundColor:
                                      layer.shapeFillColor && layer.shapeFillColor !== 'transparent'
                                        ? layer.shapeFillColor
                                        : layer.boxFillColor && layer.boxFillColor !== 'transparent'
                                        ? layer.boxFillColor
                                        : 'rgba(59,59,71,0.92)',
                                  }}
                                >
                                  <span
                                    className={`text-sm font-mono-tabular font-semibold tracking-wider drop-shadow ${
                                      layer.slotOrientation === 'portrait'
                                        ? 'text-yellow-300'
                                        : 'text-zinc-200'
                                    }`}
                                  >
                                    {layer.name}
                                  </span>
                                </div>
                              ) : layer.originalShapeSrc && (!layer.isShapeLayer || !layer.shapeModified) ? (
                                <img
                                  src={layer.originalShapeSrc}
                                  alt={layer.name}
                                  draggable={false}
                                  decoding="async"
                                  className="pointer-events-none w-full h-full object-fill"
                                />
                              ) : (
                                <div
                                  className="w-full h-full flex flex-col items-center justify-center text-zinc-400"
                                  style={{
                                    backgroundColor:
                                      layer.shapeFillColor ||
                                      layer.boxFillColor ||
                                      'rgba(29,29,34,0.85)',
                                  }}
                                >
                                  <span
                                    className={`text-sm font-mono-tabular font-semibold tracking-wider ${
                                      layer.slotOrientation === 'portrait'
                                        ? 'text-yellow-400'
                                        : 'text-zinc-300'
                                    }`}
                                  >
                                    {layer.name}
                                  </span>
                                  <span className="mt-1 text-xs text-zinc-500">
                                    {layer.slotOrientation === 'portrait' ? 'Portrait' : 'Landscape'} · Drop or dbl-click photo
                                  </span>
                                </div>
                              )}

                              {hasColorOverlay && co && (
                                <div
                                  className="absolute inset-0 pointer-events-none"
                                  style={{
                                    backgroundColor: co.color,
                                    opacity: co.opacity / 100,
                                    mixBlendMode: blendModeToCss(co.blendMode),
                                  }}
                                />
                              )}

                              {isDropTarget && (
                                <div className="absolute inset-0 bg-[#E5A93C]/25 ring-4 ring-inset ring-[#E5A93C] flex items-center justify-center pointer-events-none">
                                  <span className="px-3 py-1 bg-[#0D0D0F]/90 text-[#E5A93C] text-sm font-semibold rounded">
                                    Drop to Clip
                                  </span>
                                </div>
                              )}

                              {isCroppingThis && (
                                <div className="absolute inset-0 ring-4 ring-inset ring-sky-400 pointer-events-none" />
                              )}
                            </div>

                            {renderZeroShiftStrokeOverlay(layer)}
                          </div>
                        )}
                      </MaskedLayerShell>
                    );
                  }

                  if (layer.type === 'text') {
                    const isEditing = editingTextId === layer.id;
                    const textStrokeStyle: React.CSSProperties = layer.stroke.enabled
                      ? { WebkitTextStroke: `${Math.max(1, layer.stroke.width * 0.5)}px ${layer.stroke.color}` }
                      : {};
                    const effectiveTextColor =
                      hasColorOverlay && co && co.blendMode === 'normal' && co.opacity >= 85
                        ? co.color
                        : layer.textColor || '#18181b';
                    return (
                      <MaskedLayerShell key={layer.id} layer={layer}>
                        {(layerMaskCss) => (
                          <div
                            data-layer-id={layer.id}
                            style={{ ...commonBoxStyle, ...layerMaskCss }}
                            onPointerDown={(e) => beginLayerDrag(e, layer)}
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              if (!layer.locked) setEditingTextId(layer.id);
                            }}
                            onContextMenu={(e) => handleContextMenu(e, layer.id)}
                            className="flex items-center justify-center"
                          >
                            {isEditing ? (
                              <textarea
                                autoFocus
                                value={layer.textContent || ''}
                                onChange={(e) =>
                                  onUpdateLayer(layer.id, { textContent: e.target.value }, false)
                                }
                                onBlur={() => {
                                  setEditingTextId(null);
                                  onCommitHistory();
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Escape') {
                                    setEditingTextId(null);
                                    onCommitHistory();
                                  }
                                  e.stopPropagation();
                                }}
                                className="w-full h-full bg-black/20 text-center outline-none resize-none border border-[#E5A93C]"
                                style={{
                                  fontFamily: `"${layer.fontFamily || 'Cormorant Garamond'}", serif`,
                                  fontSize: layer.fontSize || 44,
                                  fontWeight: layer.fontWeight || 600,
                                  fontStyle: layer.fontStyle || 'normal',
                                  color: layer.textColor || '#18181b',
                                  letterSpacing: `${layer.letterSpacing || 0}px`,
                                  textAlign: layer.textAlign || 'center',
                                  lineHeight: layer.lineHeight || 1.15,
                                }}
                              />
                            ) : (
                              <div
                                className="relative w-full h-full flex items-center"
                                style={{
                                  transform:
                                    (layer.textScaleX ?? 1) !== 1 || (layer.textScaleY ?? 1) !== 1
                                      ? `scale(${layer.textScaleX ?? 1}, ${layer.textScaleY ?? 1})`
                                      : undefined,
                                  transformOrigin: 'center center',
                                }}
                              >
                                <div
                                  className="w-full h-full flex items-center whitespace-pre-wrap"
                                  style={{
                                    fontFamily: `"${layer.fontFamily || 'Cormorant Garamond'}", serif`,
                                    fontSize: layer.fontSize || 44,
                                    fontWeight: layer.fontWeight || 600,
                                    fontStyle: layer.fontStyle || 'normal',
                                    color: effectiveTextColor,
                                    letterSpacing: `${layer.letterSpacing || 0}px`,
                                    textTransform: layer.textTransform || 'none',
                                    textAlign: layer.textAlign || 'center',
                                    justifyContent:
                                      layer.textAlign === 'left'
                                        ? 'flex-start'
                                        : layer.textAlign === 'right'
                                        ? 'flex-end'
                                        : 'center',
                                    lineHeight: layer.lineHeight || 1.15,
                                    ...textStrokeStyle,
                                  }}
                                >
                                  {layer.textContent}
                                </div>
                                {hasColorOverlay && co && !(co.blendMode === 'normal' && co.opacity >= 85) && (
                                  <div
                                    aria-hidden="true"
                                    className="pointer-events-none absolute inset-0 flex items-center whitespace-pre-wrap"
                                    style={{
                                      fontFamily: `"${layer.fontFamily || 'Cormorant Garamond'}", serif`,
                                      fontSize: layer.fontSize || 44,
                                      fontWeight: layer.fontWeight || 600,
                                      fontStyle: layer.fontStyle || 'normal',
                                      color: co.color,
                                      opacity: co.opacity / 100,
                                      mixBlendMode: blendModeToCss(co.blendMode),
                                      letterSpacing: `${layer.letterSpacing || 0}px`,
                                      textAlign: layer.textAlign || 'center',
                                      justifyContent:
                                        layer.textAlign === 'left'
                                          ? 'flex-start'
                                          : layer.textAlign === 'right'
                                          ? 'flex-end'
                                          : 'center',
                                      lineHeight: layer.lineHeight || 1.15,
                                    }}
                                  >
                                    {layer.textContent}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </MaskedLayerShell>
                    );
                  }

                  const isClippedToBrush = Boolean(prevLayer && prevLayer.type === 'brush');
                  const effectiveImgSrc = layer.pfixPreviewSrc || layer.imageSrc;
                  const imgCrop = layer.imageCrop;
                  const imgFitted =
                    effectiveImgSrc && (isClippedToBrush || imgCrop)
                      ? computeFittedImageRect(
                          layer.naturalWidth || layer.width,
                          layer.naturalHeight || layer.height,
                          layer.width,
                          layer.height,
                          imgCrop?.fitMode || 'cover',
                          imgCrop?.scale ?? 1,
                          imgCrop?.panX ?? 0,
                          imgCrop?.panY ?? 0
                        )
                      : null;

                  return (
                    <MaskedLayerShell key={layer.id} layer={layer}>
                      {(layerMaskCss) => (
                        <div
                          data-layer-id={layer.id}
                          style={{ ...commonBoxStyle, ...layerMaskCss }}
                          onPointerDown={(e) => beginLayerDrag(e, layer)}
                          onDoubleClick={(e) => {
                            if (layer.type === 'image' && effectiveImgSrc && (isClippedToBrush || imgCrop)) {
                              e.stopPropagation();
                              onSelectLayer(layer.id, 'single');
                              onEnterCropEdit(layer.id);
                            }
                          }}
                          onWheel={(e) => {
                            if (!isCroppingThis || !effectiveImgSrc || e.altKey || e.ctrlKey || e.shiftKey) return;
                            e.preventDefault();
                            e.stopPropagation();
                            const curCrop = layer.imageCrop || {
                              scale: 1,
                              panX: 0,
                              panY: 0,
                              fitMode: 'cover' as const,
                            };
                            const delta = e.deltaY < 0 ? 0.08 : -0.08;
                            const nextScale = Math.max(0.4, Math.min(3.5, curCrop.scale + delta));
                            onUpdateLayer(layer.id, {
                              imageCrop: { ...curCrop, scale: Number(nextScale.toFixed(2)) },
                            });
                          }}
                          onContextMenu={(e) => handleContextMenu(e, layer.id)}
                        >
                          <div className="relative w-full h-full overflow-hidden" style={maskStyle}>
                            {layer.isShapeLayer && layer.shapeFillColor && (!effectiveImgSrc || layer.shapeModified) ? (
                              <div
                                className="w-full h-full pointer-events-none"
                                style={{ backgroundColor: layer.shapeFillColor }}
                              />
                            ) : effectiveImgSrc && layer.brushStrokes?.length ? (
                              <BrushableImageCanvas
                                src={effectiveImgSrc}
                                strokes={layer.brushStrokes}
                                width={layer.width}
                                height={layer.height}
                                tipTick={brushTipTick}
                              />
                            ) : effectiveImgSrc && imgFitted ? (
                              <img
                                src={effectiveImgSrc}
                                alt={layer.name}
                                draggable={false}
                                decoding="async"
                                data-pan-img={layer.id}
                                referrerPolicy="no-referrer"
                                className="pointer-events-none select-none max-w-none absolute"
                                style={{
                                  left: imgFitted.offsetX,
                                  top: imgFitted.offsetY,
                                  width: imgFitted.drawW,
                                  height: imgFitted.drawH,
                                }}
                              />
                            ) : effectiveImgSrc ? (
                              <img
                                src={effectiveImgSrc}
                                alt={layer.name}
                                draggable={false}
                                decoding="async"
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-fill pointer-events-none"
                              />
                            ) : layer.brushStrokes?.length ? (
                              <BrushLayerCanvas
                                strokes={layer.brushStrokes}
                                width={Math.max(2, Math.round(layer.width))}
                                height={Math.max(2, Math.round(layer.height))}
                                tipTick={brushTipTick}
                              />
                            ) : null}

                            {isCroppingThis && (
                              <div className="absolute inset-0 ring-4 ring-inset ring-sky-400 pointer-events-none" />
                            )}

                            {hasColorOverlay && co && (
                              <div
                                className="absolute inset-0 pointer-events-none"
                                style={{
                                  backgroundColor: co.color,
                                  opacity: co.opacity / 100,
                                  mixBlendMode: blendModeToCss(co.blendMode),
                                  ...(effectiveImgSrc
                                    ? {
                                        WebkitMaskImage: `url(${effectiveImgSrc})`,
                                        maskImage: `url(${effectiveImgSrc})`,
                                        WebkitMaskSize: 'contain',
                                        maskSize: 'contain',
                                        WebkitMaskPosition: 'center',
                                        maskPosition: 'center',
                                        WebkitMaskRepeat: 'no-repeat',
                                        maskRepeat: 'no-repeat',
                                      }
                                    : {}),
                                }}
                              />
                            )}
                          </div>

                          {renderZeroShiftStrokeOverlay(layer)}
                        </div>
                      )}
                    </MaskedLayerShell>
                  );
                })();

                if (prevLayer && prevLayer.type === 'brush') {
                  return (
                    <BrushSilhouetteClipWrapper
                      key={`clip-brush-${layer.id}`}
                      strokes={prevLayer.brushStrokes || []}
                      workWidth={workWidth}
                      workHeight={workHeight}
                      tipTick={brushTipTick}
                    >
                      {content}
                    </BrushSilhouetteClipWrapper>
                  );
                }

                if (prevLayer) {
                  const baseMaskStyle = maskCssStyle(
                    prevLayer.maskShape,
                    prevLayer.cornerRadius,
                    prevLayer.maskUrl ||
                      (prevLayer.originalShapeSrc && (!prevLayer.isShapeLayer || !prevLayer.shapeModified)
                        ? prevLayer.originalShapeSrc
                        : prevLayer.type === 'image' && prevLayer.imageSrc
                        ? prevLayer.pfixPreviewSrc || prevLayer.imageSrc
                        : undefined)
                  );
                  const clipRot = prevLayer.rotation || 0;
                  const clipSx = prevLayer.flipX ? -1 : 1;
                  const clipSy = prevLayer.flipY ? -1 : 1;
                  const hasClipTransform = clipRot !== 0 || clipSx !== 1 || clipSy !== 1;
                  return (
                    <div
                      key={`clip-${layer.id}`}
                      style={{
                        position: 'absolute',
                        left: prevLayer.x,
                        top: prevLayer.y,
                        width: prevLayer.width,
                        height: prevLayer.height,
                        overflow: 'hidden',
                        pointerEvents: 'none',
                        transformOrigin: 'center center',
                        ...(hasClipTransform
                          ? { transform: `rotate(${clipRot}deg) scale(${clipSx}, ${clipSy})` }
                          : {}),
                        ...baseMaskStyle,
                      }}
                    >
                      {content}
                    </div>
                  );
                }
                return content;
              })}

              {/* Imperative Zero-Lag Live Brush / Eraser Stroke Overlay Canvas */}
              <canvas
                ref={liveBrushCanvasRef}
                width={workWidth}
                height={workHeight}
                className="pointer-events-none absolute inset-0 w-full h-full z-20"
              />

              {/* Freehand Lasso / Patch Marching Ants Selection Overlay */}
              <svg
                viewBox={`0 0 ${workWidth} ${workHeight}`}
                className="pointer-events-none absolute inset-0 w-full h-full z-30 overflow-visible"
              >
                {selectionFeather > 0 && (
                  <defs>
                    <filter id="sel-feather-glow" x="-40%" y="-40%" width="180%" height="180%">
                      <feGaussianBlur stdDeviation={Math.max(1.5, selectionFeather * 0.55)} />
                    </filter>
                  </defs>
                )}
                {selectionSvgD && (
                  <>
                    {/* Soft visual feather preview halo when Feather > 0 */}
                    {selectionFeather > 0 && (
                      <>
                        <path
                          d={selectionSvgD}
                          fill="#38bdf8"
                          fillOpacity={0.14}
                          stroke="#38bdf8"
                          strokeWidth={Math.max(2, selectionFeather * 2)}
                          strokeOpacity={0.28}
                          strokeLinejoin="round"
                          filter="url(#sel-feather-glow)"
                        />
                        <path
                          d={selectionSvgD}
                          fill="none"
                          stroke="#38bdf8"
                          strokeWidth={1}
                          strokeOpacity={0.45}
                          strokeDasharray="3 4"
                          vectorEffect="non-scaling-stroke"
                        />
                      </>
                    )}
                    {/* Live Patch Tool source texture preview clipped INSIDE original selection boundary! */}
                    {patchPreview && (
                      <>
                        <defs>
                          <clipPath id="patch-live-clip">
                            <path d={selectionSvgD} />
                          </clipPath>
                        </defs>
                        <image
                          href={patchPreview.src}
                          x={patchPreview.x - patchPreview.dx}
                          y={patchPreview.y - patchPreview.dy}
                          width={patchPreview.w}
                          height={patchPreview.h}
                          preserveAspectRatio="none"
                          clipPath="url(#patch-live-clip)"
                          opacity={0.95}
                        />
                      </>
                    )}
                    {/* Subtle pulsing Photoshop-style highlight inside selected region */}
                    <path
                      d={selectionSvgD}
                      fill="#38bdf8"
                      stroke="none"
                      className="selection-highlight-fill"
                    />
                    {/* Crisp 1px screen-space dark under-stroke (authentic Photoshop marching ants) */}
                    <path
                      d={selectionSvgD}
                      fill="none"
                      stroke="#000000"
                      strokeWidth={1}
                      strokeLinejoin="miter"
                      vectorEffect="non-scaling-stroke"
                    />
                    {/* Animated 1px screen-space white marching ants */}
                    <path
                      d={selectionSvgD}
                      fill="none"
                      stroke="#ffffff"
                      strokeWidth={1}
                      vectorEffect="non-scaling-stroke"
                      className="marching-ants-path"
                    />
                  </>
                )}
                {/* Live freehand / marquee / poly drawing rope (razor-sharp 1px screen-space!) */}
                <path
                  ref={liveLassoUnderPathRef}
                  d=""
                  fill="none"
                  stroke="#000000"
                  strokeWidth={1}
                  strokeLinejoin="miter"
                  vectorEffect="non-scaling-stroke"
                />
                <path
                  ref={liveLassoPathRef}
                  d=""
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth={1}
                  vectorEffect="non-scaling-stroke"
                  className="marching-ants-path"
                />
                <path
                  ref={livePatchGhostRef}
                  d=""
                  fill="rgba(56,189,248,0.14)"
                  stroke="#00FFFF"
                  strokeWidth={1}
                  strokeDasharray="5 3"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>

              {/* Clean empty workspace — no center prompt box */}

              {/* Photoshop Guidelines */}
              {showGuides && (
                <>
                  <div className="pointer-events-none absolute top-0 bottom-0 left-1/2 -translate-x-1/2 bg-sky-400/75" style={{ width: 'calc(1.5px * var(--inv-scale, 1))' }} />
                  {sheet.guides.map((g) => (
                    <div
                      key={g.id}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        if (g.locked || guidesLocked) return;
                        setDraggingGuide({
                          id: g.id,
                          orientation: g.orientation,
                          position: g.position,
                        });
                      }}
                      title={
                        g.locked || guidesLocked
                          ? 'Guides Locked (Ctrl+Alt+; to unlock)'
                          : 'Drag to move guide (drag back onto ruler to delete)'
                      }
                      className={`absolute z-20 ${
                        g.locked || guidesLocked
                          ? 'pointer-events-none'
                          : g.orientation === 'v'
                          ? 'top-0 bottom-0 cursor-col-resize'
                          : 'left-0 right-0 cursor-row-resize'
                      }`}
                      style={
                        g.orientation === 'v'
                          ? { left: g.position, width: 'calc(8px * var(--inv-scale, 1))', marginLeft: 'calc(-4px * var(--inv-scale, 1))' }
                          : { top: g.position, height: 'calc(8px * var(--inv-scale, 1))', marginTop: 'calc(-4px * var(--inv-scale, 1))' }
                      }
                    >
                      <div
                        style={
                          g.orientation === 'v'
                            ? {
                                backgroundColor: '#00FFFF',
                                width: 'calc(1px * var(--inv-scale, 1))',
                                height: '100%',
                                margin: '0 auto',
                              }
                            : {
                                backgroundColor: '#00FFFF',
                                height: 'calc(1px * var(--inv-scale, 1))',
                                width: '100%',
                                margin: 'auto 0',
                              }
                        }
                      />
                    </div>
                  ))}
                  {/* Magenta Smart Guides while snapping */}
                  {snapGuides.v !== null && (
                    <div
                      className="pointer-events-none absolute top-0 bottom-0 z-30"
                      style={{
                        left: snapGuides.v,
                        width: 'calc(1px * var(--inv-scale, 1))',
                        backgroundColor: '#FF00FF',
                      }}
                    />
                  )}
                  {snapGuides.h !== null && (
                    <div
                      className="pointer-events-none absolute left-0 right-0 z-30"
                      style={{
                        top: snapGuides.h,
                        height: 'calc(1px * var(--inv-scale, 1))',
                        backgroundColor: '#FF00FF',
                      }}
                    />
                  )}
                </>
              )}

              {draggingGuide && draggingGuide.id === 'new' && (
                <div
                  className="pointer-events-none absolute z-30 bg-sky-400"
                  style={
                    draggingGuide.orientation === 'v'
                      ? { left: draggingGuide.position, top: 0, bottom: 0, width: 'calc(1.5px * var(--inv-scale, 1))' }
                      : { top: draggingGuide.position, left: 0, right: 0, height: 'calc(1.5px * var(--inv-scale, 1))' }
                  }
                />
              )}

              {snapGuides.v !== null && (
                <div
                  className="pointer-events-none absolute top-0 bottom-0 bg-[#E5A93C]"
                  style={{ left: snapGuides.v, width: 'calc(1.5px * var(--inv-scale, 1))' }}
                />
              )}
              {snapGuides.h !== null && (
                <div
                  className="pointer-events-none absolute left-0 right-0 bg-[#E5A93C]"
                  style={{ top: snapGuides.h, height: 'calc(1.5px * var(--inv-scale, 1))' }}
                />
              )}
            </div>

            {/* Group Selection Outline (move-only when NOT in Ctrl+T Free Transform) */}
            {groupBounds &&
              activeGroupIds.length > 0 &&
              !transformBoxUi &&
              !isPaintTool &&
              !isPFixBrush &&
              !isSelectionTool &&
              !cropEditLayerId &&
              !editingTextId && (
                <div
                  data-sel-group="1"
                  className="pointer-events-none absolute z-30"
                  style={{
                    left: groupBounds.x,
                    top: groupBounds.y,
                    width: groupBounds.width,
                    height: groupBounds.height,
                  }}
                >
                  <div
                    onPointerDown={beginGroupMove}
                    onContextMenu={(e) => handleContextMenu(e, groupMemberLayers[0]?.id)}
                    className="pointer-events-auto absolute inset-0 bg-[#E5A93C]/[0.03] cursor-move"
                    style={{
                      borderStyle: 'solid',
                      borderColor: '#E5A93C',
                      borderWidth: 'calc(1.5px * var(--inv-scale, 1))',
                    }}
                  />
                  <div
                    className="absolute left-0 origin-bottom-left px-1.5 py-0.5 bg-[#0D0D0F]/95 border border-[#E5A93C]/70 text-[10px] font-mono-tabular text-[#E5A93C] whitespace-nowrap rounded-[2px]"
                    style={{ top: 0, transform: 'translateY(-100%) scale(var(--inv-scale, 1))' }}
                  >
                    Group: {activeGroupKey || 'Selected'} ({groupMemberLayers.length} layers)
                  </div>
                </div>
              )}

            {/* Secondary Selected Layer Outlines (NO handles on single click!) */}
            {!transformBoxUi &&
              !isPaintTool &&
              !isPFixBrush &&
              !isSelectionTool &&
              activeGroupIds.length === 0 &&
              sheet.layers
                .filter(
                  (l) =>
                    selectedSet.has(l.id) &&
                    l.id !== primarySelectedId &&
                    l.visible &&
                    l.type !== 'background' &&
                    l.type !== 'brush'
                )
                .map((l) => (
                  <div
                    key={`sel-${l.id}`}
                    data-sel-id={l.id}
                    className="pointer-events-none absolute border-dashed"
                    style={{
                      left: l.x,
                      top: l.y,
                      width: l.width,
                      height: l.height,
                      borderColor: 'rgba(229,169,60,0.85)',
                      borderWidth: 'calc(1.5px * var(--inv-scale, 1))',
                      transform: `rotate(${l.rotation}deg)`,
                      transformOrigin: 'center center',
                    }}
                  />
                ))}

            {/* Primary Selected Layer Selection Outline (NO resize handles unless Ctrl+T is pressed!) */}
            {!transformBoxUi &&
              selectedLayer &&
              activeGroupIds.length === 0 &&
              selectedLayer.visible &&
              selectedLayer.type !== 'background' &&
              selectedLayer.type !== 'brush' &&
              !isPaintTool &&
              !isPFixBrush &&
              !isSelectionTool &&
              cropEditLayerId !== selectedLayer.id &&
              editingTextId !== selectedLayer.id && (() => {
                const isPhotoTarget =
                  selectedClipTarget === 'photo' &&
                  selectedLayer.type === 'clip_box' &&
                  Boolean(selectedLayer.clippedPhoto);
                const photoRect = isPhotoTarget ? getClippedPhotoSheetRect(selectedLayer) : null;
                if (isPhotoTarget && photoRect) {
                  return (
                    <div
                      data-sel-photo={selectedLayer.id}
                      className="pointer-events-none absolute z-30"
                      style={{
                        left: photoRect.x,
                        top: photoRect.y,
                        width: photoRect.width,
                        height: photoRect.height,
                      }}
                    >
                      <div
                        onPointerDown={(e) => beginPhotoMove(e, selectedLayer)}
                        className="pointer-events-auto absolute inset-0 border-dashed cursor-move"
                        style={{
                          borderColor: '#38bdf8',
                          borderWidth: 'calc(1.5px * var(--inv-scale, 1))',
                        }}
                      />
                      <div
                        className="absolute left-0 origin-top-left px-1.5 py-0.5 bg-[#0D0D0F]/95 border border-sky-400/70 text-[9px] font-mono-tabular text-sky-300 whitespace-nowrap rounded-[2px]"
                        style={{ top: '100%', transform: 'scale(var(--inv-scale, 1))' }}
                      >
                        Photo: {selectedLayer.clippedPhoto!.photoName} (Ctrl+T to transform)
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    data-sel-id={selectedLayer.id}
                    className="pointer-events-none absolute z-30"
                    style={{
                      left: selectedLayer.x,
                      top: selectedLayer.y,
                      width: selectedLayer.width,
                      height: selectedLayer.height,
                      transform: `rotate(${selectedLayer.rotation}deg)`,
                      transformOrigin: 'center center',
                    }}
                  >
                    <div
                      className="absolute inset-0"
                      style={{
                        borderStyle: 'solid',
                        borderColor: '#E5A93C',
                        borderWidth: 'calc(1.5px * var(--inv-scale, 1))',
                      }}
                    />
                    <div
                      className="absolute left-0 origin-top-left px-1.5 py-0.5 bg-[#0D0D0F]/90 border border-[#E5A93C]/50 text-[9px] font-mono-tabular text-[#E5A93C] whitespace-nowrap rounded-[2px]"
                      style={{ top: '100%', transform: 'scale(var(--inv-scale, 1))' }}
                    >
                      {selectedLayerIds.length > 1
                        ? `${selectedLayerIds.length} layers selected`
                        : selectedLayer.type === 'clip_box' && selectedLayer.clippedPhoto
                        ? `Box: ${selectedLayer.name} (photo locked)`
                        : selectedLayer.name}
                    </div>
                  </div>
                );
              })()}

            {/* SINGLE AUTHORITATIVE FreeTransformEngine GIZMO — SHOWN ONLY ON Ctrl+T! */}
            {tool === 'transform' &&
              transformBoxUi &&
              (() => {
                const tb = transformBoxUi;
                const q = tb.corners ?? defaultQuadCorners(tb.w, tb.h);
                const isWarped = !isPerspectiveIdentity(tb.w, tb.h, q);
                const handlePts = getTransformHandlePoints(tb);
                const nPt = handlePts[1];
                const cornerPts: Array<[string, number, number, string, string]> = [
                  ['ft-rot-nw', q.nw.x, q.nw.y, '-140%', '-140%'],
                  ['ft-rot-ne', q.ne.x, q.ne.y, '40%', '-140%'],
                  ['ft-rot-se', q.se.x, q.se.y, '40%', '40%'],
                  ['ft-rot-sw', q.sw.x, q.sw.y, '-140%', '40%'],
                ];
                return (
                  <div
                    className="pointer-events-none absolute z-40"
                    style={{
                      left: tb.x,
                      top: tb.y,
                      width: tb.w,
                      height: tb.h,
                      transform: `rotate(${tb.rotation}deg)`,
                      transformOrigin: 'center center',
                    }}
                  >
                    {/* Inside move hit zone (standard rect or warped bounding hull) */}
                    <div
                      onPointerDown={(e) => {
                        if (!transformSessionRef.current || e.button !== 0) return;
                        e.preventDefault();
                        e.stopPropagation();
                        const pt = toLogical(e.clientX, e.clientY);
                        startTransformDrag(
                          transformSessionRef.current,
                          { mode: 'move' },
                          pt.x,
                          pt.y,
                          sheet.layers
                        );
                      }}
                      onContextMenu={(e) =>
                        handleContextMenu(e, activeGroupIds[0] || selectedLayerIds[0])
                      }
                      className="pointer-events-auto absolute inset-0 cursor-move"
                      style={
                        isWarped
                          ? undefined
                          : {
                              backgroundColor: 'rgba(56, 189, 248, 0.04)',
                              borderStyle: 'solid',
                              borderColor: '#38bdf8',
                              borderWidth: 'calc(1.5px * var(--inv-scale, 1))',
                            }
                      }
                    />

                    {/* Live SVG wireframe for Distort / Skew / 3D Perspective Taper */}
                    {isWarped && (
                      <svg
                        className="pointer-events-none absolute inset-0 overflow-visible"
                        width={tb.w}
                        height={tb.h}
                        viewBox={`0 0 ${Math.max(1, tb.w)} ${Math.max(1, tb.h)}`}
                      >
                        <polygon
                          points={`${q.nw.x},${q.nw.y} ${q.ne.x},${q.ne.y} ${q.se.x},${q.se.y} ${q.sw.x},${q.sw.y}`}
                          fill="rgba(56, 189, 248, 0.06)"
                          stroke="#38bdf8"
                          strokeWidth="1.5"
                          vectorEffect="non-scaling-stroke"
                        />
                        {/* Diagonal perspective guides */}
                        <line
                          x1={q.nw.x}
                          y1={q.nw.y}
                          x2={q.se.x}
                          y2={q.se.y}
                          stroke="rgba(56, 189, 248, 0.25)"
                          strokeWidth="1"
                          strokeDasharray="4 4"
                          vectorEffect="non-scaling-stroke"
                        />
                        <line
                          x1={q.ne.x}
                          y1={q.ne.y}
                          x2={q.sw.x}
                          y2={q.sw.y}
                          stroke="rgba(56, 189, 248, 0.25)"
                          strokeWidth="1"
                          strokeDasharray="4 4"
                          vectorEffect="non-scaling-stroke"
                        />
                      </svg>
                    )}

                    {/* Top rotation knob tracking N edge midpoint */}
                    <div
                      className="absolute origin-bottom flex flex-col items-center"
                      style={{
                        left: nPt[1],
                        top: nPt[2],
                        transform: 'translate(-50%, -100%) scale(var(--inv-scale, 1))',
                      }}
                    >
                      <div
                        onPointerDown={(e) => {
                          if (!transformSessionRef.current || e.button !== 0) return;
                          e.preventDefault();
                          e.stopPropagation();
                          const pt = toLogical(e.clientX, e.clientY);
                          startTransformDrag(
                            transformSessionRef.current,
                            { mode: 'rotate' },
                            pt.x,
                            pt.y,
                            sheet.layers
                          );
                        }}
                        onContextMenu={(e) =>
                          handleContextMenu(e, activeGroupIds[0] || selectedLayerIds[0])
                        }
                        title="Drag to rotate (Shift = 15° snap)"
                        className="pointer-events-auto w-3 h-3 rounded-full bg-[#38bdf8] border border-[#0D0D0F] cursor-grab active:cursor-grabbing shadow"
                      />
                      <div className="w-px h-3 bg-[#38bdf8]" />
                    </div>

                    {/* Outside-corner rotation hit zones */}
                    {cornerPts.map(([key, kx, ky, tx, ty]) => (
                      <div
                        key={key}
                        onPointerDown={(e) => {
                          if (!transformSessionRef.current || e.button !== 0) return;
                          e.preventDefault();
                          e.stopPropagation();
                          const pt = toLogical(e.clientX, e.clientY);
                          startTransformDrag(
                            transformSessionRef.current,
                            { mode: 'rotate' },
                            pt.x,
                            pt.y,
                            sheet.layers
                          );
                        }}
                        onContextMenu={(e) =>
                          handleContextMenu(e, activeGroupIds[0] || selectedLayerIds[0])
                        }
                        title="Drag to rotate (Shift = 15° snap)"
                        className="pointer-events-auto absolute w-6 h-6 cursor-grab active:cursor-grabbing"
                        style={{
                          left: kx,
                          top: ky,
                          transform: `translate(${tx}, ${ty}) scale(var(--inv-scale, 1))`,
                        }}
                      />
                    ))}

                    {/* 8 Free Transform Handles (NW, N, NE, E, SE, S, SW, W) */}
                    {handlePts.map(([dir, hx, hy]) => (
                      <div
                        key={`ft-${dir}`}
                        onPointerDown={(e) => {
                          if (!transformSessionRef.current || e.button !== 0) return;
                          e.preventDefault();
                          e.stopPropagation();
                          const pt = toLogical(e.clientX, e.clientY);
                          startTransformDrag(
                            transformSessionRef.current,
                            { mode: 'resize', handle: dir },
                            pt.x,
                            pt.y,
                            sheet.layers
                          );
                        }}
                        onContextMenu={(e) =>
                          handleContextMenu(e, activeGroupIds[0] || selectedLayerIds[0])
                        }
                        title="Drag: Lock · Alt: Center · Shift: Free · Ctrl: Distort/Skew · Ctrl+Shift+Alt: Perspective"
                        className="pointer-events-auto absolute border border-[#0D0D0F] rounded-[1px]"
                        style={{
                          left: hx,
                          top: hy,
                          width: 10,
                          height: 10,
                          backgroundColor: isWarped ? '#38bdf8' : '#ffffff',
                          cursor: getHandleCursorForDir(dir, tb.rotation),
                          transform: 'translate(-50%, -50%) scale(var(--inv-scale, 1))',
                        }}
                      />
                    ))}

                    {/* Center Pivot Dot */}
                    <div
                      className="pointer-events-none absolute left-1/2 top-1/2 w-2 h-2 rounded-full border border-sky-400 bg-[#0D0D0F]"
                      style={{ transform: 'translate(-50%, -50%) scale(var(--inv-scale, 1))' }}
                    />
                  </div>
                );
              })()}
          </div>

          {/* Static Viewport Status Readout (exact Photoshop physical + pixel dimensions!) */}
          <div className="pointer-events-none absolute bottom-1.5 left-2.5 flex items-center gap-2 text-[10px] font-mono-tabular text-zinc-300 bg-[#0d0d0f]/80 px-2.5 py-0.5 rounded border border-white/10">
            <span>
              {widthInches} × {heightInches} in ({Math.round(widthInches * sheet.spec.dpi)} ×{' '}
              {Math.round(heightInches * sheet.spec.dpi)} px) • {sheet.spec.dpi} DPI
            </span>
            <span className="text-zinc-600">|</span>
            <span ref={zoomBadgeRef} className="text-zinc-100 font-semibold">
              {initialPct}
            </span>
            <span className="text-zinc-600 hidden md:inline">|</span>
            <span ref={cursorReadoutRef} className="hidden md:inline text-zinc-400" />
          </div>

          {/* Compact Top-Right Canvas Refresh Button (clears stale bitmap/layer caches & re-renders) */}
          {onRefreshCanvas && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onRefreshCanvas();
              }}
              title="Refresh canvas (clear cached bitmaps & force re-render)"
              className="absolute top-2.5 right-2.5 z-30 h-7 w-7 flex items-center justify-center rounded-md bg-[#121215]/85 hover:bg-[#E5A93C] text-zinc-300 hover:text-[#0D0D0F] border border-white/15 hover:border-[#E5A93C] shadow-lg transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          )}

          {/* Rubylith (\) 50% Red Mask Overlay indicator */}
          {rubylithVisible && (
            <div className="pointer-events-none absolute inset-0 z-20 bg-rose-500/20 border-2 border-rose-500/40" />
          )}

          {/* Solo Mask View (Alt+Click Mask Thumbnail) indicator */}
          {soloMaskLayerId && (() => {
            const soloLayer = sheet.layers.find((l) => l.id === soloMaskLayerId);
            if (!soloLayer?.hasLayerMask) return null;
            return (
              <div className="pointer-events-none absolute top-2.5 right-2.5 z-30 px-2 py-0.5 rounded bg-black/85 border border-white/30 text-[10px] font-mono-tabular text-white">
                Solo Mask: {soloLayer.name} (Alt+Click thumb to exit)
              </div>
            );
          })()}

          {/* Zero-render Transform / Marquee / Brush Size HUD Tooltips (updated strictly via DOM refs!) */}
          {createPortal(
            <div
              ref={transformHudElRef}
              className="pointer-events-none fixed left-0 top-0 z-[99992] px-2 py-0.5 rounded bg-[#0d0d0f]/92 border border-white/20 text-[10px] font-mono-tabular text-white shadow-lg"
              style={{ display: 'none' }}
            />,
            document.body
          )}
          {createPortal(
            <div
              ref={brushHudElRef}
              className="pointer-events-none fixed z-[99992] -translate-x-1/2 -translate-y-1/2 rounded-full border border-rose-500 bg-rose-500/30 items-center justify-center"
              style={{ display: 'none' }}
            >
              <span
                ref={brushHudLabelRef}
                className="px-1.5 py-0.5 rounded bg-black/80 text-[9px] font-mono-tabular text-white whitespace-nowrap"
              />
            </div>,
            document.body
          )}

          {/* Active Lasso / Patch hint badge */}
          {isSelectionTool && (
            <div className="pointer-events-none absolute top-2.5 left-1/2 -translate-x-1/2 px-3 py-1 bg-[#0D0D0F]/90 border border-sky-400/40 rounded text-[11px] text-sky-200 shadow-lg z-30 flex items-center gap-2 whitespace-nowrap">
              <span>
                {tool === 'lasso'
                  ? selectionPath && selectionPath.length >= 3
                    ? 'Lasso: Right-click for Feather · Alt+Backspace fill · Ctrl+D deselect'
                    : 'Lasso Tool: Drag freehand selection · Right-click for Feather · Alt+Backspace fill'
                  : selectionPath && selectionPath.length >= 3
                  ? 'Patch Tool: Drag inside selection to clean source · Right-click for Feather · Ctrl+D deselect'
                  : 'Patch Tool: Draw loop around blemish/area to heal'}
              </span>
              {selectionFeather > 0 && selectionPath && selectionPath.length >= 3 && (
                <span className="px-1.5 py-0 rounded bg-sky-500/20 border border-sky-400/40 text-[10px] font-mono-tabular text-sky-200 font-semibold">
                  Feather: {selectionFeather}px
                </span>
              )}
            </div>
          )}

          {/* Alt Eyedropper live color swatch feedback (portaled to body for exact cursor alignment) */}
          {pickedSwatch &&
            createPortal(
              <div
                className="pointer-events-none fixed z-[99992] flex items-center gap-1.5 px-2 py-1 rounded bg-[#0D0D0F]/95 border border-white/20 shadow-xl"
                style={{ left: pickedSwatch.x + 14, top: pickedSwatch.y - 28 }}
              >
                <span
                  className="w-3.5 h-3.5 rounded-sm border border-white/30"
                  style={{ backgroundColor: pickedSwatch.hex }}
                />
                <span className="text-[10px] font-mono-tabular text-zinc-100 uppercase">
                  {pickedSwatch.hex}
                </span>
              </div>,
              document.body
            )}

          {/* Inner Photo Pan/Zoom Floating HUD */}
          {cropLayer && (cropLayer.clippedPhoto || (cropLayer.type === 'image' && cropLayer.imageSrc)) && (() => {
            const isClipBoxCrop = Boolean(cropLayer.clippedPhoto);
            const activeCrop = isClipBoxCrop
              ? {
                  name: cropLayer.clippedPhoto!.photoName,
                  scale: cropLayer.clippedPhoto!.scale,
                  fitMode: cropLayer.clippedPhoto!.fitMode,
                  flipX: cropLayer.clippedPhoto!.flipX,
                }
              : {
                  name: cropLayer.name,
                  scale: cropLayer.imageCrop?.scale ?? 1,
                  fitMode: cropLayer.imageCrop?.fitMode || 'cover',
                  flipX: cropLayer.flipX,
                };
            const updateCropPatch = (
              patch: Partial<{ scale: number; panX: number; panY: number; fitMode: 'cover' | 'contain'; flipX: boolean }>,
              commit: boolean
            ) => {
              if (isClipBoxCrop) {
                const shouldUnlock =
                  patch.fitMode !== undefined ||
                  patch.scale !== undefined ||
                  patch.panX === 0 ||
                  patch.panY === 0;
                onUpdateLayer(
                  cropLayer.id,
                  {
                    clippedPhoto: {
                      ...cropLayer.clippedPhoto!,
                      ...patch,
                      ...(shouldUnlock ? { lockedRect: undefined } : {}),
                    },
                  },
                  commit
                );
              } else {
                const { flipX, ...rest } = patch;
                const cur = cropLayer.imageCrop || {
                  scale: 1,
                  panX: 0,
                  panY: 0,
                  fitMode: 'cover' as const,
                };
                onUpdateLayer(
                  cropLayer.id,
                  {
                    ...(flipX !== undefined ? { flipX } : {}),
                    imageCrop: { ...cur, ...rest },
                  },
                  commit
                );
              }
            };
            return (
              <div
                onPointerDown={(e) => e.stopPropagation()}
                className="absolute bottom-8 left-1/2 -translate-x-1/2 flex items-center gap-3 px-4 py-2 bg-[#1B1B1E]/95 border border-sky-400/50 rounded-md shadow-2xl backdrop-blur-sm z-30"
              >
                <div className="flex items-center gap-1.5 text-xs text-sky-300 font-medium whitespace-nowrap">
                  <Move className="w-3.5 h-3.5" />
                  <span className="max-w-[160px] truncate">{activeCrop.name}</span>
                </div>
                <div className="h-4 w-px bg-white/10" />
                <div className="flex items-center gap-2">
                  <ZoomIn className="w-3.5 h-3.5 text-zinc-400" />
                  <input
                    type="range"
                    min={0.5}
                    max={3.5}
                    step={0.02}
                    value={activeCrop.scale}
                    onChange={(e) => updateCropPatch({ scale: parseFloat(e.target.value) }, false)}
                    onMouseUp={onCommitHistory}
                    className="studio-slider w-24"
                  />
                  <span className="text-[11px] font-mono-tabular text-zinc-200 w-10 text-right">
                    {Math.round(activeCrop.scale * 100)}%
                  </span>
                </div>
                <button
                  onClick={() =>
                    updateCropPatch(
                      {
                        fitMode: activeCrop.fitMode === 'cover' ? 'contain' : 'cover',
                        scale: 1,
                        panX: 0,
                        panY: 0,
                      },
                      true
                    )
                  }
                  className="flex items-center gap-1 px-2 py-1 text-[11px] text-zinc-200 bg-white/8 hover:bg-white/14 rounded whitespace-nowrap"
                >
                  <Maximize2 className="w-3 h-3" />
                  {activeCrop.fitMode === 'cover' ? 'Fill Cover' : 'Fit Inside Box'}
                </button>
                <button
                  onClick={() => updateCropPatch({ flipX: !activeCrop.flipX }, true)}
                  className="p-1.5 rounded text-zinc-300 hover:text-white hover:bg-white/10"
                  title="Flip Photo Horizontal"
                >
                  <FlipHorizontal className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => updateCropPatch({ scale: 1, panX: 0, panY: 0 }, true)}
                  className="flex items-center gap-1 px-2 py-1 text-xs text-zinc-300 hover:text-white hover:bg-white/10 rounded whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset
                </button>
                <button
                  onClick={() => onEnterCropEdit(null)}
                  className="flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-sky-500 text-zinc-950 rounded hover:bg-sky-400 whitespace-nowrap"
                >
                  <Check className="w-3 h-3" />
                  Done
                </button>
              </div>
            );
          })()}

          {/* Live Circular Brush / Eraser Cursor (portaled to body so contain:strict NEVER shifts cursor!) */}
          {isPaintTool &&
            !isSpaceHeld &&
            !isAltHeld &&
            createPortal(
              <div
                ref={brushCursorRef}
                className="pointer-events-none fixed left-0 top-0 z-[99990] rounded-full flex items-center justify-center"
                style={{
                  width: Math.max(8, brushSettings.size * viewRef.current.scale),
                  height: Math.max(8, brushSettings.size * viewRef.current.scale),
                  backgroundColor:
                    tool === 'spot_heal' ? 'rgba(255,255,255,0.12)' : 'transparent',
                  border:
                    tool === 'eraser'
                      ? '1.5px dashed rgba(255,255,255,0.95)'
                      : '1px solid rgba(255,255,255,0.95)',
                  mixBlendMode: tool === 'spot_heal' ? 'difference' : 'normal',
                  boxShadow:
                    tool === 'spot_heal'
                      ? '0 0 0 1px rgba(0,0,0,0.45)'
                      : '0 0 0 1px rgba(0,0,0,0.85), inset 0 0 0 1px rgba(0,0,0,0.4)',
                  opacity: 0,
                  willChange: 'transform',
                }}
              >
                {(brushSettings.hardness < 96 || brushSettings.feather > 5) && (
                  <div
                    className="rounded-full border border-dashed border-white/55"
                    style={{
                      width: `${Math.max(
                        10,
                        Math.round((brushSettings.hardness / 100) * (1 - brushSettings.feather / 135) * 100)
                      )}%`,
                      height: `${Math.max(
                        10,
                        Math.round((brushSettings.hardness / 100) * (1 - brushSettings.feather / 135) * 100)
                      )}%`,
                    }}
                  />
                )}
              </div>,
              document.body
            )}

          {/* P-Fix Interactive Heal / Patch / BG Brush Cursor (portaled to body for exact 1:1 cursor tracking) */}
          {isPFixBrush &&
            !isSpaceHeld &&
            !isAltHeld &&
            createPortal(
              <div
                ref={pfixCursorRef}
                className="pointer-events-none fixed left-0 top-0 z-[99990] rounded-full flex items-center justify-center"
                style={{
                  width: Math.max(10, pfixBrushSize * viewRef.current.scale),
                  height: Math.max(10, pfixBrushSize * viewRef.current.scale),
                  border:
                    pfixInteractiveTool === 'bg_erase'
                      ? '1.5px solid rgba(244,63,94,0.95)'
                      : pfixInteractiveTool === 'bg_restore'
                      ? '1.5px solid rgba(16,185,129,0.95)'
                      : '1.5px solid rgba(229,169,60,0.95)',
                  boxShadow: '0 0 0 1px rgba(0,0,0,0.85)',
                  opacity: 0,
                  willChange: 'transform',
                }}
              >
                <div
                  className="rounded-full border border-dashed border-white/60"
                  style={{
                    width: `${Math.max(15, 100 - Math.round(pfixBrushFeather * 0.7))}%`,
                    height: `${Math.max(15, 100 - Math.round(pfixBrushFeather * 0.7))}%`,
                  }}
                />
              </div>,
              document.body
            )}
          {/* Complete 8-Item Photoshop Right-Click Selection Context Menu (portaled to body for exact cursor spawn!) */}
          {selectionMenu &&
            selectionPath &&
            selectionPath.length >= 3 &&
            createPortal(
              <div
                onPointerDown={(e) => e.stopPropagation()}
                onContextMenu={(e) => e.preventDefault()}
                className="fixed z-[99995] min-w-[224px] py-1 rounded-md bg-[#18181c]/98 border border-white/15 shadow-[0_14px_38px_rgba(0,0,0,0.75)] backdrop-blur-md text-[11px] text-zinc-100 select-none"
                style={{
                  position: 'fixed',
                  left: Math.max(8, Math.min(selectionMenu.x, window.innerWidth - 236)),
                  top: Math.max(8, Math.min(selectionMenu.y, window.innerHeight - 280)),
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setSelectionMenu(null);
                    onChangeSelectionFeather?.(0);
                    onChangeSelectionPath?.(null);
                  }}
                  className="w-full px-3 py-1.5 flex items-center justify-between gap-4 hover:bg-[#E5A93C] hover:text-[#0D0D0F] text-left"
                >
                  <span>Deselect</span>
                  <span className="text-[9.5px] font-mono-tabular opacity-70">Ctrl+D</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectionMenu(null);
                    onInvertSelection?.();
                  }}
                  className="w-full px-3 py-1.5 flex items-center justify-between gap-4 hover:bg-[#E5A93C] hover:text-[#0D0D0F] text-left"
                >
                  <span>Select Inverse</span>
                  <span className="text-[9.5px] font-mono-tabular opacity-70">Ctrl+Shift+I</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectionMenu(null);
                    setFeatherModal({
                      open: true,
                      value: String(selectionFeather > 0 ? selectionFeather : 15),
                    });
                  }}
                  className="w-full px-3 py-1.5 flex items-center justify-between gap-4 hover:bg-[#E5A93C] hover:text-[#0D0D0F] text-left"
                >
                  <span>Feather…</span>
                  <span className="text-[9.5px] font-mono-tabular opacity-70">Shift+F6</span>
                </button>
                <div className="my-1 border-t border-white/10" />
                <button
                  type="button"
                  onClick={() => {
                    setSelectionMenu(null);
                    onLayerViaCopy?.();
                  }}
                  className="w-full px-3 py-1.5 flex items-center justify-between gap-4 hover:bg-[#E5A93C] hover:text-[#0D0D0F] text-left"
                >
                  <span>Layer via Copy</span>
                  <span className="text-[9.5px] font-mono-tabular opacity-70">Ctrl+J</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectionMenu(null);
                    onLayerViaCut?.();
                  }}
                  className="w-full px-3 py-1.5 flex items-center justify-between gap-4 hover:bg-[#E5A93C] hover:text-[#0D0D0F] text-left"
                >
                  <span>Layer via Cut</span>
                  <span className="text-[9.5px] font-mono-tabular opacity-70">Ctrl+Shift+J</span>
                </button>
                <div className="my-1 border-t border-white/10" />
                <button
                  type="button"
                  onClick={() => {
                    setSelectionMenu(null);
                    if (onOpenFillDialog) onOpenFillDialog();
                    else onFillSelection?.();
                  }}
                  className="w-full px-3 py-1.5 flex items-center justify-between gap-4 hover:bg-[#E5A93C] hover:text-[#0D0D0F] text-left"
                >
                  <span>Fill…</span>
                  <span className="text-[9.5px] font-mono-tabular opacity-70">Shift+F5</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectionMenu(null);
                    onOpenStrokeDialog?.();
                  }}
                  className="w-full px-3 py-1.5 flex items-center justify-between gap-4 hover:bg-[#E5A93C] hover:text-[#0D0D0F] text-left"
                >
                  <span>Stroke…</span>
                  <span className="text-[9.5px] font-mono-tabular opacity-70"></span>
                </button>
                <div className="my-1 border-t border-white/10" />
                <button
                  type="button"
                  onClick={() => {
                    setSelectionMenu(null);
                    onEnterFreeTransform?.();
                  }}
                  className="w-full px-3 py-1.5 flex items-center justify-between gap-4 hover:bg-[#E5A93C] hover:text-[#0D0D0F] text-left"
                >
                  <span>Free Transform</span>
                  <span className="text-[9.5px] font-mono-tabular opacity-70">Ctrl+T</span>
                </button>
              </div>,
              document.body
            )}

          {/* Photoshop-style Feather Selection Dialog (portaled to body) */}
          {featherModal.open &&
            createPortal(
              <div
                onPointerDown={(e) => {
                  if (e.target === e.currentTarget) {
                    setFeatherModal((m) => ({ ...m, open: false }));
                  }
                }}
                className="fixed inset-0 z-[99996] bg-black/50 flex items-center justify-center p-4"
              >
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const parsed = Number(featherModal.value);
                    const clamped = Number.isFinite(parsed)
                      ? Math.max(0, Math.min(250, Math.round(parsed)))
                      : 0;
                    onChangeSelectionFeather?.(clamped);
                    setFeatherModal((m) => ({ ...m, open: false }));
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.stopPropagation();
                      setFeatherModal((m) => ({ ...m, open: false }));
                    }
                  }}
                  className="w-[290px] rounded-lg bg-[#1a1a1f] border border-white/15 shadow-[0_20px_50px_rgba(0,0,0,0.85)] overflow-hidden text-zinc-100"
                >
                  <div className="px-3.5 py-2.5 border-b border-white/10 flex items-center justify-between">
                    <span className="text-xs font-semibold tracking-wide">Feather Selection</span>
                    <button
                      type="button"
                      onClick={() => setFeatherModal((m) => ({ ...m, open: false }))}
                      className="text-zinc-400 hover:text-white text-sm leading-none px-1"
                      aria-label="Close feather dialog"
                    >
                      ×
                    </button>
                  </div>
                  <div className="px-3.5 py-3.5 flex flex-col gap-3">
                    <label className="flex items-center justify-between gap-3 text-[11px] text-zinc-300">
                      <span>Feather Radius:</span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={0}
                          max={250}
                          step={1}
                          autoFocus
                          onFocus={(e) => e.currentTarget.select()}
                          value={featherModal.value}
                          onChange={(e) =>
                            setFeatherModal((m) => ({ ...m, value: e.target.value }))
                          }
                          className="w-[74px] px-2 py-1 rounded bg-[#0e0e12] border border-white/15 text-right font-mono-tabular text-xs text-white focus:outline-none focus:border-sky-400"
                        />
                        <span className="text-[10.5px] text-zinc-400">pixels</span>
                      </div>
                    </label>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={Math.max(0, Math.min(100, Number(featherModal.value) || 0))}
                      onChange={(e) =>
                        setFeatherModal((m) => ({ ...m, value: e.target.value }))
                      }
                      className="w-full accent-sky-400 cursor-pointer"
                    />
                    <p className="text-[10px] text-zinc-400 leading-snug">
                      Softens the selection edge for foreground fill (Alt+Backspace) and Patch heal transfers. Set to 0 for a sharp edge.
                    </p>
                  </div>
                  <div className="px-3.5 py-2.5 border-t border-white/10 bg-[#141418] flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setFeatherModal((m) => ({ ...m, open: false }))}
                      className="px-3 py-1 rounded text-[11px] font-medium bg-white/5 hover:bg-white/10 text-zinc-200 border border-white/10 transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-3.5 py-1 rounded text-[11px] font-semibold bg-sky-500 hover:bg-sky-400 text-[#09090b] transition-colors"
                    >
                      OK
                    </button>
                  </div>
                </form>
              </div>,
              document.body
            )}
          {createPortal(
            <div
              ref={rubberBandElRef}
              className="fixed pointer-events-none z-[9990]"
              style={{
                display: 'none',
                backgroundColor: 'rgba(0, 140, 255, 0.12)',
                border: '1px solid #3897F0',
              }}
            />,
            document.body
          )}
          {smartObjectGuardLayerId &&
            createPortal(
              <div
                className="fixed inset-0 z-[99999] bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4"
                onPointerDown={(e) => {
                  if (e.target === e.currentTarget) setSmartObjectGuardLayerId(null);
                }}
              >
                <div className="w-[340px] rounded-md bg-[#1e1e22] border border-white/15 shadow-2xl overflow-hidden text-zinc-100">
                  <div className="px-3.5 py-2.5 border-b border-white/10 bg-[#141418] flex items-center justify-between">
                    <span className="flex items-center gap-2 text-[12px] font-semibold">
                      <Box className="w-3.5 h-3.5 text-sky-400" />
                      Smart Object Protected
                    </span>
                    <button
                      type="button"
                      onClick={() => setSmartObjectGuardLayerId(null)}
                      className="text-zinc-400 hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="px-3.5 py-3 text-[11.5px] text-zinc-300 leading-relaxed">
                    This Smart Object cannot be painted or healed directly without losing non-destructive fidelity. Edit its contents inside a <span className="text-sky-300 font-medium">.psb</span> tab or rasterize it to a normal layer.
                  </div>
                  <div className="px-3.5 py-2.5 border-t border-white/10 bg-[#141418] flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setSmartObjectGuardLayerId(null)}
                      className="px-2.5 py-1 rounded text-[11px] bg-white/5 hover:bg-white/10 text-zinc-300 border border-white/10"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const targetId = smartObjectGuardLayerId;
                        setSmartObjectGuardLayerId(null);
                        onRasterizeSmartObject?.(targetId);
                      }}
                      className="px-2.5 py-1 rounded text-[11px] bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-400/40"
                    >
                      Rasterize Layer
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const targetId = smartObjectGuardLayerId;
                        setSmartObjectGuardLayerId(null);
                        onEditSmartObjectContents?.(targetId);
                      }}
                      className="px-3 py-1 rounded text-[11px] font-semibold bg-sky-500 hover:bg-sky-400 text-[#09090b]"
                    >
                      Edit Contents (.psb)
                    </button>
                  </div>
                </div>
              </div>,
              document.body
            )}
        </div>
      </div>
    </div>
  );
});
