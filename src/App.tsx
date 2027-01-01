/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActiveSelectionMask,
  AdjustmentType,
  AlbumLayer,
  AlbumSheet,
  AssetCategory,
  BlendMode,
  BrushSettings,
  BrushStrokePath,
  ContextMenuState,
  CopiedLayerStyle,
  CustomBrushTip,
  HueSaturationAdjustment,
  LayerColorOverlay,
  LayerLabelColor,
  LayoutPlacement,
  PhotoItem,
  PsdTemplateItem,
  SelectionCombineOp,
  SelectionPoint,
  ShapeKind,
  ShapeToolOptions,
  SheetSpec,
  StudioAsset,
  StudioDefaultPaths,
  StudioSettings,
  ToastNotice,
  ToolMode,
} from './types/album';
import {
  BUILTIN_ASSETS,
  createBaseBackgroundLayer,
  createTextLayer,
  DEFAULT_LAYER_STYLE,
  SHEET_SPECS,
} from './data/demoLibrary';
import {
  DEFAULT_VOICE_SETTINGS,
  matchVoiceCommand,
} from './data/defaultVoiceCommands';
import { normalizeControllerStudioLayout } from './data/defaultControllerStudio';
import {
  apiMoveFiles,
  apiPickFolder,
  apiSavePsdDialog,
  apiScanImages,
  apiScanPsds,
  apiWritePsdFile,
  generateFastThumbnail,
  moveFilesToSubfolder,
  normalizeMaskImageToAlpha,
  readDimensionsFastFromFile,
  readPhotosFromDirectory,
  readPhotosFromFileList,
} from './utils/fileSystem';
import {
  assignPhotosToLayers,
  buildSheetJpgBytes,
  buildSheetPsdBuffer,
  clearImageDecodeCache,
  computeFittedImageRect,
  exportSheetToJpg,
  getCachedTemplateThumbnail,
  indexLocalPsdFile,
  loadLayoutPsdAsLayers,
  loadPsdTemplateToLayers,
  renderBrushStrokesToContext,
  renderSheetToDataUrl,
  upgradeTemplateThumbnail,
} from './utils/psdEngine';
import { Check, Loader2 } from 'lucide-react';
import {
  classifyAutoPhoto,
  clearAutoLayoutCache,
  createAutoLayoutCache,
  extractPlacedPhotoIdsFromSheet,
  formatRapidSheetName,
  materializeSheetFromPlan,
} from './utils/autoAlbumPlanner';
import { computeBrushLayerBounds } from './utils/brushEngine';
import {
  buildLayoutClipBoxes,
  BuilderOptions,
  BuilderSide,
  clipPhotosIntoBoxes,
} from './utils/layoutBuilder';
import { TopToolbar } from './components/TopToolbar';
import { LeftToolRail } from './components/LeftToolRail';
import { CanvasEditor } from './components/CanvasEditor';
import { TemplatePanel } from './components/TemplatePanel';
import { LayersPanel } from './components/LayersPanel';
import { BottomDock } from './components/BottomDock';
import {
  BUILTIN_THEMES,
  SettingsModal,
  applyThemeColors,
  applyUiFontSize,
  resolveActiveThemeColors,
} from './components/SettingsModal';
import { ContextMenu, ContextMenuAction } from './components/ContextMenu';
import { FolderBrowserModal } from './components/FolderBrowserModal';
import { SheetSizeModal } from './components/SheetSizeModal';
import { BrushSettingsPopup } from './components/BrushSettingsPopup';
import { ExportPsdModal } from './components/ExportPsdModal';
import { HueSaturationModal } from './components/HueSaturationModal';
import { LayerStylesModal } from './components/LayerStylesModal';
import { AdjustmentModal } from './components/AdjustmentModal';
import { HistoryPanel } from './components/HistoryPanel';
import { StudioTooltip } from './components/StudioTooltip';
import { SplashScreen } from './components/SplashScreen';
import { HomeScreen } from './components/HomeScreen';
import {
  SystemAutoAlbumModal,
  type LazySheetEntry,
  type ManualAlbumStartConfig,
  type SystemAlbumCompletionInfo,
} from './components/SystemAutoAlbumModal';
import {
  DEFAULT_SYSTEM_CURATED_LAYOUTS,
  planNextManualSystemSheet,
  SYSTEM_HEAD_SAFE_ANCHOR_Y,
  type ManualSheetSessionState,
} from './utils/systemAutoAlbumEngine';
import {
  readAlbumRecordForFolder,
  subscribeFolderWatch,
  syncSharedThumbsForFolder,
} from './utils/sharedThumbCache';
import { ReMaskFloatingPopup } from './components/ReMaskFloatingPopup';
import { PdfConverterModal } from './components/PdfConverterModal';
import { PassportPhotoModal } from './components/PassportPhotoModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { WorkRecordsModal } from './components/WorkRecordsModal';
import { MobileControllerModal } from './components/MobileControllerModal';
import type { SplitImagesAction, SplitImagesPayload } from './components/SplitImagesWindow';
import { appendWorkRecord } from './utils/workRecords';
import { PFixInteractiveTool } from './components/PFixPanel';
import { applySeamlessPatchBlendAsync, applySpotHealBlend } from './utils/patchBlender';
import { runAutoRemoveBgMask } from './utils/bgRemoval';
import {
  commitCanvasToSmartObjectBuffer,
  ensureFullResSmartObjectUrl,
  getSmartObjectBuffer,
} from './utils/smartObjectStore';
import { bakeLayerMaskIntoPixels } from './utils/maskEngine';
import {
  DEFAULT_PFIX_SETTINGS,
  PFixSettings,
  clonePFixSettings,
  isPFixModified,
  parseCubeLut,
  registerCubeLut,
  renderPFixToDataUrl,
} from './utils/pfixEngine';
import { SkinFixSettings, applySkinFixToCanvas } from './utils/skinFixEngine';
import { selectObjectInRect } from './utils/smartSelectEngine';
import { DEFAULT_SHAPE_OPTIONS, renderShapeToDataUrl } from './utils/shapeEngine';
import { bakePerspectiveWarpToCanvas, isPerspectiveIdentity } from './utils/homography';

function createBlankSheet(id = `sheet-${Date.now()}`, title = 'Spread 01'): AlbumSheet {
  const defaultSpec = SHEET_SPECS[0]; // 36x12 in @ 250 DPI
  return {
    id,
    title,
    spec: defaultSpec,
    layers: [createBaseBackgroundLayer(defaultSpec.workWidth, defaultSpec.workHeight, '#ffffff')],
    guides: [],
  };
}

function isUntouchedBlankSheet(s: AlbumSheet): boolean {
  return !s.templateId && s.layers.length === 1 && s.layers[0].type === 'background' && !s.layers[0].bgModified;
}

/**
 * Constructs a clean baked raster layer from merged pixels/alpha silhouette,
 * explicitly clearing every stale mask, shape, clip, P-Fix, Smart Object, brush,
 * effect, and text reference so subsequent clipping masks strictly use the
 * merged layer's full combined bounds and composite alpha channel.
 */
function buildCleanMergedLayer(
  base: AlbumLayer,
  tight: { url: string; x: number; y: number; width: number; height: number },
  overrides: { id?: string; name?: string; type: 'image' | 'background'; locked?: boolean }
): AlbumLayer {
  const isBg = overrides.type === 'background';
  return {
    ...DEFAULT_LAYER_STYLE,
    id: overrides.id || base.id,
    name: overrides.name || base.name,
    type: overrides.type,
    x: tight.x,
    y: tight.y,
    width: tight.width,
    height: tight.height,
    naturalWidth: tight.width,
    naturalHeight: tight.height,
    rotation: 0,
    flipX: false,
    flipY: false,
    opacity: 100,
    fillOpacity: 100,
    blendMode: 'normal',
    visible: true,
    locked: Boolean(overrides.locked),
    labelColor: base.labelColor,
    cornerRadius: 0,
    maskShape: 'none',
    isClippingMask: false,
    isClipContainer: false,
    isSmartObject: false,
    isShapeLayer: false,
    shapeModified: false,
    hasLayerMask: false,
    maskModified: false,
    hasEffects: false,
    effectsModified: false,
    imageSrc: isBg ? undefined : tight.url,
    bgImageSrc: isBg ? tight.url : undefined,
    bgColor: isBg ? base.bgColor : undefined,
    bgModified: isBg ? true : undefined,
    nativeSrc: tight.url,
    clippedPhoto: null,
    // Explicitly wipe stale sub-layer references
    maskUrl: undefined,
    originalShapeSrc: undefined,
    boxFillColor: undefined,
    shapeFillColor: undefined,
    shapeKind: undefined,
    shapeOptions: undefined,
    pfix: undefined,
    pfixHistory: undefined,
    pfixRedoHistory: undefined,
    pfixOriginalSrc: undefined,
    pfixPreviewSrc: undefined,
    pfixSourceLayerId: undefined,
    pfixHiddenByBgRemoval: undefined,
    smartObjectKey: undefined,
    smartObjectData: undefined,
    layerMaskSrc: undefined,
    layerMaskEnabled: undefined,
    layerMaskLinked: undefined,
    layerMaskInverted: undefined,
    layerMaskOffsetX: undefined,
    layerMaskOffsetY: undefined,
    layerMaskScaleX: undefined,
    layerMaskScaleY: undefined,
    maskBrushStrokes: undefined,
    photoMask: undefined,
    brushStrokes: undefined,
    perspectiveCorners: undefined,
    psdLayerKey: undefined,
    sourcePsdId: undefined,
    psdGroupPath: undefined,
    sourcePhotoId: undefined,
    assetCategory: undefined,
    textContent: undefined,
    fontFamily: undefined,
    fontSize: undefined,
    fontWeight: undefined,
    fontStyle: undefined,
    textTransform: undefined,
    textColor: undefined,
    textAlign: undefined,
    letterSpacing: undefined,
    lineHeight: undefined,
    hueSat: undefined,
    adjustment: undefined,
    colorOverlay: undefined,
    gradientOverlay: undefined,
    outerGlow: undefined,
    innerGlow: undefined,
    effectsSummary: undefined,
    imageCrop: undefined,
  };
}

function dedupeByName(items: PsdTemplateItem[]): PsdTemplateItem[] {
  const seen = new Set<string>();
  const out: PsdTemplateItem[] = [];
  for (const item of items) {
    const key = item.name.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

function insertAboveSelected(
  layers: AlbumLayer[],
  toInsert: AlbumLayer[],
  primaryId: string | null
): AlbumLayer[] {
  if (toInsert.length === 0) return layers;
  if (!primaryId) return [...layers, ...toInsert];
  const idx = layers.findIndex((l) => l.id === primaryId);
  if (idx === -1) return [...layers, ...toInsert];
  const next = [...layers];
  next.splice(idx + 1, 0, ...toInsert);
  return next;
}

// Keep 'Left' Builder group strictly at the TOP of Layers panel (end of layers array),
// and keep 'Right' Builder group below 'Left' (or at top if no 'Left' group exists).
function insertBuilderBoxesBySide(
  layers: AlbumLayer[],
  boxes: AlbumLayer[],
  side: BuilderSide
): AlbumLayer[] {
  if (boxes.length === 0) return layers;
  if (side === 'left') {
    return [...layers, ...boxes];
  }
  const firstLeftIdx = layers.findIndex((l) => l.psdGroupPath?.[0] === 'Left');
  if (firstLeftIdx === -1) {
    return [...layers, ...boxes];
  }
  const next = [...layers];
  next.splice(firstLeftIdx, 0, ...boxes);
  return next;
}

function cloneStroke(st: BrushStrokePath): BrushStrokePath {
  return { ...st, points: st.points.map((p) => ({ ...p })) };
}

function cloneLayerDeep(l: AlbumLayer): AlbumLayer {
  return {
    ...l,
    stroke: { ...l.stroke },
    shadow: { ...l.shadow },
    outerGlow: l.outerGlow ? { ...l.outerGlow } : undefined,
    innerGlow: l.innerGlow ? { ...l.innerGlow } : undefined,
    colorOverlay: l.colorOverlay ? { ...l.colorOverlay } : undefined,
    gradientOverlay: l.gradientOverlay ? { ...l.gradientOverlay } : undefined,
    lockFlags: l.lockFlags ? { ...l.lockFlags } : undefined,
    adjustment: l.adjustment ? { ...l.adjustment } : undefined,
    hueSat: l.hueSat ? { ...l.hueSat } : undefined,
    psdGroupPath: l.psdGroupPath ? [...l.psdGroupPath] : undefined,
    perspectiveCorners: l.perspectiveCorners
      ? {
          nw: { ...l.perspectiveCorners.nw },
          ne: { ...l.perspectiveCorners.ne },
          se: { ...l.perspectiveCorners.se },
          sw: { ...l.perspectiveCorners.sw },
        }
      : undefined,
    brushStrokes: l.brushStrokes ? l.brushStrokes.map(cloneStroke) : undefined,
    maskBrushStrokes: l.maskBrushStrokes ? l.maskBrushStrokes.map(cloneStroke) : undefined,
    photoMask: l.photoMask
      ? { ...l.photoMask, strokes: l.photoMask.strokes.map(cloneStroke) }
      : undefined,
    smartObjectData: l.smartObjectData ? shallowCloneSheet(l.smartObjectData) : undefined,
    pfix: l.pfix ? clonePFixSettings(l.pfix) : undefined,
    pfixHistory: l.pfixHistory ? l.pfixHistory.map(clonePFixSettings) : undefined,
    pfixRedoHistory: l.pfixRedoHistory ? l.pfixRedoHistory.map(clonePFixSettings) : undefined,
    clippedPhoto: l.clippedPhoto
      ? {
          ...l.clippedPhoto,
          lockedRect: l.clippedPhoto.lockedRect ? { ...l.clippedPhoto.lockedRect } : undefined,
          pfix: l.clippedPhoto.pfix ? clonePFixSettings(l.clippedPhoto.pfix) : undefined,
          pfixHistory: l.clippedPhoto.pfixHistory
            ? l.clippedPhoto.pfixHistory.map(clonePFixSettings)
            : undefined,
          pfixRedoHistory: l.clippedPhoto.pfixRedoHistory
            ? l.clippedPhoto.pfixRedoHistory.map(clonePFixSettings)
            : undefined,
          smartObjectData: l.clippedPhoto.smartObjectData
            ? shallowCloneSheet(l.clippedPhoto.smartObjectData)
            : undefined,
        }
      : l.clippedPhoto,
  };
}

function shallowCloneSheet(s: AlbumSheet): AlbumSheet {
  return {
    ...s,
    spec: { ...s.spec },
    guides: s.guides.map((g) => ({ ...g })),
    layers: s.layers.map(cloneLayerDeep),
    smartObjectSource: s.smartObjectSource ? { ...s.smartObjectSource } : undefined,
  };
}

function hasDrawableSmartContent(doc?: AlbumSheet | null): boolean {
  if (!doc || !Array.isArray(doc.layers) || doc.layers.length === 0) return false;
  return doc.layers.some(
    (sl) =>
      sl &&
      (Boolean(sl.imageSrc) ||
        Boolean(sl.nativeSrc) ||
        Boolean(sl.bgImageSrc) ||
        Boolean(sl.textContent) ||
        Boolean(sl.brushStrokes?.length) ||
        Boolean(sl.clippedPhoto?.src) ||
        Boolean(sl.originalShapeSrc))
  );
}

function createInitialSmartDoc(
  name: string,
  src: string,
  natW: number,
  natH: number,
  dpi: number
): AlbumSheet {
  const workW = Math.max(120, Math.round(natW));
  const workH = Math.max(120, Math.round(natH));
  const uid =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const id = `so-init-${uid.slice(0, 12)}`;
  const cleanTitle = (name || 'Smart Object').replace(/\.(jpg|jpeg|png|webp|psb|psd)$/i, '');
  return {
    id,
    title: `${cleanTitle}.psb`,
    spec: {
      id: `so-spec-${id}`,
      label: `${workW}×${workH}`,
      widthInches: Number((workW / Math.max(1, dpi)).toFixed(2)),
      heightInches: Number((workH / Math.max(1, dpi)).toFixed(2)),
      dpi,
      workWidth: workW,
      workHeight: workH,
    },
    layers: [
      {
        id: `so-img-${uid.slice(0, 12)}`,
        name: cleanTitle || 'Layer 1',
        type: 'image',
        x: 0,
        y: 0,
        width: workW,
        height: workH,
        ...DEFAULT_LAYER_STYLE,
        opacity: 100,
        blendMode: 'normal',
        visible: true,
        imageSrc: src,
        nativeSrc: src,
        naturalWidth: workW,
        naturalHeight: workH,
        isSmartObject: false,
      },
    ],
    guides: [],
  };
}

function createSmartDocFromLayer(layer: AlbumLayer, dpi: number): AlbumSheet | undefined {
  if (layer.type === 'image') {
    const src = layer.nativeSrc || layer.pfixOriginalSrc || layer.pfixPreviewSrc || layer.imageSrc;
    if (!src) return undefined;
    const natW = Math.max(16, Math.round(layer.naturalWidth || layer.width));
    const natH = Math.max(16, Math.round(layer.naturalHeight || layer.height));
    return createInitialSmartDoc(layer.name, src, natW, natH, dpi);
  }
  const cloned = shallowCloneSheet({
    id: 'tmp',
    title: layer.name,
    spec: {
      id: 'tmp-spec',
      label: `${Math.round(layer.width)}×${Math.round(layer.height)}`,
      widthInches: Math.max(0.5, Number((layer.width / Math.max(1, dpi)).toFixed(2))),
      heightInches: Math.max(0.5, Number((layer.height / Math.max(1, dpi)).toFixed(2))),
      dpi,
      workWidth: Math.max(16, Math.round(layer.width)),
      workHeight: Math.max(16, Math.round(layer.height)),
    },
    layers: [
      {
        ...layer,
        id: `so-child-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        x: 0,
        y: 0,
        rotation: 0,
        isClippingMask: false,
        isSmartObject: false,
        smartObjectData: undefined,
      },
    ],
    guides: [],
  });
  const cleanTitle = (layer.name || 'Smart Object').replace(/\.(jpg|jpeg|png|webp|psb|psd)$/i, '');
  cloned.id = `so-conv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  cloned.title = `${cleanTitle}.psb`;
  return cloned;
}

export default function App() {
  // Multi-PSD open document tabs (Photoshop-style — starts with clean empty workspace!)
  const fallbackSheetRef = useRef<AlbumSheet | null>(null);
  if (!fallbackSheetRef.current) {
    fallbackSheetRef.current = createBlankSheet('empty-start', 'Untitled-1');
  }
  const [docs, setDocs] = useState<AlbumSheet[]>([]);
  const [activeDocId, setActiveDocId] = useState<string>('');
  const activeDocIdRef = useRef(activeDocId);
  const docsRef = useRef(docs);
  useEffect(() => {
    activeDocIdRef.current = activeDocId;
  }, [activeDocId]);
  useEffect(() => {
    docsRef.current = docs;
  }, [docs]);

  const MAX_OPEN_DOCS = 100;
  const sheet = useMemo(
    () => docs.find((d) => d.id === activeDocId) || docs[0] || fallbackSheetRef.current!,
    [docs, activeDocId]
  );

  const openDocsTabs = useMemo(
    () =>
      docs.map((d) => ({
        id: d.id,
        title: d.title,
        isEmpty: isUntouchedBlankSheet(d),
        isSmartObject: Boolean(d.smartObjectSource),
        filePath: d.filePath,
        savedAt: d.savedAt,
        isDirty: Boolean(d.isDirty),
      })),
    [docs]
  );

  const setSheet = useCallback((nextOrUpdater: AlbumSheet | ((prev: AlbumSheet) => AlbumSheet)) => {
    const targetId = activeDocIdRef.current;
    setDocs((prev) => {
      if (prev.length === 0) return prev;
      return prev.map((d) => {
        if (d.id !== targetId) return d;
        return typeof nextOrUpdater === 'function' ? nextOrUpdater(d) : nextOrUpdater;
      });
    });
  }, []);

  // 100-step labeled Undo/Redo History Engine
  type HistoryRecord = { id: string; label: string; timestamp: number; sheet: AlbumSheet };
  const [historyPast, setHistoryPast] = useState<HistoryRecord[]>([]);
  const [historyFuture, setHistoryFuture] = useState<HistoryRecord[]>([]);
  const latestSheetRef = useRef(sheet);
  const historySnapshotRef = useRef<AlbumSheet | null>(null);
  const transformCancelSnapshotRef = useRef<AlbumSheet | null>(null);
  useEffect(() => {
    latestSheetRef.current = sheet;
  }, [sheet]);

  // Collapsible & resizable Photoshop 2025 dock layout + Tab fullscreen workspace
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [bottomCollapsed, setBottomCollapsed] = useState(false);
  const [rightWidth, setRightWidth] = useState(284);
  const [bottomHeight, setBottomHeight] = useState(172);
  const [rightBottomTab, setRightBottomTab] = useState<'layers' | 'history'>('layers');
  const [fullscreenClean, setFullscreenClean] = useState(false);
  const [liveMaskThumbs, setLiveMaskThumbs] = useState<Record<string, string>>({});
  const handleLiveMaskThumb = useCallback((layerId: string, dataUrl: string) => {
    setLiveMaskThumbs((prev) => (prev[layerId] === dataUrl ? prev : { ...prev, [layerId]: dataUrl }));
  }, []);

  // Photoshop studio interactive states
  const [guidesLocked, setGuidesLocked] = useState(false);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [previewBlendMode, setPreviewBlendMode] = useState<BlendMode | null>(null);
  const [soloMaskLayerId, setSoloMaskLayerId] = useState<string | null>(null);
  const [activeEditTarget, setActiveEditTarget] = useState<'layer' | 'mask'>('layer');
  const [rubylithVisible, setRubylithVisible] = useState(false);
  const [selectionCombineOp, setSelectionCombineOp] = useState<SelectionCombineOp>('replace');
  const [layerStylesLayerId, setLayerStylesLayerId] = useState<string | null>(null);
  const [adjustmentModalLayerId, setAdjustmentModalLayerId] = useState<string | null>(null);
  const [newGuideModalOpen, setNewGuideModalOpen] = useState(false);
  const [newGuideDraft, setNewGuideDraft] = useState<{ orientation: 'v' | 'h'; value: string }>({
    orientation: 'v',
    value: '18',
  });
  const [fillModalOpen, setFillModalOpen] = useState(false);
  const [fillMode, setFillMode] = useState<'foreground' | 'background' | 'white' | 'black' | '50gray'>('foreground');
  const [strokeModalOpen, setStrokeModalOpen] = useState(false);
  const [strokeDraft, setStrokeDraft] = useState<{ width: string; color: string }>({
    width: '6',
    color: '#000000',
  });

  // NO DEMO IMAGES, NO DEMO PSDs — user loads local folders!
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const photosRef = useRef<PhotoItem[]>(photos);
  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);

  const [selectedPhotoIds, setSelectedPhotoIds] = useState<Set<string>>(new Set());
  const [manualUsedIds, setManualUsedIds] = useState<Set<string>>(new Set());
  const [manualUnusedIds, setManualUnusedIds] = useState<Set<string>>(new Set());
  const lastClickedPhotoIdRef = useRef<string | null>(null);
  const lastAppliedLayoutRef = useRef<{
    docId: string;
    placement: 'left' | 'right' | 'center';
    layerIds: string[];
    photoKey: string;
  } | null>(null);
  const [clipAsSmartObject, setClipAsSmartObject] = useState(true);

  const [templates, setTemplates] = useState<PsdTemplateItem[]>([]);
  const [layouts, setLayouts] = useState<PsdTemplateItem[]>([]);
  const [autoLayouts, setAutoLayouts] = useState<PsdTemplateItem[]>([]);
  const [layoutPlacement, setLayoutPlacement] = useState<LayoutPlacement>('left');
  const [assets, setAssets] = useState<StudioAsset[]>(() => BUILTIN_ASSETS);

  // Photoshop Tools & View State
  const [tool, setTool] = useState<ToolMode>('move');
  const [brushSettings, setBrushSettings] = useState<BrushSettings>({
    size: 45,
    opacity: 100,
    hardness: 20,
    feather: 55,
    flow: 80,
    spacing: 14,
    color: '#000000', // default black (also hides Layer Mask areas!)
    presetId: 'soft-round',
    useCustomBrushColor: true,
  });
  const [customBrushes, setCustomBrushes] = useState<CustomBrushTip[]>([]);
  const [brushPopup, setBrushPopup] = useState<{ open: boolean; x: number; y: number }>({
    open: false,
    x: 240,
    y: 160,
  });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [studioSettings, setStudioSettings] = useState<StudioSettings>(() => {
    const fallback: StudioSettings = {
      theme: 'dark-studio',
      showTooltips: true,
      defaultPaths: {
        layouts: '',
        psdTemplates: '',
        masks: '',
        backgrounds: '',
        stickers: '',
        overlays: '',
        defaultImages: '',
      },
      uiFontSize: 13,
      mouseDpi: 1200,
      pointerAcceleration: true,
      controllerPort: 3000,
      controllerAutoStart: true,
      defaultSheetWidth: 36,
      defaultSheetHeight: 12,
      defaultSheetDpi: 250,
      randomBg: true,
      voice: DEFAULT_VOICE_SETTINGS,
    };
    try {
      const raw = localStorage.getItem('rapidalbum_studio_settings');
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          theme: parsed.theme || 'dark-studio',
          showTooltips: parsed.showTooltips !== false,
          defaultPaths: { ...fallback.defaultPaths, ...(parsed.defaultPaths || {}) },
          customThemes: Array.isArray(parsed.customThemes) ? parsed.customThemes : [],
          customColors: parsed.customColors || undefined,
          useCustomColors: Boolean(parsed.useCustomColors),
          uiFontSize:
            typeof parsed.uiFontSize === 'number'
              ? Math.max(10, Math.min(18, Math.round(parsed.uiFontSize)))
              : 13,
          mouseDpi:
            typeof parsed.mouseDpi === 'number'
              ? Math.max(400, Math.min(2400, Math.round(parsed.mouseDpi)))
              : 1200,
          pointerAcceleration: parsed.pointerAcceleration !== false,
          controllerPort:
            typeof parsed.controllerPort === 'number' && parsed.controllerPort >= 1024
              ? Math.round(parsed.controllerPort)
              : 3000,
          controllerAutoStart: parsed.controllerAutoStart !== false,
          defaultSheetWidth:
            typeof parsed.defaultSheetWidth === 'number' && parsed.defaultSheetWidth > 0
              ? parsed.defaultSheetWidth
              : 36,
          defaultSheetHeight:
            typeof parsed.defaultSheetHeight === 'number' && parsed.defaultSheetHeight > 0
              ? parsed.defaultSheetHeight
              : 12,
          defaultSheetDpi:
            typeof parsed.defaultSheetDpi === 'number' && parsed.defaultSheetDpi >= 72
              ? Math.round(parsed.defaultSheetDpi)
              : 250,
          randomBg: typeof parsed.randomBg === 'boolean' ? parsed.randomBg : true,
          voice:
            parsed.voice && typeof parsed.voice === 'object'
              ? {
                  enablePhoneMic: parsed.voice.enablePhoneMic !== false,
                  enablePcMic: Boolean(parsed.voice.enablePcMic),
                  language:
                    parsed.voice.language === 'hi-IN' || parsed.voice.language === 'en-US'
                      ? parsed.voice.language
                      : 'en-IN',
                  commands:
                    Array.isArray(parsed.voice.commands) && parsed.voice.commands.length > 0
                      ? parsed.voice.commands
                      : DEFAULT_VOICE_SETTINGS.commands,
                }
              : DEFAULT_VOICE_SETTINGS,
          controllerStudioLayout: normalizeControllerStudioLayout(parsed.controllerStudioLayout),
          systemAutoAlbumCuratedLayouts:
            Array.isArray(parsed.systemAutoAlbumCuratedLayouts) &&
            parsed.systemAutoAlbumCuratedLayouts.length > 0
              ? parsed.systemAutoAlbumCuratedLayouts.map((s: unknown) => String(s)).filter(Boolean)
              : DEFAULT_SYSTEM_CURATED_LAYOUTS,
        };
      }
    } catch {
      // ignore
    }
    return fallback;
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', studioSettings.theme);
    applyThemeColors(resolveActiveThemeColors(studioSettings));
    applyUiFontSize(studioSettings.uiFontSize);
  }, [studioSettings]);

  const persistStudioSettings = useCallback((next: StudioSettings) => {
    try {
      localStorage.setItem('rapidalbum_studio_settings', JSON.stringify(next));
      if (typeof next.randomBg === 'boolean') {
        localStorage.setItem('rapidalbum_random_bg', next.randomBg ? '1' : '0');
      }
    } catch {
      // ignore storage quota errors
    }
    try {
      void window.rapidElectron?.saveAppSettings?.({
        studioSettings: next as unknown as Record<string, unknown>,
        ...(typeof next.randomBg === 'boolean' ? { randomBg: next.randomBg } : {}),
      });
    } catch {
      // ignore IPC errors
    }
  }, []);

  const syncControllerConfig = useCallback((settings: StudioSettings) => {
    try {
      const voice = settings.voice || DEFAULT_VOICE_SETTINGS;
      void fetch('/api/controller/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mouseDpi: settings.mouseDpi ?? 1200,
          pointerAcceleration: settings.pointerAcceleration !== false,
          voice: {
            enablePhoneMic: voice.enablePhoneMic !== false,
            language: voice.language || 'en-IN',
            commands:
              Array.isArray(voice.commands) && voice.commands.length > 0
                ? voice.commands
                : DEFAULT_VOICE_SETTINGS.commands,
          },
          studioLayout: normalizeControllerStudioLayout(settings.controllerStudioLayout),
        }),
      }).catch(() => {});
    } catch {
      // ignore network errors when controller server is unavailable
    }
  }, []);

  // Voice navigation cursor state (strictly in-app; never sends global OS keys)
  const [voiceStickyMod, setVoiceStickyMod] = useState<'shift' | 'ctrl' | null>(null);
  const [voiceFocusedPhotoIdx, setVoiceFocusedPhotoIdx] = useState<number>(-1);
  const [voiceShiftAnchorIdx, setVoiceShiftAnchorIdx] = useState<number | null>(null);
  const [dockTabSignal, setDockTabSignal] = useState<{
    tab: 'images' | 'assets' | 'pfix' | 'builder';
    nonce: number;
  } | null>(null);
  const voiceDockActiveRef = useRef<'images' | 'assets' | 'pfix' | 'builder'>('images');
  const voiceStickyModRef = useRef(voiceStickyMod);
  voiceStickyModRef.current = voiceStickyMod;
  const voiceFocusedPhotoIdxRef = useRef(voiceFocusedPhotoIdx);
  voiceFocusedPhotoIdxRef.current = voiceFocusedPhotoIdx;
  const voiceShiftAnchorIdxRef = useRef(voiceShiftAnchorIdx);
  voiceShiftAnchorIdxRef.current = voiceShiftAnchorIdx;
  const studioSettingsRef = useRef(studioSettings);
  studioSettingsRef.current = studioSettings;

  const [showSplash, setShowSplash] = useState<boolean>(true);
  const showSplashRef = useRef<boolean>(showSplash);
  showSplashRef.current = showSplash;

  const [showHome, setShowHome] = useState<boolean>(true);
  const showHomeRef = useRef<boolean>(showHome);
  showHomeRef.current = showHome;
  const [systemAutoAlbumOpen, setSystemAutoAlbumOpen] = useState<boolean>(false);
  const [autoClipLayouts, setAutoClipLayouts] = useState<boolean>(true);
  const autoClipLayoutsRef = useRef<boolean>(true);
  autoClipLayoutsRef.current = autoClipLayouts;
  const [lazyLoadingDocId, setLazyLoadingDocId] = useState<string | null>(null);
  const [manualAlbumSession, setManualAlbumSession] = useState<{
    activeDocId: string;
    sheetNumber: number;
    totalSheetsTarget: number;
    remainingPhotosQueue: PhotoItem[];
    initialSheetPhotos: PhotoItem[];
    photoFolderName: string | null;
    photoFolderPath: string | null;
    outputDir: string;
    jpgsDir: string;
    spec: SheetSpec;
    editorialTheme: ManualAlbumStartConfig['editorialTheme'];
    backgroundAssets: StudioAsset[];
    loadedLayouts: PsdTemplateItem[];
    curatedLayoutNames?: string[];
    clipAsSmartObject: boolean;
    savedCount: number;
    usedFilenames: string[];
    sessionState: ManualSheetSessionState;
    buildingNext: boolean;
  } | null>(null);
  const manualAlbumSessionRef = useRef(manualAlbumSession);
  manualAlbumSessionRef.current = manualAlbumSession;
  const advanceManualSessionRef = useRef<((closedDocId: string) => void) | null>(null);
  const autoAlbumSaveBgRef = useRef<boolean>(true);
  const [pausedManualSession, setPausedManualSession] = useState<
    NonNullable<typeof manualAlbumSession> | null
  >(null);
  const [isThumbsLoading, setIsThumbsLoading] = useState<boolean>(false);
  const [thumbsProgress, setThumbsProgress] = useState<{ done: number; total: number } | null>(null);
  const [rapidWorkPsds, setRapidWorkPsds] = useState<
    Array<{ name: string; path: string; size?: number; mtime?: number }>
  >([]);
  const [pdfConverterOpen, setPdfConverterOpen] = useState<boolean>(false);
  const [passportPhotoOpen, setPassportPhotoOpen] = useState<boolean>(false);
  const [photoshopMode, setPhotoshopMode] = useState<boolean>(false);
  const photoshopModeRef = useRef<boolean>(false);
  photoshopModeRef.current = photoshopMode;
  const psSheetSeqRef = useRef<number>(1);
  const [psModalDefaultTitle, setPsModalDefaultTitle] = useState<string | undefined>(undefined);
  const psIgnoreMouseRef = useRef<boolean>(false);
  const psMouseRafRef = useRef<number | null>(null);
  const pushToastRef = useRef<((message: string, tone?: ToastNotice['tone']) => void) | null>(null);
  const refreshRapidWorkPsdsRef = useRef<(() => Promise<void>) | null>(null);

  // Sync top-level transparency class on <html> and <body> ONLY when Photoshop Mode overlay is active in workspace
  useEffect(() => {
    const activeOverlay = photoshopMode && !showHome;
    if (activeOverlay) {
      document.documentElement.classList.add('photoshop-mode-active');
      document.body.classList.add('photoshop-mode-active');
    } else {
      document.documentElement.classList.remove('photoshop-mode-active');
      document.body.classList.remove('photoshop-mode-active');
      psIgnoreMouseRef.current = false;
      void window.rapidElectron?.setIgnoreMouseEvents?.(false);
    }
    return () => {
      document.documentElement.classList.remove('photoshop-mode-active');
      document.body.classList.remove('photoshop-mode-active');
    };
  }, [photoshopMode, showHome]);

  const handleTogglePhotoshopMode = useCallback((enabled: boolean) => {
    if (enabled) {
      clearImageDecodeCache();
      setPhotoshopMode(true);
      void window.rapidElectron
        ?.enterPhotoshopMode?.({ exePath: studioSettingsRef.current.photoshopExePath })
        .then((res) => {
          if (res?.launched) {
            pushToastRef.current?.('Photoshop Mode ON — Adobe Photoshop 2025 launched', 'success');
          } else {
            pushToastRef.current?.('Photoshop Mode ON — Ready for Adobe Photoshop 2025', 'info');
          }
        });
    } else {
      setPhotoshopMode(false);
      psIgnoreMouseRef.current = false;
      void window.rapidElectron?.setIgnoreMouseEvents?.(false);
      void window.rapidElectron?.exitPhotoshopMode?.();
      pushToastRef.current?.('Photoshop Mode OFF — Standalone mode restored', 'info');
    }
  }, []);

  const [workRecordsOpen, setWorkRecordsOpen] = useState<boolean>(false);
  const [mobileControllerOpen, setMobileControllerOpen] = useState<boolean>(false);
  const [closePromptDocId, setClosePromptDocId] = useState<string | null>(null);
  const [pendingCanvasPsdDrop, setPendingCanvasPsdDrop] = useState<File[] | null>(null);
  const [isPlacingPsdLayers, setIsPlacingPsdLayers] = useState<boolean>(false);
  const untitledSeqRef = useRef<number>(1);
  const [isSharingPreview, setIsSharingPreview] = useState<boolean>(false);
  const [justCopiedShare, setJustCopiedShare] = useState<boolean>(false);
  const shareCopiedTimerRef = useRef<number | null>(null);
  const [canvasMarqueeIds, setCanvasMarqueeIds] = useState<string[]>([]);
  const [saveProgress, setSaveProgress] = useState<{
    label: string;
    percent: number;
    done: boolean;
  } | null>(null);
  const saveProgressTimerRef = useRef<number | null>(null);
  const copiedLayersRef = useRef<{
    layers: AlbumLayer[];
    sourceDocId: string;
    pasteCount: number;
  } | null>(null);
  const [isAppExitFlow, setIsAppExitFlow] = useState<boolean>(false);
  const isAppExitFlowRef = useRef<boolean>(false);
  isAppExitFlowRef.current = isAppExitFlow;
  const [exitQueue, setExitQueue] = useState<string[]>([]);
  const exitQueueRef = useRef<string[]>([]);
  exitQueueRef.current = exitQueue;
  const [isImagesDetached, setIsImagesDetached] = useState<boolean>(false);
  const [thumbSize, setThumbSize] = useState<number>(() => {
    try {
      const v = Number(localStorage.getItem('rapidalbum_thumb_size'));
      if (Number.isFinite(v) && v >= 76 && v <= 260) return v;
    } catch {
      // ignore
    }
    return 118;
  });
  useEffect(() => {
    try {
      localStorage.setItem('rapidalbum_thumb_size', String(thumbSize));
    } catch {
      // ignore
    }
  }, [thumbSize]);

  const [copiedStyle, setCopiedStyle] = useState<CopiedLayerStyle | null>(null);
  const autoLoadedDefaultsRef = useRef(false);
  const loadAllDefaultsRef = useRef<((dp: StudioDefaultPaths, announce?: boolean) => void) | null>(
    null
  );

  // Multi-layer selection + independent clipped photo vs placeholder box target!
  const [selectedLayerIds, setSelectedLayerIds] = useState<string[]>([]);
  const [selectedClipTarget, setSelectedClipTarget] = useState<'slot' | 'photo'>('slot');
  const [activeGroupKey, setActiveGroupKey] = useState<string | null>(null);
  const [activeGroupIds, setActiveGroupIds] = useState<string[]>([]);
  const [transformSyncNonce, setTransformSyncNonce] = useState<number>(0);
  const lastClickedLayerIdRef = useRef<string | null>(null);
  const primarySelectedLayerId = selectedLayerIds[selectedLayerIds.length - 1] || null;

  // P-Fix studio retouching state
  const [pfixInteractiveTool, setPFixInteractiveTool] = useState<PFixInteractiveTool>('none');
  const [pfixBrushSize, setPFixBrushSize] = useState<number>(32);
  const [pfixBrushFeather, setPFixBrushFeather] = useState<number>(55);
  const [pfixClipboard, setPFixClipboard] = useState<PFixSettings | null>(null);
  const [pfixBusy, setPFixBusy] = useState<boolean>(false);
  const pfixReqIdRef = useRef<number>(0);

  const [backgroundColor, setBackgroundColor] = useState<string>('#ffffff');
  const [shapeOptions, setShapeOptions] = useState<ShapeToolOptions>(DEFAULT_SHAPE_OPTIONS);
  const [autoSelect, setAutoSelect] = useState<boolean>(true);
  const [autoSelectTarget, setAutoSelectTarget] = useState<'layer' | 'group'>('layer');
  const [wandOptions, setWandOptions] = useState<{
    sampleSize: 1 | 3 | 5 | 11;
    tolerance: number;
    contiguous: boolean;
    antiAlias: boolean;
    sampleAllLayers: boolean;
    autoEnhance: boolean;
    objectFinder: boolean;
  }>({
    sampleSize: 1,
    tolerance: 32,
    contiguous: true,
    antiAlias: true,
    sampleAllLayers: false,
    autoEnhance: true,
    objectFinder: true,
  });
  const [selectionPath, setSelectionPath] = useState<SelectionPoint[] | null>(null);
  const [activeSelectionMask, setActiveSelectionMask] = useState<ActiveSelectionMask | null>(null);
  const [selectionFeather, setSelectionFeather] = useState<number>(0);
  useEffect(() => {
    if (!selectionPath && !activeSelectionMask) setSelectionFeather(0);
  }, [selectionPath, activeSelectionMask]);
  useEffect(() => {
    setSelectionFeather(0);
    setActiveSelectionMask(null);
    setSelectionPath(null);
  }, [activeDocId]);
  const [cropEditLayerId, setCropEditLayerId] = useState<string | null>(null);
  const [showGuides, setShowGuides] = useState(true); // Ctrl+H toggles!
  const [showRulers, setShowRulers] = useState(true);
  // Per-document/tab independent camera state (each sheet and Smart Object tab owns its own zoom mode & percent)
  const [camerasByDocId, setCamerasByDocId] = useState<
    Record<string, { mode: 'fit' | 'custom'; percent: number }>
  >({});
  const activeCamera = camerasByDocId[activeDocId] || { mode: 'fit' as const, percent: 75 };
  const zoomMode = activeCamera.mode;
  const zoomPercent = activeCamera.percent;
  const setZoomMode = useCallback((mode: 'fit' | 'custom', targetDocId?: string) => {
    const id = targetDocId || activeDocIdRef.current;
    if (!id) return;
    setCamerasByDocId((prev) => {
      const cur = prev[id] || { mode: 'fit' as const, percent: 75 };
      if (cur.mode === mode) return prev;
      return { ...prev, [id]: { ...cur, mode } };
    });
  }, []);
  const setZoomPercent = useCallback(
    (next: number | ((prev: number) => number), targetDocId?: string) => {
      const id = targetDocId || activeDocIdRef.current;
      if (!id) return;
      setCamerasByDocId((prev) => {
        const cur = prev[id] || { mode: 'custom' as const, percent: 75 };
        const val = typeof next === 'function' ? next(cur.percent) : next;
        if (cur.percent === val && cur.mode === 'custom') return prev;
        return { ...prev, [id]: { ...cur, mode: 'custom', percent: val } };
      });
    },
    []
  );
  const [sheetSizeOpen, setSheetSizeOpen] = useState(false);
  const [sheetModalMode, setSheetModalMode] = useState<'resize' | 'new'>('resize');

  // Local folder handles (Express server path OR browser FileSystemDirectoryHandle)
  const [serverPhotosDir, setServerPhotosDir] = useState<string | null>(null);
  const [photoDirHandle, setPhotoDirHandle] = useState<FileSystemDirectoryHandle | null>(null);
  const [photoFolderName, setPhotoFolderName] = useState<string | null>(null);
  // Isolated photo folder state for System Auto Album (never pollutes Workspace Bottom Images tab)
  const [systemAutoPhotos, setSystemAutoPhotos] = useState<PhotoItem[]>([]);
  const [systemAutoFolderName, setSystemAutoFolderName] = useState<string | null>(null);
  const [systemAutoFolderPath, setSystemAutoFolderPath] = useState<string | null>(null);
  const recordBgHistoryRef = useRef<
    | ((
        prevSnap: { name: string; bgColor?: string; bgGradient?: string; bgImageSrc?: string } | null,
        nextSnap: { name: string; bgColor?: string; bgGradient?: string; bgImageSrc?: string }
      ) => void)
    | null
  >(null);
  const [psdFolderName, setPsdFolderName] = useState<string | null>(null);
  const [layoutsFolderName, setLayoutsFolderName] = useState<string | null>(null);
  const [isIndexingPsd, setIsIndexingPsd] = useState(false);
  const [isIndexingLayouts, setIsIndexingLayouts] = useState(false);
  const [indexProgress, setIndexProgress] = useState<{ done: number; total: number } | null>(null);
  const [isMoving, setIsMoving] = useState(false);
  const [isExporting, setIsExporting] = useState<'psd' | 'jpg' | null>(null);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportDir, setExportDir] = useState<string>(() => {
    try {
      return localStorage.getItem('rapidalbum_export_dir') || '';
    } catch {
      return '';
    }
  });

  const [hueSatModal, setHueSatModal] = useState<{
    open: boolean;
    layerId: string | null;
    orig: HueSaturationAdjustment;
  }>({
    open: false,
    layerId: null,
    orig: { hue: 0, saturation: 0, lightness: 0, colorize: false },
  });

  const [folderModal, setFolderModal] = useState<{
    open: boolean;
    mode: 'photos' | 'system_photos' | 'psds' | 'layouts' | 'assets' | 'export';
    title: string;
    assetCategory?: AssetCategory;
  }>({ open: false, mode: 'photos', title: 'Select Folder' });

  const [contextMenu, setContextMenu] = useState<ContextMenuState>({
    visible: false,
    x: 0,
    y: 0,
    layerId: null,
    stackedLayerIds: [],
  });
  const [reMaskPopup, setReMaskPopup] = useState<{
    open: boolean;
    x: number;
    y: number;
    targetLayerId: string | null;
    targetName: string;
  }>({
    open: false,
    x: 160,
    y: 120,
    targetLayerId: null,
    targetName: '',
  });

  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const [controllerToast, setControllerToast] = useState<string | null>(null);
  const controllerToastTimerRef = useRef<number | null>(null);
  const showControllerToast = useCallback((text: string) => {
    setControllerToast(text);
    if (controllerToastTimerRef.current !== null) {
      window.clearTimeout(controllerToastTimerRef.current);
    }
    controllerToastTimerRef.current = window.setTimeout(() => {
      controllerToastTimerRef.current = null;
      setControllerToast(null);
    }, 2100);
  }, []);

  const pushToast = useCallback(
    (message: string, tone: ToastNotice['tone'] = 'info') => {
      const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3200);
    },
    []
  );
  pushToastRef.current = pushToast;

  // Non-blocking lightweight thumbnail queue for BOTH local File AND server images (huge lag fix!)
  const processedThumbIdsRef = useRef<Set<string>>(new Set());
  const thumbQueueRunningRef = useRef(false);
  useEffect(() => {
    const pending = photos.filter(
      (p) => p.thumbnailSrc === p.src && !processedThumbIdsRef.current.has(p.id)
    );
    if (pending.length === 0 || thumbQueueRunningRef.current) return;
    thumbQueueRunningRef.current = true;

    let cancelled = false;
    (async () => {
      const batch = pending.slice(0, 3);
      const updates = new Map<string, { thumbnailSrc: string; width: number; height: number }>();
      for (const item of batch) {
        if (cancelled) break;
        processedThumbIdsRef.current.add(item.id);
        try {
          let blob: Blob | null = item.file || null;
          if (!blob && item.src) {
            const resp = await fetch(item.src);
            if (resp.ok) blob = await resp.blob();
          }
          if (blob && !cancelled) {
            const res = await generateFastThumbnail(blob, 220);
            updates.set(item.id, res);
          }
        } catch {
          // leave original src fallback
        }
      }
      if (!cancelled && updates.size > 0) {
        setPhotos((prev) =>
          prev.map((p) => {
            const u = updates.get(p.id);
            if (!u) return p;
            const w = p.width || u.width;
            const h = p.height || u.height;
            return {
              ...p,
              thumbnailSrc: u.thumbnailSrc,
              width: w,
              height: h,
              isPortrait: h > w,
            };
          })
        );
      }
      thumbQueueRunningRef.current = false;
    })();

    return () => {
      cancelled = true;
      thumbQueueRunningRef.current = false;
    };
  }, [photos]);

  const photosById = useMemo(() => {
    const map = new Map<string, PhotoItem>();
    for (const p of photos) map.set(p.id, p);
    return map;
  }, [photos]);

  const assetsById = useMemo(() => {
    const map = new Map<string, StudioAsset>();
    for (const a of assets) map.set(a.id, a);
    return map;
  }, [assets]);

  // Used photos = (auto-placed \ manualUnused) ∪ manualUsed
  const usedPhotoIds = useMemo(() => {
    const used = new Set<string>();
    for (const layer of sheet.layers) {
      if (layer.type === 'clip_box' && layer.clippedPhoto?.photoId) {
        used.add(layer.clippedPhoto.photoId);
      } else if (layer.type === 'image' && layer.sourcePhotoId) {
        used.add(layer.sourcePhotoId);
      }
    }
    manualUnusedIds.forEach((id) => used.delete(id));
    manualUsedIds.forEach((id) => used.add(id));
    return used;
  }, [sheet.layers, manualUsedIds, manualUnusedIds]);

  const releasePhotoIdsFromManualUsed = useCallback((ids: Array<string | undefined | null>) => {
    const clean = ids.filter((id): id is string => Boolean(id));
    if (clean.length === 0) return;
    setManualUsedIds((prev) => {
      let changed = false;
      const next = new Set(prev);
      for (const id of clean) {
        if (next.delete(id)) changed = true;
      }
      return changed ? next : prev;
    });
  }, []);

  const handleMarkPhotosUsed = useCallback(
    (ids: string[], used: boolean) => {
      if (used) {
        setManualUsedIds((prev) => {
          const next = new Set(prev);
          ids.forEach((id) => next.add(id));
          return next;
        });
        setManualUnusedIds((prev) => {
          const next = new Set(prev);
          ids.forEach((id) => next.delete(id));
          return next;
        });
      } else {
        setManualUnusedIds((prev) => {
          const next = new Set(prev);
          ids.forEach((id) => next.add(id));
          return next;
        });
        setManualUsedIds((prev) => {
          const next = new Set(prev);
          ids.forEach((id) => next.delete(id));
          return next;
        });
      }
      pushToast(`Marked ${ids.length} photo(s) as ${used ? 'USED' : 'NOT USED'}.`, 'info');
    },
    [pushToast]
  );

  const selectedCounts = useMemo(() => {
    let portrait = 0;
    let landscape = 0;
    for (const id of selectedPhotoIds) {
      const p = photosById.get(id);
      if (!p) continue;
      if (p.isPortrait) portrait++;
      else landscape++;
    }
    return { portrait, landscape };
  }, [selectedPhotoIds, photosById]);

  const selectedLayer = useMemo(
    () => sheet.layers.find((l) => l.id === primarySelectedLayerId) || null,
    [sheet.layers, primarySelectedLayerId]
  );

  // 100-step labeled history helpers using lightweight shallow cloning
  const makeHistoryRecord = (snapshot: AlbumSheet, label: string) => ({
    id: `h-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    label,
    timestamp: Date.now(),
    sheet: shallowCloneSheet(snapshot),
  });

  const commitSnapshot = useCallback((snapshot: AlbumSheet, label = 'Edit Layer') => {
    setHistoryPast((prev) => [...prev.slice(-99), makeHistoryRecord(snapshot, label)]);
    setHistoryFuture([]);
  }, []);

  const commitHistoryNow = useCallback(() => {
    if (historySnapshotRef.current) {
      commitSnapshot(historySnapshotRef.current, 'Transform / Move');
      historySnapshotRef.current = null;
    }
  }, [commitSnapshot]);

  const mutateSheet = useCallback(
    (updater: (prev: AlbumSheet) => AlbumSheet, commitHistory = true, label = 'Document Edit') => {
      setSheet((prev) => {
        const next = updater(prev);
        if (next === prev) return prev;
        if (commitHistory) {
          setHistoryPast((past) => [...past.slice(-99), makeHistoryRecord(prev, label)]);
          setHistoryFuture([]);
          historySnapshotRef.current = null;
        } else if (!historySnapshotRef.current) {
          historySnapshotRef.current = shallowCloneSheet(prev);
        }
        return next.isDirty ? next : { ...next, isDirty: true };
      });
    },
    [setSheet]
  );

  const handleUndo = useCallback(() => {
    setHistoryPast((past) => {
      if (past.length === 0) return past;
      const previous = past[past.length - 1];
      setHistoryFuture((future) => [
        makeHistoryRecord(latestSheetRef.current, previous.label),
        ...future.slice(0, 99),
      ]);
      setSheet(previous.sheet);
      historySnapshotRef.current = null;
      return past.slice(0, -1);
    });
  }, [setSheet]);

  const handleRedo = useCallback(() => {
    setHistoryFuture((future) => {
      if (future.length === 0) return future;
      const next = future[0];
      setHistoryPast((past) => [
        ...past.slice(-99),
        makeHistoryRecord(latestSheetRef.current, next.label),
      ]);
      setSheet(next.sheet);
      historySnapshotRef.current = null;
      return future.slice(1);
    });
  }, [setSheet]);

  const handleJumpToPastHistory = useCallback(
    (index: number) => {
      setHistoryPast((past) => {
        if (index < 0 || index >= past.length) return past;
        const target = past[index];
        const movedToFuture = [
          ...past.slice(index + 1).reverse(),
          makeHistoryRecord(latestSheetRef.current, target.label),
        ];
        setHistoryFuture((future) => [...movedToFuture, ...future].slice(0, 100));
        setSheet(target.sheet);
        historySnapshotRef.current = null;
        return past.slice(0, index);
      });
    },
    [setSheet]
  );

  const handleJumpToFutureHistory = useCallback(
    (index: number) => {
      setHistoryFuture((future) => {
        if (index < 0 || index >= future.length) return future;
        const target = future[index];
        const movedToPast = [
          makeHistoryRecord(latestSheetRef.current, target.label),
          ...future.slice(0, index),
        ];
        setHistoryPast((past) => [...past, ...movedToPast].slice(-100));
        setSheet(target.sheet);
        historySnapshotRef.current = null;
        return future.slice(index + 1);
      });
    },
    [setSheet]
  );

  // Multi-layer selection handlers
  const handleSelectLayerCanvas = useCallback(
    (id: string | null, mode: 'single' | 'toggle' = 'single') => {
      setActiveGroupKey(null);
      setActiveGroupIds([]);
      setSelectedClipTarget('slot');
      if (id === null) {
        setSelectedLayerIds([]);
        return;
      }
      setSelectedLayerIds((prev) => {
        if (mode === 'toggle') {
          if (prev.includes(id)) return prev.filter((x) => x !== id);
          return [...prev, id];
        }
        return [id];
      });
      lastClickedLayerIdRef.current = id;
    },
    []
  );

  const handleSelectLayerPanel = useCallback(
    (id: string, mode: 'single' | 'toggle' | 'range') => {
      setActiveGroupKey(null);
      setActiveGroupIds([]);
      setSelectedClipTarget('slot');
      setSelectedLayerIds((prev) => {
        if (mode === 'single') return [id];
        if (mode === 'toggle') {
          if (prev.includes(id)) return prev.filter((x) => x !== id);
          return [...prev, id];
        }
        if (mode === 'range' && lastClickedLayerIdRef.current) {
          const display = [...latestSheetRef.current.layers].reverse();
          const a = display.findIndex((l) => l.id === lastClickedLayerIdRef.current);
          const b = display.findIndex((l) => l.id === id);
          if (a !== -1 && b !== -1) {
            const [s, e] = a < b ? [a, b] : [b, a];
            const rangeIds = display.slice(s, e + 1).map((l) => l.id);
            return Array.from(new Set([...prev, ...rangeIds]));
          }
        }
        return [id];
      });
      lastClickedLayerIdRef.current = id;
    },
    []
  );

  const handleSelectClipPhoto = useCallback((slotId: string) => {
    setActiveGroupKey(null);
    setActiveGroupIds([]);
    setSelectedLayerIds([slotId]);
    setSelectedClipTarget('photo');
    lastClickedLayerIdRef.current = slotId;
  }, []);

  const handleSelectGroup = useCallback((groupKey: string | null, layerIds: string[]) => {
    if (!groupKey || layerIds.length === 0) {
      setActiveGroupKey(null);
      setActiveGroupIds([]);
      return;
    }
    setCropEditLayerId(null);
    setSelectedClipTarget('slot');
    setActiveGroupKey(groupKey);
    setActiveGroupIds(layerIds);
    setSelectedLayerIds(layerIds);
  }, []);

  const handleTransformGroup = useCallback(
    (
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
      commitHistory = false
    ) => {
      const updateMap = new Map(updates.map((u) => [u.id, u]));
      mutateSheet(
        (prev) => ({
          ...prev,
          layers: prev.layers.map((l) => {
            const u = updateMap.get(l.id);
            if (!u || l.type === 'background') return l;
            return {
              ...l,
              x: u.x,
              y: u.y,
              width: u.width,
              height: u.height,
              ...(u.fontSize !== undefined ? { fontSize: u.fontSize } : {}),
              ...(u.textScaleX !== undefined ? { textScaleX: u.textScaleX } : {}),
              ...(u.textScaleY !== undefined ? { textScaleY: u.textScaleY } : {}),
              shapeModified: true,
              ...(u.lockedRect && l.clippedPhoto
                ? {
                    clippedPhoto: {
                      ...l.clippedPhoto,
                      lockedRect: u.lockedRect,
                    },
                  }
                : {}),
            };
          }),
        }),
        commitHistory
      );
    },
    [mutateSheet]
  );

  const isShapeAttrPatch = (patch: Partial<AlbumLayer>) =>
    patch.x !== undefined ||
    patch.y !== undefined ||
    patch.width !== undefined ||
    patch.height !== undefined ||
    patch.rotation !== undefined ||
    patch.cornerRadius !== undefined ||
    patch.maskShape !== undefined ||
    patch.shapeFillColor !== undefined ||
    patch.boxFillColor !== undefined;

  const isDynamicClipBoxName = (name?: string): boolean => {
    const trimmedUpper = (name || '').trim().toUpperCase();
    return (
      trimmedUpper === 'RAPID_CLIP_BOX' ||
      trimmedUpper === 'RAPID_CLIP_BOX_V' ||
      trimmedUpper.startsWith('RAPID_CLIP_BOX_') ||
      trimmedUpper.startsWith('RAPID_CLIP_BOX ')
    );
  };

  const handleUpdateLayer = useCallback(
    (id: string, patch: Partial<AlbumLayer>, commitHistory = false) => {
      const markShape = isShapeAttrPatch(patch);
      mutateSheet(
        (prev) => ({
          ...prev,
          layers: prev.layers.map((l) => {
            if (l.id !== id) return l;
            // Reactive Name-Driven Clipping Container (preserves original type, stroke, radius & mask!)
            let reactiveClipPatch: Partial<AlbumLayer> = {};
            if (patch.name !== undefined) {
              const trimmedUpper = patch.name.trim().toUpperCase();
              const isClipName = isDynamicClipBoxName(patch.name);
              reactiveClipPatch = {
                isClipContainer: isClipName,
                ...(isClipName && trimmedUpper.includes('_V')
                  ? { slotOrientation: 'portrait' as const }
                  : {}),
              };
            }
            return {
              ...l,
              ...patch,
              ...reactiveClipPatch,
              ...(markShape && l.type !== 'background' ? { shapeModified: true } : {}),
            };
          }),
        }),
        commitHistory
      );
    },
    [mutateSheet]
  );

  const handleMoveLayersBatch = useCallback(
    (moves: Array<{ id: string; x: number; y: number }>, commitHistory = false) => {
      const moveMap = new Map(moves.map((m) => [m.id, m]));
      mutateSheet(
        (prev) => ({
          ...prev,
          layers: prev.layers.map((l) => {
            const m = moveMap.get(l.id);
            return m
              ? {
                  ...l,
                  x: m.x,
                  y: m.y,
                  ...(l.type !== 'background' ? { shapeModified: true } : {}),
                }
              : l;
          }),
        }),
        commitHistory
      );
    },
    [mutateSheet]
  );

  const handleUpdateSelectedLayers = useCallback(
    (patch: Partial<AlbumLayer>, commitHistory = false) => {
      if (selectedLayerIds.length === 0) return;
      const selSet = new Set(selectedLayerIds);
      const markShape = isShapeAttrPatch(patch);
      mutateSheet(
        (prev) => ({
          ...prev,
          layers: prev.layers.map((l) => {
            if (!selSet.has(l.id)) return l;
            if (l.type === 'background' && patch.cornerRadius !== undefined) return l;
            return {
              ...l,
              ...patch,
              ...(markShape && l.type !== 'background' ? { shapeModified: true } : {}),
            };
          }),
        }),
        commitHistory
      );
    },
    [mutateSheet, selectedLayerIds]
  );

  const handleUpdateStroke = useCallback(
    (patch: Partial<AlbumLayer['stroke']>, commitHistory = false) => {
      if (selectedLayerIds.length === 0) return;
      const selSet = new Set(selectedLayerIds);
      mutateSheet(
        (prev) => ({
          ...prev,
          layers: prev.layers.map((l) =>
            selSet.has(l.id) && l.type !== 'background'
              ? { ...l, stroke: { ...l.stroke, ...patch }, effectsModified: true }
              : l
          ),
        }),
        commitHistory
      );
    },
    [mutateSheet, selectedLayerIds]
  );

  const handleUpdateShadow = useCallback(
    (patch: Partial<AlbumLayer['shadow']>, commitHistory = false) => {
      if (selectedLayerIds.length === 0) return;
      const selSet = new Set(selectedLayerIds);
      mutateSheet(
        (prev) => ({
          ...prev,
          layers: prev.layers.map((l) =>
            selSet.has(l.id) && l.type !== 'background'
              ? { ...l, shadow: { ...l.shadow, ...patch }, effectsModified: true }
              : l
          ),
        }),
        commitHistory
      );
    },
    [mutateSheet, selectedLayerIds]
  );

  const handleUpdateColorOverlay = useCallback(
    (patch: Partial<LayerColorOverlay>, commitHistory = false) => {
      if (selectedLayerIds.length === 0) return;
      const selSet = new Set(selectedLayerIds);
      mutateSheet(
        (prev) => ({
          ...prev,
          layers: prev.layers.map((l) => {
            if (!selSet.has(l.id)) return l;
            const base: LayerColorOverlay = l.colorOverlay || {
              enabled: false,
              color: '#e5a93c',
              opacity: 100,
              blendMode: 'normal',
            };
            return { ...l, colorOverlay: { ...base, ...patch }, effectsModified: true };
          }),
        }),
        commitHistory
      );
    },
    [mutateSheet, selectedLayerIds]
  );

  const handleReorderLayer = useCallback(
    (sourceId: string, targetId: string) => {
      mutateSheet((prev) => {
        const layers = [...prev.layers];
        const fromIdx = layers.findIndex((l) => l.id === sourceId);
        const toIdx = layers.findIndex((l) => l.id === targetId);
        if (fromIdx === -1 || toIdx === -1 || layers[fromIdx].type === 'background') return prev;
        const targetGroupPath = layers[toIdx].psdGroupPath;
        const [moved] = layers.splice(fromIdx, 1);
        const syncedMoved: AlbumLayer = {
          ...moved,
          psdGroupPath: targetGroupPath ? [...targetGroupPath] : undefined,
        };
        layers.splice(Math.max(1, toIdx), 0, syncedMoved);
        return { ...prev, layers };
      }, true);
    },
    [mutateSheet]
  );

  // Full Photoshop-style Group / Folder & Layer Tree Drag-and-Drop Reordering
  const handleReorderTree = useCallback(
    (
      drag: { kind: 'layer'; id: string } | { kind: 'group'; groupKey: string },
      drop:
        | { kind: 'layer'; id: string; position: 'above' | 'below' }
        | { kind: 'group'; groupKey: string; position: 'above' | 'below' | 'inside' }
    ) => {
      mutateSheet((prev) => {
        const layers = [...prev.layers];
        const matchesGroup = (l: AlbumLayer, key: string) => {
          const path = l.psdGroupPath || [];
          const joined = path.join('/');
          return joined === key || joined.startsWith(`${key}/`);
        };
        // Guard against dropping a parent group inside itself or any descendant group
        if (
          drag.kind === 'group' &&
          drop.kind === 'group' &&
          (drop.groupKey === drag.groupKey || drop.groupKey.startsWith(`${drag.groupKey}/`))
        ) {
          return prev;
        }

        // Extract moving block (preserving internal bottom-to-top Z-order)
        let movedBlock: AlbumLayer[] = [];
        const remaining: AlbumLayer[] = [];
        for (const l of layers) {
          const isMoving =
            drag.kind === 'layer'
              ? l.id === drag.id && l.type !== 'background'
              : matchesGroup(l, drag.groupKey) && l.type !== 'background';
          if (isMoving) movedBlock.push(l);
          else remaining.push(l);
        }
        if (movedBlock.length === 0) return prev;

        // Determine new parent group path & insertion index (layers array is bottom-to-top!)
        let newParentPath: string[] = [];
        let insertIdx = remaining.length;

        if (drop.kind === 'layer') {
          const tIdx = remaining.findIndex((l) => l.id === drop.id);
          if (tIdx === -1) return prev;
          newParentPath = remaining[tIdx].psdGroupPath ? [...remaining[tIdx].psdGroupPath!] : [];
          // Panel renders reversed: visual 'above' = higher index (tIdx + 1), visual 'below' = lower index (tIdx)
          insertIdx = drop.position === 'above' ? tIdx + 1 : Math.max(1, tIdx);
        } else {
          const targetSegs = drop.groupKey.split('/');
          const groupIndices = remaining
            .map((l, idx) => (matchesGroup(l, drop.groupKey) ? idx : -1))
            .filter((idx) => idx >= 0);
          if (groupIndices.length === 0) return prev;
          const minIdx = groupIndices[0];
          const maxIdx = groupIndices[groupIndices.length - 1];
          if (drop.position === 'inside') {
            newParentPath = targetSegs;
            insertIdx = maxIdx + 1;
          } else if (drop.position === 'above') {
            newParentPath = targetSegs.slice(0, -1);
            insertIdx = maxIdx + 1;
          } else {
            newParentPath = targetSegs.slice(0, -1);
            insertIdx = Math.max(1, minIdx);
          }
        }

        // Remap psdGroupPath cleanly for moved layer or moved group (+ its nested sub-groups!)
        movedBlock = movedBlock.map((l) => {
          if (drag.kind === 'layer') {
            return {
              ...l,
              psdGroupPath: newParentPath.length > 0 ? [...newParentPath] : undefined,
            };
          }
          const origSegs = l.psdGroupPath || [];
          const dragSegs = drag.groupKey.split('/');
          const relSuffix = origSegs.slice(dragSegs.length - 1);
          const nextPath = [...newParentPath, ...relSuffix];
          return {
            ...l,
            psdGroupPath: nextPath.length > 0 ? nextPath : undefined,
          };
        });

        // Never place anything below the background layer (index 0)
        const minAllowed = remaining[0]?.type === 'background' ? 1 : 0;
        const safeIdx = Math.max(minAllowed, Math.min(remaining.length, insertIdx));
        remaining.splice(safeIdx, 0, ...movedBlock);
        return { ...prev, layers: remaining };
      }, true);
    },
    [mutateSheet]
  );

  const handleSetLayersLabelColor = useCallback(
    (layerIds: string[], color: LayerLabelColor) => {
      if (layerIds.length === 0) return;
      const targetSet = new Set(layerIds);
      const nextColor = color === 'none' ? undefined : color;
      mutateSheet(
        (prev) => ({
          ...prev,
          layers: prev.layers.map((l) =>
            targetSet.has(l.id) ? { ...l, labelColor: nextColor } : l
          ),
        }),
        true
      );
    },
    [mutateSheet]
  );

  // Brush & Eraser stroke handler:
  // - Draws DIRECTLY onto selected normal layers (brush layers OR non-shape, non-smart-object image layers)
  // - Even after an image is clipped above a brushed layer, selecting it lets you keep brushing/erasing!
  // - Only creates a NEW Brush Layer (strictly ABOVE selected layer) when selected is Shape, Smart Object, Background, Text, or none.
  const handleAddBrushStroke = useCallback(
    (stroke: BrushStrokePath) => {
      mutateSheet((prev) => {
        const active = prev.layers.find((l) => l.id === primarySelectedLayerId);

        // Case 1: Selected layer is a Brush layer -> always draw/erase directly on it!
        if (active && active.type === 'brush' && !active.locked) {
          return {
            ...prev,
            layers: prev.layers.map((l) =>
              l.id === active.id
                ? { ...l, brushStrokes: [...(l.brushStrokes || []), stroke] }
                : l
            ),
          };
        }

        // Case 2: Selected layer is a normal raster Image layer (not Shape, not Smart Object) -> draw/erase directly on it!
        if (
          active &&
          active.type === 'image' &&
          !active.isShapeLayer &&
          !active.isSmartObject &&
          !active.locked
        ) {
          const cx = active.x + active.width / 2;
          const cy = active.y + active.height / 2;
          const rad = (-(active.rotation || 0) * Math.PI) / 180;
          const cos = Math.cos(rad);
          const sin = Math.sin(rad);
          const localStroke: BrushStrokePath = {
            ...stroke,
            points: stroke.points.map((p) => {
              let tx = p.x;
              let ty = p.y;
              if (active.rotation) {
                const dx = p.x - cx;
                const dy = p.y - cy;
                tx = cx + dx * cos - dy * sin;
                ty = cy + dx * sin + dy * cos;
              }
              return { x: tx - active.x, y: ty - active.y };
            }),
          };
          return {
            ...prev,
            layers: prev.layers.map((l) =>
              l.id === active.id
                ? { ...l, brushStrokes: [...(l.brushStrokes || []), localStroke] }
                : l
            ),
          };
        }

        // Case 3: Shape layer, Smart Object, Background, Text, or nothing selected -> create NEW Brush layer strictly ABOVE selected!
        if (stroke.isEraser) return prev;
        const brushLayer: AlbumLayer = {
          id: `brush-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          name: 'Brush Layer',
          type: 'brush',
          x: 0,
          y: 0,
          width: prev.spec.workWidth,
          height: prev.spec.workHeight,
          ...DEFAULT_LAYER_STYLE,
          brushStrokes: [stroke],
        };
        setSelectedLayerIds([brushLayer.id]);
        setSelectedClipTarget('slot');
        return {
          ...prev,
          layers: insertAboveSelected(prev.layers, [brushLayer], primarySelectedLayerId),
        };
      }, true);
    },
    [mutateSheet, primarySelectedLayerId]
  );

  const handleAddMaskBrushStroke = useCallback(
    (layerId: string, stroke: BrushStrokePath, target: 'slot' | 'photo' = 'slot') => {
      mutateSheet(
        (prev) => ({
          ...prev,
          layers: prev.layers.map((l) => {
            if (l.id !== layerId) return l;
            if (target === 'photo' && l.type === 'clip_box' && l.clippedPhoto) {
              const pm = l.photoMask || { enabled: true, inverted: false, strokes: [] };
              return {
                ...l,
                photoMask: {
                  ...pm,
                  enabled: true,
                  modified: true,
                  strokes: [...pm.strokes, stroke],
                },
              };
            }
            return {
              ...l,
              hasLayerMask: true,
              maskModified: true,
              maskBrushStrokes: [...(l.maskBrushStrokes || []), stroke],
            };
          }),
        }),
        true
      );
    },
    [mutateSheet]
  );

  // Real Photoshop Layer Mask: Click = Reveal-All (White, brush black) | Alt+Click = Hide-All (Black, brush white)
  // Masks ONLY the targeted layer (when clipped photo is selected, hides ONLY the photo — box underneath stays visible!).
  const handleAddLayerMaskWithBrush = useCallback(
    (inverted = false) => {
      if (!primarySelectedLayerId) return;
      const target = sheet.layers.find((l) => l.id === primarySelectedLayerId);
      if (!target || target.type === 'background') return;

      if (target.type === 'clip_box' && target.clippedPhoto && selectedClipTarget === 'photo') {
        handleUpdateLayer(
          primarySelectedLayerId,
          {
            photoMask: {
              enabled: true,
              inverted,
              strokes: [],
              modified: true,
            },
          },
          true
        );
        setBrushSettings((prev) => ({ ...prev, color: inverted ? '#ffffff' : '#000000' }));
        setTool('brush');
        pushToast(
          inverted
            ? 'Photo Hide-All Mask (Alt+Mask) added — paint WHITE to reveal photo only!'
            : 'Photo Layer Mask added — paint BLACK to hide photo only!',
          'success'
        );
        return;
      }

      handleUpdateLayer(
        primarySelectedLayerId,
        {
          hasLayerMask: true,
          layerMaskEnabled: true,
          layerMaskLinked: true,
          maskModified: true,
          layerMaskInverted: inverted,
          maskBrushStrokes: [],
        },
        true
      );
      setActiveEditTarget('mask');
      setBrushSettings((prev) => ({ ...prev, color: inverted ? '#ffffff' : '#000000' }));
      setTool('brush');
      pushToast(
        inverted
          ? 'Hide-All Mask (Alt+Mask) added — paint WHITE to reveal!'
          : 'Layer Mask added — paint BLACK to hide, WHITE to reveal.',
        'success'
      );
    },
    [handleUpdateLayer, primarySelectedLayerId, pushToast, selectedClipTarget, sheet.layers]
  );

  const handleAddCustomBrushes = useCallback(
    (files: FileList) => {
      const pngs = Array.from(files).filter((f) => /\.png$/i.test(f.name) || f.type === 'image/png');
      if (pngs.length === 0) return;
      pngs.forEach((file) => {
        const reader = new FileReader();
        reader.onload = () => {
          const src = String(reader.result || '');
          if (!src) return;
          const id = `cbr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          const cleanName = file.name.replace(/\.png$/i, '');
          setCustomBrushes((prev) => [...prev, { id, name: cleanName, src }]);
          setBrushSettings((prev) => ({
            ...prev,
            presetId: 'custom',
            customBrushId: id,
            customBrushSrc: src,
            customBrushName: cleanName,
          }));
        };
        reader.readAsDataURL(file);
      });
      pushToast(`Loaded ${pngs.length} PNG brush tip(s).`, 'success');
    },
    [pushToast]
  );

  const handleDeleteCustomBrush = useCallback((id: string) => {
    setCustomBrushes((prev) => prev.filter((b) => b.id !== id));
    setBrushSettings((prev) =>
      prev.customBrushId === id
        ? {
            ...prev,
            presetId: 'soft-round',
            customBrushId: undefined,
            customBrushSrc: undefined,
            customBrushName: undefined,
          }
        : prev
    );
  }, []);

  const handleSelectEditTarget = useCallback(
    (layerId: string, target: 'layer' | 'mask') => {
      setSelectedLayerIds([layerId]);
      setSelectedClipTarget('slot');
      setActiveEditTarget(target);
      lastClickedLayerIdRef.current = layerId;
      if (target === 'mask') {
        const l = sheet.layers.find((x) => x.id === layerId);
        const isInverted = Boolean(l?.layerMaskInverted);
        setBrushSettings((prev) => ({
          ...prev,
          color: l?.layerMaskSrc ? '#ffffff' : isInverted ? '#ffffff' : '#000000',
        }));
        setTool('brush');
      }
    },
    [sheet.layers]
  );

  const handleSelectMaskTarget = useCallback(
    (layerId: string, target: 'slot' | 'photo') => {
      setSelectedLayerIds([layerId]);
      setSelectedClipTarget(target);
      setActiveEditTarget('mask');
      lastClickedLayerIdRef.current = layerId;
      const l = sheet.layers.find((x) => x.id === layerId);
      const isInverted =
        target === 'photo' ? Boolean(l?.photoMask?.inverted) : Boolean(l?.layerMaskInverted);
      setBrushSettings((prev) => ({
        ...prev,
        color: target === 'slot' && l?.layerMaskSrc ? '#ffffff' : isInverted ? '#ffffff' : '#000000',
      }));
      setTool('brush');
      pushToast(
        target === 'slot' && l?.layerMaskSrc
          ? 'BG Mask active — paint WHITE to restore areas, BLACK to hide (press X to swap).'
          : isInverted
          ? 'Mask active — paint WHITE to reveal (press X to toggle Black/White).'
          : 'Mask active — paint BLACK to hide (press X to toggle Black/White).',
        'info'
      );
    },
    [pushToast, sheet.layers]
  );

  const handleSaveStudioSettings = useCallback(
    (next: StudioSettings) => {
      setStudioSettings(next);
      document.documentElement.setAttribute('data-theme', next.theme);
      applyThemeColors(resolveActiveThemeColors(next));
      applyUiFontSize(next.uiFontSize);
      persistStudioSettings(next);
      syncControllerConfig(next);
      // Immediately reload all configured default paths without requiring restart
      loadAllDefaultsRef.current?.(next.defaultPaths, true);
      pushToast('Studio settings saved & synced.', 'success');
    },
    [persistStudioSettings, pushToast, syncControllerConfig]
  );

  const activeThemeColors = useMemo(
    () => resolveActiveThemeColors(studioSettings),
    [studioSettings]
  );

  const handleNewEmptyLayer = useCallback(() => {
    const layer: AlbumLayer = {
      id: `brush-${Date.now()}`,
      name: `Layer ${sheet.layers.length}`,
      type: 'brush',
      x: 0,
      y: 0,
      width: sheet.spec.workWidth,
      height: sheet.spec.workHeight,
      ...DEFAULT_LAYER_STYLE,
      brushStrokes: [],
    };
    mutateSheet(
      (prev) => ({
        ...prev,
        layers: insertAboveSelected(prev.layers, [layer], primarySelectedLayerId),
      }),
      true
    );
    setSelectedLayerIds([layer.id]);
    setSelectedClipTarget('slot');
  }, [
    mutateSheet,
    primarySelectedLayerId,
    sheet.layers.length,
    sheet.spec.workHeight,
    sheet.spec.workWidth,
  ]);

  const handleAlignLayer = useCallback(
    (dir: 'left' | 'centerH' | 'right' | 'top' | 'centerV' | 'bottom') => {
      const isGroupSelected = activeGroupIds.length > 0 && activeGroupKey !== null;
      const targetIds = isGroupSelected ? activeGroupIds : selectedLayerIds;
      if (targetIds.length === 0) return;
      const selSet = new Set(targetIds);

      mutateSheet((prev) => {
        const { workWidth, workHeight } = prev.spec;

        if (isGroupSelected) {
          // Exact Photoshop 2025 Group Alignment: move the entire group as ONE solid unit!
          let minX = Infinity;
          let minY = Infinity;
          let maxX = -Infinity;
          let maxY = -Infinity;
          for (const l of prev.layers) {
            if (!selSet.has(l.id) || !l.visible || l.type === 'background') continue;
            minX = Math.min(minX, l.x);
            minY = Math.min(minY, l.y);
            maxX = Math.max(maxX, l.x + l.width);
            maxY = Math.max(maxY, l.y + l.height);
          }
          if (!isFinite(minX)) return prev;

          const groupW = maxX - minX;
          const groupH = maxY - minY;
          let dx = 0;
          let dy = 0;
          if (dir === 'left') dx = Math.round(-minX);
          else if (dir === 'centerH') dx = Math.round((workWidth - groupW) / 2 - minX);
          else if (dir === 'right') dx = Math.round(workWidth - maxX);
          else if (dir === 'top') dy = Math.round(-minY);
          else if (dir === 'centerV') dy = Math.round((workHeight - groupH) / 2 - minY);
          else if (dir === 'bottom') dy = Math.round(workHeight - maxY);

          if (dx === 0 && dy === 0) return prev;
          return {
            ...prev,
            layers: prev.layers.map((l) => {
              if (!selSet.has(l.id) || l.type === 'background') return l;
              const nextLayer: AlbumLayer = { ...l, x: l.x + dx, y: l.y + dy };
              if (l.type === 'clip_box' && l.clippedPhoto?.lockedRect) {
                nextLayer.clippedPhoto = {
                  ...l.clippedPhoto,
                  lockedRect: {
                    ...l.clippedPhoto.lockedRect,
                    x: l.clippedPhoto.lockedRect.x + dx,
                    y: l.clippedPhoto.lockedRect.y + dy,
                  },
                };
              }
              return nextLayer;
            }),
          };
        }

        // Multiple ungrouped layers (Ctrl+Click): align relative to the selection's combined bounds (PS 2025)
        const targets = prev.layers.filter((l) => selSet.has(l.id) && l.type !== 'background');
        if (targets.length === 0) return prev;
        let refMinX = 0;
        let refMinY = 0;
        let refMaxX = workWidth;
        let refMaxY = workHeight;
        if (targets.length >= 2) {
          refMinX = Math.min(...targets.map((l) => l.x));
          refMinY = Math.min(...targets.map((l) => l.y));
          refMaxX = Math.max(...targets.map((l) => l.x + l.width));
          refMaxY = Math.max(...targets.map((l) => l.y + l.height));
        }
        const refCenterX = (refMinX + refMaxX) / 2;
        const refCenterY = (refMinY + refMaxY) / 2;

        return {
          ...prev,
          layers: prev.layers.map((l) => {
            if (!selSet.has(l.id) || l.type === 'background') return l;
            if (dir === 'left') return { ...l, x: Math.round(refMinX) };
            if (dir === 'centerH') return { ...l, x: Math.round(refCenterX - l.width / 2) };
            if (dir === 'right') return { ...l, x: Math.round(refMaxX - l.width) };
            if (dir === 'top') return { ...l, y: Math.round(refMinY) };
            if (dir === 'centerV') return { ...l, y: Math.round(refCenterY - l.height / 2) };
            if (dir === 'bottom') return { ...l, y: Math.round(refMaxY - l.height) };
            return l;
          }),
        };
      }, true);
    },
    [activeGroupIds, activeGroupKey, mutateSheet, selectedLayerIds]
  );

  const handleAddTextLayer = useCallback(() => {
    const newLayer = createTextLayer(
      'Text Layer',
      'Your Text',
      Math.round(sheet.spec.workWidth / 2 - 210),
      Math.round(sheet.spec.workHeight / 2 - 40),
      420,
      80,
      { fontSize: 48, textColor: '#18181b' }
    );
    mutateSheet(
      (prev) => ({
        ...prev,
        layers: insertAboveSelected(prev.layers, [newLayer], primarySelectedLayerId),
      }),
      true
    );
    setActiveGroupKey(null);
    setActiveGroupIds([]);
    setSelectedLayerIds([newLayer.id]);
    setSelectedClipTarget('slot');
    setTool('text');
  }, [mutateSheet, primarySelectedLayerId, sheet.spec.workHeight, sheet.spec.workWidth]);

  // Exact JSX Captions menu handler
  const handleAddCaption = useCallback(
    (text: string) => {
      const w = Math.min(sheet.spec.workWidth - 80, Math.max(360, Math.round(text.length * 24)));
      const h = Math.max(76, Math.round(text.split('\n').length * 56 + 24));
      const newLayer = createTextLayer(
        text.slice(0, 28) || 'Caption',
        text,
        Math.round(sheet.spec.workWidth / 2 - w / 2),
        Math.round(sheet.spec.workHeight / 2 - h / 2),
        w,
        h,
        { fontSize: 40, textColor: '#18181b' }
      );
      mutateSheet(
        (prev) => ({
          ...prev,
          layers: insertAboveSelected(prev.layers, [newLayer], primarySelectedLayerId),
        }),
        true
      );
      setActiveGroupKey(null);
      setActiveGroupIds([]);
      setSelectedLayerIds([newLayer.id]);
      setSelectedClipTarget('slot');
      setTool('text');
      pushToast(`Added caption: "${text.slice(0, 32)}"`, 'success');
    },
    [mutateSheet, primarySelectedLayerId, pushToast, sheet.spec.workHeight, sheet.spec.workWidth]
  );

  // Exact JSX Margin guides (addGuidesWithMargins): 1.0" top, bottom, left, right, center, center-1", center+1"
  const handleApplyMarginGuides = useCallback(() => {
    const { workWidth, workHeight, widthInches, heightInches } = sheet.spec;
    const gx = workWidth / Math.max(1, widthInches);
    const gy = workHeight / Math.max(1, heightInches);
    const now = Date.now();
    const guides = [
      { id: `gm-l-${now}`, orientation: 'v' as const, position: Math.round(1 * gx) },
      { id: `gm-r-${now}`, orientation: 'v' as const, position: Math.round(workWidth - 1 * gx) },
      { id: `gm-c-${now}`, orientation: 'v' as const, position: Math.round(workWidth / 2) },
      { id: `gm-cl-${now}`, orientation: 'v' as const, position: Math.round(workWidth / 2 - 1 * gx) },
      { id: `gm-cr-${now}`, orientation: 'v' as const, position: Math.round(workWidth / 2 + 1 * gx) },
      { id: `gm-t-${now}`, orientation: 'h' as const, position: Math.round(1 * gy) },
      { id: `gm-b-${now}`, orientation: 'h' as const, position: Math.round(workHeight - 1 * gy) },
    ];
    mutateSheet((prev) => ({ ...prev, guides }), true);
    setShowGuides(true);
    pushToast('Applied 1.0" Margin guides (7 guidelines).', 'success');
  }, [mutateSheet, pushToast, sheet.spec]);

  // Exact JSX Background Generator (Gradient, Split, Half)
  const handleGenerateBackground = useCallback(
    (mode: 'gradient' | 'split' | 'half') => {
      const w = Math.max(600, Math.round(sheet.spec.workWidth));
      const h = Math.max(200, Math.round(sheet.spec.workHeight));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
      const rnd = () => Math.round(Math.random() * 255);
      const rndLight = () => ({
        r: Math.round(180 + Math.random() * 60),
        g: Math.round(180 + Math.random() * 60),
        b: Math.round(180 + Math.random() * 60),
      });
      const rndCol = () => ({ r: rnd(), g: rnd(), b: rnd() });
      const opp = (c: { r: number; g: number; b: number }) => ({
        r: 255 - c.r,
        g: 255 - c.g,
        b: 255 - c.b,
      });
      const deep = (c: { r: number; g: number; b: number }, amt = 60) => ({
        r: clamp(c.r - amt, 0, 255),
        g: clamp(c.g - amt, 0, 255),
        b: clamp(c.b - amt, 0, 255),
      });
      const css = (c: { r: number; g: number; b: number }) => `rgb(${c.r}, ${c.g}, ${c.b})`;

      if (mode === 'gradient') {
        const cA = rndCol();
        const cB = rndCol();
        const grad = ctx.createLinearGradient(0, 0, w, 0);
        if (Math.random() < 0.4) {
          const cC = rndCol();
          grad.addColorStop(0, css(cA));
          grad.addColorStop(0.5, css(cB));
          grad.addColorStop(1, css(cC));
        } else {
          grad.addColorStop(0, css(cA));
          grad.addColorStop(1, css(cB));
        }
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      } else if (mode === 'split') {
        const base1 = rndLight();
        const base2 = opp(base1);
        const leftIsLight = Math.random() < 0.5;
        const cut = Math.round(w / 4);
        if (leftIsLight) {
          ctx.fillStyle = css(base1);
          ctx.fillRect(0, 0, cut, h);
          ctx.fillStyle = css(base2);
          ctx.fillRect(cut, 0, w - cut, h);
        } else {
          ctx.fillStyle = css(base2);
          ctx.fillRect(0, 0, w - cut, h);
          ctx.fillStyle = css(base1);
          ctx.fillRect(w - cut, 0, cut, h);
        }
      } else {
        const base1 = rndCol();
        const base2 = deep(base1, 60);
        const mid = Math.round(w / 2);
        ctx.fillStyle = css(base1);
        ctx.fillRect(0, 0, mid, h);
        ctx.fillStyle = css(base2);
        ctx.fillRect(mid, 0, w - mid, h);
      }

      const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
      const label = mode === 'gradient' ? 'Gradient' : mode === 'split' ? 'Split' : 'Half';
      mutateSheet(
        (prev) => ({
          ...prev,
          layers: prev.layers.map((l) =>
            l.type === 'background'
              ? {
                  ...l,
                  name: `new BG (${label})`,
                  bgImageSrc: dataUrl,
                  bgGradient: undefined,
                  bgModified: true,
                }
              : l
          ),
        }),
        true
      );
      pushToast(`Generated ${label} background.`, 'success');
    },
    [mutateSheet, pushToast, sheet.spec.workHeight, sheet.spec.workWidth]
  );

  const handleAddClipBox = useCallback(
    (orientation: 'portrait' | 'landscape') => {
      const w = orientation === 'portrait' ? 240 : 380;
      const h = orientation === 'portrait' ? 360 : 250;
      const count = sheet.layers.filter((l) => l.type === 'clip_box').length + 1;
      const layer: AlbumLayer = {
        id: `slot-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        name: orientation === 'portrait' ? `RAPID_CLIP_BOX_V_${count}` : `RAPID_CLIP_BOX_${count}`,
        type: 'clip_box',
        x: Math.round(sheet.spec.workWidth / 2 - w / 2),
        y: Math.round(sheet.spec.workHeight / 2 - h / 2),
        width: w,
        height: h,
        ...DEFAULT_LAYER_STYLE,
        slotOrientation: orientation,
        isShapeLayer: true,
        shapeFillColor: '#25252b',
        boxFillColor: '#25252b',
        clippedPhoto: null,
      };
      mutateSheet(
        (prev) => ({
          ...prev,
          layers: insertAboveSelected(prev.layers, [layer], primarySelectedLayerId),
        }),
        true
      );
      setSelectedLayerIds([layer.id]);
      setSelectedClipTarget('slot');
      pushToast(`Added ${orientation} placeholder (${layer.name})`, 'success');
    },
    [
      mutateSheet,
      primarySelectedLayerId,
      pushToast,
      sheet.layers,
      sheet.spec.workHeight,
      sheet.spec.workWidth,
    ]
  );

  // Left Toolbar Decor Box Layer — ALWAYS named literally "Decor" (never Decor1, Decor2...)!
  const handleAddDecorBox = useCallback(() => {
    const w = 320;
    const h = 240;
    const layer: AlbumLayer = {
      id: `decor-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: 'Decor',
      type: 'image',
      x: Math.round(sheet.spec.workWidth / 2 - w / 2),
      y: Math.round(sheet.spec.workHeight / 2 - h / 2),
      width: w,
      height: h,
      ...DEFAULT_LAYER_STYLE,
      isShapeLayer: true,
      shapeFillColor: '#e5a93c',
      boxFillColor: '#e5a93c',
    };
    mutateSheet(
      (prev) => ({
        ...prev,
        layers: insertAboveSelected(prev.layers, [layer], primarySelectedLayerId),
      }),
      true
    );
    setSelectedLayerIds([layer.id]);
    setSelectedClipTarget('slot');
    pushToast('Added Decor layer above selected layer.', 'success');
  }, [mutateSheet, primarySelectedLayerId, pushToast, sheet.spec.workHeight, sheet.spec.workWidth]);

  const handleSwitchDoc = useCallback((id: string) => {
    setActiveDocId(id);
    setHistoryPast([]);
    setHistoryFuture([]);
    historySnapshotRef.current = null;
    setSelectedLayerIds([]);
    setActiveGroupKey(null);
    setActiveGroupIds([]);
    setSelectedClipTarget('slot');
    setCropEditLayerId(null);
    setPFixInteractiveTool('none');
  }, []);

  const handleCreateNewEmptyPsd = useCallback(
    (title: string, spec: SheetSpec, bgColor: string, randomBg?: boolean) => {
      if (photoshopModeRef.current) {
        const cleanTitle = (title || `RS_${String(psSheetSeqRef.current).padStart(2, '0')}`)
          .replace(/\.psd$/i, '')
          .trim();
        psSheetSeqRef.current += 1;
        const baseDir = (serverPhotosDir || systemAutoFolderPath || '').replace(/[\\/]+$/, '');
        const sep = baseDir.includes('\\') ? '\\' : '/';
        const savePath = baseDir ? `${baseDir}${sep}Rapid Work${sep}${cleanTitle}.psd` : undefined;
        setPsModalDefaultTitle(undefined);
        void window.rapidElectron
          ?.runPhotoshopCommand?.({
            cmd: 'new_sheet',
            title: cleanTitle,
            widthIn: spec.widthInches,
            heightIn: spec.heightInches,
            dpi: spec.dpi,
            ...(savePath ? { savePath } : {}),
          })
          .then((res) => {
            if (res?.ok) {
              pushToast(
                `Photoshop: Created "${cleanTitle}" (${spec.widthInches}×${spec.heightInches} in @ ${spec.dpi} DPI)`,
                'success'
              );
              void refreshRapidWorkPsdsRef.current?.();
            } else {
              pushToast(res?.error || 'Could not create document in Adobe Photoshop 2025.', 'warning');
            }
          });
        return;
      }
      let baseLayer = createBaseBackgroundLayer(spec.workWidth, spec.workHeight, bgColor);
      let appliedBgName: string | null = null;
      if (randomBg) {
        const localBgs = assets.filter((a) => a.category === 'backgrounds' && a.isLocal);
        const bgPool =
          localBgs.length > 0
            ? localBgs
            : assets.filter((a) => a.category === 'backgrounds');
        if (bgPool.length > 0) {
          const picked = bgPool[Math.floor(Math.random() * bgPool.length)];
          appliedBgName = picked.name;
          baseLayer = {
            ...baseLayer,
            name: `Background — ${picked.name}`,
            bgColor: picked.bgColor || bgColor,
            bgGradient: picked.bgGradient,
            bgImageSrc: picked.isLocal ? picked.src : undefined,
            bgModified: true,
          };
        }
      }
      const blank: AlbumSheet = {
        id: `sheet-${Date.now()}`,
        title,
        spec,
        layers: [baseLayer],
        guides: [],
      };
      setDocs((prev) => {
        if (prev.length === 1 && isUntouchedBlankSheet(prev[0])) return [blank];
        return [...prev, blank];
      });
      setActiveDocId(blank.id);
      setHistoryPast([]);
      setHistoryFuture([]);
      historySnapshotRef.current = null;
      setSelectedLayerIds([]);
      setSelectedClipTarget('slot');
      setCropEditLayerId(null);
      setZoomMode('fit', blank.id);
      pushToast(
        appliedBgName
          ? `Created "${title}" with random BG "${appliedBgName}"`
          : `Created sheet "${title}" (${spec.widthInches}×${spec.heightInches} in @ ${spec.dpi} DPI)`,
        'success'
      );
    },
    [assets, pushToast, serverPhotosDir, setZoomMode, systemAutoFolderPath]
  );

  // Immediately close a document tab without prompting (used after Save / Don't Save & Close)
  const forceCloseDoc = useCallback((docId: string) => {
    setClosePromptDocId((cur) => (cur === docId ? null : cur));
    setDocs((prev) => {
      const closing = prev.find((d) => d.id === docId);
      if (closing && !closing.smartObjectSource) {
        const retainedUrls = new Set<string>(photosRef.current.map((p) => p.src));
        const collectUrls = (doc: AlbumSheet) => {
          for (const l of doc.layers) {
            for (const u of [
              l.imageSrc,
              l.nativeSrc,
              l.pfixOriginalSrc,
              l.pfixPreviewSrc,
              l.originalShapeSrc,
              l.bgImageSrc,
              l.layerMaskSrc,
              l.clippedPhoto?.src,
              l.clippedPhoto?.nativeSrc,
              l.clippedPhoto?.pfixOriginalSrc,
              l.clippedPhoto?.pfixPreviewSrc,
            ]) {
              if (u) retainedUrls.add(u);
            }
            if (l.smartObjectData) collectUrls(l.smartObjectData);
            if (l.clippedPhoto?.smartObjectData) collectUrls(l.clippedPhoto.smartObjectData);
          }
        };
        for (const d of prev) {
          if (d.id !== docId) collectUrls(d);
        }
        for (const l of closing.layers) {
          for (const u of [
            l.imageSrc,
            l.originalShapeSrc,
            l.bgImageSrc,
            l.layerMaskSrc,
            l.clippedPhoto?.src,
          ]) {
            if (u && u.startsWith('blob:') && !retainedUrls.has(u)) {
              try {
                URL.revokeObjectURL(u);
              } catch {
                // ignore
              }
            }
          }
        }
      }
      if (lastAppliedLayoutRef.current?.docId === docId) {
        lastAppliedLayoutRef.current = null;
      }
      const remaining = prev.filter((d) => d.id !== docId);
      if (remaining.length === 0) {
        setActiveDocId('');
        return [];
      }
      if (activeDocIdRef.current === docId) {
        setActiveDocId(remaining[remaining.length - 1].id);
      }
      return remaining;
    });
    setHistoryPast([]);
    setHistoryFuture([]);
    historySnapshotRef.current = null;
    setSelectedLayerIds([]);
    setSelectedClipTarget('slot');
    setCropEditLayerId(null);
    setCamerasByDocId((prev) => {
      if (!(docId in prev)) return prev;
      const next = { ...prev };
      delete next[docId];
      return next;
    });
    const mSession = manualAlbumSessionRef.current;
    if (mSession && mSession.activeDocId === docId && !mSession.buildingNext) {
      window.setTimeout(() => {
        advanceManualSessionRef.current?.(docId);
      }, 0);
    }
  }, []);

  // Guarded close (used by tab X button and Ctrl+W): prompts if sheet has unsaved * changes
  const handleCloseDoc = useCallback(
    (docId: string) => {
      const target = docsRef.current.find((d) => d.id === docId);
      if (!target || !target.isDirty) {
        forceCloseDoc(docId);
        return;
      }
      setClosePromptDocId(docId);
    },
    [forceCloseDoc]
  );

  const handleAddStandaloneMaskLayer = useCallback(
    (
      shape: AlbumLayer['maskShape'] = 'rounded',
      maskName = 'Mask Frame',
      maskUrl?: string,
      w = 420,
      h = 320,
      x?: number,
      y?: number
    ) => {
      const layer: AlbumLayer = {
        id: `slot-mask-${Date.now()}`,
        name: maskName,
        type: 'clip_box',
        x: Math.round((x ?? sheet.spec.workWidth / 2) - w / 2),
        y: Math.round((y ?? sheet.spec.workHeight / 2) - h / 2),
        width: w,
        height: h,
        ...DEFAULT_LAYER_STYLE,
        slotOrientation: h > w ? 'portrait' : 'landscape',
        isShapeLayer: false,
        shapeFillColor: maskUrl ? '#32323c' : '#25252b',
        maskShape: maskUrl ? 'none' : shape,
        maskUrl,
        boxFillColor: maskUrl ? '#32323c' : '#25252b',
        clippedPhoto: null,
      };
      mutateSheet(
        (prev) => ({
          ...prev,
          layers: insertAboveSelected(prev.layers, [layer], primarySelectedLayerId),
        }),
        true
      );
      setSelectedLayerIds([layer.id]);
      setSelectedClipTarget('slot');
      pushToast(`Added ${maskName} — double-click any photo to clip inside.`, 'success');
    },
    [mutateSheet, primarySelectedLayerId, pushToast, sheet.spec.workHeight, sheet.spec.workWidth]
  );

  const handleDuplicateSelected = useCallback(async () => {
    const curSheet = latestSheetRef.current;
    const primaryId = selectedLayerIds[selectedLayerIds.length - 1] || null;
    const activePts =
      selectionPath && selectionPath.length >= 3
        ? selectionPath
        : activeSelectionMask?.paths[0]?.points;

    // CASE A: Active selection exists -> "Layer Via Copy" copies ONLY pixels inside selection from active layer!
    if (activePts && activePts.length >= 3 && primaryId) {
      const target = curSheet.layers.find((l) => l.id === primaryId);
      if (target && target.type !== 'background') {
        const isClip = target.type === 'clip_box' && Boolean(target.clippedPhoto);
        const srcUrl = isClip
          ? target.clippedPhoto!.pfixPreviewSrc || target.clippedPhoto!.src
          : target.pfixPreviewSrc || target.imageSrc;

        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const p of activePts) {
          if (p.x < minX) minX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.x > maxX) maxX = p.x;
          if (p.y > maxY) maxY = p.y;
        }
        const pad = selectionFeather > 0 ? Math.ceil(selectionFeather * 2) + 2 : 0;
        const bx = Math.floor(minX) - pad;
        const by = Math.floor(minY) - pad;
        const bw = Math.max(4, Math.ceil(maxX - minX) + pad * 2);
        const bh = Math.max(4, Math.ceil(maxY - minY) + pad * 2);

        if (srcUrl) {
          const img = await new Promise<HTMLImageElement | null>((resolve) => {
            const el = new Image();
            if (!srcUrl.startsWith('blob:') && !srcUrl.startsWith('data:')) {
              el.crossOrigin = 'anonymous';
            }
            el.onload = () => resolve(el);
            el.onerror = () => resolve(null);
            el.src = srcUrl;
          });
          if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
            const sheetRect = isClip
              ? target.clippedPhoto!.lockedRect ||
                (() => {
                  const f = computeFittedImageRect(
                    target.clippedPhoto!.naturalWidth || img.naturalWidth,
                    target.clippedPhoto!.naturalHeight || img.naturalHeight,
                    target.width,
                    target.height,
                    target.clippedPhoto!.fitMode,
                    target.clippedPhoto!.scale,
                    target.clippedPhoto!.panX,
                    target.clippedPhoto!.panY
                  );
                  return {
                    x: target.x + f.offsetX,
                    y: target.y + f.offsetY,
                    width: f.drawW,
                    height: f.drawH,
                  };
                })()
              : { x: target.x, y: target.y, width: target.width, height: target.height };

            const scaleX = img.naturalWidth / Math.max(1, sheetRect.width);
            const scaleY = img.naturalHeight / Math.max(1, sheetRect.height);
            const cw = Math.max(4, Math.min(2400, Math.round(bw * Math.max(1, scaleX))));
            const ch = Math.max(4, Math.min(2400, Math.round(bh * Math.max(1, scaleY))));
            const sx = cw / bw;
            const sy = ch / bh;

            const out = document.createElement('canvas');
            out.width = cw;
            out.height = ch;
            const octx = out.getContext('2d');
            if (octx) {
              octx.save();
              if (selectionFeather > 0) {
                octx.filter = `blur(${Math.max(0.5, selectionFeather * sx).toFixed(1)}px)`;
              }
              octx.beginPath();
              activePts.forEach((p, i) => {
                const px = (p.x - bx) * sx;
                const py = (p.y - by) * sy;
                if (i === 0) octx.moveTo(px, py);
                else octx.lineTo(px, py);
              });
              octx.closePath();
              octx.fillStyle = '#ffffff';
              octx.fill();
              octx.filter = 'none';
              octx.globalCompositeOperation = 'source-in';
              octx.drawImage(
                img,
                (sheetRect.x - bx) * sx,
                (sheetRect.y - by) * sy,
                sheetRect.width * sx,
                sheetRect.height * sy
              );
              octx.restore();

              const newId = `copy-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
              const copyLayer: AlbumLayer = {
                id: newId,
                name: `${target.name} (Copy)`,
                type: 'image',
                x: bx,
                y: by,
                width: bw,
                height: bh,
                ...DEFAULT_LAYER_STYLE,
                opacity: 100,
                blendMode: 'normal',
                visible: true,
                imageSrc: out.toDataURL('image/png'),
                naturalWidth: cw,
                naturalHeight: ch,
                isShapeLayer: false,
              };
              mutateSheet(
                (prev) => ({
                  ...prev,
                  layers: insertAboveSelected(prev.layers, [copyLayer], target.id),
                }),
                true
              );
              setSelectedLayerIds([newId]);
              setSelectedClipTarget('slot');
              pushToast('Layer Via Copy created from active selection.', 'success');
              return;
            }
          }
        }
      }
    }

    // CASE B: Clipped photo specifically selected -> duplicate ONLY the clipped photo (NEVER duplicate base RAPID_CLIP_BOX!)
    if (selectedClipTarget === 'photo' && selectedLayerIds.length === 1 && primaryId) {
      const target = curSheet.layers.find((l) => l.id === primaryId);
      if (target && target.type === 'clip_box' && target.clippedPhoto) {
        const cp = target.clippedPhoto;
        const rect = cp.lockedRect || {
          x: target.x,
          y: target.y,
          width: target.width,
          height: target.height,
        };
        const newId = `photo-copy-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const photoCopy: AlbumLayer = {
          id: newId,
          name: `${target.name} Photo copy`,
          type: 'image',
          x: rect.x,
          y: rect.y,
          width: rect.width,
          height: rect.height,
          ...DEFAULT_LAYER_STYLE,
          opacity: target.opacity ?? 100,
          blendMode: target.blendMode || 'normal',
          visible: true,
          imageSrc: cp.pfixPreviewSrc || cp.src,
          naturalWidth: cp.naturalWidth,
          naturalHeight: cp.naturalHeight,
          isClippingMask: true,
          isShapeLayer: false,
        };
        mutateSheet(
          (prev) => ({
            ...prev,
            layers: insertAboveSelected(prev.layers, [photoCopy], target.id),
          }),
          true
        );
        setSelectedLayerIds([newId]);
        setSelectedClipTarget('slot');
        pushToast(`Duplicated photo "${photoCopy.name}" (base clip box untouched).`, 'success');
        return;
      }
    }

    // CASE C: Duplicate ONLY explicitly selected layer(s)
    if (selectedLayerIds.length === 0) return;
    const selSet = new Set(selectedLayerIds);
    mutateSheet((prev) => {
      const nextLayers = [...prev.layers];
      const newIds: string[] = [];
      for (let i = nextLayers.length - 1; i >= 0; i--) {
        const orig = nextLayers[i];
        if (!selSet.has(orig.id) || orig.type === 'background') continue;
        const clonedRaw = shallowCloneSheet({ ...prev, layers: [orig] }).layers[0];
        let linkedKey = orig.smartObjectKey;
        if (orig.isSmartObject && !linkedKey && orig.type !== 'clip_box') {
          linkedKey = `${prev.id}:${orig.id}:image`;
          nextLayers[i] = { ...orig, smartObjectKey: linkedKey };
        }
        let linkedClipKey = orig.clippedPhoto?.smartObjectKey;
        if (orig.type === 'clip_box' && orig.clippedPhoto?.isSmartObject && !linkedClipKey) {
          linkedClipKey = `${prev.id}:${orig.id}:clip_photo`;
          nextLayers[i] = {
            ...orig,
            clippedPhoto: { ...orig.clippedPhoto, smartObjectKey: linkedClipKey },
          };
        }
        const clone: AlbumLayer = {
          ...clonedRaw,
          id: `${orig.type}-${Math.random().toString(36).slice(2, 9)}`,
          name: `${orig.name} copy`,
          x: orig.x,
          y: orig.y,
          ...(linkedKey ? { smartObjectKey: linkedKey } : {}),
          ...(clonedRaw.clippedPhoto && linkedClipKey
            ? { clippedPhoto: { ...clonedRaw.clippedPhoto, smartObjectKey: linkedClipKey } }
            : {}),
        };
        nextLayers.splice(i + 1, 0, clone);
        newIds.push(clone.id);
      }
      if (newIds.length > 0) setSelectedLayerIds(newIds);
      return { ...prev, layers: nextLayers };
    }, true);
  }, [activeSelectionMask, mutateSheet, pushToast, selectedClipTarget, selectedLayerIds, selectionFeather, selectionPath]);

  const handleDeleteSelected = useCallback(() => {
    if (selectedLayerIds.length === 0) return;
    // Independent clipped photo delete: removes ONLY the photo, keeps the placeholder box!
    if (selectedClipTarget === 'photo' && selectedLayerIds.length === 1) {
      const slotId = selectedLayerIds[0];
      const target = latestSheetRef.current.layers.find((l) => l.id === slotId);
      if (target && target.type === 'clip_box' && target.clippedPhoto) {
        const removedPhotoId = target.clippedPhoto.photoId;
        mutateSheet(
          (prev) => ({
            ...prev,
            layers: prev.layers.map((l) =>
              l.id === slotId ? { ...l, clippedPhoto: null } : l
            ),
          }),
          true
        );
        releasePhotoIdsFromManualUsed([removedPhotoId]);
        setSelectedClipTarget('slot');
        if (cropEditLayerId === slotId) setCropEditLayerId(null);
        pushToast(`Removed clipped photo from "${target.name}" (box kept).`, 'info');
        return;
      }
    }
    const selSet = new Set(selectedLayerIds);
    const removedPhotoIds: string[] = [];
    for (const l of latestSheetRef.current.layers) {
      if (l.type === 'background' || !selSet.has(l.id)) continue;
      if (l.clippedPhoto?.photoId) removedPhotoIds.push(l.clippedPhoto.photoId);
      if (l.sourcePhotoId) removedPhotoIds.push(l.sourcePhotoId);
    }
    mutateSheet(
      (prev) => {
        const deletedSourceIds = new Set(
          prev.layers
            .filter((l) => selSet.has(l.id) && l.pfixSourceLayerId)
            .map((l) => l.pfixSourceLayerId!)
        );
        return {
          ...prev,
          layers: prev.layers
            .filter((l) => l.type === 'background' || !selSet.has(l.id))
            .map((l) => {
              if (!deletedSourceIds.has(l.id)) return l;
              if (l.pfixHiddenByBgRemoval) {
                return { ...l, visible: true, pfixHiddenByBgRemoval: false };
              }
              if (l.type === 'clip_box' && l.clippedPhoto?.pfixBgHidesOriginal) {
                return {
                  ...l,
                  clippedPhoto: { ...l.clippedPhoto, pfixBgHidesOriginal: false },
                };
              }
              return l;
            }),
        };
      },
      true
    );
    releasePhotoIdsFromManualUsed(removedPhotoIds);
    setSelectedLayerIds([]);
    setSelectedClipTarget('slot');
    if (cropEditLayerId && selSet.has(cropEditLayerId)) setCropEditLayerId(null);
  }, [cropEditLayerId, mutateSheet, pushToast, releasePhotoIdsFromManualUsed, selectedClipTarget, selectedLayerIds]);

  const handlePickColor = useCallback((hex: string) => {
    setBrushSettings((prev) => ({ ...prev, color: hex }));
  }, []);

  const handleSwapColors = useCallback(() => {
    setBrushSettings((prev) => {
      const nextFg = backgroundColor;
      setBackgroundColor(prev.color);
      return { ...prev, color: nextFg };
    });
  }, [backgroundColor]);

  const handleResetColors = useCallback(() => {
    setBrushSettings((prev) => ({ ...prev, color: '#000000' }));
    setBackgroundColor('#ffffff');
  }, []);

  // Photoshop-style Smart Object open in separate workspace tab
  const handleOpenSmartObject = useCallback(
    async (layerId: string, target: 'image' | 'clip_photo') => {
      const parentDoc = docsRef.current.find((d) => d.id === activeDocIdRef.current);
      if (!parentDoc) return;
      const layer = parentDoc.layers.find((l) => l.id === layerId);
      if (!layer) return;

      const existingTab = docsRef.current.find(
        (d) =>
          d.smartObjectSource?.parentDocId === parentDoc.id &&
          d.smartObjectSource?.targetLayerId === layerId &&
          d.smartObjectSource?.targetKind === target
      );
      if (existingTab) {
        setActiveDocId(existingTab.id);
        setSelectedLayerIds([]);
        setSelectionPath(null);
        pushToast(`Switched to Smart Object "${existingTab.title}"`, 'info');
        return;
      }

      const isClip = target === 'clip_photo' && Boolean(layer.clippedPhoto);
      const rawSrc = isClip
        ? layer.clippedPhoto!.nativeSrc || layer.clippedPhoto!.pfixPreviewSrc || layer.clippedPhoto!.src
        : layer.nativeSrc || layer.pfixPreviewSrc || layer.imageSrc;
      if (!rawSrc) return;
      const soKey = isClip ? layer.clippedPhoto!.smartObjectKey : layer.smartObjectKey;

      const savedData = isClip ? layer.clippedPhoto!.smartObjectData : layer.smartObjectData;
      const rawTitle = isClip ? layer.clippedPhoto!.photoName : layer.name;
      const cleanTitle = rawTitle.replace(/\.(jpg|jpeg|png|webp|psb|psd)$/i, '');
      const natW = Math.max(
        100,
        isClip
          ? layer.clippedPhoto!.naturalWidth || layer.width
          : layer.naturalWidth || layer.width
      );
      const natH = Math.max(
        100,
        isClip
          ? layer.clippedPhoto!.naturalHeight || layer.height
          : layer.naturalHeight || layer.height
      );

      // Zero downsampling! Open Smart Object at full native pixel resolution!
      const soEntry = soKey
        ? await ensureFullResSmartObjectUrl(rawSrc, soKey).catch(() => ({
            url: rawSrc,
            width: natW,
            height: natH,
          }))
        : { url: rawSrc, width: natW, height: natH };
      const src = soEntry.url;

      const newId = `so-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      let soDoc: AlbumSheet;

      // Safety Hydration: ONLY reuse savedData when it actually contains drawable child layers!
      if (savedData && hasDrawableSmartContent(savedData)) {
        soDoc = {
          ...shallowCloneSheet(savedData),
          id: newId,
          title: `${cleanTitle}.psb`,
          smartObjectSource: {
            parentDocId: parentDoc.id,
            targetLayerId: layer.id,
            targetKind: target,
            origWidth: natW,
            origHeight: natH,
            nativeSrc: src,
          },
        };
      } else {
        const workW = Math.max(120, Math.round(natW));
        const workH = Math.max(120, Math.round(natH));
        const spec: SheetSpec = {
          id: `so-spec-${newId}`,
          label: `${workW}×${workH}`,
          widthInches: Number((workW / Math.max(1, parentDoc.spec.dpi)).toFixed(2)),
          heightInches: Number((workH / Math.max(1, parentDoc.spec.dpi)).toFixed(2)),
          dpi: parentDoc.spec.dpi,
          workWidth: workW,
          workHeight: workH,
        };
        const imgLayer: AlbumLayer = {
          id: `so-img-${Date.now()}`,
          name: rawTitle,
          type: 'image',
          x: 0,
          y: 0,
          width: workW,
          height: workH,
          ...DEFAULT_LAYER_STYLE,
          opacity: 100,
          blendMode: 'normal',
          visible: true,
          imageSrc: src,
          nativeSrc: src,
          naturalWidth: natW,
          naturalHeight: natH,
          isSmartObject: false,
        };
        soDoc = {
          id: newId,
          title: `${cleanTitle}.psb`,
          spec,
          layers: [imgLayer],
          guides: [],
          smartObjectSource: {
            parentDocId: parentDoc.id,
            targetLayerId: layer.id,
            targetKind: target,
            origWidth: natW,
            origHeight: natH,
            nativeSrc: src,
          },
        };
      }

      const ensuredSoKey = soKey || `${parentDoc.id}:${layer.id}:${target}`;
      if (!soKey) {
        setDocs((prev) =>
          prev.map((d) => {
            if (d.id !== parentDoc.id) return d;
            return {
              ...d,
              layers: d.layers.map((l) => {
                if (l.id !== layer.id) return l;
                if (isClip && l.clippedPhoto) {
                  return { ...l, clippedPhoto: { ...l.clippedPhoto, smartObjectKey: ensuredSoKey } };
                }
                return { ...l, smartObjectKey: ensuredSoKey };
              }),
            };
          })
        );
      }

      setDocs((prev) => [...prev, soDoc]);
      setActiveDocId(soDoc.id);
      setSelectedLayerIds(soDoc.layers.length > 0 ? [soDoc.layers[0].id] : []);
      setSelectedClipTarget('slot');
      setSelectionPath(null);
      setCropEditLayerId(null);
      setZoomMode('fit', soDoc.id);
      pushToast(`Opened full-res Smart Object "${soDoc.title}". Press Ctrl+S to save losslessly.`, 'info');
    },
    [pushToast, setZoomMode]
  );

  // Save edited Smart Object back to its parent sheet losslessly at FULL native resolution!
  const handleSaveSmartObject = useCallback(
    async (docId: string) => {
      const soDoc = docsRef.current.find((d) => d.id === docId);
      const srcRef = soDoc?.smartObjectSource;
      if (!soDoc || !srcRef) return;

      pushToast(`Saving lossless Smart Object "${soDoc.title}"...`, 'info');
      try {
        const fullDim = Math.max(soDoc.spec.workWidth, soDoc.spec.workHeight, srcRef.origWidth, srcRef.origHeight);
        const renderedDataUrl = await renderSheetToDataUrl(soDoc, fullDim);
        // Convert to lossless blob URL in registry for zero quality degradation
        const tempImg = await new Promise<HTMLImageElement | null>((resolve) => {
          const im = new Image();
          im.onload = () => resolve(im);
          im.onerror = () => resolve(null);
          im.src = renderedDataUrl;
        });
        // Resolve shared smartObjectKey BEFORE writing buffer so ALL linked instances read the exact same full-res pixels!
        const parentDocBefore = docsRef.current.find((d) => d.id === srcRef.parentDocId);
        const primaryTarget = parentDocBefore?.layers.find((l) => l.id === srcRef.targetLayerId);
        const existingSharedKey =
          srcRef.targetKind === 'clip_photo'
            ? primaryTarget?.clippedPhoto?.smartObjectKey
            : primaryTarget?.smartObjectKey;
        const effectiveSoKey =
          existingSharedKey || `${srcRef.parentDocId}:${srcRef.targetLayerId}:${srcRef.targetKind}`;

        let losslessUrl = renderedDataUrl;
        if (tempImg) {
          const off = document.createElement('canvas');
          off.width = tempImg.naturalWidth;
          off.height = tempImg.naturalHeight;
          const octx = off.getContext('2d');
          if (octx) {
            octx.drawImage(tempImg, 0, 0);
            const savedEntry = await commitCanvasToSmartObjectBuffer(effectiveSoKey, off);
            losslessUrl = savedEntry.url;
          }
        }

        const snapshot = shallowCloneSheet(soDoc);
        let syncedCount = 0;

        setDocs((prev) =>
          prev.map((d) => {
            if (d.id === soDoc.id) {
              return { ...d, isDirty: false, savedAt: Date.now() };
            }
            if (d.id !== srcRef.parentDocId) return d;
            return {
              ...d,
              isDirty: true,
              layers: d.layers.map((l) => {
                if (srcRef.targetKind === 'clip_photo' && l.clippedPhoto) {
                  const matchesClip =
                    l.id === srcRef.targetLayerId ||
                    Boolean(existingSharedKey && l.clippedPhoto.smartObjectKey === existingSharedKey);
                  if (matchesClip) {
                    syncedCount++;
                    return {
                      ...l,
                      clippedPhoto: {
                        ...l.clippedPhoto,
                        src: losslessUrl,
                        nativeSrc: losslessUrl,
                        smartObjectKey: effectiveSoKey,
                        pfixOriginalSrc: losslessUrl,
                        pfixPreviewSrc: undefined,
                        isSmartObject: true,
                        smartObjectData: snapshot,
                      },
                    };
                  }
                }
                const matchesLayer =
                  l.id === srcRef.targetLayerId ||
                  Boolean(existingSharedKey && l.smartObjectKey === existingSharedKey);
                if (!matchesLayer) return l;
                syncedCount++;
                return {
                  ...l,
                  imageSrc: losslessUrl,
                  nativeSrc: losslessUrl,
                  smartObjectKey: effectiveSoKey,
                  pfixOriginalSrc: losslessUrl,
                  pfixPreviewSrc: undefined,
                  isSmartObject: true,
                  smartObjectData: snapshot,
                };
              }),
            };
          })
        );
        pushToast(
          syncedCount > 1
            ? `Saved "${soDoc.title}" and synced ${syncedCount} linked instances.`
            : `Saved lossless Smart Object "${soDoc.title}".`,
          'success'
        );
      } catch (err) {
        pushToast(
          `Smart Object save failed: ${err instanceof Error ? err.message : String(err)}`,
          'error'
        );
      }
    },
    [pushToast]
  );

  // Bake high-quality resampled pixels & mask on Ctrl+T Enter commit for non-Smart-Object raster layers
  const handleCommitTransform = useCallback(async () => {
    const snap = transformCancelSnapshotRef.current;
    transformCancelSnapshotRef.current = null;
    if (!snap) return;

    const current = latestSheetRef.current;
    const origById = new Map(snap.layers.map((l) => [l.id, l]));
    const changedLayers = current.layers.filter((l) => {
      const orig = origById.get(l.id);
      if (!orig || l.type === 'background') return false;
      const sizeChanged = Math.abs(l.width - orig.width) > 1 || Math.abs(l.height - orig.height) > 1;
      const hasQuadWarp =
        Boolean(l.perspectiveCorners) &&
        !isPerspectiveIdentity(l.width, l.height, l.perspectiveCorners);
      if (!sizeChanged && !hasQuadWarp) return false;
      if (hasQuadWarp && !l.isSmartObject && (l.type === 'image' || l.isShapeLayer) && l.imageSrc) {
        return true;
      }
      if (l.isShapeLayer && l.shapeOptions && sizeChanged) return true;
      if (l.type === 'image' && !l.isSmartObject && !l.isShapeLayer && l.imageSrc && sizeChanged) {
        return true;
      }
      if (l.type === 'clip_box' && (l.maskUrl || l.originalShapeSrc) && (sizeChanged || hasQuadWarp)) {
        return true;
      }
      if (l.layerMaskSrc && !l.isSmartObject && (sizeChanged || hasQuadWarp)) return true;
      return false;
    });

    if (changedLayers.length === 0) return;

    const loadImgEl = (url: string): Promise<HTMLImageElement | null> =>
      new Promise<HTMLImageElement | null>((resolve) => {
        const el = new Image();
        if (!url.startsWith('blob:') && !url.startsWith('data:')) {
          el.crossOrigin = 'anonymous';
        }
        el.onload = () => resolve(el);
        el.onerror = () => resolve(null);
        el.src = url;
      });

    const resampleUrl = async (url: string, targetW: number, targetH: number): Promise<string | null> => {
      try {
        const img = await loadImgEl(url);
        if (!img || img.naturalWidth <= 0 || img.naturalHeight <= 0) return null;
        const w = Math.max(4, Math.min(8192, Math.round(targetW)));
        const h = Math.max(4, Math.min(8192, Math.round(targetH)));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, w, h);
        if (typeof createImageBitmap === 'function') {
          createImageBitmap(canvas).then((bm) => bm.close()).catch(() => {});
        }
        return canvas.toDataURL('image/png');
      } catch {
        return null;
      }
    };

    const warpUrl = async (
      url: string,
      origW: number,
      origH: number,
      corners: NonNullable<AlbumLayer['perspectiveCorners']>
    ) => {
      try {
        const img = await loadImgEl(url);
        if (!img || img.naturalWidth <= 0 || img.naturalHeight <= 0) return null;
        const baked = bakePerspectiveWarpToCanvas(img, origW, origH, corners);
        if (!baked) return null;
        if (typeof createImageBitmap === 'function') {
          createImageBitmap(baked.canvas).then((bm) => bm.close()).catch(() => {});
        }
        return {
          url: baked.canvas.toDataURL('image/png'),
          offsetX: baked.offsetX,
          offsetY: baked.offsetY,
          width: baked.width,
          height: baked.height,
        };
      } catch {
        return null;
      }
    };

    const patchMap = new Map<string, Partial<AlbumLayer>>();
    await Promise.all(
      changedLayers.map(async (layer) => {
        const newW = Math.max(4, Math.round(layer.width));
        const newH = Math.max(4, Math.round(layer.height));
        const hasQuadWarp =
          Boolean(layer.perspectiveCorners) &&
          !isPerspectiveIdentity(layer.width, layer.height, layer.perspectiveCorners);

        // Bake Distort / Skew / 3D Perspective quad directly into pixels for non-Smart-Object raster & shape layers!
        if (hasQuadWarp && layer.perspectiveCorners && !layer.isSmartObject && layer.imageSrc) {
          const [warpedImg, warpedMask] = await Promise.all([
            warpUrl(layer.imageSrc, newW, newH, layer.perspectiveCorners),
            layer.layerMaskSrc
              ? warpUrl(layer.layerMaskSrc, newW, newH, layer.perspectiveCorners)
              : Promise.resolve(null),
          ]);
          if (warpedImg) {
            const patch: Partial<AlbumLayer> = {
              x: Math.round(layer.x + warpedImg.offsetX),
              y: Math.round(layer.y + warpedImg.offsetY),
              width: warpedImg.width,
              height: warpedImg.height,
              imageSrc: warpedImg.url,
              nativeSrc: warpedImg.url,
              naturalWidth: warpedImg.width,
              naturalHeight: warpedImg.height,
              perspectiveCorners: undefined,
            };
            if (warpedMask) {
              patch.layerMaskSrc = warpedMask.url;
            }
            patchMap.set(layer.id, patch);
            return;
          }
        }

        const isVectorShape = Boolean(layer.isShapeLayer && layer.shapeOptions);
        const shouldResampleImg =
          layer.type === 'image' && !layer.isSmartObject && !layer.isShapeLayer && Boolean(layer.imageSrc);
        const shouldResampleClipMask = layer.type === 'clip_box' && Boolean(layer.maskUrl);
        const shouldResampleClipOrig = layer.type === 'clip_box' && Boolean(layer.originalShapeSrc);
        const [newImgUrl, newMaskUrl, newClipMaskUrl, newClipOrigUrl] = await Promise.all([
          isVectorShape && layer.shapeOptions
            ? Promise.resolve(renderShapeToDataUrl(newW, newH, layer.shapeOptions) || null)
            : shouldResampleImg && layer.imageSrc
              ? resampleUrl(layer.imageSrc, newW, newH)
              : Promise.resolve(null),
          layer.layerMaskSrc && !layer.isSmartObject
            ? resampleUrl(layer.layerMaskSrc, newW, newH)
            : Promise.resolve(null),
          shouldResampleClipMask && layer.maskUrl
            ? hasQuadWarp && layer.perspectiveCorners
              ? warpUrl(layer.maskUrl, newW, newH, layer.perspectiveCorners).then((w) => w?.url || null)
              : resampleUrl(layer.maskUrl, newW, newH)
            : Promise.resolve(null),
          shouldResampleClipOrig && layer.originalShapeSrc
            ? hasQuadWarp && layer.perspectiveCorners
              ? warpUrl(layer.originalShapeSrc, newW, newH, layer.perspectiveCorners).then((w) => w?.url || null)
              : resampleUrl(layer.originalShapeSrc, newW, newH)
            : Promise.resolve(null),
        ]);
        const patch: Partial<AlbumLayer> = {};
        if (newImgUrl) {
          patch.imageSrc = newImgUrl;
          patch.nativeSrc = newImgUrl;
          patch.naturalWidth = newW;
          patch.naturalHeight = newH;
        }
        if (newMaskUrl) {
          patch.layerMaskSrc = newMaskUrl;
        }
        if (newClipMaskUrl) {
          patch.maskUrl = newClipMaskUrl;
        }
        if (newClipOrigUrl) {
          patch.originalShapeSrc = newClipOrigUrl;
        }
        if (Object.keys(patch).length > 0) {
          patchMap.set(layer.id, patch);
        }
      })
    );

    if (patchMap.size > 0) {
      mutateSheet(
        (prev) => ({
          ...prev,
          layers: prev.layers.map((l) => {
            const p = patchMap.get(l.id);
            return p ? { ...l, ...p } : l;
          }),
        }),
        true
      );
    }
  }, [mutateSheet]);

  // Enter Free Transform (Ctrl+T) with tight non-transparent pixel bounds check on raster layers
  const handleEnterFreeTransform = useCallback(() => {
    const cur = latestSheetRef.current;
    if (!transformCancelSnapshotRef.current) {
      transformCancelSnapshotRef.current = cur;
    }
    setTool('transform');

    const selIds = selectedLayerIds.length > 0 ? selectedLayerIds : activeGroupIds;
    if (selectedLayerIds.length === 0 && activeGroupIds.length > 0) {
      setSelectedLayerIds(activeGroupIds);
    }
    if (selIds.length === 0) return;

    // Fast non-blocking tight alpha trim on raster/merged layers so Ctrl+T hugs visible pixels strictly
    const candidates = cur.layers.filter(
      (l) =>
        selIds.includes(l.id) &&
        l.type === 'image' &&
        !l.locked &&
        !l.isSmartObject &&
        !l.isShapeLayer &&
        !l.hasLayerMask &&
        !l.isClippingMask &&
        Math.abs(l.rotation || 0) < 0.01 &&
        Boolean(l.imageSrc)
    );
    if (candidates.length === 0) return;

    void (async () => {
      const patches = new Map<string, Partial<AlbumLayer>>();
      await Promise.all(
        candidates.map(async (layer) => {
          const src = layer.imageSrc!;
          const img = await new Promise<HTMLImageElement | null>((resolve) => {
            const el = new Image();
            if (!src.startsWith('blob:') && !src.startsWith('data:')) el.crossOrigin = 'anonymous';
            el.onload = () => resolve(el);
            el.onerror = () => resolve(null);
            el.src = src;
          });
          if (!img || img.naturalWidth < 4 || img.naturalHeight < 4) return;
          const cw = img.naturalWidth;
          const ch = img.naturalHeight;
          const scanC = document.createElement('canvas');
          scanC.width = cw;
          scanC.height = ch;
          const sctx = scanC.getContext('2d', { willReadFrequently: true });
          if (!sctx) return;
          sctx.drawImage(img, 0, 0);
          let imgData: ImageData;
          try {
            imgData = sctx.getImageData(0, 0, cw, ch);
          } catch {
            return;
          }
          const d = imgData.data;
          let minX = cw,
            minY = ch,
            maxX = -1,
            maxY = -1;
          for (let y = 0; y < ch; y++) {
            const row = y * cw * 4;
            for (let x = 0; x < cw; x++) {
              if (d[row + x * 4 + 3] > 0) {
                if (x < minX) minX = x;
                if (x > maxX) maxX = x;
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
              }
            }
          }
          if (maxX < minX || maxY < minY) return;
          const tightW = maxX - minX + 1;
          const tightH = maxY - minY + 1;
          // Only trim when there is meaningful transparent padding (>= 2px margin)
          if (minX <= 1 && minY <= 1 && tightW >= cw - 2 && tightH >= ch - 2) return;
          const trimC = document.createElement('canvas');
          trimC.width = tightW;
          trimC.height = tightH;
          const tctx = trimC.getContext('2d');
          if (!tctx) return;
          tctx.drawImage(scanC, minX, minY, tightW, tightH, 0, 0, tightW, tightH);
          const scaleX = layer.width / Math.max(1, cw);
          const scaleY = layer.height / Math.max(1, ch);
          const nextX = Math.round(layer.x + minX * scaleX);
          const nextY = Math.round(layer.y + minY * scaleY);
          const nextW = Math.max(4, Math.round(tightW * scaleX));
          const nextH = Math.max(4, Math.round(tightH * scaleY));
          const trimmedUrl = trimC.toDataURL('image/png');
          patches.set(layer.id, {
            x: nextX,
            y: nextY,
            width: nextW,
            height: nextH,
            imageSrc: trimmedUrl,
            nativeSrc: trimmedUrl,
            naturalWidth: tightW,
            naturalHeight: tightH,
          });
        })
      );

      if (patches.size > 0 && latestSheetRef.current) {
        mutateSheet(
          (prev) => ({
            ...prev,
            layers: prev.layers.map((l) => {
              const p = patches.get(l.id);
              return p ? { ...l, ...p } : l;
            }),
          }),
          false
        );
      }
    })();
  }, [activeGroupIds, mutateSheet, selectedLayerIds]);

  // Photoshop-style Patch Tool (J): blends clean source pixels into selected loop with soft feather
  const handleApplyPatchTransfer = useCallback(
    async (
      layerId: string,
      targetPoints: SelectionPoint[],
      srcOffsetX: number,
      srcOffsetY: number
    ) => {
      const layer = latestSheetRef.current.layers.find((l) => l.id === layerId);
      if (!layer || targetPoints.length < 3) return;
      const isClip = layer.type === 'clip_box' && Boolean(layer.clippedPhoto);
      const soKey = isClip ? layer.clippedPhoto!.smartObjectKey : layer.smartObjectKey;
      const soEntry = getSmartObjectBuffer(soKey);
      const srcUrl =
        soEntry?.objectUrl ||
        (isClip
          ? layer.clippedPhoto!.nativeSrc || layer.clippedPhoto!.pfixOriginalSrc || layer.clippedPhoto!.src
          : layer.nativeSrc || layer.pfixOriginalSrc || layer.imageSrc);
      if (!srcUrl) return;

      const img = await new Promise<HTMLImageElement | null>((resolve) => {
        const el = new Image();
        if (!srcUrl.startsWith('blob:') && !srcUrl.startsWith('data:')) {
          el.crossOrigin = 'anonymous';
        }
        el.onload = () => resolve(el);
        el.onerror = () => resolve(null);
        el.src = srcUrl;
      });
      if (!img || img.naturalWidth <= 0 || img.naturalHeight <= 0) {
        pushToast('Patch tool could not load image pixels.', 'warning');
        return;
      }

      const sheetRect = isClip
        ? layer.clippedPhoto!.lockedRect || (() => {
            const f = computeFittedImageRect(
              layer.clippedPhoto!.naturalWidth || img.naturalWidth,
              layer.clippedPhoto!.naturalHeight || img.naturalHeight,
              layer.width,
              layer.height,
              layer.clippedPhoto!.fitMode,
              layer.clippedPhoto!.scale,
              layer.clippedPhoto!.panX,
              layer.clippedPhoto!.panY
            );
            return {
              x: layer.x + f.offsetX,
              y: layer.y + f.offsetY,
              width: f.drawW,
              height: f.drawH,
            };
          })()
        : { x: layer.x, y: layer.y, width: layer.width, height: layer.height };

      // TRUE NATIVE RESOLUTION: zero downscaling cap so zooming 200%-800% remains razor-sharp!
      const cw = Math.max(4, img.naturalWidth);
      const ch = Math.max(4, img.naturalHeight);

      const toImgX = (lx: number) => ((lx - sheetRect.x) / Math.max(1, sheetRect.width)) * cw;
      const toImgY = (ly: number) => ((ly - sheetRect.y) / Math.max(1, sheetRect.height)) * ch;
      const dxPx = (srcOffsetX / Math.max(1, sheetRect.width)) * cw;
      const dyPx = (srcOffsetY / Math.max(1, sheetRect.height)) * ch;

      const baseCanvas = document.createElement('canvas');
      baseCanvas.width = cw;
      baseCanvas.height = ch;
      const bctx = baseCanvas.getContext('2d');
      if (!bctx) return;
      bctx.imageSmoothingEnabled = true;
      bctx.imageSmoothingQuality = 'high';
      bctx.drawImage(img, 0, 0, cw, ch);

      const featherPx =
        selectionFeather > 0
          ? Math.max(
              1,
              Math.min(240, selectionFeather * (cw / Math.max(1, sheetRect.width)))
            )
          : Math.max(3, Math.min(28, Math.round(Math.min(cw, ch) * 0.015)));

      // Off-main-thread Web Worker Poisson-Jacobi seamless blending on tight padded bbox!
      await applySeamlessPatchBlendAsync(baseCanvas, targetPoints, toImgX, toImgY, dxPx, dyPx, featherPx);

      let patchedUrl = '';
      const targetSoKey = soKey || `patch:${layerId}:${isClip ? 'clip' : 'img'}`;
      const savedEntry = await commitCanvasToSmartObjectBuffer(targetSoKey, baseCanvas);
      patchedUrl = savedEntry.url;

      mutateSheet(
        (prev) => ({
          ...prev,
          layers: prev.layers.map((l) => {
            if (l.id !== layerId) return l;
            if (isClip && l.clippedPhoto) {
              return {
                ...l,
                clippedPhoto: {
                  ...l.clippedPhoto,
                  src: patchedUrl,
                  nativeSrc: patchedUrl,
                  smartObjectKey: targetSoKey,
                  pfixOriginalSrc: patchedUrl,
                  pfixPreviewSrc: undefined,
                },
              };
            }
            return {
              ...l,
              imageSrc: patchedUrl,
              nativeSrc: patchedUrl,
              smartObjectKey: targetSoKey,
              pfixOriginalSrc: patchedUrl,
              pfixPreviewSrc: undefined,
            };
          }),
        }),
        true
      );
      pushToast(
        selectionFeather > 0
          ? `Applied full-res Patch heal (${cw}×${ch}px · feather ${selectionFeather}px).`
          : `Applied full-res Patch heal (${cw}×${ch}px · Ctrl+Z to undo).`,
        'success'
      );
    },
    [mutateSheet, pushToast, selectionFeather]
  );

  const handleApplySpotHeal = useCallback(
    async (
      layerId: string,
      strokePoints: Array<{ x: number; y: number }>,
      radiusLogicalPx: number
    ) => {
      if (!strokePoints.length) return;
      const curSheet = latestSheetRef.current;
      const target = curSheet.layers.find((l) => l.id === layerId);
      if (!target || target.locked || target.type === 'background') return;
      const isClip = target.type === 'clip_box' && Boolean(target.clippedPhoto);
      const srcUrl = isClip
        ? target.clippedPhoto!.nativeSrc || target.clippedPhoto!.pfixOriginalSrc || target.clippedPhoto!.src
        : target.nativeSrc || target.pfixOriginalSrc || target.imageSrc;
      if (!srcUrl) return;
      const soKey = isClip ? target.clippedPhoto!.smartObjectKey : target.smartObjectKey;
      const sheetRect = isClip
        ? target.clippedPhoto!.lockedRect ||
          (() => {
            const f = computeFittedImageRect(
              target.clippedPhoto!.naturalWidth || target.width,
              target.clippedPhoto!.naturalHeight || target.height,
              target.width,
              target.height,
              target.clippedPhoto!.fitMode,
              target.clippedPhoto!.scale,
              target.clippedPhoto!.panX,
              target.clippedPhoto!.panY
            );
            return { x: target.x + f.offsetX, y: target.y + f.offsetY, width: f.drawW, height: f.drawH };
          })()
        : { x: target.x, y: target.y, width: target.width, height: target.height };

      const img = await new Promise<HTMLImageElement | null>((resolve) => {
        const el = new Image();
        if (!srcUrl.startsWith('blob:') && !srcUrl.startsWith('data:')) el.crossOrigin = 'anonymous';
        el.onload = () => resolve(el);
        el.onerror = () => resolve(null);
        el.src = srcUrl;
      });
      if (!img || img.naturalWidth <= 0 || img.naturalHeight <= 0) return;

      const cw = img.naturalWidth;
      const ch = img.naturalHeight;
      const baseCanvas = document.createElement('canvas');
      baseCanvas.width = cw;
      baseCanvas.height = ch;
      const bctx = baseCanvas.getContext('2d');
      if (!bctx) return;
      bctx.drawImage(img, 0, 0, cw, ch);

      const scaleX = cw / Math.max(1, sheetRect.width);
      const scaleY = ch / Math.max(1, sheetRect.height);
      const imgPts = strokePoints.map((p) => ({
        x: (p.x - sheetRect.x) * scaleX,
        y: (p.y - sheetRect.y) * scaleY,
      }));
      const radiusPx = Math.max(4, radiusLogicalPx * ((scaleX + scaleY) / 2));

      await applySpotHealBlend(baseCanvas, imgPts, radiusPx);

      const targetSoKey = soKey || `spot:${layerId}:${isClip ? 'clip' : 'img'}`;
      const savedEntry = await commitCanvasToSmartObjectBuffer(targetSoKey, baseCanvas);
      const healedUrl = savedEntry.url;

      mutateSheet(
        (prev) => ({
          ...prev,
          layers: prev.layers.map((l) => {
            if (l.id !== layerId) return l;
            if (isClip && l.clippedPhoto) {
              return {
                ...l,
                clippedPhoto: {
                  ...l.clippedPhoto,
                  src: healedUrl,
                  nativeSrc: healedUrl,
                  smartObjectKey: targetSoKey,
                  pfixOriginalSrc: healedUrl,
                  pfixPreviewSrc: undefined,
                },
              };
            }
            return {
              ...l,
              imageSrc: healedUrl,
              nativeSrc: healedUrl,
              smartObjectKey: targetSoKey,
              pfixOriginalSrc: healedUrl,
              pfixPreviewSrc: undefined,
            };
          }),
        }),
        true
      );
      pushToast('Spot healed seamlessly.', 'success');
    },
    [mutateSheet, pushToast]
  );

  // Photoshop-style Alt+Backspace (Foreground) & Ctrl+Backspace (Background) — works WITH or WITHOUT selection!
  const handleFillSelectionWithForeground = useCallback(async (overrideColor?: string) => {
    const activePts =
      selectionPath && selectionPath.length >= 3
        ? selectionPath
        : activeSelectionMask?.paths[0]?.points;
    const hasSel = Boolean(activePts && activePts.length >= 3);
    const fgColor = overrideColor || brushSettings.color || '#000000';
    const curSheet = latestSheetRef.current;
    const primaryId = selectedLayerIds[selectedLayerIds.length - 1] || null;
    const target = primaryId ? curSheet.layers.find((l) => l.id === primaryId) : null;

    // If NO selection exists, fill the entire active mask or entire active layer (respecting transparent lock)!
    if (!hasSel) {
      if (!target || target.locked) return;
      if (target.type !== 'background' && activeEditTarget === 'mask') {
        const mw = Math.max(4, Math.round(target.width));
        const mh = Math.max(4, Math.round(target.height));
        const mc = document.createElement('canvas');
        mc.width = mw;
        mc.height = mh;
        const mctx = mc.getContext('2d');
        if (mctx) {
          const hex = fgColor.replace('#', '');
          const rv = parseInt(hex.slice(0, 2) || '00', 16) || 0;
          const gv = parseInt(hex.slice(2, 4) || '00', 16) || 0;
          const bv = parseInt(hex.slice(4, 6) || '00', 16) || 0;
          const lum = Math.round(0.299 * rv + 0.587 * gv + 0.114 * bv);
          mctx.fillStyle = `rgb(${lum},${lum},${lum})`;
          mctx.fillRect(0, 0, mw, mh);
          const nextMaskUrl = mc.toDataURL('image/png');
          mutateSheet(
            (prev) => ({
              ...prev,
              layers: prev.layers.map((l) =>
                l.id === target.id
                  ? { ...l, hasLayerMask: true, layerMaskEnabled: true, layerMaskSrc: nextMaskUrl }
                  : l
              ),
            }),
            true
          );
          handleLiveMaskThumb(target.id, nextMaskUrl);
          pushToast(`Filled entire mask with grayscale ${lum}.`, 'success');
        }
        return;
      }

      if (target.type === 'background') {
        mutateSheet(
          (prev) => ({
            ...prev,
            layers: prev.layers.map((l) =>
              l.id === target.id ? { ...l, bgColor: fgColor, bgModified: true } : l
            ),
          }),
          true
        );
        pushToast(`Filled background with ${fgColor.toUpperCase()}.`, 'success');
        return;
      }

      const isClip = target.type === 'clip_box' && Boolean(target.clippedPhoto);
      const srcUrl = isClip
        ? target.clippedPhoto!.pfixPreviewSrc || target.clippedPhoto!.src
        : target.pfixPreviewSrc || target.imageSrc;
      const cw = Math.max(4, Math.min(1800, Math.round(target.width)));
      const ch = Math.max(4, Math.min(1800, Math.round(target.height)));
      const fc = document.createElement('canvas');
      fc.width = cw;
      fc.height = ch;
      const fctx = fc.getContext('2d');
      if (fctx) {
        if (target.lockFlags?.transparent && srcUrl) {
          const el = await new Promise<HTMLImageElement | null>((resolve) => {
            const img = new Image();
            if (!srcUrl.startsWith('blob:') && !srcUrl.startsWith('data:')) {
              img.crossOrigin = 'anonymous';
            }
            img.onload = () => resolve(img);
            img.onerror = () => resolve(null);
            img.src = srcUrl;
          });
          if (el) {
            fctx.drawImage(el, 0, 0, cw, ch);
            fctx.globalCompositeOperation = 'source-atop';
          }
        }
        fctx.fillStyle = fgColor;
        fctx.fillRect(0, 0, cw, ch);
        const filledUrl = fc.toDataURL('image/png');
        mutateSheet(
          (prev) => ({
            ...prev,
            layers: prev.layers.map((l) => {
              if (l.id !== target.id) return l;
              if (isClip && l.clippedPhoto) {
                return {
                  ...l,
                  clippedPhoto: {
                    ...l.clippedPhoto,
                    src: filledUrl,
                    pfixOriginalSrc: filledUrl,
                    pfixPreviewSrc: undefined,
                  },
                };
              }
              return {
                ...l,
                imageSrc: filledUrl,
                pfixOriginalSrc: filledUrl,
                pfixPreviewSrc: undefined,
              };
            }),
          }),
          true
        );
        pushToast(`Filled "${target.name}" with ${fgColor.toUpperCase()} (Ctrl+Z to undo).`, 'success');
      }
      return;
    }

    if (!activePts || activePts.length < 3) return;

    // MASK-TARGET FILL: When editing Layer Mask, fill grayscale luminance (White=255 reveal, Black=0 hide)
    // strictly clipped inside the active selection — NEVER alter RGB image pixels!
    if (target && !target.locked && target.type !== 'background' && activeEditTarget === 'mask') {
      const mw = Math.max(4, Math.round(target.width));
      const mh = Math.max(4, Math.round(target.height));
      const mc = document.createElement('canvas');
      mc.width = mw;
      mc.height = mh;
      const mctx = mc.getContext('2d');
      if (mctx) {
        mctx.fillStyle = target.layerMaskInverted ? '#000000' : '#ffffff';
        mctx.fillRect(0, 0, mw, mh);
        if (target.layerMaskSrc) {
          const prevImg = await new Promise<HTMLImageElement | null>((resolve) => {
            const el = new Image();
            el.onload = () => resolve(el);
            el.onerror = () => resolve(null);
            el.src = target.layerMaskSrc!;
          });
          if (prevImg) mctx.drawImage(prevImg, 0, 0, mw, mh);
        }
        // Convert foreground color to exact grayscale mask value
        const hex = fgColor.replace('#', '');
        const rv = parseInt(hex.slice(0, 2) || '00', 16) || 0;
        const gv = parseInt(hex.slice(2, 4) || '00', 16) || 0;
        const bv = parseInt(hex.slice(4, 6) || '00', 16) || 0;
        const lum = Math.round(0.299 * rv + 0.587 * gv + 0.114 * bv);
        mctx.save();
        if (selectionFeather > 0) {
          mctx.filter = `blur(${Math.max(0.5, selectionFeather).toFixed(1)}px)`;
        }
        mctx.fillStyle = `rgb(${lum},${lum},${lum})`;
        mctx.beginPath();
        activePts.forEach((p, i) => {
          const lx = p.x - target.x;
          const ly = p.y - target.y;
          if (i === 0) mctx.moveTo(lx, ly);
          else mctx.lineTo(lx, ly);
        });
        mctx.closePath();
        mctx.fill();
        mctx.restore();
        const nextMaskUrl = mc.toDataURL('image/png');
        mutateSheet(
          (prev) => ({
            ...prev,
            layers: prev.layers.map((l) =>
              l.id === target.id
                ? { ...l, hasLayerMask: true, layerMaskEnabled: true, layerMaskSrc: nextMaskUrl }
                : l
            ),
          }),
          true
        );
        handleLiveMaskThumb(target.id, nextMaskUrl);
        pushToast(`Filled mask selection with grayscale ${lum}.`, 'success');
      }
      return;
    }

    // Editable raster photo/image layer → paint directly inside the layer pixels (undoable!)
    if (
      target &&
      !target.locked &&
      ((target.type === 'image' && Boolean(target.imageSrc)) ||
        (target.type === 'clip_box' && Boolean(target.clippedPhoto)))
    ) {
      const isClip = target.type === 'clip_box' && Boolean(target.clippedPhoto);
      const srcUrl = isClip
        ? target.clippedPhoto!.pfixPreviewSrc || target.clippedPhoto!.src
        : target.pfixPreviewSrc || target.imageSrc!;

      const img = await new Promise<HTMLImageElement | null>((resolve) => {
        const el = new Image();
        if (!srcUrl.startsWith('blob:') && !srcUrl.startsWith('data:')) {
          el.crossOrigin = 'anonymous';
        }
        el.onload = () => resolve(el);
        el.onerror = () => resolve(null);
        el.src = srcUrl;
      });

      if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
        const sheetRect = isClip
          ? target.clippedPhoto!.lockedRect ||
            (() => {
              const f = computeFittedImageRect(
                target.clippedPhoto!.naturalWidth || img.naturalWidth,
                target.clippedPhoto!.naturalHeight || img.naturalHeight,
                target.width,
                target.height,
                target.clippedPhoto!.fitMode,
                target.clippedPhoto!.scale,
                target.clippedPhoto!.panX,
                target.clippedPhoto!.panY
              );
              return {
                x: target.x + f.offsetX,
                y: target.y + f.offsetY,
                width: f.drawW,
                height: f.drawH,
              };
            })()
          : { x: target.x, y: target.y, width: target.width, height: target.height };

        const maxDim = 1800;
        const outScale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
        const cw = Math.max(4, Math.round(img.naturalWidth * outScale));
        const ch = Math.max(4, Math.round(img.naturalHeight * outScale));

        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, cw, ch);
          if (selectionFeather > 0) {
            const featherPx = Math.max(
              0.5,
              Math.min(180, selectionFeather * (cw / Math.max(1, sheetRect.width)))
            );
            const maskCanvas = document.createElement('canvas');
            maskCanvas.width = cw;
            maskCanvas.height = ch;
            const mctx = maskCanvas.getContext('2d');
            const fillCanvas = document.createElement('canvas');
            fillCanvas.width = cw;
            fillCanvas.height = ch;
            const fctx = fillCanvas.getContext('2d');
            if (mctx && fctx) {
              mctx.filter = `blur(${featherPx.toFixed(1)}px)`;
              mctx.fillStyle = '#ffffff';
              mctx.beginPath();
              activePts.forEach((p, i) => {
                const px = ((p.x - sheetRect.x) / Math.max(1, sheetRect.width)) * cw;
                const py = ((p.y - sheetRect.y) / Math.max(1, sheetRect.height)) * ch;
                if (i === 0) mctx.moveTo(px, py);
                else mctx.lineTo(px, py);
              });
              mctx.closePath();
              mctx.fill();
              mctx.filter = 'none';

              fctx.fillStyle = fgColor;
              fctx.fillRect(0, 0, cw, ch);
              fctx.globalCompositeOperation = 'destination-in';
              fctx.drawImage(maskCanvas, 0, 0);
              ctx.drawImage(fillCanvas, 0, 0);
            }
          } else {
            ctx.save();
            ctx.fillStyle = fgColor;
            ctx.beginPath();
            activePts.forEach((p, i) => {
              const px = ((p.x - sheetRect.x) / Math.max(1, sheetRect.width)) * cw;
              const py = ((p.y - sheetRect.y) / Math.max(1, sheetRect.height)) * ch;
              if (i === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            });
            ctx.closePath();
            ctx.fill();
            ctx.restore();
          }

          const filledUrl = canvas.toDataURL('image/png');
          mutateSheet(
            (prev) => ({
              ...prev,
              layers: prev.layers.map((l) => {
                if (l.id !== target.id) return l;
                if (isClip && l.clippedPhoto) {
                  return {
                    ...l,
                    clippedPhoto: {
                      ...l.clippedPhoto,
                      src: filledUrl,
                      pfixOriginalSrc: filledUrl,
                      pfixPreviewSrc: undefined,
                    },
                  };
                }
                return {
                  ...l,
                  imageSrc: filledUrl,
                  pfixOriginalSrc: filledUrl,
                  pfixPreviewSrc: undefined,
                };
              }),
            }),
            true
          );
          pushToast(
            selectionFeather > 0
              ? `Filled selection with ${fgColor.toUpperCase()} (feather ${selectionFeather}px · Ctrl+Z to undo).`
              : `Filled selection with ${fgColor.toUpperCase()} (Ctrl+Z to undo).`,
            'success'
          );
          return;
        }
      }
    }

    // Fallback: create a crisp (or soft-feathered) new Selection Fill layer sized to the Lasso loop!
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of activePts) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    const pad = selectionFeather > 0 ? Math.ceil(selectionFeather * 2) + 4 : 2;
    const x = Math.floor(minX) - pad;
    const y = Math.floor(minY) - pad;
    const w = Math.max(8, Math.ceil(maxX - minX) + pad * 2);
    const h = Math.max(8, Math.ceil(maxY - minY) + pad * 2);

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (selectionFeather > 0) {
      const maskCanvas = document.createElement('canvas');
      maskCanvas.width = w;
      maskCanvas.height = h;
      const mctx = maskCanvas.getContext('2d');
      if (!mctx) return;
      mctx.filter = `blur(${selectionFeather.toFixed(1)}px)`;
      mctx.fillStyle = '#ffffff';
      mctx.beginPath();
      activePts.forEach((p, i) => {
        if (i === 0) mctx.moveTo(p.x - x, p.y - y);
        else mctx.lineTo(p.x - x, p.y - y);
      });
      mctx.closePath();
      mctx.fill();
      mctx.filter = 'none';

      ctx.fillStyle = fgColor;
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'destination-in';
      ctx.drawImage(maskCanvas, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
    } else {
      ctx.fillStyle = fgColor;
      ctx.beginPath();
      activePts.forEach((p, i) => {
        if (i === 0) ctx.moveTo(p.x - x, p.y - y);
        else ctx.lineTo(p.x - x, p.y - y);
      });
      ctx.closePath();
      ctx.fill();
    }

    const fillUrl = canvas.toDataURL('image/png');
    const newId = `fill-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const fillLayer: AlbumLayer = {
      id: newId,
      name: `Selection Fill (${fgColor.toUpperCase()})`,
      type: 'image',
      x,
      y,
      width: w,
      height: h,
      ...DEFAULT_LAYER_STYLE,
      opacity: 100,
      blendMode: 'normal',
      visible: true,
      imageSrc: fillUrl,
      naturalWidth: w,
      naturalHeight: h,
      isShapeLayer: false,
    };

    mutateSheet(
      (prev) => ({
        ...prev,
        layers: insertAboveSelected(prev.layers, [fillLayer], primaryId),
      }),
      true
    );
    setSelectedLayerIds([newId]);
    setSelectedClipTarget('slot');
    pushToast(
      selectionFeather > 0
        ? `Filled selection with ${fgColor.toUpperCase()} (feather ${selectionFeather}px) on new layer.`
        : `Filled selection with ${fgColor.toUpperCase()} on new layer.`,
      'success'
    );
  }, [activeEditTarget, activeSelectionMask, brushSettings.color, handleLiveMaskThumb, mutateSheet, pushToast, selectedLayerIds, selectionFeather, selectionPath]);

  // Apply Imagenomic Portraiture-grade Skin FIX non-destructively (with Ctrl+Z undo)
  const handleApplySkinFix = useCallback(
    async (settings: SkinFixSettings) => {
      const curSheet = latestSheetRef.current;
      const primaryId = selectedLayerIds[selectedLayerIds.length - 1] || null;
      const target = primaryId ? curSheet.layers.find((l) => l.id === primaryId) : null;
      if (!target || target.locked) {
        pushToast('Select an unlocked photo layer first for Skin FIX.', 'warning');
        return;
      }
      const isClip = target.type === 'clip_box' && Boolean(target.clippedPhoto);
      const srcUrl = isClip
        ? target.clippedPhoto!.pfixOriginalSrc || target.clippedPhoto!.src
        : target.pfixOriginalSrc || target.imageSrc;
      if (!srcUrl) {
        pushToast('Skin FIX works on photo or raster image layers.', 'warning');
        return;
      }
      setPFixBusy(true);
      try {
        const img = await new Promise<HTMLImageElement | null>((resolve) => {
          const el = new Image();
          if (!srcUrl.startsWith('blob:') && !srcUrl.startsWith('data:')) {
            el.crossOrigin = 'anonymous';
          }
          el.onload = () => resolve(el);
          el.onerror = () => resolve(null);
          el.src = srcUrl;
        });
        if (!img || img.naturalWidth <= 0) {
          pushToast('Could not read target photo for Skin FIX.', 'error');
          return;
        }
        const outCanvas = applySkinFixToCanvas(img, settings, 1800);
        const outUrl = outCanvas.toDataURL('image/png');
        mutateSheet(
          (prev) => ({
            ...prev,
            layers: prev.layers.map((l) => {
              if (l.id !== target.id) return l;
              if (isClip && l.clippedPhoto) {
                return {
                  ...l,
                  clippedPhoto: {
                    ...l.clippedPhoto,
                    pfixPreviewSrc: settings.showMask ? outUrl : undefined,
                    src: settings.showMask ? l.clippedPhoto.src : outUrl,
                  },
                };
              }
              return {
                ...l,
                pfixPreviewSrc: settings.showMask ? outUrl : undefined,
                imageSrc: settings.showMask ? l.imageSrc : outUrl,
              };
            }),
          }),
          !settings.showMask
        );
        pushToast(
          settings.showMask
            ? 'Skin FIX mask preview active (Cyan = skin, Red = protected).'
            : 'Applied Skin FIX retouching (Ctrl+Z to undo).',
          'success'
        );
      } finally {
        setPFixBusy(false);
      }
    },
    [mutateSheet, pushToast, selectedLayerIds]
  );

  // Automatic Select Subject using foreground border contrast extraction on active layer
  const handleSelectSubject = useCallback(async () => {
    const curSheet = latestSheetRef.current;
    const primaryId = selectedLayerIds[selectedLayerIds.length - 1] || null;
    const target = primaryId ? curSheet.layers.find((l) => l.id === primaryId) : null;
    if (!target) {
      pushToast('Select a photo layer first to run Select Subject.', 'info');
      return;
    }
    const isClip = target.type === 'clip_box' && Boolean(target.clippedPhoto);
    const srcUrl = isClip
      ? target.clippedPhoto!.pfixPreviewSrc || target.clippedPhoto!.src
      : target.pfixPreviewSrc || target.imageSrc;
    if (!srcUrl) {
      pushToast('Select Subject requires a photo or raster layer.', 'info');
      return;
    }
    const img = await new Promise<HTMLImageElement | null>((resolve) => {
      const el = new Image();
      if (!srcUrl.startsWith('blob:') && !srcUrl.startsWith('data:')) {
        el.crossOrigin = 'anonymous';
      }
      el.onload = () => resolve(el);
      el.onerror = () => resolve(null);
      el.src = srcUrl;
    });
    if (!img || img.naturalWidth <= 0) return;
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    c.getContext('2d')?.drawImage(img, 0, 0);
    const layerRect = { x: target.x, y: target.y, width: target.width, height: target.height };
    const poly = selectObjectInRect(c, layerRect, layerRect);
    if (poly.length >= 3) {
      setSelectionPath(poly);
      setActiveSelectionMask({ paths: [{ op: 'add', kind: 'freehand', points: poly }], feather: selectionFeather });
      pushToast('Subject selected (marching ants active).', 'success');
    } else {
      pushToast('Could not isolate a distinct subject on this layer.', 'warning');
    }
  }, [pushToast, selectedLayerIds]);

  // Shape Tool Suite (U): creates a crisp clipping-ready vector shape layer sized strictly to drawn bounds
  const handleCreateShapeLayer = useCallback(
    (
      rect: { x: number; y: number; width: number; height: number; rotation?: number },
      opts: ShapeToolOptions
    ) => {
      const w = Math.max(8, Math.round(rect.width));
      const h = Math.max(8, Math.round(rect.height));
      const x = Math.round(rect.x);
      const y = Math.round(rect.y);
      const rotation = typeof rect.rotation === 'number' && Number.isFinite(rect.rotation) ? rect.rotation : 0;
      const imgUrl = renderShapeToDataUrl(w, h, opts);
      if (!imgUrl) return;
      const newId = `shape-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const shapeLayer: AlbumLayer = {
        id: newId,
        name: `Shape (${opts.kind.replace('_', ' ')})`,
        type: 'image',
        x,
        y,
        width: w,
        height: h,
        ...DEFAULT_LAYER_STYLE,
        rotation,
        opacity: 100,
        blendMode: 'normal',
        visible: true,
        imageSrc: imgUrl,
        naturalWidth: w,
        naturalHeight: h,
        isShapeLayer: true,
        shapeKind: opts.kind,
        shapeOptions: { ...opts },
      };
      mutateSheet(
        (prev) => ({
          ...prev,
          layers: insertAboveSelected(prev.layers, [shapeLayer], primarySelectedLayerId),
        }),
        true
      );
      setSelectedLayerIds([newId]);
      setSelectedClipTarget('slot');
      pushToast(`Created ${shapeLayer.name} (clip photos above with Ctrl+Alt+G).`, 'success');
    },
    [mutateSheet, primarySelectedLayerId, pushToast]
  );

  // Double-click any photo in bottom filmstrip -> clip by width uncropped into selected layer!
  const handleDoubleClickPhoto = useCallback(
    (photoId: string) => {
      const photo = photosById.get(photoId);
      if (!photo) return;

      mutateSheet((prev) => {
        let targetIdx = prev.layers.findIndex(
          (l) => l.id === primarySelectedLayerId && l.type === 'clip_box'
        );
        if (targetIdx === -1) {
          targetIdx = prev.layers.findIndex(
            (l) =>
              l.type === 'clip_box' &&
              !l.clippedPhoto &&
              (l.slotOrientation === 'portrait') === photo.isPortrait
          );
        }
        if (targetIdx === -1) {
          targetIdx = prev.layers.findIndex((l) => l.type === 'clip_box' && !l.clippedPhoto);
        }
        if (targetIdx === -1) {
          const maxW = photo.isPortrait ? 260 : 420;
          const aspect = photo.width / Math.max(1, photo.height);
          const w = photo.isPortrait ? Math.round(360 * aspect) : maxW;
          const h = photo.isPortrait ? 360 : Math.round(maxW / aspect);
          const newLayer: AlbumLayer = {
            id: `img-${Date.now()}`,
            name: photo.name,
            type: 'image',
            x: Math.round((prev.spec.workWidth - w) / 2),
            y: Math.round((prev.spec.workHeight - h) / 2),
            width: w,
            height: h,
            ...DEFAULT_LAYER_STYLE,
            imageSrc: photo.src,
            sourcePhotoId: photo.id,
            naturalWidth: photo.width,
            naturalHeight: photo.height,
            isSmartObject: clipAsSmartObject,
          };
          setSelectedLayerIds([newLayer.id]);
          setSelectedClipTarget('slot');
          return {
            ...prev,
            layers: insertAboveSelected(prev.layers, [newLayer], primarySelectedLayerId),
          };
        }

        const nextLayers = [...prev.layers];
        const target = nextLayers[targetIdx];
        const oldPhotoId = target.clippedPhoto?.photoId;
        if (oldPhotoId && oldPhotoId !== photo.id) {
          setManualUsedIds((s) => {
            if (!s.has(oldPhotoId)) return s;
            const n = new Set(s);
            n.delete(oldPhotoId);
            return n;
          });
        }
        setManualUnusedIds((s) => {
          if (!s.has(photo.id)) return s;
          const n = new Set(s);
          n.delete(photo.id);
          return n;
        });
        nextLayers[targetIdx] = {
          ...target,
          clippedPhoto: {
            photoId: photo.id,
            photoName: photo.name,
            src: photo.src,
            naturalWidth: photo.width,
            naturalHeight: photo.height,
            scale: 1,
            panX: 0,
            panY: 0,
            flipX: false,
            flipY: false,
            isSmartObject: clipAsSmartObject,
            fitMode: 'cover', // Fills width & height cleanly keeping exact aspect ratio & zero pixel loss!
          },
        };
        setSelectedLayerIds([target.id]);
        return { ...prev, layers: nextLayers };
      }, true);
      pushToast(`Clipped ${photo.name} (cover fill, keep ratio)`, 'success');
    },
    [clipAsSmartObject, mutateSheet, photosById, primarySelectedLayerId, pushToast]
  );

  const handleDropPhotoOnSlot = useCallback(
    (slotId: string, photoId: string) => {
      const photo = photosById.get(photoId);
      if (!photo) return;
      mutateSheet((prev) => {
        const oldSlot = prev.layers.find((l) => l.id === slotId && l.type === 'clip_box');
        const oldPhotoId = oldSlot?.clippedPhoto?.photoId;
        if (oldPhotoId && oldPhotoId !== photo.id) {
          setManualUsedIds((s) => {
            if (!s.has(oldPhotoId)) return s;
            const n = new Set(s);
            n.delete(oldPhotoId);
            return n;
          });
        }
        setManualUnusedIds((s) => {
          if (!s.has(photo.id)) return s;
          const n = new Set(s);
          n.delete(photo.id);
          return n;
        });
        return {
          ...prev,
          layers: prev.layers.map((layer) =>
            layer.id === slotId && layer.type === 'clip_box'
              ? {
                  ...layer,
                  clippedPhoto: {
                    photoId: photo.id,
                    photoName: photo.name,
                    src: photo.src,
                    naturalWidth: photo.width,
                    naturalHeight: photo.height,
                    scale: 1,
                    panX: 0,
                    panY: 0,
                    flipX: false,
                    flipY: false,
                    isSmartObject: clipAsSmartObject,
                    nativeSrc: photo.src,
                    smartObjectData: clipAsSmartObject
                      ? createInitialSmartDoc(
                          photo.name,
                          photo.src,
                          photo.width,
                          photo.height,
                          prev.spec.dpi
                        )
                      : undefined,
                    fitMode: 'cover',
                  },
                }
              : layer
          ),
        };
      }, true);
      setSelectedLayerIds([slotId]);
      pushToast(`Clipped ${photo.name} into slot`, 'success');
    },
    [clipAsSmartObject, mutateSheet, photosById, pushToast]
  );

  const handleDropExternalImageOnSlot = useCallback(
    (slotId: string, src: string, name: string) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      const applyClip = (natW: number, natH: number) => {
        mutateSheet(
          (prev) => ({
            ...prev,
            layers: prev.layers.map((layer) =>
              layer.id === slotId && layer.type === 'clip_box'
                ? {
                    ...layer,
                    clippedPhoto: {
                      photoId: `ext-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                      photoName: name || 'Dropped Image',
                      src,
                      nativeSrc: src,
                      naturalWidth: natW,
                      naturalHeight: natH,
                      scale: 1,
                      panX: 0,
                      panY: 0,
                      flipX: false,
                      flipY: false,
                      isSmartObject: clipAsSmartObject,
                      smartObjectData: clipAsSmartObject
                        ? createInitialSmartDoc(name || 'Dropped Image', src, natW, natH, prev.spec.dpi)
                        : undefined,
                      fitMode: 'cover',
                    },
                  }
                : layer
            ),
          }),
          true
        );
        setSelectedLayerIds([slotId]);
        pushToast(`Clipped ${name || 'image'} into slot`, 'success');
      };
      img.onload = async () => {
        try {
          if (typeof img.decode === 'function') await img.decode();
        } catch {
          // ignore decode hint error
        }
        applyClip(img.naturalWidth || 1200, img.naturalHeight || 800);
      };
      img.onerror = () => applyClip(1200, 800);
      img.src = src;
    },
    [clipAsSmartObject, mutateSheet, pushToast]
  );

  const handleDropPhotoNewLayer = useCallback(
    (photoId: string, x: number, y: number) => {
      const photo = photosById.get(photoId);
      if (!photo) return;
      const curLayers = latestSheetRef.current.layers;
      // Reactive RAPID_CLIP_BOX / RAPID_CLIP_BOX_V container hit-test (top-to-bottom)
      const clipTargetIdx = (() => {
        for (let i = curLayers.length - 1; i >= 0; i--) {
          const l = curLayers[i];
          if (!l.visible || l.locked || l.type === 'background') continue;
          if (!l.isClipContainer && !isDynamicClipBoxName(l.name)) continue;
          if (x >= l.x && x <= l.x + l.width && y >= l.y && y <= l.y + l.height) {
            return i;
          }
        }
        return -1;
      })();

      if (clipTargetIdx >= 0) {
        const container = curLayers[clipTargetIdx];
        const fitted = computeFittedImageRect(
          photo.width,
          photo.height,
          container.width,
          container.height,
          'cover',
          1,
          0,
          0
        );
        const clippedLayer: AlbumLayer = {
          id: `img-clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: photo.name,
          type: 'image',
          x: Math.round(container.x + fitted.offsetX),
          y: Math.round(container.y + fitted.offsetY),
          width: Math.max(4, Math.round(fitted.drawW)),
          height: Math.max(4, Math.round(fitted.drawH)),
          ...DEFAULT_LAYER_STYLE,
          isClippingMask: true,
          imageSrc: photo.src,
          nativeSrc: photo.src,
          sourcePhotoId: photo.id,
          naturalWidth: photo.width,
          naturalHeight: photo.height,
          isSmartObject: clipAsSmartObject,
          smartObjectData: clipAsSmartObject
            ? createInitialSmartDoc(
                photo.name,
                photo.src,
                photo.width,
                photo.height,
                latestSheetRef.current.spec.dpi
              )
            : undefined,
        };
        mutateSheet((prev) => {
          const idx = prev.layers.findIndex((l) => l.id === container.id);
          if (idx === -1) return prev;
          const next = [...prev.layers];
          next.splice(idx + 1, 0, clippedLayer);
          return { ...prev, layers: next };
        }, true);
        setSelectedLayerIds([clippedLayer.id]);
        setSelectedClipTarget('slot');
        setActiveEditTarget('layer');
        pushToast(`Auto-clipped "${photo.name}" into "${container.name}"`, 'success');
        return;
      }

      const w = photo.isPortrait ? 240 : 340;
      const h = Math.round(w * (photo.height / Math.max(1, photo.width)));
      const newLayer: AlbumLayer = {
        id: `img-${Math.random().toString(36).slice(2, 9)}`,
        name: photo.name,
        type: 'image',
        x: Math.round(x - w / 2),
        y: Math.round(y - h / 2),
        width: w,
        height: h,
        ...DEFAULT_LAYER_STYLE,
        imageSrc: photo.src,
        nativeSrc: photo.src,
        sourcePhotoId: photo.id,
        naturalWidth: photo.width,
        naturalHeight: photo.height,
        isSmartObject: clipAsSmartObject,
        smartObjectData: clipAsSmartObject
          ? createInitialSmartDoc(
              photo.name,
              photo.src,
              photo.width,
              photo.height,
              latestSheetRef.current.spec.dpi
            )
          : undefined,
      };
      mutateSheet(
        (prev) => ({
          ...prev,
          layers: insertAboveSelected(prev.layers, [newLayer], primarySelectedLayerId),
        }),
        true
      );
      setSelectedLayerIds([newLayer.id]);
      setSelectedClipTarget('slot');
      setActiveEditTarget('layer');
    },
    [clipAsSmartObject, mutateSheet, photosById, primarySelectedLayerId, pushToast]
  );

  // Drop or paste any image directly from browser or OS (transparent PNG/JPG/WebP, ZERO bg color added!)
  const handleDropExternalImage = useCallback(
    (src: string, name: string, x?: number, y?: number) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      const insert = (natW: number, natH: number) => {
        const cx = x ?? latestSheetRef.current.spec.workWidth / 2;
        const cy = y ?? latestSheetRef.current.spec.workHeight / 2;
        const curLayers = latestSheetRef.current.layers;

        // Reactive RAPID_CLIP_BOX / RAPID_CLIP_BOX_V container hit-test on external image drops
        if (x !== undefined && y !== undefined) {
          let hitContainer: AlbumLayer | null = null;
          for (let i = curLayers.length - 1; i >= 0; i--) {
            const l = curLayers[i];
            if (!l.visible || l.locked || l.type === 'background') continue;
            if (!l.isClipContainer && !isDynamicClipBoxName(l.name)) continue;
            if (x >= l.x && x <= l.x + l.width && y >= l.y && y <= l.y + l.height) {
              hitContainer = l;
              break;
            }
          }
          if (hitContainer) {
            const fitted = computeFittedImageRect(
              natW,
              natH,
              hitContainer.width,
              hitContainer.height,
              'cover',
              1,
              0,
              0
            );
            const clippedLayer: AlbumLayer = {
              id: `ext-clip-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              name: name || 'Dropped Image',
              type: 'image',
              x: Math.round(hitContainer.x + fitted.offsetX),
              y: Math.round(hitContainer.y + fitted.offsetY),
              width: Math.max(4, Math.round(fitted.drawW)),
              height: Math.max(4, Math.round(fitted.drawH)),
              ...DEFAULT_LAYER_STYLE,
              isClippingMask: true,
              imageSrc: src,
              nativeSrc: src,
              naturalWidth: natW,
              naturalHeight: natH,
              isSmartObject: clipAsSmartObject,
              smartObjectData: clipAsSmartObject
                ? createInitialSmartDoc(
                    name || 'Dropped Image',
                    src,
                    natW,
                    natH,
                    latestSheetRef.current.spec.dpi
                  )
                : undefined,
            };
            const targetId = hitContainer.id;
            mutateSheet((prev) => {
              const idx = prev.layers.findIndex((l) => l.id === targetId);
              if (idx === -1) return prev;
              const next = [...prev.layers];
              next.splice(idx + 1, 0, clippedLayer);
              return { ...prev, layers: next };
            }, true);
            setSelectedLayerIds([clippedLayer.id]);
            setSelectedClipTarget('slot');
            setActiveEditTarget('layer');
            pushToast(`Auto-clipped "${name}" into "${hitContainer.name}"`, 'success');
            return;
          }
        }

        const aspect = natW / Math.max(1, natH);
        const maxSide = 440;
        const w = aspect >= 1 ? maxSide : Math.round(maxSide * aspect);
        const h = aspect >= 1 ? Math.round(maxSide / aspect) : maxSide;
        const newLayer: AlbumLayer = {
          id: `ext-img-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          name: name || 'Dropped Image',
          type: 'image',
          x: Math.round(cx - w / 2),
          y: Math.round(cy - h / 2),
          width: Math.max(40, w),
          height: Math.max(40, h),
          ...DEFAULT_LAYER_STYLE,
          imageSrc: src,
          nativeSrc: src,
          naturalWidth: natW,
          naturalHeight: natH,
          isSmartObject: clipAsSmartObject,
          smartObjectData: clipAsSmartObject
            ? createInitialSmartDoc(
                name || 'Dropped Image',
                src,
                natW,
                natH,
                latestSheetRef.current.spec.dpi
              )
            : undefined,
        };
        mutateSheet(
          (prev) => ({
            ...prev,
            layers: insertAboveSelected(prev.layers, [newLayer], primarySelectedLayerId),
          }),
          true
        );
        setSelectedLayerIds([newLayer.id]);
        setSelectedClipTarget('slot');
        setActiveEditTarget('layer');
        pushToast(`Added "${name}" as Smart Object (original transparency kept)`, 'success');
      };
      img.onload = async () => {
        try {
          if (typeof img.decode === 'function') await img.decode();
        } catch {
          // ignore decode hint error
        }
        insert(img.naturalWidth || 400, img.naturalHeight || 300);
      };
      img.onerror = () => insert(400, 300);
      img.src = src;
    },
    [clipAsSmartObject, mutateSheet, primarySelectedLayerId, pushToast]
  );

  // Drop a photo onto a painted Brush Layer -> keeps the Brush Layer editable underneath
  // and clips the photo directly ABOVE it sized strictly to the drawn brush bounds!
  const handleDropPhotoOnBrushLayer = useCallback(
    (brushLayerId: string, photoId: string) => {
      const photo = photosById.get(photoId);
      const brushLayer = latestSheetRef.current.layers.find((l) => l.id === brushLayerId);
      if (!photo || !brushLayer || !brushLayer.brushStrokes?.length) return;

      const { workWidth, workHeight } = latestSheetRef.current.spec;
      const bounds = computeBrushLayerBounds(brushLayer.brushStrokes, workWidth, workHeight);

      const clippedImgLayer: AlbumLayer = {
        id: `img-clip-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        name: photo.name,
        type: 'image',
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
        ...DEFAULT_LAYER_STYLE,
        isClippingMask: true,
        isSmartObject: clipAsSmartObject,
        imageSrc: photo.src,
        nativeSrc: photo.src,
        smartObjectData: clipAsSmartObject
          ? createInitialSmartDoc(
              photo.name,
              photo.src,
              photo.width,
              photo.height,
              latestSheetRef.current.spec.dpi
            )
          : undefined,
        sourcePhotoId: photo.id,
        naturalWidth: photo.width,
        naturalHeight: photo.height,
      };

      mutateSheet((prev) => {
        const idx = prev.layers.findIndex((l) => l.id === brushLayerId);
        if (idx === -1) return prev;
        const next = [...prev.layers];
        next.splice(idx + 1, 0, clippedImgLayer);
        return { ...prev, layers: next };
      }, true);
      setSelectedLayerIds([clippedImgLayer.id]);
      setSelectedClipTarget('slot');
      pushToast(`Clipped "${photo.name}" above "${brushLayer.name}" (brush layer remains editable).`, 'success');
    },
    [clipAsSmartObject, mutateSheet, photosById, pushToast]
  );

  // Global Ctrl+V paste images directly from browser or OS clipboard!
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            handleDropExternalImage(
              URL.createObjectURL(file),
              file.name || 'pasted-image.png'
            );
            return;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleDropExternalImage]);

  const handleApplyAsset = useCallback(
    async (asset: StudioAsset, dropX?: number, dropY?: number, targetLayerId?: string | null) => {
      if (asset.category === 'backgrounds') {
        const curBg = latestSheetRef.current?.layers.find((l) => l.type === 'background');
        const prevSnap = curBg
          ? {
              name: curBg.name,
              bgColor: curBg.bgColor,
              bgGradient: curBg.bgGradient,
              bgImageSrc: curBg.bgImageSrc,
            }
          : null;
        const nextSnap = {
          name: `Background — ${asset.name}`,
          bgColor: asset.bgColor || '#ffffff',
          bgGradient: asset.bgGradient,
          bgImageSrc: asset.isLocal ? asset.src : undefined,
        };
        recordBgHistoryRef.current?.(prevSnap, nextSnap);
        mutateSheet((prev) => ({
          ...prev,
          layers: prev.layers.map((l) =>
            l.type === 'background'
              ? {
                  ...l,
                  name: nextSnap.name,
                  bgColor: nextSnap.bgColor,
                  bgGradient: nextSnap.bgGradient,
                  bgImageSrc: nextSnap.bgImageSrc,
                  bgModified: true,
                }
              : l
          ),
        }), true);
        pushToast(`Background set: ${asset.name}`, 'success');
        return;
      }

      if (asset.category === 'masks') {
        const maskUrl = asset.src ? await normalizeMaskImageToAlpha(asset.src) : undefined;
        const lid = targetLayerId ?? primarySelectedLayerId;
        const target = sheet.layers.find(
          (l) => l.id === lid && (l.type === 'clip_box' || l.type === 'image')
        );
        if (target) {
          mutateSheet((prev) => ({
            ...prev,
            layers: prev.layers.map((l) => {
              if (l.id !== target.id) return l;
              const isPortrait =
                l.slotOrientation === 'portrait' ||
                /_V$/i.test(l.name) ||
                (l.slotOrientation !== 'landscape' && l.height > l.width);
              const nextName =
                l.type === 'clip_box' || /^RAPID_CLIP_BOX/i.test(l.name)
                  ? isPortrait
                    ? 'RAPID_CLIP_BOX_V'
                    : 'RAPID_CLIP_BOX'
                  : l.name;
              return {
                ...l,
                name: nextName,
                maskShape: maskUrl ? 'none' : asset.maskShape || 'none',
                maskUrl: maskUrl || undefined,
                originalShapeSrc: undefined,
                boxFillColor: 'transparent',
                shapeFillColor: 'transparent',
                cornerRadius: 0,
                isShapeLayer: false,
                shapeModified: false,
                maskModified: true,
                ...(l.type === 'clip_box' ? { isClipContainer: true } : {}),
              };
            }),
          }), true);
          pushToast(`Applied ${asset.name} to ${target.name}`, 'success');
        } else {
          handleAddStandaloneMaskLayer(
            asset.maskShape || 'rounded',
            asset.name,
            maskUrl,
            asset.defaultWidth || 420,
            asset.defaultHeight || 340,
            dropX,
            dropY
          );
        }
        return;
      }

      const isOverlay = asset.category === 'overlays';
      // When dropping an overlay onto a non-background layer (clip_box / image / mask),
      // clip it directly above that target (even if something is already clipped there)!
      if (isOverlay && targetLayerId) {
        const targetIdx = sheet.layers.findIndex(
          (l) => l.id === targetLayerId && l.type !== 'background'
        );
        if (targetIdx !== -1) {
          const targetLayer = sheet.layers[targetIdx];
          let insertIdx = targetIdx + 1;
          // Walk past any already-clipped layers belonging to this same base stack
          while (
            insertIdx < sheet.layers.length &&
            sheet.layers[insertIdx].isClippingMask
          ) {
            insertIdx++;
          }
          const clippedOverlay: AlbumLayer = {
            id: `ovl-${Math.random().toString(36).slice(2, 9)}`,
            name: asset.name,
            type: 'image',
            x: targetLayer.x,
            y: targetLayer.y,
            width: targetLayer.width,
            height: targetLayer.height,
            ...DEFAULT_LAYER_STYLE,
            opacity: asset.defaultOpacity ?? 65,
            blendMode: asset.defaultBlendMode ?? 'screen',
            isClippingMask: true,
            imageSrc: asset.src,
            assetCategory: asset.category,
            ...(targetLayer.psdGroupPath
              ? { psdGroupPath: [...targetLayer.psdGroupPath] }
              : {}),
          };
          mutateSheet((prev) => {
            const tIdx = prev.layers.findIndex((l) => l.id === targetLayerId);
            if (tIdx === -1) return prev;
            let idx = tIdx + 1;
            while (idx < prev.layers.length && prev.layers[idx].isClippingMask) {
              idx++;
            }
            const next = [...prev.layers];
            next.splice(idx, 0, clippedOverlay);
            return { ...prev, layers: next };
          }, true);
          setSelectedLayerIds([clippedOverlay.id]);
          setSelectedClipTarget('slot');
          pushToast(`Clipped overlay "${asset.name}" to "${targetLayer.name}".`, 'success');
          return;
        }
      }

      const w = asset.defaultWidth || (isOverlay ? sheet.spec.workWidth : 240);
      const h = asset.defaultHeight || (isOverlay ? sheet.spec.workHeight : 240);
      const newLayer: AlbumLayer = {
        id: `ast-${Math.random().toString(36).slice(2, 9)}`,
        name: asset.name,
        type: 'image',
        x: isOverlay ? 0 : Math.round((dropX ?? sheet.spec.workWidth / 2) - w / 2),
        y: isOverlay ? 0 : Math.round((dropY ?? sheet.spec.workHeight / 2) - h / 2),
        width: w,
        height: h,
        ...DEFAULT_LAYER_STYLE,
        opacity: asset.defaultOpacity ?? 100,
        blendMode: asset.defaultBlendMode ?? 'normal',
        imageSrc: asset.src,
        assetCategory: asset.category,
      };
      mutateSheet(
        (prev) => ({
          ...prev,
          layers: insertAboveSelected(prev.layers, [newLayer], primarySelectedLayerId),
        }),
        true
      );
      setSelectedLayerIds([newLayer.id]);
      setSelectedClipTarget('slot');
    },
    [
      handleAddStandaloneMaskLayer,
      mutateSheet,
      primarySelectedLayerId,
      pushToast,
      sheet.layers,
      sheet.spec.workHeight,
      sheet.spec.workWidth,
    ]
  );

  // Check if exactly 2 image/clip_box layers are selected (enables Swap Two!)
  const swappablePair = useMemo(() => {
    if (selectedLayerIds.length !== 2) return null;
    const a = sheet.layers.find((l) => l.id === selectedLayerIds[0]);
    const b = sheet.layers.find((l) => l.id === selectedLayerIds[1]);
    if (!a || !b) return null;
    const isMedia = (l: AlbumLayer) => l.type === 'clip_box' || l.type === 'image';
    if (isMedia(a) && isMedia(b)) return [a, b] as const;
    return null;
  }, [selectedLayerIds, sheet.layers]);

  // Photoshop 2025 Merge Engine: exact world union bounds (excluding clipped overflow!)
  const computeLayerWorldBounds = useCallback(
    (l: AlbumLayer, docW: number, docH: number): { minX: number; minY: number; maxX: number; maxY: number } => {
      if (l.type === 'background') return { minX: 0, minY: 0, maxX: docW, maxY: docH };
      if (l.type === 'brush' && l.brushStrokes?.length) {
        const b = computeBrushLayerBounds(l.brushStrokes, docW, docH);
        return { minX: b.x, minY: b.y, maxX: b.x + b.width, maxY: b.y + b.height };
      }
      const rotRad = ((l.rotation || 0) * Math.PI) / 180;
      if (Math.abs(rotRad) < 1e-4) {
        return { minX: l.x, minY: l.y, maxX: l.x + l.width, maxY: l.y + l.height };
      }
      const cx = l.x + l.width / 2;
      const cy = l.y + l.height / 2;
      const hw = l.width / 2;
      const hh = l.height / 2;
      const cosR = Math.cos(rotRad);
      const sinR = Math.sin(rotRad);
      const corners = [
        [-hw, -hh],
        [hw, -hh],
        [hw, hh],
        [-hw, hh],
      ];
      let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity;
      for (const [dx, dy] of corners) {
        const wx = cx + dx * cosR - dy * sinR;
        const wy = cy + dx * sinR + dy * cosR;
        if (wx < minX) minX = wx;
        if (wx > maxX) maxX = wx;
        if (wy < minY) minY = wy;
        if (wy > maxY) maxY = wy;
      }
      return { minX, minY, maxX, maxY };
    },
    []
  );

  const computeMergeUnionBounds = useCallback(
    (layersToDraw: AlbumLayer[], docW: number, docH: number) => {
      if (layersToDraw.some((l) => l.visible && l.type === 'background')) {
        return { x: 0, y: 0, width: docW, height: docH };
      }
      let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity;
      for (let i = 0; i < layersToDraw.length; i++) {
        const l = layersToDraw[i];
        if (!l.visible) continue;
        // Clipped layers (Ctrl+Alt+G) NEVER expand the merged bounds beyond their base box!
        if (l.isClippingMask && i > 0) continue;
        const b = computeLayerWorldBounds(l, docW, docH);
        const pad = l.type === 'text' ? Math.max(8, Math.round((l.fontSize || 44) * 0.25)) : 4;
        minX = Math.min(minX, b.minX - pad);
        minY = Math.min(minY, b.minY - pad);
        maxX = Math.max(maxX, b.maxX + pad);
        maxY = Math.max(maxY, b.maxY + pad);
      }
      if (!isFinite(minX)) return { x: 0, y: 0, width: docW, height: docH };
      const x = Math.max(0, Math.floor(minX));
      const y = Math.max(0, Math.floor(minY));
      const x2 = Math.min(docW, Math.ceil(maxX));
      const y2 = Math.min(docH, Math.ceil(maxY));
      return {
        x,
        y,
        width: Math.max(4, x2 - x),
        height: Math.max(4, y2 - y),
      };
    },
    [computeLayerWorldBounds]
  );

  const cropCanvasToTightAlphaBounds = useCallback(
    (
      canvas: HTMLCanvasElement,
      offsetX: number,
      offsetY: number
    ): { url: string; x: number; y: number; width: number; height: number } | null => {
      const cw = canvas.width;
      const ch = canvas.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx || cw <= 0 || ch <= 0) return null;
      let imgData: ImageData;
      try {
        imgData = ctx.getImageData(0, 0, cw, ch);
      } catch {
        return {
          url: canvas.toDataURL('image/png'),
          x: offsetX,
          y: offsetY,
          width: cw,
          height: ch,
        };
      }
      const d = imgData.data;
      let minX = cw,
        minY = ch,
        maxX = -1,
        maxY = -1;
      for (let y = 0; y < ch; y++) {
        const row = y * cw * 4;
        for (let x = 0; x < cw; x++) {
          if (d[row + x * 4 + 3] > 0) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      if (maxX < minX || maxY < minY) return null;
      const tightW = Math.max(1, maxX - minX + 1);
      const tightH = Math.max(1, maxY - minY + 1);
      const trimmed = document.createElement('canvas');
      trimmed.width = tightW;
      trimmed.height = tightH;
      const tctx = trimmed.getContext('2d')!;
      tctx.drawImage(canvas, minX, minY, tightW, tightH, 0, 0, tightW, tightH);
      if (typeof createImageBitmap === 'function') {
        createImageBitmap(trimmed).then((bm) => bm.close()).catch(() => {});
      }
      return {
        url: trimmed.toDataURL('image/png'),
        x: Math.round(offsetX + minX),
        y: Math.round(offsetY + minY),
        width: tightW,
        height: tightH,
      };
    },
    []
  );

  // Photoshop 2025 Merge Engine helper: composites an ordered slice of layers (with clipping masks, shapes, brushes, text scales & masks!) onto a union canvas
  const rasterizeLayersToCanvas = useCallback(
    async (
      layersToDraw: AlbumLayer[],
      docW: number,
      docH: number,
      region?: { x: number; y: number; width: number; height: number }
    ): Promise<HTMLCanvasElement> => {
      const reg = region || { x: 0, y: 0, width: docW, height: docH };
      const c = document.createElement('canvas');
      c.width = Math.max(4, Math.round(reg.width));
      c.height = Math.max(4, Math.round(reg.height));
      const ctx = c.getContext('2d')!;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      const loadImg = (url: string) =>
        new Promise<HTMLImageElement | null>((resolve) => {
          const el = new Image();
          if (!url.startsWith('blob:') && !url.startsWith('data:')) el.crossOrigin = 'anonymous';
          el.onload = () => resolve(el);
          el.onerror = () => resolve(null);
          el.src = url;
        });

      const toGco = (bm?: BlendMode): GlobalCompositeOperation =>
        bm === 'multiply' ||
        bm === 'screen' ||
        bm === 'overlay' ||
        bm === 'darken' ||
        bm === 'lighten' ||
        bm === 'color-dodge' ||
        bm === 'color-burn' ||
        bm === 'hard-light' ||
        bm === 'soft-light' ||
        bm === 'difference' ||
        bm === 'exclusion' ||
        bm === 'hue' ||
        bm === 'saturation' ||
        bm === 'color' ||
        bm === 'luminosity'
          ? bm
          : 'source-over';

      const drawSingleLayer = async (targetCtx: CanvasRenderingContext2D, l: AlbumLayer) => {
        if (l.type === 'background') {
          targetCtx.fillStyle = l.bgColor || '#ffffff';
          targetCtx.fillRect(0, 0, c.width, c.height);
          if (l.bgImageSrc) {
            const bg = await loadImg(l.bgImageSrc);
            if (bg) targetCtx.drawImage(bg, -reg.x, -reg.y, docW, docH);
          }
          return;
        }
        if (l.type === 'brush' && l.brushStrokes?.length) {
          targetCtx.save();
          targetCtx.translate(-reg.x, -reg.y);
          renderBrushStrokesToContext(targetCtx, l.brushStrokes, 1, 1);
          targetCtx.restore();
          return;
        }
        if (l.type === 'text' && l.textContent) {
          targetCtx.save();
          const lx = l.x - reg.x;
          const ly = l.y - reg.y;
          targetCtx.translate(lx + l.width / 2, ly + l.height / 2);
          if (l.rotation) targetCtx.rotate((l.rotation * Math.PI) / 180);
          targetCtx.scale(
            (l.flipX ? -1 : 1) * (l.textScaleX ?? 1),
            (l.flipY ? -1 : 1) * (l.textScaleY ?? 1)
          );
          targetCtx.fillStyle = l.textColor || '#ffffff';
          targetCtx.font = `${l.fontWeight || 600} ${l.fontSize || 48}px ${l.fontFamily || 'Inter, sans-serif'}`;
          targetCtx.textBaseline = 'top';
          targetCtx.fillText(l.textContent, -l.width / 2, -l.height / 2);
          targetCtx.restore();
          return;
        }
        if (l.type === 'clip_box') {
          const baseC = document.createElement('canvas');
          baseC.width = c.width;
          baseC.height = c.height;
          const bCtx = baseC.getContext('2d')!;
          bCtx.imageSmoothingEnabled = true;
          bCtx.imageSmoothingQuality = 'high';
          const lx = l.x - reg.x;
          const ly = l.y - reg.y;
          bCtx.save();
          bCtx.translate(lx + l.width / 2, ly + l.height / 2);
          if (l.rotation) bCtx.rotate((l.rotation * Math.PI) / 180);
          bCtx.scale(l.flipX ? -1 : 1, l.flipY ? -1 : 1);
          const baseSrc = l.maskUrl || l.originalShapeSrc;
          if (baseSrc) {
            const bImg = await loadImg(baseSrc);
            if (bImg) bCtx.drawImage(bImg, -l.width / 2, -l.height / 2, l.width, l.height);
          } else {
            const r = Math.max(0, l.cornerRadius || 0);
            bCtx.beginPath();
            if (r > 0 && typeof bCtx.roundRect === 'function') {
              bCtx.roundRect(-l.width / 2, -l.height / 2, l.width, l.height, r);
            } else {
              bCtx.rect(-l.width / 2, -l.height / 2, l.width, l.height);
            }
            bCtx.fillStyle = l.boxFillColor || '#888888';
            bCtx.fill();
          }
          bCtx.restore();

          if (l.clippedPhoto) {
            const cp = l.clippedPhoto;
            const pSrc = cp.pfixPreviewSrc || cp.src;
            if (pSrc) {
              const pImg = await loadImg(pSrc);
              if (pImg) {
                const pRect =
                  cp.lockedRect ||
                  (() => {
                    const f = computeFittedImageRect(
                      cp.naturalWidth || pImg.naturalWidth,
                      cp.naturalHeight || pImg.naturalHeight,
                      l.width,
                      l.height,
                      cp.fitMode,
                      cp.scale,
                      cp.panX,
                      cp.panY
                    );
                    return {
                      x: l.x + f.offsetX,
                      y: l.y + f.offsetY,
                      width: f.drawW,
                      height: f.drawH,
                    };
                  })();
                bCtx.save();
                bCtx.globalCompositeOperation = 'source-in';
                const px = pRect.x - reg.x;
                const py = pRect.y - reg.y;
                bCtx.translate(px + pRect.width / 2, py + pRect.height / 2);
                bCtx.scale(cp.flipX ? -1 : 1, cp.flipY ? -1 : 1);
                bCtx.drawImage(pImg, -pRect.width / 2, -pRect.height / 2, pRect.width, pRect.height);
                bCtx.restore();
              }
            }
          }
          targetCtx.drawImage(baseC, 0, 0);
          return;
        }

        const src = l.pfixPreviewSrc || l.imageSrc;
        if (!src) return;
        const img = await loadImg(src);
        if (!img) return;
        const layerC = document.createElement('canvas');
        layerC.width = c.width;
        layerC.height = c.height;
        const lCtx = layerC.getContext('2d')!;
        lCtx.imageSmoothingEnabled = true;
        lCtx.imageSmoothingQuality = 'high';
        const lx = l.x - reg.x;
        const ly = l.y - reg.y;
        lCtx.save();
        lCtx.translate(lx + l.width / 2, ly + l.height / 2);
        if (l.rotation) lCtx.rotate((l.rotation * Math.PI) / 180);
        lCtx.scale(l.flipX ? -1 : 1, l.flipY ? -1 : 1);
        lCtx.drawImage(img, -l.width / 2, -l.height / 2, l.width, l.height);
        if (l.hasLayerMask && l.layerMaskSrc) {
          const mImg = await loadImg(l.layerMaskSrc);
          if (mImg) {
            lCtx.globalCompositeOperation = 'destination-in';
            lCtx.drawImage(mImg, -l.width / 2, -l.height / 2, l.width, l.height);
          }
        }
        lCtx.restore();
        targetCtx.drawImage(layerC, 0, 0);
      };

      for (let i = 0; i < layersToDraw.length; i++) {
        const base = layersToDraw[i];
        if (!base.visible) continue;

        // Gather any immediately following clipping mask layers (Ctrl+Alt+G)
        const clippedChildren: AlbumLayer[] = [];
        let j = i + 1;
        while (j < layersToDraw.length && layersToDraw[j].isClippingMask) {
          if (layersToDraw[j].visible) clippedChildren.push(layersToDraw[j]);
          j++;
        }

        if (clippedChildren.length > 0 && base.type !== 'background') {
          const stackC = document.createElement('canvas');
          stackC.width = c.width;
          stackC.height = c.height;
          const sCtx = stackC.getContext('2d')!;
          await drawSingleLayer(sCtx, base);
          for (const child of clippedChildren) {
            sCtx.save();
            sCtx.globalCompositeOperation = 'source-atop';
            sCtx.globalAlpha = Math.max(0, Math.min(1, child.opacity / 100));
            await drawSingleLayer(sCtx, child);
            sCtx.restore();
          }
          ctx.save();
          ctx.globalAlpha = Math.max(0, Math.min(1, base.opacity / 100));
          ctx.globalCompositeOperation = toGco(base.blendMode);
          ctx.drawImage(stackC, 0, 0);
          ctx.restore();
          i = j - 1;
        } else {
          ctx.save();
          ctx.globalAlpha = Math.max(0, Math.min(1, base.opacity / 100));
          ctx.globalCompositeOperation = toGco(base.blendMode);
          await drawSingleLayer(ctx, base);
          ctx.restore();
        }
      }
      return c;
    },
    []
  );

  // Dynamic Ctrl+E label following Photoshop 2025 conventions
  const dynamicMergeLabel = useMemo(() => {
    if (selectedLayerIds.length > 1) return 'Merge Layers';
    const primary = sheet.layers.find((l) => l.id === selectedLayerIds[selectedLayerIds.length - 1]);
    if (primary) {
      const idx = sheet.layers.findIndex((l) => l.id === primary.id);
      if (idx >= 0 && sheet.layers[idx + 1]?.isClippingMask) return 'Merge Clipping Mask';
      if (primary.psdGroupPath?.length) return 'Merge Group';
    }
    return 'Merge Down';
  }, [selectedLayerIds, sheet.layers]);

  const handleMergeSmart = useCallback(async () => {
    const curSheet = latestSheetRef.current;
    if (!curSheet.layers.length) return;
    const { workWidth, workHeight } = curSheet.spec;

    // 1. Multi-select → Merge selected layers into tight non-transparent pixel bounds
    if (selectedLayerIds.length > 1) {
      const selSet = new Set(selectedLayerIds);
      const targets = curSheet.layers.filter((l) => selSet.has(l.id));
      if (targets.length < 2) return;
      const topIdx = Math.max(...targets.map((t) => curSheet.layers.indexOf(t)));
      const topLayer = curSheet.layers[topIdx];
      const hasBg = targets.some((t) => t.visible && t.type === 'background');
      const union = computeMergeUnionBounds(targets, workWidth, workHeight);
      const canvas = await rasterizeLayersToCanvas(targets, workWidth, workHeight, union);
      const tight = hasBg
        ? { url: canvas.toDataURL('image/png'), x: 0, y: 0, width: workWidth, height: workHeight }
        : cropCanvasToTightAlphaBounds(canvas, union.x, union.y);
      canvas.width = 0;
      canvas.height = 0;
      if (!tight) {
        pushToast('Merged layers are completely transparent.', 'warning');
        return;
      }
      const merged = buildCleanMergedLayer(topLayer, tight, {
        id: `mrg-${Date.now()}`,
        name: topLayer.name,
        type: hasBg ? 'background' : 'image',
        locked: hasBg,
      });
      mutateSheet((prev) => {
        const next: AlbumLayer[] = [];
        let inserted = false;
        for (let i = 0; i < prev.layers.length; i++) {
          const l = prev.layers[i];
          if (selSet.has(l.id)) {
            if (!inserted && i === topIdx) {
              next.push(merged);
              inserted = true;
            }
          } else {
            next.push(l);
          }
        }
        if (!inserted) next.push(merged);
        return { ...prev, layers: next };
      }, true);
      setSelectedLayerIds([merged.id]);
      pushToast(`Merged ${targets.length} layers (${tight.width}×${tight.height} px).`, 'success');
      return;
    }

    const primary = curSheet.layers.find((l) => l.id === selectedLayerIds[selectedLayerIds.length - 1]);
    if (!primary) return;
    const pIdx = curSheet.layers.findIndex((l) => l.id === primary.id);

    // 2. Base with clipping mask layers above → Merge Clipping Mask strictly within base bounds
    const clippedAbove: AlbumLayer[] = [];
    for (let i = pIdx + 1; i < curSheet.layers.length; i++) {
      if (curSheet.layers[i].isClippingMask) clippedAbove.push(curSheet.layers[i]);
      else break;
    }
    if (clippedAbove.length > 0) {
      const group = [primary, ...clippedAbove];
      const dropIds = new Set(group.map((g) => g.id));
      const union = computeMergeUnionBounds(group, workWidth, workHeight);
      const canvas = await rasterizeLayersToCanvas(group, workWidth, workHeight, union);
      const tight = cropCanvasToTightAlphaBounds(canvas, union.x, union.y);
      canvas.width = 0;
      canvas.height = 0;
      if (!tight) {
        pushToast('Merged clipping mask is completely transparent.', 'warning');
        return;
      }
      const merged = buildCleanMergedLayer(primary, tight, {
        id: `mrg-clip-${Date.now()}`,
        name: primary.name,
        type: 'image',
        locked: false,
      });
      mutateSheet(
        (prev) => ({
          ...prev,
          layers: prev.layers.flatMap((l) => (l.id === primary.id ? [merged] : dropIds.has(l.id) ? [] : [l])),
        }),
        true
      );
      setSelectedLayerIds([merged.id]);
      pushToast(`Merged clipping mask onto "${primary.name}" (${tight.width}×${tight.height} px).`, 'success');
      return;
    }

    // 3. Single layer → Merge Down with layer immediately below (auto-crop unless below is Background)
    if (pIdx <= 0) return;
    const below = curSheet.layers[pIdx - 1];
    const isBelowBg = below.type === 'background';
    const union = isBelowBg
      ? { x: 0, y: 0, width: workWidth, height: workHeight }
      : computeMergeUnionBounds([below, primary], workWidth, workHeight);
    const canvas = await rasterizeLayersToCanvas([below, primary], workWidth, workHeight, union);
    const tight = isBelowBg
      ? { url: canvas.toDataURL('image/png'), x: 0, y: 0, width: workWidth, height: workHeight }
      : cropCanvasToTightAlphaBounds(canvas, union.x, union.y);
    canvas.width = 0;
    canvas.height = 0;
    if (!tight) {
      pushToast('Merged layer is completely transparent.', 'warning');
      return;
    }
    const merged = buildCleanMergedLayer(below, tight, {
      id: below.id,
      name: below.name,
      type: isBelowBg ? 'background' : 'image',
      locked: isBelowBg ? below.locked : false,
    });
    mutateSheet(
      (prev) => ({
        ...prev,
        layers: prev.layers.flatMap((l) => (l.id === below.id ? [merged] : l.id === primary.id ? [] : [l])),
      }),
      true
    );
    setSelectedLayerIds([merged.id]);
    pushToast(
      `Merged "${primary.name}" down into "${below.name}" (${tight.width}×${tight.height} px).`,
      'success'
    );
  }, [computeMergeUnionBounds, cropCanvasToTightAlphaBounds, mutateSheet, pushToast, rasterizeLayersToCanvas, selectedLayerIds]);

  const handleMergeVisible = useCallback(async () => {
    const curSheet = latestSheetRef.current;
    const visible = curSheet.layers.filter((l) => l.visible);
    if (visible.length === 0) return;
    const { workWidth, workHeight } = curSheet.spec;
    const hasBg = visible.some((l) => l.type === 'background');
    const union = hasBg
      ? { x: 0, y: 0, width: workWidth, height: workHeight }
      : computeMergeUnionBounds(visible, workWidth, workHeight);
    const canvas = await rasterizeLayersToCanvas(visible, workWidth, workHeight, union);
    const tight = hasBg
      ? { url: canvas.toDataURL('image/png'), x: 0, y: 0, width: workWidth, height: workHeight }
      : cropCanvasToTightAlphaBounds(canvas, union.x, union.y);
    canvas.width = 0;
    canvas.height = 0;
    if (!tight) {
      pushToast('Visible layers are completely transparent.', 'warning');
      return;
    }
    const merged = buildCleanMergedLayer(visible[visible.length - 1], tight, {
      id: `mrg-vis-${Date.now()}`,
      name: hasBg ? 'Background' : 'Merged Visible',
      type: hasBg ? 'background' : 'image',
      locked: hasBg,
    });
    const hidden = curSheet.layers.filter((l) => !l.visible);
    mutateSheet((prev) => ({ ...prev, layers: [merged, ...hidden] }), true);
    setSelectedLayerIds([merged.id]);
    pushToast('Merged all visible layers (hidden layers kept).', 'success');
  }, [computeMergeUnionBounds, cropCanvasToTightAlphaBounds, mutateSheet, pushToast, rasterizeLayersToCanvas]);

  const handleStampVisible = useCallback(async () => {
    const curSheet = latestSheetRef.current;
    const visible = curSheet.layers.filter((l) => l.visible);
    if (visible.length === 0) return;
    const { workWidth, workHeight } = curSheet.spec;
    const canvas = await rasterizeLayersToCanvas(visible, workWidth, workHeight);
    const url = canvas.toDataURL('image/png');
    const stamped: AlbumLayer = {
      id: `stamp-${Date.now()}`,
      name: `Stamp Visible ${curSheet.layers.length}`,
      type: 'image',
      x: 0,
      y: 0,
      width: workWidth,
      height: workHeight,
      ...DEFAULT_LAYER_STYLE,
      opacity: 100,
      blendMode: 'normal',
      visible: true,
      imageSrc: url,
      nativeSrc: url,
    };
    mutateSheet((prev) => ({ ...prev, layers: [...prev.layers, stamped] }), true);
    setSelectedLayerIds([stamped.id]);
    pushToast('Stamped visible layers onto new top layer.', 'success');
  }, [mutateSheet, pushToast, rasterizeLayersToCanvas]);

  // Context menu action handler
  const handleContextMenuAction = useCallback(
    (action: ContextMenuAction) => {
      if (action === 'duplicate') return handleDuplicateSelected();
      if (action === 'delete') return handleDeleteSelected();
      if (action === 'merge_smart') return void handleMergeSmart();
      if (action === 'merge_visible') return void handleMergeVisible();
      if (action === 'stamp_visible') return void handleStampVisible();

      if (action === 'swap_two' && swappablePair) {
        const [a, b] = swappablePair;
        mutateSheet((prev) => {
          const layers = prev.layers.map((l) => {
            if (l.id !== a.id && l.id !== b.id) return l;
            const other = l.id === a.id ? b : a;
            if (l.type === 'clip_box' && other.type === 'clip_box') {
              return { ...l, clippedPhoto: other.clippedPhoto ? { ...other.clippedPhoto } : null };
            }
            if (l.type === 'image' && other.type === 'image') {
              return {
                ...l,
                imageSrc: other.imageSrc,
                sourcePhotoId: other.sourcePhotoId,
                name: other.name,
                naturalWidth: other.naturalWidth,
                naturalHeight: other.naturalHeight,
              };
            }
            // Mixed clip_box <-> image swap
            if (l.type === 'clip_box' && other.type === 'image' && other.imageSrc) {
              return {
                ...l,
                clippedPhoto: {
                  photoId: other.sourcePhotoId || other.id,
                  photoName: other.name,
                  src: other.imageSrc,
                  naturalWidth: other.naturalWidth || other.width,
                  naturalHeight: other.naturalHeight || other.height,
                  scale: 1,
                  panX: 0,
                  panY: 0,
                  flipX: false,
                  flipY: false,
                  isSmartObject: clipAsSmartObject,
                  fitMode: 'cover' as const,
                },
              };
            }
            if (l.type === 'image' && other.type === 'clip_box' && other.clippedPhoto) {
              return {
                ...l,
                imageSrc: other.clippedPhoto.src,
                sourcePhotoId: other.clippedPhoto.photoId,
                name: other.clippedPhoto.photoName,
                naturalWidth: other.clippedPhoto.naturalWidth,
                naturalHeight: other.clippedPhoto.naturalHeight,
              };
            }
            return l;
          });
          return { ...prev, layers };
        }, true);
        pushToast('Swapped photos between selected layers.', 'success');
        return;
      }

      if (action === 're_mask') {
        const clickedId = contextMenu.layerId;
        if (!clickedId) return;
        const idx = sheet.layers.findIndex((l) => l.id === clickedId);
        if (idx === -1) return;
        const clicked = sheet.layers[idx];
        // If user right-clicked a clipping-mask image layer, target the base mask shape underneath it!
        let targetLayer: AlbumLayer = clicked;
        if (clicked.isClippingMask && clicked.type === 'image') {
          for (let j = idx - 1; j >= 0; j--) {
            const candidate = sheet.layers[j];
            if (candidate.type === 'background') break;
            if (!candidate.isClippingMask) {
              targetLayer = candidate;
              break;
            }
          }
        }
        setReMaskPopup({
          open: true,
          x: contextMenu.x + 16,
          y: contextMenu.y + 12,
          targetLayerId: targetLayer.id,
          targetName:
            targetLayer.clippedPhoto?.photoName || clicked.name || targetLayer.name,
        });
        return;
      }

      if (action === 'copy_style') {
        const srcLayer = sheet.layers.find((l) => l.id === contextMenu.layerId);
        if (!srcLayer || srcLayer.type === 'background') return;
        setCopiedStyle({
          opacity: srcLayer.opacity,
          blendMode: srcLayer.blendMode,
          cornerRadius: srcLayer.cornerRadius,
          maskShape: srcLayer.maskShape,
          stroke: { ...srcLayer.stroke },
          shadow: { ...srcLayer.shadow },
          colorOverlay: srcLayer.colorOverlay ? { ...srcLayer.colorOverlay } : undefined,
          shapeFillColor: srcLayer.shapeFillColor || srcLayer.boxFillColor,
        });
        pushToast(`Copied style & attributes from "${srcLayer.name}".`, 'success');
        return;
      }

      if (action === 'paste_style') {
        if (!copiedStyle) {
          pushToast('No copied layer style yet.', 'info');
          return;
        }
        const targets =
          selectedLayerIds.length > 0
            ? new Set(selectedLayerIds)
            : contextMenu.layerId
            ? new Set([contextMenu.layerId])
            : new Set<string>();
        if (targets.size === 0) return;
        mutateSheet(
          (prev) => ({
            ...prev,
            layers: prev.layers.map((l) => {
              if (!targets.has(l.id) || l.type === 'background') return l;
              return {
                ...l,
                opacity: copiedStyle.opacity,
                blendMode: copiedStyle.blendMode,
                cornerRadius: copiedStyle.cornerRadius,
                maskShape: copiedStyle.maskShape,
                stroke: { ...copiedStyle.stroke },
                shadow: { ...copiedStyle.shadow },
                colorOverlay: copiedStyle.colorOverlay
                  ? { ...copiedStyle.colorOverlay }
                  : l.colorOverlay,
                ...(copiedStyle.shapeFillColor && (l.isShapeLayer || l.type === 'clip_box')
                  ? {
                      shapeFillColor: copiedStyle.shapeFillColor,
                      boxFillColor: copiedStyle.shapeFillColor,
                    }
                  : {}),
                effectsModified: true,
                shapeModified: true,
              };
            }),
          }),
          true
        );
        pushToast(`Pasted style & attributes to ${targets.size} layer(s).`, 'success');
        return;
      }

      const id = contextMenu.layerId;
      if (!id) return;

      mutateSheet((prev) => {
        const layers = [...prev.layers];
        const idx = layers.findIndex((l) => l.id === id);
        if (idx === -1) return prev;
        const l = layers[idx];

        if (action === 'bring_front' && l.type !== 'background') {
          layers.splice(idx, 1);
          layers.push(l);
        } else if (action === 'send_back' && l.type !== 'background') {
          layers.splice(idx, 1);
          const off = layers.some((x) => x.type === 'background') ? 1 : 0;
          layers.splice(off, 0, l);
        } else if (action === 'flip_h') {
          const targetIdList =
            activeGroupIds.length > 0 && activeGroupIds.includes(id)
              ? activeGroupIds
              : selectedLayerIds.length > 1 && selectedLayerIds.includes(id)
              ? selectedLayerIds
              : [id];
          const targets = new Set(targetIdList);
          const groupLayers = layers.filter((x) => targets.has(x.id) && x.type !== 'background');
          if (groupLayers.length > 1) {
            let minX = Infinity;
            let maxX = -Infinity;
            for (const gl of groupLayers) {
              if (gl.type === 'brush' && gl.brushStrokes?.length) {
                const b = computeBrushLayerBounds(gl.brushStrokes, prev.spec.workWidth, prev.spec.workHeight);
                minX = Math.min(minX, b.x);
                maxX = Math.max(maxX, b.x + b.width);
              } else {
                minX = Math.min(minX, gl.x);
                maxX = Math.max(maxX, gl.x + gl.width);
              }
            }
            const cx = (minX + maxX) / 2;
            for (let k = 0; k < layers.length; k++) {
              const targetL = layers[k];
              if (!targets.has(targetL.id) || targetL.type === 'background') continue;
              if (targetL.type === 'brush' && targetL.brushStrokes?.length) {
                const flippedStrokes = targetL.brushStrokes.map((st) => ({
                  ...st,
                  points: st.points.map((p) => ({ x: 2 * cx - p.x, y: p.y })),
                }));
                const nb = computeBrushLayerBounds(flippedStrokes, prev.spec.workWidth, prev.spec.workHeight);
                layers[k] = {
                  ...targetL,
                  x: Math.round(nb.x),
                  y: Math.round(nb.y),
                  width: Math.max(4, Math.round(nb.width)),
                  height: Math.max(4, Math.round(nb.height)),
                  brushStrokes: flippedStrokes,
                };
              } else {
                layers[k] = {
                  ...targetL,
                  x: Math.round(2 * cx - (targetL.x + targetL.width)),
                  rotation: targetL.rotation ? -targetL.rotation : 0,
                  flipX: !targetL.flipX,
                  shapeModified: true,
                };
              }
            }
          } else if (l.type === 'brush' && l.brushStrokes?.length) {
            const b = computeBrushLayerBounds(l.brushStrokes, prev.spec.workWidth, prev.spec.workHeight);
            const cx = b.x + b.width / 2;
            layers[idx] = {
              ...l,
              brushStrokes: l.brushStrokes.map((st) => ({
                ...st,
                points: st.points.map((p) => ({ x: 2 * cx - p.x, y: p.y })),
              })),
            };
          } else {
            layers[idx] = { ...l, flipX: !l.flipX };
          }
        } else if (action === 'flip_v') {
          const targetIdList =
            activeGroupIds.length > 0 && activeGroupIds.includes(id)
              ? activeGroupIds
              : selectedLayerIds.length > 1 && selectedLayerIds.includes(id)
              ? selectedLayerIds
              : [id];
          const targets = new Set(targetIdList);
          const groupLayers = layers.filter((x) => targets.has(x.id) && x.type !== 'background');
          if (groupLayers.length > 1) {
            let minY = Infinity;
            let maxY = -Infinity;
            for (const gl of groupLayers) {
              if (gl.type === 'brush' && gl.brushStrokes?.length) {
                const b = computeBrushLayerBounds(gl.brushStrokes, prev.spec.workWidth, prev.spec.workHeight);
                minY = Math.min(minY, b.y);
                maxY = Math.max(maxY, b.y + b.height);
              } else {
                minY = Math.min(minY, gl.y);
                maxY = Math.max(maxY, gl.y + gl.height);
              }
            }
            const cy = (minY + maxY) / 2;
            for (let k = 0; k < layers.length; k++) {
              const targetL = layers[k];
              if (!targets.has(targetL.id) || targetL.type === 'background') continue;
              if (targetL.type === 'brush' && targetL.brushStrokes?.length) {
                const flippedStrokes = targetL.brushStrokes.map((st) => ({
                  ...st,
                  points: st.points.map((p) => ({ x: p.x, y: 2 * cy - p.y })),
                }));
                const nb = computeBrushLayerBounds(flippedStrokes, prev.spec.workWidth, prev.spec.workHeight);
                layers[k] = {
                  ...targetL,
                  x: Math.round(nb.x),
                  y: Math.round(nb.y),
                  width: Math.max(4, Math.round(nb.width)),
                  height: Math.max(4, Math.round(nb.height)),
                  brushStrokes: flippedStrokes,
                };
              } else {
                layers[k] = {
                  ...targetL,
                  y: Math.round(2 * cy - (targetL.y + targetL.height)),
                  rotation: targetL.rotation ? -targetL.rotation : 0,
                  flipY: !targetL.flipY,
                  shapeModified: true,
                };
              }
            }
          } else if (l.type === 'brush' && l.brushStrokes?.length) {
            const b = computeBrushLayerBounds(l.brushStrokes, prev.spec.workWidth, prev.spec.workHeight);
            const cy = b.y + b.height / 2;
            layers[idx] = {
              ...l,
              brushStrokes: l.brushStrokes.map((st) => ({
                ...st,
                points: st.points.map((p) => ({ x: p.x, y: 2 * cy - p.y })),
              })),
            };
          } else {
            layers[idx] = { ...l, flipY: !l.flipY };
          }
        } else if (action === 'rotate_90' && l.type !== 'background') {
          const targetIdList =
            activeGroupIds.length > 0 && activeGroupIds.includes(id)
              ? activeGroupIds
              : selectedLayerIds.length > 0 && selectedLayerIds.includes(id)
              ? selectedLayerIds
              : [id];
          const targets = new Set(targetIdList);
          const groupLayers = layers.filter((x) => targets.has(x.id) && x.type !== 'background');
          const useSharedCenter = groupLayers.length > 1;
          let sharedCx = 0;
          let sharedCy = 0;
          if (useSharedCenter) {
            let minX = Infinity;
            let minY = Infinity;
            let maxX = -Infinity;
            let maxY = -Infinity;
            for (const gl of groupLayers) {
              if (gl.type === 'brush' && gl.brushStrokes?.length) {
                const b = computeBrushLayerBounds(gl.brushStrokes, prev.spec.workWidth, prev.spec.workHeight);
                minX = Math.min(minX, b.x);
                minY = Math.min(minY, b.y);
                maxX = Math.max(maxX, b.x + b.width);
                maxY = Math.max(maxY, b.y + b.height);
              } else {
                minX = Math.min(minX, gl.x);
                minY = Math.min(minY, gl.y);
                maxX = Math.max(maxX, gl.x + gl.width);
                maxY = Math.max(maxY, gl.y + gl.height);
              }
            }
            sharedCx = (minX + maxX) / 2;
            sharedCy = (minY + maxY) / 2;
          }
          for (let k = 0; k < layers.length; k++) {
            const targetL = layers[k];
            if (targets.has(targetL.id) && targetL.type !== 'background') {
              if (targetL.type === 'brush' && targetL.brushStrokes?.length) {
                const b = computeBrushLayerBounds(
                  targetL.brushStrokes,
                  prev.spec.workWidth,
                  prev.spec.workHeight
                );
                const cx = useSharedCenter ? sharedCx : b.x + b.width / 2;
                const cy = useSharedCenter ? sharedCy : b.y + b.height / 2;
                const rotatedStrokes = targetL.brushStrokes.map((st) => ({
                  ...st,
                  points: st.points.map((p) => ({
                    x: cx - (p.y - cy),
                    y: cy + (p.x - cx),
                  })),
                }));
                const nb = computeBrushLayerBounds(
                  rotatedStrokes,
                  prev.spec.workWidth,
                  prev.spec.workHeight
                );
                layers[k] = {
                  ...targetL,
                  x: Math.round(nb.x),
                  y: Math.round(nb.y),
                  width: Math.max(4, Math.round(nb.width)),
                  height: Math.max(4, Math.round(nb.height)),
                  brushStrokes: rotatedStrokes,
                };
              } else if (useSharedCenter) {
                const lcx = targetL.x + targetL.width / 2;
                const lcy = targetL.y + targetL.height / 2;
                const newLcx = sharedCx - (lcy - sharedCy);
                const newLcy = sharedCy + (lcx - sharedCx);
                layers[k] = {
                  ...targetL,
                  x: Math.round(newLcx - targetL.width / 2),
                  y: Math.round(newLcy - targetL.height / 2),
                  rotation: ((targetL.rotation || 0) + 90) % 360,
                  shapeModified: true,
                };
              } else {
                layers[k] = {
                  ...targetL,
                  rotation: ((targetL.rotation || 0) + 90) % 360,
                  shapeModified: true,
                };
              }
            }
          }
        } else if (action === 'fit_width' && l.clippedPhoto) {
          layers[idx] = {
            ...l,
            clippedPhoto: {
              ...l.clippedPhoto,
              fitMode: 'contain',
              scale: 1,
              panX: 0,
              panY: 0,
              lockedRect: undefined,
            },
          };
        } else if (action === 'fit_cover' && l.clippedPhoto) {
          layers[idx] = {
            ...l,
            clippedPhoto: {
              ...l.clippedPhoto,
              fitMode: 'cover',
              scale: 1,
              panX: 0,
              panY: 0,
              lockedRect: undefined,
            },
          };
        } else if (action === 'release_clip' && l.type === 'clip_box' && l.clippedPhoto) {
          const cp = l.clippedPhoto;
          const standaloneId = `img-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
          const natW = Math.max(1, cp.naturalWidth || l.width);
          const natH = Math.max(1, cp.naturalHeight || l.height);
          const ratio = natW / natH;
          const w = Math.max(60, Math.round(l.width));
          const h = Math.max(60, Math.round(w / ratio));
          const releasedLayer: AlbumLayer = {
            id: standaloneId,
            name: cp.photoName,
            type: 'image',
            x: Math.round(l.x + (l.width - w) / 2),
            y: Math.round(l.y + (l.height - h) / 2),
            width: w,
            height: h,
            ...DEFAULT_LAYER_STYLE,
            flipX: cp.flipX,
            flipY: cp.flipY,
            imageSrc: cp.src,
            sourcePhotoId: cp.photoId,
            naturalWidth: cp.naturalWidth,
            naturalHeight: cp.naturalHeight,
            isSmartObject: cp.isSmartObject,
            isClippingMask: false,
            ...(l.psdGroupPath ? { psdGroupPath: [...l.psdGroupPath] } : {}),
          };
          layers[idx] = { ...l, clippedPhoto: null };
          layers.splice(idx + 1, 0, releasedLayer);
          if (cp.photoId) {
            queueMicrotask(() => releasePhotoIdsFromManualUsed([cp.photoId]));
          }
          setSelectedLayerIds([standaloneId]);
          setSelectedClipTarget('slot');
          pushToast(`Released "${cp.photoName}" directly above "${l.name}".`, 'success');
        } else if (action === 'convert_smart' && l.type !== 'background') {
          // Always populate a non-empty smartObjectData document so Edit Contents (.psb) & PSD export never open empty!
          if (l.type === 'clip_box' && l.clippedPhoto) {
            const cp = l.clippedPhoto;
            const cpSrc = cp.nativeSrc || cp.pfixOriginalSrc || cp.pfixPreviewSrc || cp.src;
            const cpW = Math.max(16, Math.round(cp.naturalWidth || l.width));
            const cpH = Math.max(16, Math.round(cp.naturalHeight || l.height));
            const soData = hasDrawableSmartContent(cp.smartObjectData)
              ? cp.smartObjectData
              : cpSrc
                ? createInitialSmartDoc(cp.photoName || l.name, cpSrc, cpW, cpH, prev.spec.dpi)
                : undefined;
            layers[idx] = {
              ...l,
              clippedPhoto: {
                ...cp,
                isSmartObject: true,
                nativeSrc: cpSrc || cp.nativeSrc,
                smartObjectKey: cp.smartObjectKey || `${prev.id}:${l.id}:clip_photo`,
                smartObjectData: soData,
              },
            };
          } else {
            const soData = hasDrawableSmartContent(l.smartObjectData)
              ? l.smartObjectData
              : createSmartDocFromLayer(l, prev.spec.dpi);
            layers[idx] = {
              ...l,
              isSmartObject: true,
              nativeSrc: l.nativeSrc || l.imageSrc,
              smartObjectKey: l.smartObjectKey || `${prev.id}:${l.id}:image`,
              smartObjectData: soData,
            };
          }
          pushToast(`Converted "${l.name}" to Smart Object.`, 'success');
        } else if (action === 'rasterize_smart' && l.type !== 'background') {
          // Preserve exact layer name, stack index, opacity, blend mode, clipping, and mask!
          if (l.type === 'clip_box' && l.clippedPhoto) {
            layers[idx] = {
              ...l,
              clippedPhoto: { ...l.clippedPhoto, isSmartObject: false },
            };
          } else {
            layers[idx] = { ...l, isSmartObject: false, smartObjectData: undefined };
          }
          pushToast(`Rasterized "${l.name}" to normal layer.`, 'success');
        } else if (action === 'new_smart_copy' && l.type !== 'background') {
          // Exact Photoshop "New Smart Object via Copy": brand-new independent smartObjectKey & deep-cloned data!
          const clonedRaw = shallowCloneSheet({ ...prev, layers: [l] }).layers[0];
          const freshUid =
            typeof crypto !== 'undefined' && crypto.randomUUID
              ? crypto.randomUUID()
              : `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
          const newId = `${l.type}-so-${freshUid.slice(0, 8)}`;
          const independentLayer: AlbumLayer = {
            ...clonedRaw,
            id: newId,
            name: `${l.name} (Independent)`,
            smartObjectKey: `${prev.id}:${newId}:image`,
            ...(clonedRaw.clippedPhoto
              ? {
                  clippedPhoto: {
                    ...clonedRaw.clippedPhoto,
                    smartObjectKey: `${prev.id}:${newId}:clip_photo`,
                  },
                }
              : {}),
          };
          layers.splice(idx + 1, 0, independentLayer);
          setSelectedLayerIds([newId]);
          pushToast(`Created independent Smart Object copy "${independentLayer.name}".`, 'success');
        } else if (action === 'convert_to_layers') {
          const soData = l.smartObjectData;
          const soLayers = Array.isArray(soData?.layers)
            ? soData!.layers.filter((sl) => sl && typeof sl === 'object' && sl.type !== 'background')
            : [];
          if (soLayers.length > 0) {
            const soW = Math.max(1, soData?.spec?.workWidth || l.naturalWidth || l.width || 1);
            const soH = Math.max(1, soData?.spec?.workHeight || l.naturalHeight || l.height || 1);
            const scaleX = Math.max(0.01, (l.width || soW) / soW);
            const scaleY = Math.max(0.01, (l.height || soH) / soH);
            const unpacked: AlbumLayer[] = soLayers.map((sl, sIdx) => {
              const safeW = Math.max(4, Math.round((Number(sl.width) || 100) * scaleX));
              const safeH = Math.max(4, Math.round((Number(sl.height) || 100) * scaleY));
              const safeX = Math.round((Number(l.x) || 0) + (Number(sl.x) || 0) * scaleX);
              const safeY = Math.round((Number(l.y) || 0) + (Number(sl.y) || 0) * scaleY);
              const uid =
                typeof crypto !== 'undefined' && crypto.randomUUID
                  ? `unp-${crypto.randomUUID()}`
                  : `unp-${Date.now()}-${sIdx}-${Math.random().toString(36).slice(2, 6)}`;
              return {
                ...DEFAULT_LAYER_STYLE,
                ...sl,
                id: uid,
                name: sl.name || `Layer ${sIdx + 1}`,
                x: safeX,
                y: safeY,
                width: safeW,
                height: safeH,
                opacity: typeof sl.opacity === 'number' ? sl.opacity : 100,
                blendMode: sl.blendMode || 'normal',
                rotation: (Number(sl.rotation) || 0) + (Number(l.rotation) || 0),
                flipX: Boolean(sl.flipX) !== Boolean(l.flipX),
                flipY: Boolean(sl.flipY) !== Boolean(l.flipY),
                visible: sl.visible !== false,
                isSmartObject: false,
                smartObjectData: undefined,
              };
            });
            layers.splice(idx, 1, ...unpacked);
            setSelectedLayerIds([unpacked[unpacked.length - 1].id]);
            pushToast(`Unpacked ${unpacked.length} layer(s) from "${l.name}".`, 'success');
          } else {
            // Crash-proof fallback for single-image / legacy Smart Objects with no internal layers array
            const fallbackSrc =
              l.type === 'clip_box' && l.clippedPhoto
                ? l.clippedPhoto.nativeSrc || l.clippedPhoto.src
                : l.nativeSrc || l.imageSrc;
            if (l.type === 'clip_box' && l.clippedPhoto) {
              layers[idx] = {
                ...l,
                isSmartObject: false,
                smartObjectData: undefined,
                clippedPhoto: {
                  ...l.clippedPhoto,
                  isSmartObject: false,
                  smartObjectData: undefined,
                },
              };
            } else {
              layers[idx] = {
                ...l,
                type: 'image',
                imageSrc: fallbackSrc,
                isSmartObject: false,
                smartObjectData: undefined,
              };
            }
            pushToast(`Converted "${l.name}" to standard raster layer.`, 'success');
          }
        } else if (action === 'toggle_smart' && l.clippedPhoto) {
          layers[idx] = {
            ...l,
            clippedPhoto: {
              ...l.clippedPhoto,
              isSmartObject: !l.clippedPhoto.isSmartObject,
            },
          };
        } else if (action === 'toggle_smart' && l.type === 'image' && l.imageSrc) {
          layers[idx] = {
            ...l,
            isSmartObject: !l.isSmartObject,
          };
        } else if (action === 'edit_smart') {
          if (l.type === 'clip_box' && l.clippedPhoto) {
            handleOpenSmartObject(l.id, 'clip_photo');
          } else if (l.type === 'image' && l.imageSrc) {
            handleOpenSmartObject(l.id, 'image');
          }
          return prev;
        } else if (action === 'toggle_clip_mask' && l.type !== 'background') {
          layers[idx] = { ...l, isClippingMask: !l.isClippingMask };
        } else if (action === 'toggle_lock' && l.type !== 'background') {
          if (activeGroupIds.length > 0 && activeGroupIds.includes(id)) {
            const nextLocked = !l.locked;
            const targets = new Set(activeGroupIds);
            for (let k = 0; k < layers.length; k++) {
              if (targets.has(layers[k].id) && layers[k].type !== 'background') {
                layers[k] = { ...layers[k], locked: nextLocked };
              }
            }
          } else {
            layers[idx] = { ...l, locked: !l.locked };
          }
        } else if (action === 'rename_clip_h' && l.type !== 'background') {
          // Rename ONLY — never convert layer type or destroy masks!
          layers[idx] = { ...l, name: 'RAPID_CLIP_BOX' };
        } else if (action === 'rename_clip_v' && l.type !== 'background') {
          // Rename ONLY — never convert layer type or destroy masks!
          layers[idx] = { ...l, name: 'RAPID_CLIP_BOX_V' };
        } else if (action === 'clear_box' && l.type === 'clip_box') {
          const removedId = l.clippedPhoto?.photoId;
          layers[idx] = { ...l, clippedPhoto: null };
          if (removedId) {
            queueMicrotask(() => releasePhotoIdsFromManualUsed([removedId]));
          }
        }
        return { ...prev, layers };
      }, true);
      if (action === 'flip_h' || action === 'flip_v' || action === 'rotate_90') {
        setTransformSyncNonce((n) => n + 1);
      }
    },
    [
      activeGroupIds,
      clipAsSmartObject,
      contextMenu.layerId,
      copiedStyle,
      handleDeleteSelected,
      handleDuplicateSelected,
      handleMergeSmart,
      handleMergeVisible,
      handleOpenSmartObject,
      handleStampVisible,
      mutateSheet,
      pushToast,
      releasePhotoIdsFromManualUsed,
      selectedLayerIds,
      sheet.layers,
      swappablePair,
    ]
  );

  // Open context menu directly from Layers panel (supports Swap Two Selected!)
  const handleOpenLayerContextMenu = useCallback(
    (x: number, y: number, layerId: string) => {
      if (!selectedLayerIds.includes(layerId)) {
        setSelectedLayerIds([layerId]);
      }
      setContextMenu({ visible: true, x, y, layerId, stackedLayerIds: [layerId] });
    },
    [selectedLayerIds]
  );

  // Open PSD template NON-DESTRUCTIVELY into its own Photoshop-style document tab!
  const handleSelectTemplate = useCallback(
    async (template: PsdTemplateItem, opts?: { forceUntitled?: boolean }) => {
      try {
        const { layers: rawLayers, guides: psdGuides } = await loadPsdTemplateToLayers(
          template,
          sheet.spec.workWidth,
          sheet.spec.workHeight
        );
        // Preserve exact user selection order (1, 2, 3...) when clipping photos!
        const selected = Array.from(selectedPhotoIds)
          .map((id) => photosById.get(id))
          .filter(Boolean) as PhotoItem[];
        const { updatedLayers, usedPhotoIds: placed } =
          selected.length > 0
            ? assignPhotosToLayers(rawLayers, selected, false, clipAsSmartObject)
            : { updatedLayers: rawLayers, usedPhotoIds: [] };

        const hasSelectedPhotos = placed.length > 0;
        const openAsUntitled = hasSelectedPhotos || Boolean(opts?.forceUntitled);
        let docTitle = template.name.replace(/\.psd$/i, '');
        if (openAsUntitled) {
          docTitle = `Untitled-${untitledSeqRef.current}`;
          untitledSeqRef.current += 1;
        }
        const newDoc: AlbumSheet = {
          id: `sheet-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          title: docTitle,
          templateId: openAsUntitled ? undefined : template.id,
          spec: sheet.spec,
          layers: updatedLayers,
          guides: psdGuides,
          filePath: undefined,
          isDirty: openAsUntitled,
        };

        const existingMatch = openAsUntitled
          ? undefined
          : docs.find((d) => d.templateId === template.id);
        setDocs((prev) => {
          if (prev.length === 1 && isUntouchedBlankSheet(prev[0])) return [newDoc];
          if (!openAsUntitled) {
            const existingIdx = prev.findIndex((d) => d.templateId === template.id);
            if (existingIdx !== -1) {
              return prev;
            }
          }
          return [...prev, newDoc];
        });
        setActiveDocId(existingMatch ? existingMatch.id : newDoc.id);
        setHistoryPast([]);
        setHistoryFuture([]);
        historySnapshotRef.current = null;
        if (psdGuides.length > 0) setShowGuides(true);
        setSelectedLayerIds([]);
        setCanvasMarqueeIds([]);
        setSelectedClipTarget('slot');
        setCropEditLayerId(null);
        const openedId = existingMatch ? existingMatch.id : newDoc.id;
        if (!existingMatch) {
          setZoomMode('fit', openedId);
        }
        pushToast(
          hasSelectedPhotos
            ? `Created "${docTitle}" · ${placed.length} matching photos clipped (Ctrl+S to Save As)`
            : openAsUntitled
            ? `Opened "${docTitle}" from template (Ctrl+S to Save As)`
            : `Opened "${docTitle}" untouched (${psdGuides.length} guides)`,
          'success'
        );
      } catch (err) {
        pushToast(
          `Failed to open PSD: ${err instanceof Error ? err.message : String(err)}`,
          'error'
        );
      }
    },
    [clipAsSmartObject, docs, photosById, pushToast, selectedPhotoIds, sheet.spec]
  );

  // Drag & drop external PSD files straight from OS Explorer/Finder!
  const handleDropExternalPsd = useCallback(
    async (files: File[], autoOpenFirst = true) => {
      setIsIndexingPsd(true);
      setIndexProgress({ done: 0, total: files.length });
      const loaded: PsdTemplateItem[] = [];
      for (let i = 0; i < files.length; i++) {
        try {
          const tpl = await indexLocalPsdFile(files[i]);
          loaded.push(tpl);
          setIndexProgress({ done: i + 1, total: files.length });
        } catch (err) {
          console.warn('PSD drop skipped:', files[i].name, err);
        }
      }
      setIsIndexingPsd(false);
      setIndexProgress(null);

      if (loaded.length > 0) {
        setTemplates((prev) => dedupeByName([...loaded, ...prev]));
        pushToast(`Indexed ${loaded.length} PSD template(s).`, 'success');
        if (autoOpenFirst) {
          await handleSelectTemplate(loaded[0]);
        }
      }
    },
    [handleSelectTemplate, pushToast]
  );

  // Place dropped .psd file(s) as editable layers directly into the active sheet (after OK confirmation)
  const handlePlacePsdFilesAsLayers = useCallback(
    async (files: File[]) => {
      if (!files.length || docsRef.current.length === 0) return;
      setIsPlacingPsdLayers(true);
      try {
        const curSheet = latestSheetRef.current;
        const workW = Math.max(1, curSheet.spec.workWidth);
        const workH = Math.max(1, curSheet.spec.workHeight);
        const hasExistingBg = curSheet.layers.some((l) => l.type === 'background');
        const allImported: AlbumLayer[] = [];

        for (const file of files) {
          try {
            const tpl = await indexLocalPsdFile(file);
            const psdW = Math.max(1, Math.round(tpl.width || workW));
            const psdH = Math.max(1, Math.round(tpl.height || workH));
            const fitScale = Math.min(1, workW / psdW, workH / psdH);
            const targetW = Math.max(1, Math.round(psdW * fitScale));
            const targetH = Math.max(1, Math.round(psdH * fitScale));
            const offsetX = Math.round((workW - targetW) / 2);
            const offsetY = Math.round((workH - targetH) / 2);

            const { layers: parsedLayers } = await loadPsdTemplateToLayers(tpl, targetW, targetH);
            const hasNonBg = parsedLayers.some((l) => l.type !== 'background');
            const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

            parsedLayers.forEach((raw, idx) => {
              if (hasExistingBg && hasNonBg && raw.type === 'background') return;
              const cloned = cloneLayerDeep(raw);
              cloned.id = `psd-imp-${stamp}-${idx}`;
              cloned.x = Math.round(cloned.x + offsetX);
              cloned.y = Math.round(cloned.y + offsetY);
              if (cloned.perspectiveCorners) {
                cloned.perspectiveCorners = {
                  nw: {
                    x: cloned.perspectiveCorners.nw.x + offsetX,
                    y: cloned.perspectiveCorners.nw.y + offsetY,
                  },
                  ne: {
                    x: cloned.perspectiveCorners.ne.x + offsetX,
                    y: cloned.perspectiveCorners.ne.y + offsetY,
                  },
                  se: {
                    x: cloned.perspectiveCorners.se.x + offsetX,
                    y: cloned.perspectiveCorners.se.y + offsetY,
                  },
                  sw: {
                    x: cloned.perspectiveCorners.sw.x + offsetX,
                    y: cloned.perspectiveCorners.sw.y + offsetY,
                  },
                };
              }
              if (cloned.clippedPhoto?.lockedRect) {
                cloned.clippedPhoto.lockedRect = {
                  ...cloned.clippedPhoto.lockedRect,
                  x: Math.round(cloned.clippedPhoto.lockedRect.x + offsetX),
                  y: Math.round(cloned.clippedPhoto.lockedRect.y + offsetY),
                };
              }
              if (hasExistingBg && cloned.type === 'background') {
                cloned.type = 'image';
              }
              allImported.push(cloned);
            });
          } catch (err) {
            pushToast(
              `Could not place PSD "${file.name}": ${err instanceof Error ? err.message : String(err)}`,
              'error'
            );
          }
        }

        if (allImported.length > 0) {
          mutateSheet(
            (prev) => ({
              ...prev,
              layers: [...prev.layers, ...allImported],
            }),
            true
          );
          setSelectedLayerIds(allImported.map((l) => l.id));
          setSelectedClipTarget('slot');
          pushToast(
            `Placed ${allImported.length} layer${allImported.length === 1 ? '' : 's'} into "${curSheet.title}".`,
            'success'
          );
        }
      } finally {
        setIsPlacingPsdLayers(false);
        setPendingCanvasPsdDrop(null);
      }
    },
    [mutateSheet, pushToast]
  );

  // Photoshop 2025 style Multi-Layer Copy (Ctrl + C) — same & cross-document buffer
  const handleCopySelectedLayers = useCallback(() => {
    if (docsRef.current.length === 0 || selectedLayerIds.length === 0) return;
    const selSet = new Set(selectedLayerIds);
    const ordered = latestSheetRef.current.layers.filter(
      (l) => selSet.has(l.id) && l.type !== 'background'
    );
    if (ordered.length === 0) {
      pushToast('Background layer cannot be copied directly.', 'info');
      return;
    }
    copiedLayersRef.current = {
      layers: ordered.map(cloneLayerDeep),
      sourceDocId: activeDocIdRef.current,
      pasteCount: 0,
    };
    pushToast(
      `Copied ${ordered.length} layer${ordered.length === 1 ? '' : 's'}`,
      'info'
    );
  }, [pushToast, selectedLayerIds]);

  // Photoshop 2025 style Multi-Layer Paste (Ctrl + V) — same & cross-document buffer
  const handlePasteCopiedLayers = useCallback(() => {
    const clip = copiedLayersRef.current;
    if (!clip || clip.layers.length === 0 || docsRef.current.length === 0) return;

    const targetSheet = latestSheetRef.current;
    const isSameDoc = activeDocIdRef.current === clip.sourceDocId;
    let dx = 0;
    let dy = 0;

    if (isSameDoc) {
      clip.pasteCount += 1;
      dx = 20 * clip.pasteCount;
      dy = 20 * clip.pasteCount;
    } else {
      // Cross-document: preserve exact coordinates unless completely outside target canvas
      let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity;
      for (const l of clip.layers) {
        if (l.x < minX) minX = l.x;
        if (l.y < minY) minY = l.y;
        if (l.x + l.width > maxX) maxX = l.x + l.width;
        if (l.y + l.height > maxY) maxY = l.y + l.height;
      }
      const completelyOutside =
        maxX <= 0 ||
        maxY <= 0 ||
        minX >= targetSheet.spec.workWidth ||
        minY >= targetSheet.spec.workHeight;
      if (completelyOutside && Number.isFinite(minX)) {
        dx = Math.round(targetSheet.spec.workWidth / 2 - (minX + maxX) / 2);
        dy = Math.round(targetSheet.spec.workHeight / 2 - (minY + maxY) / 2);
      }
    }

    const existingNames = new Set(targetSheet.layers.map((l) => l.name));
    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const pasted: AlbumLayer[] = clip.layers.map((srcLayer, idx) => {
      const cloned = cloneLayerDeep(srcLayer);
      cloned.id = `paste-${stamp}-${idx}`;
      if (isSameDoc && existingNames.has(cloned.name)) {
        cloned.name = /\sCopy(\s\d+)?$/i.test(cloned.name)
          ? cloned.name
          : `${cloned.name} Copy`;
      }
      if (dx !== 0 || dy !== 0) {
        cloned.x = Math.round(cloned.x + dx);
        cloned.y = Math.round(cloned.y + dy);
        if (cloned.perspectiveCorners) {
          cloned.perspectiveCorners = {
            nw: { x: cloned.perspectiveCorners.nw.x + dx, y: cloned.perspectiveCorners.nw.y + dy },
            ne: { x: cloned.perspectiveCorners.ne.x + dx, y: cloned.perspectiveCorners.ne.y + dy },
            se: { x: cloned.perspectiveCorners.se.x + dx, y: cloned.perspectiveCorners.se.y + dy },
            sw: { x: cloned.perspectiveCorners.sw.x + dx, y: cloned.perspectiveCorners.sw.y + dy },
          };
        }
        if (cloned.clippedPhoto?.lockedRect) {
          cloned.clippedPhoto.lockedRect = {
            ...cloned.clippedPhoto.lockedRect,
            x: Math.round(cloned.clippedPhoto.lockedRect.x + dx),
            y: Math.round(cloned.clippedPhoto.lockedRect.y + dy),
          };
        }
      }
      return cloned;
    });

    const selectedSet = new Set(selectedLayerIds);
    mutateSheet((prev) => {
      let insertIdx = prev.layers.length;
      if (selectedSet.size > 0) {
        let highest = -1;
        prev.layers.forEach((l, i) => {
          if (selectedSet.has(l.id)) highest = i;
        });
        if (highest >= 0) insertIdx = highest + 1;
      }
      const nextLayers = [...prev.layers];
      nextLayers.splice(insertIdx, 0, ...pasted);
      return { ...prev, layers: nextLayers };
    }, true);

    setSelectedLayerIds(pasted.map((l) => l.id));
    setSelectedClipTarget('slot');
    pushToast(
      `Pasted ${pasted.length} layer${pasted.length === 1 ? '' : 's'}`,
      'success'
    );
  }, [mutateSheet, pushToast, selectedLayerIds]);

  // Drag & drop images (.jpg/.png/.webp/.avif) or .psd onto the top Document Tab Bar
  // -> opens each file in a new active document tab at its exact original resolution & filename!
  const handleDropFilesOnTabBar = useCallback(
    async (files: File[]) => {
      if (!files.length) return;
      const psdFiles: File[] = [];
      const imageFiles: File[] = [];
      for (const f of files) {
        const lower = f.name.toLowerCase();
        if (lower.endsWith('.psd')) {
          psdFiles.push(f);
        } else if (/\.(jpe?g|png|webp|avif)$/i.test(lower) || f.type.startsWith('image/')) {
          imageFiles.push(f);
        }
      }

      const newSheets: AlbumSheet[] = [];

      // Open PSD files at their exact native dimensions and preserve OS filePath for Ctrl+S
      for (const file of psdFiles) {
        try {
          const tpl = await indexLocalPsdFile(file);
          const nativeW = Math.max(1, Math.round(tpl.width || sheet.spec.workWidth));
          const nativeH = Math.max(1, Math.round(tpl.height || sheet.spec.workHeight));
          const nativeSpec: SheetSpec = {
            id: `native-psd-${Date.now()}`,
            label: `${nativeW}×${nativeH} px`,
            widthInches: nativeW / 300,
            heightInches: nativeH / 300,
            dpi: 300,
            workWidth: nativeW,
            workHeight: nativeH,
          };
          const { layers: rawLayers, guides: psdGuides } = await loadPsdTemplateToLayers(
            tpl,
            nativeW,
            nativeH
          );
          const electronFilePath = (file as File & { path?: string }).path;
          newSheets.push({
            id: `sheet-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            title: file.name,
            templateId: tpl.id,
            spec: nativeSpec,
            layers: rawLayers,
            guides: psdGuides,
            filePath: electronFilePath || undefined,
          });
          setTemplates((prev) => dedupeByName([tpl, ...prev]));
        } catch (err) {
          pushToast(
            `Could not open PSD "${file.name}": ${err instanceof Error ? err.message : String(err)}`,
            'error'
          );
        }
      }

      // Open Image files at exact original naturalWidth × naturalHeight without resizing
      for (const file of imageFiles) {
        try {
          const objectUrl = URL.createObjectURL(file);
          let natW = 0;
          let natH = 0;
          try {
            const img = new Image();
            await new Promise<void>((resolve, reject) => {
              img.onload = () => resolve();
              img.onerror = () => reject(new Error('Invalid image'));
              img.src = objectUrl;
            });
            natW = img.naturalWidth;
            natH = img.naturalHeight;
          } catch {
            const fast = await readDimensionsFastFromFile(file);
            natW = fast.width;
            natH = fast.height;
          }
          const safeW = Math.max(1, Math.round(natW || 1200));
          const safeH = Math.max(1, Math.round(natH || 800));
          const nativeSpec: SheetSpec = {
            id: `native-img-${Date.now()}`,
            label: `${safeW}×${safeH} px`,
            widthInches: safeW / 300,
            heightInches: safeH / 300,
            dpi: 300,
            workWidth: safeW,
            workHeight: safeH,
          };
          const imageLayer: AlbumLayer = {
            id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: file.name,
            type: 'image',
            x: 0,
            y: 0,
            width: safeW,
            height: safeH,
            ...DEFAULT_LAYER_STYLE,
            imageSrc: objectUrl,
            naturalWidth: safeW,
            naturalHeight: safeH,
            imageCrop: { scale: 1, panX: 0, panY: 0, fitMode: 'cover' },
          };
          newSheets.push({
            id: `sheet-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            title: file.name,
            spec: nativeSpec,
            layers: [
              createBaseBackgroundLayer(safeW, safeH, '#ffffff'),
              imageLayer,
            ],
            guides: [],
          });
        } catch (err) {
          pushToast(
            `Could not open image "${file.name}": ${err instanceof Error ? err.message : String(err)}`,
            'error'
          );
        }
      }

      if (newSheets.length > 0) {
        const currentNonEmpty =
          docsRef.current.length === 1 && isUntouchedBlankSheet(docsRef.current[0])
            ? 0
            : docsRef.current.length;
        const allowed = Math.max(0, MAX_OPEN_DOCS - currentNonEmpty);
        if (allowed === 0) {
          pushToast(
            `Maximum ${MAX_OPEN_DOCS} open PSD tabs reached. Please close a tab to open more.`,
            'warning'
          );
          return;
        }
        const toAdd = newSheets.slice(0, allowed);
        const skipped = newSheets.length - toAdd.length;
        const lastDoc = toAdd[toAdd.length - 1];
        setDocs((prev) => {
          if (prev.length === 1 && isUntouchedBlankSheet(prev[0])) return toAdd;
          return [...prev, ...toAdd].slice(0, MAX_OPEN_DOCS);
        });
        setActiveDocId(lastDoc.id);
        setHistoryPast([]);
        setHistoryFuture([]);
        historySnapshotRef.current = null;
        setSelectedLayerIds([]);
        setSelectedClipTarget('slot');
        setCropEditLayerId(null);
        setZoomMode('fit', lastDoc.id);
        pushToast(
          skipped > 0
            ? `Opened ${toAdd.length} files (${skipped} skipped — ${MAX_OPEN_DOCS} tab limit reached)`
            : toAdd.length === 1
            ? `Opened "${lastDoc.title}" (${lastDoc.spec.workWidth}×${lastDoc.spec.workHeight} px)`
            : `Opened ${toAdd.length} files in new tabs`,
          skipped > 0 ? 'warning' : 'success'
        );
      }
    },
    [pushToast, setZoomMode, sheet.spec.workHeight, sheet.spec.workWidth]
  );

  // Drag & drop external Layout PSD files
  const handleDropLayoutFiles = useCallback(
    async (files: File[]) => {
      setIsIndexingLayouts(true);
      const loaded: PsdTemplateItem[] = [];
      for (const f of files) {
        try {
          const tpl = await indexLocalPsdFile(f);
          loaded.push(tpl);
        } catch (err) {
          console.warn('Layout PSD skipped:', f.name, err);
        }
      }
      setIsIndexingLayouts(false);
      if (loaded.length > 0) {
        setLayouts((prev) => dedupeByName([...loaded, ...prev]));
        pushToast(`Added ${loaded.length} layout PSD(s).`, 'success');
      }
    },
    [pushToast]
  );

  // Helper: identify fillable clip boxes / shape placeholders on any layer list
  const isPortraitClipBox = useCallback((l: AlbumLayer): boolean => {
    const upper = (l.name || '').trim().toUpperCase();
    return upper.startsWith('RAPID_CLIP_BOX_V');
  }, []);

  const getFillableClipBoxes = useCallback((layers: AlbumLayer[]): AlbumLayer[] => {
    return layers.filter((l) => {
      if (!l.visible || l.type === 'background') return false;
      if (l.isClippingMask && l.type === 'image') return false;
      const upper = (l.name || '').trim().toUpperCase();
      return upper.startsWith('RAPID_CLIP_BOX');
    });
  }, []);


  const computeSheetBoxCounts = useCallback(
    (layers: AlbumLayer[]): { total: number; portrait: number; landscape: number } => {
      const boxes = getFillableClipBoxes(layers);
      let portrait = 0;
      let landscape = 0;
      for (const b of boxes) {
        if (isPortraitClipBox(b)) portrait++;
        else landscape++;
      }
      return { total: boxes.length, portrait, landscape };
    },
    [getFillableClipBoxes, isPortraitClipBox]
  );

  const sheetBoxCounts = useMemo(
    () => computeSheetBoxCounts(sheet.layers),
    [computeSheetBoxCounts, sheet.layers]
  );

  // Pure helper: clip photos into clip boxes / shape placeholders (Aspect-Fill Cover)
  const clipPhotosIntoLayerList = useCallback(
    (
      layers: AlbumLayer[],
      chosenPhotos: PhotoItem[],
      asSmartObject: boolean,
      options?: { strictMatch?: boolean }
    ): { nextLayers: AlbumLayer[]; clippedPhotoIds: string[] } => {
      const boxes = getFillableClipBoxes(layers).sort((a, b) => {
        const rowTol = Math.max(24, Math.min(a.height, b.height) * 0.35);
        if (Math.abs(a.y - b.y) > rowTol) return a.y - b.y;
        return a.x - b.x;
      });
      if (boxes.length === 0 || chosenPhotos.length === 0) {
        return { nextLayers: layers, clippedPhotoIds: [] };
      }

      const pQueue = chosenPhotos.filter((p) => p.height > p.width || Boolean(p.isPortrait));
      const lQueue = chosenPhotos.filter((p) => !(p.height > p.width || Boolean(p.isPortrait)));

      const boxToPhoto = new Map<string, PhotoItem>();
      const clippedIds: string[] = [];

      // Pass 1: exact orientation match
      for (const box of boxes) {
        const wantPortrait = isPortraitClipBox(box);
        if (wantPortrait && pQueue.length > 0) {
          const ph = pQueue.shift()!;
          boxToPhoto.set(box.id, ph);
          clippedIds.push(ph.id);
        } else if (!wantPortrait && lQueue.length > 0) {
          const ph = lQueue.shift()!;
          boxToPhoto.set(box.id, ph);
          clippedIds.push(ph.id);
        }
      }

      // Pass 2 (non-strict only, e.g. layout direct-clip): fill remaining boxes with leftover photos
      if (!options?.strictMatch) {
        const leftovers = [...pQueue, ...lQueue];
        for (const box of boxes) {
          if (boxToPhoto.has(box.id) || leftovers.length === 0) continue;
          const ph = leftovers.shift()!;
          boxToPhoto.set(box.id, ph);
          clippedIds.push(ph.id);
        }
      }

      const nextLayers: AlbumLayer[] = [];
      for (let i = 0; i < layers.length; i++) {
        const layer = layers[i];
        const photo = boxToPhoto.get(layer.id);
        if (!photo) {
          nextLayers.push(layer);
          continue;
        }
        const pw = Math.max(1, photo.width || 1200);
        const ph = Math.max(1, photo.height || 800);
        if (layer.type === 'clip_box') {
          nextLayers.push({
            ...layer,
            clippedPhoto: {
              photoId: photo.id,
              photoName: photo.name,
              src: photo.src,
              naturalWidth: pw,
              naturalHeight: ph,
              scale: 1,
              panX: 0,
              panY: 0,
              flipX: false,
              flipY: false,
              isSmartObject: asSmartObject,
              fitMode: 'cover',
            },
          });
        } else {
          // Shape / RAPID_CLIP_BOX image placeholder -> insert non-destructive clipping mask above
          nextLayers.push(layer);
          const tw = Math.max(1, layer.width);
          const th = Math.max(1, layer.height);
          const coverScale = Math.max(tw / pw, th / ph);
          const fitW = Math.round(pw * coverScale);
          const fitH = Math.round(ph * coverScale);
          const fitX = Math.round(layer.x + (tw - fitW) / 2);
          const fitY = Math.round(layer.y + (th - fitH) / 2);
          nextLayers.push({
            id: `img-fill-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
            name: photo.name,
            type: 'image',
            x: fitX,
            y: fitY,
            width: fitW,
            height: fitH,
            ...DEFAULT_LAYER_STYLE,
            rotation: layer.rotation || 0,
            isClippingMask: true,
            imageSrc: photo.src,
            sourcePhotoId: photo.id,
            naturalWidth: pw,
            naturalHeight: ph,
            isSmartObject: asSmartObject,
            imageCrop: { scale: 1, panX: 0, panY: 0, fitMode: 'cover' },
            ...(layer.psdGroupPath ? { psdGroupPath: [...layer.psdGroupPath] } : {}),
          });
        }
      }

      return { nextLayers, clippedPhotoIds: clippedIds };
    },
    [getFillableClipBoxes, isPortraitClipBox]
  );

  // Smart partial left-to-right Fill for both RAPID_CLIP_BOX (Landscape) and RAPID_CLIP_BOX_V (Portrait)
  const handleFillSheetFromSelectedPhotos = useCallback(
    (overridePhotoIds?: string[]) => {
      if (photoshopModeRef.current) {
        const rawIds =
          overridePhotoIds && overridePhotoIds.length > 0
            ? overridePhotoIds
            : Array.from(selectedPhotoIdsRef.current);
        const imagePaths = rawIds
          .map((id) => photosRef.current.find((p) => p.id === id))
          .filter((p): p is PhotoItem => Boolean(p && p.serverDir))
          .map((p) => `${p.serverDir}\\${p.name}`);
        if (imagePaths.length === 0) {
          pushToast('Select one or more local folder photos to Fill in Photoshop.', 'warning');
          return;
        }
        void window.rapidElectron?.runPhotoshopCommand?.({
          cmd: 'fill_images',
          imagePaths,
        }).then((res) => {
          if (res?.ok) {
            handleMarkPhotosUsed(rawIds, true);
            pushToast(`Photoshop: Clipped ${res.usedPaths?.length || 0} images`, 'success');
          } else {
            pushToast(res?.error || 'Photoshop Fill failed', 'warning');
          }
        });
        return;
      }
      const curSheet = latestSheetRef.current;
      // Sort EMPTY clip boxes strictly Left-to-Right (x ascending, then y ascending)
      const emptyBoxes = getFillableClipBoxes(curSheet.layers).sort((a, b) => {
        if (Math.abs(a.x - b.x) > 8) return a.x - b.x;
        return a.y - b.y;
      });
      if (emptyBoxes.length === 0) {
        pushToast('No empty clip boxes left on the active sheet.', 'warning');
        return;
      }

      const rawIds =
        overridePhotoIds && overridePhotoIds.length > 0
          ? overridePhotoIds
          : Array.from(selectedPhotoIdsRef.current);
      if (rawIds.length === 0) {
        pushToast('Select one or more photos to Fill.', 'warning');
        return;
      }

      // Preserve user selection order
      const idToPhoto = new Map(photosRef.current.map((p) => [p.id, p]));
      const chosenPhotos = rawIds
        .map((id) => idToPhoto.get(id))
        .filter((p): p is PhotoItem => Boolean(p));

      const pQueue = chosenPhotos.filter((p) => p.height > p.width || Boolean(p.isPortrait));
      const lQueue = chosenPhotos.filter((p) => !(p.height > p.width || Boolean(p.isPortrait)));

      const boxToPhoto = new Map<string, PhotoItem>();
      const clippedPhotoIds: string[] = [];

      // Fill matching-orientation empty boxes strictly from Left to Right
      for (const box of emptyBoxes) {
        const wantPortrait = isPortraitClipBox(box);
        if (wantPortrait && pQueue.length > 0) {
          const ph = pQueue.shift()!;
          boxToPhoto.set(box.id, ph);
          clippedPhotoIds.push(ph.id);
        } else if (!wantPortrait && lQueue.length > 0) {
          const ph = lQueue.shift()!;
          boxToPhoto.set(box.id, ph);
          clippedPhotoIds.push(ph.id);
        }
      }

      const extraP = pQueue.length;
      const extraL = lQueue.length;

      if (clippedPhotoIds.length === 0) {
        const parts: string[] = [];
        if (extraP > 0) parts.push(`${extraP} Portrait`);
        if (extraL > 0) parts.push(`${extraL} Landscape`);
        pushToast(
          `No matching empty boxes left for ${parts.join(' & ')} photo(s).`,
          'warning'
        );
        return;
      }

      const nextLayers: AlbumLayer[] = [];
      for (let i = 0; i < curSheet.layers.length; i++) {
        const layer = curSheet.layers[i];
        const photo = boxToPhoto.get(layer.id);
        if (!photo) {
          nextLayers.push(layer);
          continue;
        }
        const pw = Math.max(1, photo.width || 1200);
        const ph = Math.max(1, photo.height || 800);
        if (layer.type === 'clip_box') {
          nextLayers.push({
            ...layer,
            clippedPhoto: {
              photoId: photo.id,
              photoName: photo.name,
              src: photo.src,
              naturalWidth: pw,
              naturalHeight: ph,
              scale: 1,
              panX: 0,
              panY: 0,
              flipX: false,
              flipY: false,
              isSmartObject: clipAsSmartObject,
              fitMode: 'cover',
            },
          });
        } else {
          nextLayers.push(layer);
          const tw = Math.max(1, layer.width);
          const th = Math.max(1, layer.height);
          const coverScale = Math.max(tw / pw, th / ph);
          const fitW = Math.round(pw * coverScale);
          const fitH = Math.round(ph * coverScale);
          const fitX = Math.round(layer.x + (tw - fitW) / 2);
          const fitY = Math.round(layer.y + (th - fitH) / 2);
          nextLayers.push({
            id: `img-fill-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
            name: photo.name,
            type: 'image',
            x: fitX,
            y: fitY,
            width: fitW,
            height: fitH,
            ...DEFAULT_LAYER_STYLE,
            rotation: layer.rotation || 0,
            isClippingMask: true,
            imageSrc: photo.src,
            sourcePhotoId: photo.id,
            naturalWidth: pw,
            naturalHeight: ph,
            isSmartObject: clipAsSmartObject,
            imageCrop: { scale: 1, panX: 0, panY: 0, fitMode: 'cover' },
            ...(layer.psdGroupPath ? { psdGroupPath: [...layer.psdGroupPath] } : {}),
          });
        }
      }

      mutateSheet((prev) => ({ ...prev, layers: nextLayers }), true);
      setManualUsedIds((prev) => {
        const next = new Set(prev);
        clippedPhotoIds.forEach((id) => next.add(id));
        return next;
      });
      setManualUnusedIds((prev) => {
        const next = new Set(prev);
        clippedPhotoIds.forEach((id) => next.delete(id));
        return next;
      });

      // ONLY warn if extra selected photos couldn't fit because matching boxes are full!
      if (extraP > 0 || extraL > 0) {
        const extraParts: string[] = [];
        if (extraP > 0) extraParts.push(`${extraP} Portrait`);
        if (extraL > 0) extraParts.push(`${extraL} Landscape`);
        pushToast(
          `Filled ${clippedPhotoIds.length} box(es). ${extraParts.join(' & ')} extra image(s) couldn't fit — matching boxes are full.`,
          'warning'
        );
      } else {
        pushToast(`Filled ${clippedPhotoIds.length} box(es) from left to right.`, 'success');
      }
    },
    [clipAsSmartObject, getFillableClipBoxes, isPortraitClipBox, mutateSheet, pushToast]
  );

  // Photoshop-style "Convert to Layers" — inserts half-sheet layout onto Left / Right / Center,
  // auto-clips selected photos when autoClip === true, and smart-replaces on re-click with the same selected photos!
  const handleInsertLayout = useCallback(
    async (
      layout: PsdTemplateItem,
      autoClip = true,
      overridePlacement?: 'left' | 'right' | 'center'
    ) => {
      if (photoshopModeRef.current && layout.serverDir) {
        const selIds = autoClip ? Array.from(selectedPhotoIdsRef.current) : [];
        const imagePaths = selIds
          .map((id) => photosRef.current.find((p) => p.id === id))
          .filter((p): p is PhotoItem => Boolean(p && p.serverDir))
          .map((p) => `${p.serverDir}\\${p.name}`);
        const targetSide =
          overridePlacement === 'right' || overridePlacement === 'left'
            ? overridePlacement
            : layoutPlacement === 'right'
            ? 'right'
            : 'left';
        void window.rapidElectron?.runPhotoshopCommand?.({
          cmd: 'apply_layout',
          filePath: `${layout.serverDir}\\${layout.name}`,
          side: targetSide,
          autoClip,
          imagePaths,
        }).then((res) => {
          if (res?.ok) pushToast(`Photoshop: Applied ${layout.name} (${targetSide})`, 'success');
          else pushToast(res?.error || 'Photoshop layout apply failed', 'warning');
        });
        return;
      }
      try {
        const selIds = autoClip ? Array.from(selectedPhotoIdsRef.current) : [];
        const selPhotoSet = new Set(selIds);
        const selectedPhotosOrdered = selIds
          .map((id) => photosRef.current.find((p) => p.id === id))
          .filter((p): p is PhotoItem => Boolean(p && selPhotoSet.has(p.id)));
        const photoKey = [...selIds].sort().join(',');

        const curDocId = activeDocIdRef.current;
        const curLayers = latestSheetRef.current.layers;
        const last = lastAppliedLayoutRef.current;
        const shouldSmartReplace = Boolean(
          !overridePlacement &&
            autoClip &&
            selectedPhotosOrdered.length > 0 &&
            last &&
            last.docId === curDocId &&
            last.photoKey === photoKey &&
            last.layerIds.some((lid) => curLayers.some((l) => l.id === lid))
        );

        const targetPlacement =
          overridePlacement || (shouldSmartReplace && last ? last.placement : layoutPlacement);
        const removeIds = shouldSmartReplace && last ? new Set(last.layerIds) : null;

        const converted = await loadLayoutPsdAsLayers(
          layout,
          latestSheetRef.current.spec.workWidth,
          latestSheetRef.current.spec.workHeight,
          targetPlacement
        );
        if (converted.length === 0) {
          pushToast('Layout PSD had no visible layers to insert.', 'warning');
          return;
        }

        const { nextLayers: finalInserted, clippedPhotoIds } =
          autoClip && selectedPhotosOrdered.length > 0
            ? clipPhotosIntoLayerList(converted, selectedPhotosOrdered, clipAsSmartObject, {
                strictMatch: false,
              })
            : { nextLayers: converted, clippedPhotoIds: [] };

        mutateSheet((prev) => {
          const baseLayers = removeIds
            ? prev.layers.filter((l) => !removeIds.has(l.id))
            : prev.layers;
          return {
            ...prev,
            layers: removeIds
              ? [...baseLayers, ...finalInserted]
              : insertAboveSelected(baseLayers, finalInserted, primarySelectedLayerId),
          };
        }, true);

        setSelectedLayerIds(finalInserted.map((l) => l.id));
        setSelectedClipTarget('slot');

        if (clippedPhotoIds.length > 0) {
          setManualUsedIds((prev) => {
            const next = new Set(prev);
            clippedPhotoIds.forEach((id) => next.add(id));
            return next;
          });
          setManualUnusedIds((prev) => {
            const next = new Set(prev);
            clippedPhotoIds.forEach((id) => next.delete(id));
            return next;
          });
          lastAppliedLayoutRef.current = {
            docId: curDocId,
            placement: targetPlacement,
            layerIds: finalInserted.map((l) => l.id),
            photoKey,
          };
        } else {
          lastAppliedLayoutRef.current = null;
        }

        const cleanName = layout.name.replace(/\.psd$/i, '');
        if (shouldSmartReplace && clippedPhotoIds.length > 0) {
          pushToast(
            `Replaced with "${cleanName}" & clipped ${clippedPhotoIds.length} image(s) on ${targetPlacement.toUpperCase()}`,
            'success'
          );
        } else if (clippedPhotoIds.length > 0) {
          pushToast(
            `Applied "${cleanName}" & clipped ${clippedPhotoIds.length} image(s) on ${targetPlacement.toUpperCase()}`,
            'success'
          );
        } else {
          pushToast(
            `Inserted "${cleanName}" (${finalInserted.length} layers) on ${targetPlacement.toUpperCase()}`,
            'success'
          );
        }
      } catch (err) {
        pushToast(
          `Failed to insert layout: ${err instanceof Error ? err.message : String(err)}`,
          'error'
        );
      }
    },
    [
      clipAsSmartObject,
      clipPhotosIntoLayerList,
      layoutPlacement,
      mutateSheet,
      primarySelectedLayerId,
      pushToast,
    ]
  );

  // Smart Marquee & Click Selection Analysis (counts ONLY actual image-containing layers, auto-detects Left/Right Half)
  const canvasSelectionMatch = useMemo(() => {
    const activeIds = canvasMarqueeIds.length > 0 ? canvasMarqueeIds : selectedLayerIds;
    if (activeIds.length === 0) return null;
    const activeSet = new Set(activeIds);
    const curLayers = sheet.layers;
    const matchedUnits: Array<{
      layer: AlbumLayer;
      orientation: 'portrait' | 'landscape' | 'big';
    }> = [];
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;

    for (let i = 0; i < curLayers.length; i++) {
      const l = curLayers[i];
      if (!activeSet.has(l.id) || l.type === 'background') continue;

      // Ignore empty decorative shapes, empty boxes, text layers, frames, and background
      let attachedClippedImg: AlbumLayer | null = null;
      if (l.type === 'clip_box' || l.isClipContainer) {
        let nextIdx = i + 1;
        while (nextIdx < curLayers.length && curLayers[nextIdx].isClippingMask) {
          const candidate = curLayers[nextIdx];
          if (candidate.type === 'image' && (candidate.nativeSrc || candidate.imageSrc)) {
            attachedClippedImg = candidate;
            break;
          }
          nextIdx++;
        }
      }

      const hasClippedPhoto = Boolean(l.clippedPhoto && (l.clippedPhoto.nativeSrc || l.clippedPhoto.src));
      const isDirectPhotoImg =
        l.type === 'image' && Boolean(l.nativeSrc || l.imageSrc) && !l.isShapeLayer;

      if (!hasClippedPhoto && !attachedClippedImg && !isDirectPhotoImg) continue;

      if (l.x < minX) minX = l.x;
      if (l.y < minY) minY = l.y;
      if (l.x + l.width > maxX) maxX = l.x + l.width;
      if (l.y + l.height > maxY) maxY = l.y + l.height;

      const refLayer = attachedClippedImg || l;
      const natW = Math.max(1, l.clippedPhoto?.naturalWidth || refLayer.naturalWidth || refLayer.width);
      const natH = Math.max(1, l.clippedPhoto?.naturalHeight || refLayer.naturalHeight || refLayer.height);
      const orient = classifyAutoPhoto({
        id: refLayer.id,
        name: refLayer.name,
        src: '',
        thumbnailSrc: '',
        width: natW,
        height: natH,
        isPortrait: natH > natW,
        isHighlight: false,
        size: 0,
        lastModified: 0,
      });
      matchedUnits.push({ layer: l, orientation: orient });
    }

    if (matchedUnits.length === 0 || !Number.isFinite(minX)) return null;
    let portrait = 0,
      landscape = 0,
      big = 0;
    for (const u of matchedUnits) {
      if (u.orientation === 'big') big++;
      else if (u.orientation === 'portrait') portrait++;
      else landscape++;
    }
    const centerX = (minX + maxX) / 2;
    const half = sheet.spec.workWidth / 2;
    const side: 'left' | 'right' = centerX < half ? 'left' : 'right';
    const parts: string[] = [];
    if (portrait > 0) parts.push(`${portrait}P`);
    if (landscape > 0) parts.push(`${landscape}L`);
    if (big > 0) parts.push(`${big} Big`);
    return {
      side,
      count: matchedUnits.length,
      portrait,
      landscape,
      big,
      bounds: {
        x: Math.round(minX),
        y: Math.round(minY),
        width: Math.max(40, Math.round(maxX - minX)),
        height: Math.max(40, Math.round(maxY - minY)),
      },
      label: `${matchedUnits.length} Photo${matchedUnits.length === 1 ? '' : 's'} · ${
        side === 'left' ? 'Left Half' : 'Right Half'
      }${parts.length ? ` (${parts.join(', ')})` : ''}`,
    };
  }, [canvasMarqueeIds, selectedLayerIds, sheet.layers, sheet.spec.workWidth]);

  // Automatically toggle Right-Sidebar Left Half / Right Half based on active canvas selection side
  useEffect(() => {
    if (!canvasSelectionMatch) return;
    if (canvasSelectionMatch.side === 'left' || canvasSelectionMatch.side === 'right') {
      setLayoutPlacement((prev) =>
        prev === canvasSelectionMatch.side ? prev : canvasSelectionMatch.side
      );
    }
  }, [canvasSelectionMatch?.side]);

  // One-Click Layout Swap with Auto Re-Clip (preserving P-Fix & Smart Object data) onto detected side
  const handleSwapLayoutOnSelectedSide = useCallback(
    async (layout: PsdTemplateItem, autoClip = true) => {
      if (!canvasSelectionMatch) {
        await handleInsertLayout(layout, autoClip);
        return;
      }
      try {
        const curLayers = latestSheetRef.current.layers;
        const activeIds = canvasMarqueeIds.length > 0 ? canvasMarqueeIds : selectedLayerIds;
        const activeSet = new Set(activeIds);

        // 1. Preserve original high-res photos AND P-Fix / Smart Object metadata from selected boxes/layers!
        const preservedPhotos: PhotoItem[] = [];
        const preservedMetaBySrc = new Map<
          string,
          {
            pfix?: AlbumLayer['pfix'];
            pfixOriginalSrc?: string;
            pfixPreviewSrc?: string;
            smartObjectKey?: string;
            photoId?: string;
          }
        >();
        const removeIds = new Set<string>();
        curLayers.forEach((l, idx) => {
          if (!activeSet.has(l.id) || l.type === 'background') return;
          const isBox = l.type === 'clip_box' || l.isClipContainer;
          let hadImage = false;

          // Check attached clipped image layers belonging to this selected container
          if (isBox) {
            let nextIdx = idx + 1;
            while (nextIdx < curLayers.length && curLayers[nextIdx].isClippingMask) {
              const cl = curLayers[nextIdx];
              removeIds.add(cl.id);
              if (cl.type === 'image' && (cl.nativeSrc || cl.imageSrc)) {
                hadImage = true;
                const pw = Math.max(1, cl.naturalWidth || cl.width);
                const ph = Math.max(1, cl.naturalHeight || cl.height);
                const psrc = cl.nativeSrc || cl.imageSrc || '';
                preservedPhotos.push({
                  id: cl.sourcePhotoId || cl.id,
                  name: cl.name,
                  src: psrc,
                  thumbnailSrc: psrc,
                  width: pw,
                  height: ph,
                  isPortrait: ph > pw,
                  isHighlight: false,
                  size: 0,
                  lastModified: 0,
                });
                preservedMetaBySrc.set(psrc, {
                  pfix: cl.pfix,
                  pfixOriginalSrc: cl.pfixOriginalSrc,
                  pfixPreviewSrc: cl.pfixPreviewSrc,
                  smartObjectKey: cl.smartObjectKey,
                  photoId: cl.sourcePhotoId,
                });
              }
              nextIdx++;
            }
          }

          if (l.clippedPhoto && (l.clippedPhoto.nativeSrc || l.clippedPhoto.src)) {
            hadImage = true;
            const pw = Math.max(1, l.clippedPhoto.naturalWidth || l.width);
            const ph = Math.max(1, l.clippedPhoto.naturalHeight || l.height);
            const psrc = l.clippedPhoto.nativeSrc || l.clippedPhoto.src;
            preservedPhotos.push({
              id: l.clippedPhoto.photoId || l.id,
              name: l.name,
              src: psrc,
              thumbnailSrc: psrc,
              width: pw,
              height: ph,
              isPortrait: ph > pw,
              isHighlight: false,
              size: 0,
              lastModified: 0,
            });
            if (!preservedMetaBySrc.has(psrc)) {
              preservedMetaBySrc.set(psrc, {
                pfix: l.pfix,
                pfixOriginalSrc: l.pfixOriginalSrc,
                pfixPreviewSrc: l.pfixPreviewSrc,
                smartObjectKey: l.smartObjectKey,
                photoId: l.clippedPhoto.photoId,
              });
            }
          } else if (l.type === 'image' && !l.isClippingMask && !l.isShapeLayer && (l.nativeSrc || l.imageSrc)) {
            hadImage = true;
            const pw = Math.max(1, l.naturalWidth || l.width);
            const ph = Math.max(1, l.naturalHeight || l.height);
            const psrc = l.nativeSrc || l.imageSrc || '';
            preservedPhotos.push({
              id: l.sourcePhotoId || l.id,
              name: l.name,
              src: psrc,
              thumbnailSrc: psrc,
              width: pw,
              height: ph,
              isPortrait: ph > pw,
              isHighlight: false,
              size: 0,
              lastModified: 0,
            });
            if (!preservedMetaBySrc.has(psrc)) {
              preservedMetaBySrc.set(psrc, {
                pfix: l.pfix,
                pfixOriginalSrc: l.pfixOriginalSrc,
                pfixPreviewSrc: l.pfixPreviewSrc,
                smartObjectKey: l.smartObjectKey,
                photoId: l.sourcePhotoId,
              });
            }
          }

          if (hadImage || isBox) {
            removeIds.add(l.id);
          }
        });

        // Deduplicate preserved photos by src
        const seenSrc = new Set<string>();
        const uniquePhotos = preservedPhotos.filter((p) => {
          if (!p.src || seenSrc.has(p.src)) return false;
          seenSrc.add(p.src);
          return true;
        });

        // 2. Load new layout boxes strictly onto the detected side ('left' or 'right')!
        const newLayers = await loadLayoutPsdAsLayers(
          layout,
          latestSheetRef.current.spec.workWidth,
          latestSheetRef.current.spec.workHeight,
          canvasSelectionMatch.side,
          canvasSelectionMatch.bounds
        );
        if (newLayers.length === 0) {
          pushToast('Selected layout has no layers to swap.', 'warning');
          return;
        }

        // 3. Respect Auto Clip checkbox: when checked, re-clip extracted images preserving P-Fix & Smart Object metadata
        let finalNewLayers = newLayers;
        if (autoClip && uniquePhotos.length > 0) {
          const { updatedLayers } = assignPhotosToLayers(
            newLayers,
            uniquePhotos,
            false,
            clipAsSmartObject
          );
          finalNewLayers = updatedLayers.map((layer) => {
            const keySrc =
              layer.nativeSrc ||
              layer.imageSrc ||
              layer.clippedPhoto?.nativeSrc ||
              layer.clippedPhoto?.src ||
              '';
            const meta = keySrc ? preservedMetaBySrc.get(keySrc) : undefined;
            if (!meta) return layer;
            return {
              ...layer,
              pfix: meta.pfix ?? layer.pfix,
              pfixOriginalSrc: meta.pfixOriginalSrc ?? layer.pfixOriginalSrc,
              pfixPreviewSrc: meta.pfixPreviewSrc ?? layer.pfixPreviewSrc,
              smartObjectKey: meta.smartObjectKey ?? layer.smartObjectKey,
              sourcePhotoId: meta.photoId ?? layer.sourcePhotoId,
            };
          });
        }

        mutateSheet((prev) => {
          const kept = prev.layers.filter((l) => !removeIds.has(l.id));
          return { ...prev, layers: [...kept, ...finalNewLayers] };
        }, true);

        setSelectedLayerIds(finalNewLayers.map((l) => l.id));
        setCanvasMarqueeIds([]);
        setSelectedClipTarget('slot');
        const reclippedCount = autoClip
          ? Math.min(
              uniquePhotos.length,
              finalNewLayers.filter((l) => l.type === 'clip_box').length || uniquePhotos.length
            )
          : 0;
        pushToast(
          autoClip
            ? `Swapped "${layout.name.replace(/\.psd$/i, '')}" (${canvasSelectionMatch.side === 'left' ? 'Left' : 'Right'}) · ${reclippedCount} photo(s) re-clipped`
            : `Inserted "${layout.name.replace(/\.psd$/i, '')}" on ${canvasSelectionMatch.side === 'left' ? 'Left' : 'Right'} Half`,
          'success'
        );
      } catch (err) {
        pushToast(
          `Layout swap failed: ${err instanceof Error ? err.message : String(err)}`,
          'error'
        );
      }
    },
    [
      canvasMarqueeIds,
      canvasSelectionMatch,
      clipAsSmartObject,
      handleInsertLayout,
      mutateSheet,
      pushToast,
      selectedLayerIds,
    ]
  );

  // Builder tab: Create 1–9 RAPID_CLIP_BOX layout boxes on LEFT/RIGHT half
  const handleBuilderCreateLayout = useCallback(
    (count: number, side: BuilderSide, options: BuilderOptions) => {
      const boxes = buildLayoutClipBoxes(count, side, options, sheet.spec);
      mutateSheet(
        (prev) => ({
          ...prev,
          layers: insertBuilderBoxesBySide(prev.layers, boxes, side),
        }),
        true
      );
      setSelectedLayerIds(boxes.map((b) => b.id));
      setSelectedClipTarget('slot');
      pushToast(
        `Created ${boxes.length} RAPID_CLIP_BOX layer(s) on ${side.toUpperCase()} half`,
        'success'
      );
    },
    [mutateSheet, pushToast, sheet.spec]
  );

  // Builder toolbar < / >: Create matching N-box layout on LEFT/RIGHT half and clip selected photos
  const handleBuilderQuickClip = useCallback(
    (side: BuilderSide, options: BuilderOptions) => {
      const selected = Array.from(selectedPhotoIds)
        .map((id) => photosById.get(id))
        .filter(Boolean) as PhotoItem[];
      if (selected.length === 0) {
        pushToast('Select 1 to 9 images first, then click < or >.', 'warning');
        return;
      }
      const chosen = selected.slice(0, 9);
      const boxes = buildLayoutClipBoxes(chosen.length, side, options, sheet.spec);
      const total = boxes.length;
      const decoupledLayers: AlbumLayer[] = [];
      let topClippedId: string | null = null;
      const dpi = sheet.spec.dpi;

      boxes.forEach((box, idx) => {
        // Keep base shape box completely clean & independent
        decoupledLayers.push({ ...box, clippedPhoto: null });
        const photo = chosen[total - 1 - idx];
        if (!photo) return;
        const fitted = computeFittedImageRect(
          photo.width,
          photo.height,
          box.width,
          box.height,
          'cover',
          1,
          0,
          0
        );
        const clippedImg: AlbumLayer = {
          id: `img-clip-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          name: photo.name,
          type: 'image',
          x: Math.round(box.x + fitted.offsetX),
          y: Math.round(box.y + fitted.offsetY),
          width: Math.max(4, Math.round(fitted.drawW)),
          height: Math.max(4, Math.round(fitted.drawH)),
          ...DEFAULT_LAYER_STYLE,
          isClippingMask: true,
          imageSrc: photo.src,
          nativeSrc: photo.src,
          sourcePhotoId: photo.id,
          naturalWidth: photo.width,
          naturalHeight: photo.height,
          isSmartObject: clipAsSmartObject,
          smartObjectData: clipAsSmartObject
            ? createInitialSmartDoc(photo.name, photo.src, photo.width, photo.height, dpi)
            : undefined,
          // Keep psdGroupPath matching side folder for tidy Layers Panel organization without coupling click selection!
          ...(box.psdGroupPath ? { psdGroupPath: [...box.psdGroupPath] } : {}),
        };
        decoupledLayers.push(clippedImg);
        topClippedId = clippedImg.id;
      });

      setManualUnusedIds((s) => {
        const next = new Set(s);
        for (const p of chosen) next.delete(p.id);
        return next;
      });
      mutateSheet(
        (prev) => ({
          ...prev,
          layers: insertBuilderBoxesBySide(prev.layers, decoupledLayers, side),
        }),
        true
      );
      setActiveGroupKey(null);
      setActiveGroupIds([]);
      setSelectedLayerIds(topClippedId ? [topClippedId] : []);
      setSelectedClipTarget('slot');
      pushToast(
        selected.length > 9
          ? `Clipped first 9 of ${selected.length} images on ${side.toUpperCase()} half`
          : `Created ${boxes.length}-box layout & clipped ${chosen.length} image(s) on ${side.toUpperCase()} half`,
        selected.length > 9 ? 'warning' : 'success'
      );
    },
    [clipAsSmartObject, mutateSheet, photosById, pushToast, selectedPhotoIds, sheet.spec]
  );

  // Builder tab: AUTO SHEET / AUTO SHEET - V — rename ONLY (never convert layer type or masks!)
  const handleRenameSelectedClipBox = useCallback(
    (targetName: 'RAPID_CLIP_BOX' | 'RAPID_CLIP_BOX_V') => {
      const selSet = new Set(selectedLayerIds);
      const validIds = sheet.layers
        .filter((l) => selSet.has(l.id) && l.type !== 'background')
        .map((l) => l.id);
      if (validIds.length === 0) {
        pushToast('Select at least one non-background layer to rename.', 'warning');
        return;
      }
      const validSet = new Set(validIds);
      mutateSheet(
        (prev) => ({
          ...prev,
          layers: prev.layers.map((l) => (validSet.has(l.id) ? { ...l, name: targetName } : l)),
        }),
        true
      );
      pushToast(`Renamed ${validIds.length} layer(s) to "${targetName}"`, 'success');
    },
    [mutateSheet, pushToast, selectedLayerIds, sheet.layers]
  );

  // ========================= P-FIX STUDIO RETOUCHING HANDLERS =========================
  const buildPFixDuplicateLayer = useCallback((orig: AlbumLayer): AlbumLayer | null => {
    if (orig.type === 'clip_box' && orig.clippedPhoto) {
      const cp = orig.clippedPhoto;
      const rect = cp.lockedRect
        ? {
            x: cp.lockedRect.x,
            y: cp.lockedRect.y,
            width: cp.lockedRect.width,
            height: cp.lockedRect.height,
          }
        : (() => {
            const fitted = computeFittedImageRect(
              cp.naturalWidth || orig.width,
              cp.naturalHeight || orig.height,
              orig.width,
              orig.height,
              cp.fitMode,
              cp.scale,
              cp.panX,
              cp.panY
            );
            return {
              x: orig.x + fitted.offsetX,
              y: orig.y + fitted.offsetY,
              width: fitted.drawW,
              height: fitted.drawH,
            };
          })();
      const origSrc = cp.pfixOriginalSrc || cp.src;
      return {
        id: `pfix-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: `${cp.photoName || orig.name} (P-Fix)`,
        type: 'image',
        x: Math.round(rect.x),
        y: Math.round(rect.y),
        width: Math.max(4, Math.round(rect.width)),
        height: Math.max(4, Math.round(rect.height)),
        ...DEFAULT_LAYER_STYLE,
        opacity: 100,
        blendMode: 'normal',
        visible: true,
        rotation: orig.rotation || 0,
        flipX: cp.flipX,
        flipY: cp.flipY,
        isShapeLayer: false,
        isClippingMask: true,
        imageSrc: origSrc,
        pfixOriginalSrc: origSrc,
        pfixSourceLayerId: orig.id,
        naturalWidth: cp.naturalWidth,
        naturalHeight: cp.naturalHeight,
        imageCrop: { scale: 1, panX: 0, panY: 0, fitMode: 'cover' },
        psdGroupPath: orig.psdGroupPath,
      };
    }
    if (orig.type === 'image' && orig.imageSrc) {
      const origSrc = orig.pfixOriginalSrc || orig.imageSrc;
      return {
        id: `pfix-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: `${orig.name} (P-Fix)`,
        type: 'image',
        x: orig.x,
        y: orig.y,
        width: orig.width,
        height: orig.height,
        ...DEFAULT_LAYER_STYLE,
        opacity: 100,
        blendMode: 'normal',
        visible: true,
        rotation: orig.rotation || 0,
        flipX: orig.flipX,
        flipY: orig.flipY,
        maskShape: 'none',
        cornerRadius: 0,
        isShapeLayer: false,
        isClippingMask: true,
        imageSrc: origSrc,
        pfixOriginalSrc: origSrc,
        pfixSourceLayerId: orig.id,
        naturalWidth: orig.naturalWidth,
        naturalHeight: orig.naturalHeight,
        imageCrop: orig.imageCrop ? { ...orig.imageCrop } : undefined,
        psdGroupPath: orig.psdGroupPath,
      };
    }
    return null;
  }, []);

  const findLinkedPFixDuplicate = useCallback(
    (layers: AlbumLayer[], baseLayerId: string): AlbumLayer | null =>
      layers.find((x) => x.type === 'image' && x.pfixSourceLayerId === baseLayerId) || null,
    []
  );

  const pfixTarget = useMemo(() => {
    const l = sheet.layers.find((x) => x.id === primarySelectedLayerId);
    if (!l) return null;
    // If user selected a base layer that already has a clipped (P-Fix) duplicate above it, target the duplicate!
    if (!l.pfixSourceLayerId) {
      const linked = findLinkedPFixDuplicate(sheet.layers, l.id);
      if (linked && linked.imageSrc) {
        return {
          layerId: linked.id,
          sourceLayerId: l.id,
          isDuplicate: true,
          kind: 'image' as const,
          name: linked.name,
          origSrc: linked.pfixOriginalSrc || linked.imageSrc,
          settings: linked.pfix || DEFAULT_PFIX_SETTINGS,
          history: linked.pfixHistory || [],
          redoHistory: linked.pfixRedoHistory || [],
        };
      }
    }
    if (l.type === 'clip_box' && l.clippedPhoto) {
      return {
        layerId: l.id,
        sourceLayerId: l.id,
        isDuplicate: false,
        kind: 'clip_photo' as const,
        name: l.clippedPhoto.photoName,
        origSrc: l.clippedPhoto.pfixOriginalSrc || l.clippedPhoto.src,
        settings: l.clippedPhoto.pfix || DEFAULT_PFIX_SETTINGS,
        history: l.clippedPhoto.pfixHistory || [],
        redoHistory: l.clippedPhoto.pfixRedoHistory || [],
      };
    }
    if (l.type === 'image' && l.imageSrc) {
      return {
        layerId: l.id,
        sourceLayerId: l.pfixSourceLayerId || l.id,
        isDuplicate: Boolean(l.pfixSourceLayerId),
        kind: 'image' as const,
        name: l.name,
        origSrc: l.pfixOriginalSrc || l.imageSrc,
        settings: l.pfix || DEFAULT_PFIX_SETTINGS,
        history: l.pfixHistory || [],
        redoHistory: l.pfixRedoHistory || [],
      };
    }
    return null;
  }, [findLinkedPFixDuplicate, sheet.layers, primarySelectedLayerId]);

  const applyPFixToLayer = useCallback(
    async (
      layerId: string,
      origSrc: string,
      nextSettings: PFixSettings,
      historyMode: 'push' | 'undo' | 'redo' | 'keep',
      prevSettings?: PFixSettings,
      ensureDuplicate = true
    ) => {
      const reqId = ++pfixReqIdRef.current;
      const cloned = clonePFixSettings(nextSettings);
      const modified = isPFixModified(cloned);

      // Resolve target synchronously so React 19 batching never leaves targetId/createdDup stale!
      const snapLayers = latestSheetRef.current.layers;
      const snapIdx = snapLayers.findIndex((x) => x.id === layerId);
      if (snapIdx === -1) return;
      const snapCurrent = snapLayers[snapIdx];

      let targetId = layerId;
      let createdDup: AlbumLayer | null = null;
      let insertAfterId: string | null = null;

      if (ensureDuplicate && !snapCurrent.pfixSourceLayerId) {
        const existing = snapLayers.find(
          (x) => x.type === 'image' && x.pfixSourceLayerId === snapCurrent.id
        );
        if (existing) {
          targetId = existing.id;
        } else {
          const dup = buildPFixDuplicateLayer(snapCurrent);
          if (!dup) return;
          createdDup = dup;
          targetId = dup.id;
          insertAfterId = snapCurrent.id;
        }
      }

      mutateSheet((prev) => {
        const nextLayers = [...prev.layers];
        let editIdx = nextLayers.findIndex((x) => x.id === targetId);

        if (editIdx === -1 && createdDup && insertAfterId) {
          const baseIdx = nextLayers.findIndex((x) => x.id === insertAfterId);
          if (baseIdx === -1) return prev;
          nextLayers.splice(baseIdx + 1, 0, createdDup);
          editIdx = baseIdx + 1;
        }
        if (editIdx === -1) return prev;

        const tgt = nextLayers[editIdx];
        const baseHist = tgt.pfixHistory || [];
        const baseRedo = tgt.pfixRedoHistory || [];
        let nextHist = baseHist;
        let nextRedo = baseRedo;

        if (historyMode === 'push' && prevSettings) {
          nextHist = [...baseHist.slice(-39), clonePFixSettings(prevSettings)];
          nextRedo = [];
        } else if (historyMode === 'undo' && prevSettings) {
          nextHist = baseHist.slice(0, -1);
          nextRedo = [...baseRedo.slice(-39), clonePFixSettings(prevSettings)];
        } else if (historyMode === 'redo' && prevSettings) {
          nextHist = [...baseHist.slice(-39), clonePFixSettings(prevSettings)];
          nextRedo = baseRedo.slice(0, -1);
        }

        const hasBgEdit = Boolean(cloned.bgRemoved || cloned.bgStrokes.length > 0);
        const linkedSourceId = tgt.pfixSourceLayerId;
        let nextIsClippingMask = tgt.isClippingMask;

        if (linkedSourceId) {
          const srcIdx = nextLayers.findIndex((x) => x.id === linkedSourceId);
          if (srcIdx !== -1) {
            const srcLayer = nextLayers[srcIdx];
            if (srcLayer.type === 'clip_box' && srcLayer.clippedPhoto) {
              // Keep clip_box mask/frame visible; hide ONLY original photo pixels while BG removal is active
              nextLayers[srcIdx] = {
                ...srcLayer,
                clippedPhoto: {
                  ...srcLayer.clippedPhoto,
                  pfixBgHidesOriginal: hasBgEdit,
                },
              };
              nextIsClippingMask = true;
            } else if (srcLayer.type === 'image') {
              // Standalone image: hide untouched original underneath so transparency actually shows!
              if (hasBgEdit) {
                nextLayers[srcIdx] = {
                  ...srcLayer,
                  visible: false,
                  pfixHiddenByBgRemoval: true,
                };
                nextIsClippingMask = false;
              } else if (srcLayer.pfixHiddenByBgRemoval) {
                nextLayers[srcIdx] = {
                  ...srcLayer,
                  visible: true,
                  pfixHiddenByBgRemoval: false,
                };
                nextIsClippingMask = true;
              }
            }
          }
        }

        nextLayers[editIdx] = {
          ...tgt,
          isClippingMask: nextIsClippingMask,
          pfixOriginalSrc: tgt.pfixOriginalSrc || origSrc,
          pfix: modified ? cloned : undefined,
          pfixHistory: nextHist,
          pfixRedoHistory: nextRedo,
          ...(modified ? {} : { pfixPreviewSrc: undefined }),
        };

        return { ...prev, layers: nextLayers };
      }, Boolean(createdDup));

      if (createdDup) {
        setSelectedLayerIds([targetId]);
        setSelectedClipTarget('slot');
      }

      if (!modified) return;
      setPFixBusy(true);
      try {
        const preview = await renderPFixToDataUrl(origSrc, cloned, 960);
        if (preview && reqId === pfixReqIdRef.current) {
          setSheet((prev) => ({
            ...prev,
            layers: prev.layers.map((l) =>
              l.id === targetId ? { ...l, pfixPreviewSrc: preview } : l
            ),
          }));
        }
      } finally {
        if (reqId === pfixReqIdRef.current) setPFixBusy(false);
      }
    },
    [buildPFixDuplicateLayer, mutateSheet, setSheet]
  );

  const handlePFixApplyPatch = useCallback(
    (updater: (prev: PFixSettings) => PFixSettings, label?: string) => {
      if (!pfixTarget) {
        pushToast('Select a photo layer first to use P-Fix.', 'warning');
        return;
      }
      const prev = clonePFixSettings(pfixTarget.settings);
      const next = updater(clonePFixSettings(pfixTarget.settings));
      // Intercept AUTO REMOVE BG to generate a NON-DESTRUCTIVE 8-bit grayscale Layer Mask (NEVER mutates RGB pixels!)
      // Uses the EXACT same ultra-fast Passport AI engine (fastMode + 768px JPEG + WebGPU / isnet_quint8 worker).
      const isAutoRemoveBg =
        (!prev.bgRemoved && next.bgRemoved) ||
        label === 'Auto Remove BG' ||
        label === 'Auto Remove BG (HD)';
      if (isAutoRemoveBg) {
        const isHdRecut = label === 'Auto Remove BG (HD)';
        const t0 = performance.now();
        setPFixBusy(true);
        pushToast(
          isHdRecut
            ? 'HD AI refining background mask…'
            : 'Fast AI removing background into Layer Mask…',
          'info'
        );
        const bgLayer = latestSheetRef.current.layers.find((l) => l.id === pfixTarget.layerId);
        const bgSrcUrl =
          getSmartObjectBuffer(
            bgLayer?.type === 'clip_box' ? bgLayer.clippedPhoto?.smartObjectKey : bgLayer?.smartObjectKey
          )?.objectUrl ||
          (bgLayer?.type === 'clip_box' ? bgLayer.clippedPhoto?.nativeSrc : bgLayer?.nativeSrc) ||
          pfixTarget.origSrc;
        void runAutoRemoveBgMask(bgSrcUrl, {
          tolerance: next.bgTolerance ?? 26,
          feather: Math.max(0.8, Math.min(4, next.bgFeather || 1.5)),
          fastMode: !isHdRecut,
          maxInferenceDim: isHdRecut ? 1280 : 768,
        })
          .then(({ maskDataUrl, engine, detail }) => {
            const secs = ((performance.now() - t0) / 1000).toFixed(1);
            mutateSheet(
              (s) => ({
                ...s,
                layers: s.layers.map((l) =>
                  l.id === pfixTarget.layerId
                    ? {
                        ...l,
                        hasLayerMask: true,
                        layerMaskEnabled: true,
                        layerMaskLinked: true,
                        layerMaskInverted: false,
                        layerMaskSrc: maskDataUrl,
                        maskBrushStrokes: [],
                        maskModified: true,
                      }
                    : l
                ),
              }),
              true
            );
            setActiveEditTarget('mask');
            setBrushSettings((prevB) => ({ ...prevB, color: '#ffffff' }));
            setTool('brush');
            const isAi = engine === 'imgly-onnx' || engine === 'python-rembg';
            pushToast(
              isAi
                ? `BG removed in ${secs}s (${detail || engine}) as editable Layer Mask — paint White to restore!`
                : `BG mask created in ${secs}s (offline mode) — paint White to restore areas!`,
              isAi ? 'success' : 'warning'
            );
          })
          .catch((err) => {
            pushToast(
              `BG removal failed: ${err instanceof Error ? err.message : String(err)}`,
              'error'
            );
          })
          .finally(() => setPFixBusy(false));
        return;
      }
      void applyPFixToLayer(pfixTarget.layerId, pfixTarget.origSrc, next, 'push', prev, true);
      if (label) pushToast(`P-Fix: ${label}`, 'info');
    },
    [applyPFixToLayer, mutateSheet, pfixTarget, pushToast]
  );

  const handlePFixUndo = useCallback(() => {
    if (!pfixTarget || pfixTarget.history.length === 0) return;
    const prevSettings = pfixTarget.history[pfixTarget.history.length - 1];
    const currentSettings = clonePFixSettings(pfixTarget.settings);
    void applyPFixToLayer(
      pfixTarget.layerId,
      pfixTarget.origSrc,
      clonePFixSettings(prevSettings),
      'undo',
      currentSettings,
      false
    );
  }, [applyPFixToLayer, pfixTarget]);

  const handlePFixRedo = useCallback(() => {
    if (!pfixTarget || pfixTarget.redoHistory.length === 0) return;
    const nextSettings = pfixTarget.redoHistory[pfixTarget.redoHistory.length - 1];
    const currentSettings = clonePFixSettings(pfixTarget.settings);
    void applyPFixToLayer(
      pfixTarget.layerId,
      pfixTarget.origSrc,
      clonePFixSettings(nextSettings),
      'redo',
      currentSettings,
      false
    );
  }, [applyPFixToLayer, pfixTarget]);

  const handlePFixRevert = useCallback(() => {
    if (!pfixTarget) return;
    const currentSettings = clonePFixSettings(pfixTarget.settings);
    if (!isPFixModified(currentSettings)) return;
    void applyPFixToLayer(
      pfixTarget.layerId,
      pfixTarget.origSrc,
      clonePFixSettings(DEFAULT_PFIX_SETTINGS),
      'push',
      currentSettings,
      false
    );
    pushToast(`Reverted "${pfixTarget.name}" to original.`, 'info');
  }, [applyPFixToLayer, pfixTarget, pushToast]);

  const handlePFixCopy = useCallback(() => {
    if (!pfixTarget) return;
    setPFixClipboard(clonePFixSettings(pfixTarget.settings));
    pushToast(`Copied P-Fix settings from "${pfixTarget.name}".`, 'success');
  }, [pfixTarget, pushToast]);

  const handlePFixPaste = useCallback(() => {
    if (!pfixTarget || !pfixClipboard) return;
    void applyPFixToLayer(
      pfixTarget.layerId,
      pfixTarget.origSrc,
      clonePFixSettings(pfixClipboard),
      'push',
      pfixTarget.settings,
      true
    );
    pushToast(`Pasted P-Fix settings to "${pfixTarget.name}".`, 'success');
  }, [applyPFixToLayer, pfixClipboard, pfixTarget, pushToast]);

  const handlePFixBatchProcess = useCallback(async () => {
    const sourceSettings = pfixTarget ? clonePFixSettings(pfixTarget.settings) : pfixClipboard;
    if (!sourceSettings || !isPFixModified(sourceSettings)) {
      pushToast('Apply a P-Fix adjustment first, then run Batch Process.', 'warning');
      return;
    }
    const baseTargets = sheet.layers.filter(
      (l) =>
        !l.pfixSourceLayerId &&
        ((l.type === 'clip_box' && l.clippedPhoto) || (l.type === 'image' && l.imageSrc))
    );
    if (baseTargets.length === 0) return;
    setPFixBusy(true);
    pushToast(`Batch processing ${baseTargets.length} photo(s)...`, 'info');
    try {
      const updates = new Map<string, string>();
      for (const l of baseTargets) {
        const origSrc =
          l.type === 'clip_box' && l.clippedPhoto
            ? l.clippedPhoto.pfixOriginalSrc || l.clippedPhoto.src
            : l.pfixOriginalSrc || l.imageSrc || '';
        if (!origSrc) continue;
        const preview = await renderPFixToDataUrl(origSrc, sourceSettings, 960);
        if (preview) updates.set(l.id, preview);
      }
      mutateSheet((prev) => {
        const nextLayers: AlbumLayer[] = [];
        for (const l of prev.layers) {
          nextLayers.push(l);
          const preview = updates.get(l.id);
          if (!preview) continue;
          const existing = prev.layers.find((x) => x.pfixSourceLayerId === l.id);
          if (existing) continue;
          const dup = buildPFixDuplicateLayer(l);
          if (!dup) continue;
          nextLayers.push({
            ...dup,
            pfix: clonePFixSettings(sourceSettings),
            pfixHistory: [clonePFixSettings(DEFAULT_PFIX_SETTINGS)],
            pfixRedoHistory: [],
            pfixPreviewSrc: preview,
          });
        }
        // Update any already-existing P-Fix duplicates too
        const finalized = nextLayers.map((l) => {
          if (!l.pfixSourceLayerId) return l;
          const preview = updates.get(l.pfixSourceLayerId);
          if (!preview) return l;
          const prevSet = l.pfix ? clonePFixSettings(l.pfix) : clonePFixSettings(DEFAULT_PFIX_SETTINGS);
          return {
            ...l,
            pfix: clonePFixSettings(sourceSettings),
            pfixHistory: [...(l.pfixHistory || []).slice(-39), prevSet],
            pfixRedoHistory: [],
            pfixPreviewSrc: preview,
          };
        });
        return { ...prev, layers: finalized };
      }, true);
      pushToast(`Batch processed ${updates.size} photo(s) on active sheet.`, 'success');
    } finally {
      setPFixBusy(false);
    }
  }, [buildPFixDuplicateLayer, mutateSheet, pfixClipboard, pfixTarget, pushToast, sheet.layers]);

  const handlePFixLoadCubeLut = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const name = file.name.replace(/\.cube$/i, '');
        const lut = parseCubeLut(name, text);
        registerCubeLut(lut);
        pushToast(`Loaded .cube LUT "${lut.name}" (${lut.size}³)`, 'success');
        if (pfixTarget) {
          handlePFixApplyPatch(
            (s) => ({
              ...s,
              lutName: lut.name,
              lutIntensity: s.lutIntensity > 0 ? s.lutIntensity : 85,
            }),
            lut.name
          );
        }
      } catch (err) {
        pushToast(
          `Invalid .cube LUT: ${err instanceof Error ? err.message : String(err)}`,
          'error'
        );
      }
    },
    [handlePFixApplyPatch, pfixTarget, pushToast]
  );

  const handlePFixHealPatch = useCallback(
    (xNorm: number, yNorm: number, radiusNorm: number) => {
      handlePFixApplyPatch((s) => ({
        ...s,
        healPatches: [
          ...s.healPatches,
          {
            x: xNorm,
            y: yNorm,
            radius: radiusNorm,
            feather: Math.max(0.15, Math.min(0.95, pfixBrushFeather / 100)),
          },
        ],
      }));
    },
    [handlePFixApplyPatch, pfixBrushFeather]
  );

  const handlePFixBgStroke = useCallback(
    (mode: 'erase' | 'restore', points: Array<{ x: number; y: number }>, radiusNorm: number) => {
      handlePFixApplyPatch((s) => ({
        ...s,
        bgStrokes: [
          ...s.bgStrokes,
          {
            mode,
            points,
            radius: radiusNorm,
            feather: Math.max(0.1, Math.min(0.95, pfixBrushFeather / 100)),
          },
        ],
      }));
    },
    [handlePFixApplyPatch, pfixBrushFeather]
  );

  const loadServerPhotosDir = useCallback(
    async (dirPath: string, isInitial = false) => {
      try {
        const res = await apiScanImages(dirPath);
        setServerPhotosDir(res.dir);
        setPhotoDirHandle(null);
        setPhotoFolderName(res.name);
        setPhotos((prev) => {
          if (isInitial) return res.photos;
          const existingMap = new Map(prev.map((p) => [`${p.name}::${p.lastModified}`, p]));
          if (
            prev.length === res.photos.length &&
            res.photos.every((p) => existingMap.has(`${p.name}::${p.lastModified}`))
          ) {
            return prev;
          }
          // Preserve cached fast thumbnails across polls!
          return res.photos.map((p) => existingMap.get(`${p.name}::${p.lastModified}`) || p);
        });
        if (isInitial) {
          setSelectedPhotoIds(new Set());
          setManualUsedIds(new Set());
          setManualUnusedIds(new Set());
          pushToast(`Loaded ${res.photos.length} photos from "${res.name}"`, 'success');
          // Read saved rapid_album_record.json (if present) to mark actually used photos
          void readAlbumRecordForFolder(res.dir).then((rec) => {
            if (!rec.exists || rec.usedFilenames.length === 0) return;
            const usedSet = new Set(rec.usedFilenames.map((n) => n.toLowerCase()));
            const matchedIds = res.photos
              .filter((p) => usedSet.has(p.name.toLowerCase()))
              .map((p) => p.id);
            if (matchedIds.length > 0) {
              setManualUsedIds((prev) => {
                const next = new Set(prev);
                matchedIds.forEach((id) => next.add(id));
                return next;
              });
            }
          });
        }
        // Sync shared ~140px JPEG thumbnail cache in <ImagesFolder>/.rapid_thumbs/
        if (res.dir && res.photos.length > 0) {
          if (isInitial) {
            setIsThumbsLoading(true);
            setThumbsProgress({ done: 0, total: res.photos.length });
          }
          void syncSharedThumbsForFolder(
            res.dir,
            res.photos,
            (name, thumbUrl) => {
              setPhotos((prev) => {
                let changed = false;
                const next = prev.map((p) => {
                  if (p.name === name && p.thumbnailSrc !== thumbUrl) {
                    changed = true;
                    return { ...p, thumbnailSrc: thumbUrl };
                  }
                  return p;
                });
                return changed ? next : prev;
              });
            },
            (done, total) => {
              if (isInitial) setThumbsProgress({ done, total });
            }
          ).finally(() => {
            if (isInitial) setIsThumbsLoading(false);
          });
        } else if (isInitial) {
          setIsThumbsLoading(false);
          setThumbsProgress(null);
        }
      } catch (err) {
        if (isInitial) {
          pushToast(err instanceof Error ? err.message : 'Could not open photos folder', 'error');
        }
      }
    },
    [pushToast]
  );

  const loadServerPsdsDir = useCallback(
    async (dirPath: string) => {
      setIsIndexingPsd(true);
      try {
        const res = await apiScanPsds(dirPath);
        const deduped = dedupeByName(res.templates);
        setPsdFolderName(res.name);
        setTemplates(deduped);
        pushToast(`Indexed ${deduped.length} PSD thumbnails from "${res.name}"`, 'success');
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Could not scan PSD folder', 'error');
      } finally {
        setIsIndexingPsd(false);
      }
    },
    [pushToast]
  );

    const loadServerLayoutsDir = useCallback(
    async (dirPath: string) => {
      setIsIndexingLayouts(true);
      try {
        const res = await apiScanPsds(dirPath);
        const deduped = dedupeByName(res.templates);
        setLayoutsFolderName(res.name);
        setLayouts(deduped);
        pushToast(`Indexed ${deduped.length} layout PSD(s) from "${res.name}"`, 'success');
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Could not scan layouts folder', 'error');
      } finally {
        setIsIndexingLayouts(false);
      }
    },
    [pushToast]
  );

    const loadServerAutoLayoutsDir = useCallback(
    async (dirPath: string) => {
      try {
        const res = await apiScanPsds(dirPath);
        const deduped = dedupeByName(res.templates);
        setAutoLayouts(deduped);
        pushToast(`Indexed ${deduped.length} Auto Layout PSD(s) from "${res.name}"`, 'success');
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Could not scan Auto Layouts folder', 'error');
      }
    },
    [pushToast]
  );

  const handleOpenAutoLayoutsFolder = useCallback(
    async (persistToSettings = true) => {
      try {
        const picked = await apiPickFolder(
          'Select Auto Layouts Folder (.PSD)',
          'auto-layouts',
          studioSettings.defaultPaths.autoLayouts || undefined
        );
        if (picked.native && picked.path) {
          await loadServerAutoLayoutsDir(picked.path);
          if (persistToSettings) {
            setStudioSettings((prev) => {
              const next: StudioSettings = {
                ...prev,
                defaultPaths: { ...prev.defaultPaths, autoLayouts: picked.path! },
              };
              persistStudioSettings(next);
              return next;
            });
          }
        }
      } catch {
        // ignore cancel
      }
    },
    [loadServerAutoLayoutsDir, persistStudioSettings, studioSettings.defaultPaths.autoLayouts]
  );


  // Helper to load a single asset category from a server/local directory path
  const loadAssetsCategoryFromDir = useCallback(
    async (category: AssetCategory, dirPath: string, replaceExisting = true, announce = false) => {
      const clean = dirPath.trim();
      if (!clean) return;
      try {
        const res = await fetch('/api/fs/scan-assets', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dir: clean }),
        });
        if (!res.ok) return;
        const data = await res.json();
        if (!data?.items?.length) {
          if (announce) pushToast(`No assets found in ${category} folder.`, 'info');
          return;
        }
        const isMasks = category === 'masks';
        const added: StudioAsset[] = await Promise.all(
          (data.items as Array<{ name: string; url: string }>).map(async (item) => ({
            id: `srv-auto-${category}-${item.name}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            name: item.name.replace(/\.[^.]+$/, ''),
            category,
            src: isMasks ? await normalizeMaskImageToAlpha(item.url) : item.url,
            isLocal: true,
            defaultBlendMode: category === 'overlays' ? 'screen' : 'normal',
            defaultOpacity: category === 'overlays' ? 60 : 100,
          }))
        );
        setAssets((prev) => {
          const kept = replaceExisting
            ? prev.filter((a) => !(a.isLocal && a.category === category))
            : prev;
          return [...added, ...kept];
        });
        if (announce) {
          pushToast(`Loaded ${added.length} ${category} asset(s).`, 'success');
        }
      } catch {
        if (announce) pushToast(`Could not load ${category} folder.`, 'error');
      }
    },
    [pushToast]
  );

  // Clear ONLY the loaded local assets inside one specific category
  const handleClearAssetsCategory = useCallback(
    (category: AssetCategory) => {
      setAssets((prev) => prev.filter((a) => !(a.isLocal && a.category === category)));
      pushToast(`Cleared loaded ${category} folder.`, 'info');
    },
    [pushToast]
  );

  // Shared helper called on app startup AND immediately on Save Settings
  const loadAllConfiguredDefaultPaths = useCallback(
    (dp: StudioDefaultPaths, announce = false) => {
      if (dp.psdTemplates?.trim()) {
        loadServerPsdsDir(dp.psdTemplates.trim()).catch(() => {});
      }
      if (dp.layouts?.trim()) {
        loadServerLayoutsDir(dp.layouts.trim()).catch(() => {});
      }
      if (dp.autoLayouts?.trim()) {
        loadServerAutoLayoutsDir(dp.autoLayouts.trim()).catch(() => {});
      }

      if (dp.defaultImages?.trim()) {
        loadServerPhotosDir(dp.defaultImages.trim(), true).catch(() => {});
      }
      const assetDirs: Array<[AssetCategory, string | undefined]> = [
        ['masks', dp.masks],
        ['backgrounds', dp.backgrounds],
        ['stickers', dp.stickers],
        ['overlays', dp.overlays],
      ];
      assetDirs.forEach(([category, dirPath]) => {
        if (dirPath?.trim()) {
          void loadAssetsCategoryFromDir(category, dirPath, true, announce);
        }
      });
    },
    [loadAssetsCategoryFromDir, loadServerLayoutsDir, loadServerPhotosDir, loadServerPsdsDir]
  );

  loadAllDefaultsRef.current = loadAllConfiguredDefaultPaths;

  // Hydrate permanent disk settings (rapid_settings.json) FIRST so paths, theme, font size,
  // and Random BG survive port changes and .exe updates, then auto-load default folders.
  useEffect(() => {
    if (autoLoadedDefaultsRef.current) return;
    autoLoadedDefaultsRef.current = true;

    const electronLoad = window.rapidElectron?.loadAppSettings;
    if (!electronLoad) {
      loadAllConfiguredDefaultPaths(studioSettings.defaultPaths, false);
      return;
    }

    let cancelled = false;
    let finished = false;
    void (async () => {
      try {
        const disk = await electronLoad();
        if (cancelled) return;
        if (disk && typeof disk === 'object') {
          if (typeof disk.randomBg === 'boolean') {
            try {
              localStorage.setItem('rapidalbum_random_bg', disk.randomBg ? '1' : '0');
            } catch {
              // ignore
            }
          }
          if (typeof disk.exportDir === 'string' && disk.exportDir.trim()) {
            try {
              localStorage.setItem('rapidalbum_export_dir', disk.exportDir.trim());
            } catch {
              // ignore
            }
          }
          if (disk.studioSettings && typeof disk.studioSettings === 'object') {
            const parsed = disk.studioSettings as Partial<StudioSettings>;
            const merged: StudioSettings = {
              theme: parsed.theme || studioSettings.theme || 'dark-studio',
              showTooltips: parsed.showTooltips !== false,
              defaultPaths: {
                ...studioSettings.defaultPaths,
                ...(parsed.defaultPaths || {}),
              },
              customThemes: Array.isArray(parsed.customThemes) ? parsed.customThemes : [],
              customColors: parsed.customColors || undefined,
              useCustomColors: Boolean(parsed.useCustomColors),
              uiFontSize:
                typeof parsed.uiFontSize === 'number'
                  ? Math.max(10, Math.min(18, Math.round(parsed.uiFontSize)))
                  : studioSettings.uiFontSize,
              mouseDpi:
                typeof parsed.mouseDpi === 'number'
                  ? Math.max(400, Math.min(2400, Math.round(parsed.mouseDpi)))
                  : studioSettings.mouseDpi ?? 1200,
              pointerAcceleration:
                typeof parsed.pointerAcceleration === 'boolean'
                  ? parsed.pointerAcceleration
                  : studioSettings.pointerAcceleration !== false,
              controllerPort:
                typeof parsed.controllerPort === 'number' && parsed.controllerPort >= 1024
                  ? Math.round(parsed.controllerPort)
                  : studioSettings.controllerPort ?? 3000,
              controllerAutoStart:
                typeof parsed.controllerAutoStart === 'boolean'
                  ? parsed.controllerAutoStart
                  : studioSettings.controllerAutoStart !== false,
              defaultSheetWidth:
                typeof parsed.defaultSheetWidth === 'number' && parsed.defaultSheetWidth > 0
                  ? parsed.defaultSheetWidth
                  : studioSettings.defaultSheetWidth ?? 36,
              defaultSheetHeight:
                typeof parsed.defaultSheetHeight === 'number' && parsed.defaultSheetHeight > 0
                  ? parsed.defaultSheetHeight
                  : studioSettings.defaultSheetHeight ?? 12,
              defaultSheetDpi:
                typeof parsed.defaultSheetDpi === 'number' && parsed.defaultSheetDpi >= 72
                  ? Math.round(parsed.defaultSheetDpi)
                  : studioSettings.defaultSheetDpi ?? 250,
              randomBg:
                typeof parsed.randomBg === 'boolean'
                  ? parsed.randomBg
                  : typeof disk.randomBg === 'boolean'
                  ? disk.randomBg
                  : studioSettings.randomBg !== false,
              voice:
                parsed.voice && typeof parsed.voice === 'object'
                  ? {
                      enablePhoneMic: parsed.voice.enablePhoneMic !== false,
                      enablePcMic: Boolean(parsed.voice.enablePcMic),
                      language:
                        parsed.voice.language === 'hi-IN' || parsed.voice.language === 'en-US'
                          ? parsed.voice.language
                          : 'en-IN',
                      commands:
                        Array.isArray(parsed.voice.commands) && parsed.voice.commands.length > 0
                          ? parsed.voice.commands
                          : DEFAULT_VOICE_SETTINGS.commands,
                    }
                  : studioSettings.voice || DEFAULT_VOICE_SETTINGS,
              controllerStudioLayout: normalizeControllerStudioLayout(
                parsed.controllerStudioLayout ?? studioSettings.controllerStudioLayout
              ),
              systemAutoAlbumCuratedLayouts:
                Array.isArray(parsed.systemAutoAlbumCuratedLayouts) &&
                parsed.systemAutoAlbumCuratedLayouts.length > 0
                  ? parsed.systemAutoAlbumCuratedLayouts.map((s: unknown) => String(s)).filter(Boolean)
                  : studioSettings.systemAutoAlbumCuratedLayouts || DEFAULT_SYSTEM_CURATED_LAYOUTS,
            };
            setStudioSettings(merged);
            syncControllerConfig(merged);
            document.documentElement.setAttribute('data-theme', merged.theme);
            applyThemeColors(resolveActiveThemeColors(merged));
            applyUiFontSize(merged.uiFontSize);
            try {
              localStorage.setItem('rapidalbum_studio_settings', JSON.stringify(merged));
              if (typeof merged.randomBg === 'boolean') {
                localStorage.setItem('rapidalbum_random_bg', merged.randomBg ? '1' : '0');
              }
            } catch {
              // ignore
            }
            loadAllDefaultsRef.current?.(merged.defaultPaths, false);
            return;
          }
        }

        // First launch after update: seed rapid_settings.json from localStorage backup
        const localRandomBg = (() => {
          try {
            const r = localStorage.getItem('rapidalbum_random_bg');
            return r === null ? true : r === '1';
          } catch {
            return true;
          }
        })();
        void window.rapidElectron?.saveAppSettings?.({
          studioSettings: studioSettings as unknown as Record<string, unknown>,
          randomBg: localRandomBg,
        });
        loadAllConfiguredDefaultPaths(studioSettings.defaultPaths, false);
      } catch {
        if (!cancelled) {
          loadAllConfiguredDefaultPaths(studioSettings.defaultPaths, false);
        }
      } finally {
        if (!cancelled) finished = true;
      }
    })();

    return () => {
      cancelled = true;
      if (!finished) autoLoadedDefaultsRef.current = false;
    };
  }, [loadAllConfiguredDefaultPaths, studioSettings]);

  // Open a specific Asset category folder (native Windows picker in Electron, modal fallback in web)
  const handleOpenAssetsFolder = useCallback(
    async (category: AssetCategory, persistToSettings = true) => {
      autoAlbumSaveBgRef.current = persistToSettings;
      try {
        const picked = await apiPickFolder(
          `Select ${category} Folder`,
          `assets-${category}`,
          studioSettings.defaultPaths[category] || undefined
        );
        if (picked.native) {
          if (picked.path) {
            await loadAssetsCategoryFromDir(category, picked.path, true, true);
            if (persistToSettings) {
              setStudioSettings((prev) => {
                const next: StudioSettings = {
                  ...prev,
                  defaultPaths: { ...prev.defaultPaths, [category]: picked.path! },
                };
                persistStudioSettings(next);
                return next;
              });
            }
          }
          return;
        }
      } catch {
        // Fallback to built-in folder browser modal
      }
      setFolderModal({
        open: true,
        mode: 'assets',
        title: `Select Local ${category} Folder`,
        assetCategory: category,
      });
    },
    [loadAssetsCategoryFromDir, studioSettings.defaultPaths]
  );

  // Add generated Auto Album sheets directly into workspace document tabs
  const handleGeneratedAutoSheets = useCallback(
    (generatedSheets: AlbumSheet[], usedIds: string[], savedDir?: string | null) => {
      if (generatedSheets.length === 0) return;
      const currentNonEmpty =
        docsRef.current.length === 1 && isUntouchedBlankSheet(docsRef.current[0])
          ? 0
          : docsRef.current.length;
      const allowed = Math.max(0, MAX_OPEN_DOCS - currentNonEmpty);
      const toOpen = allowed > 0 ? generatedSheets.slice(0, allowed) : generatedSheets.slice(0, 1);
      setDocs((prev) => {
        if (prev.length === 1 && isUntouchedBlankSheet(prev[0])) {
          return toOpen;
        }
        return [...prev, ...toOpen].slice(0, MAX_OPEN_DOCS);
      });
      setActiveDocId(toOpen[0].id);
      setHistoryPast([]);
      setHistoryFuture([]);
      historySnapshotRef.current = null;
      setSelectedLayerIds([]);
      setSelectedClipTarget('slot');
      setCropEditLayerId(null);
      setZoomMode('fit', toOpen[0].id);
      setShowHome(false);
      if (usedIds.length > 0) {
        setManualUsedIds((prev) => {
          const next = new Set(prev);
          usedIds.forEach((id) => next.add(id));
          return next;
        });
        setManualUnusedIds((prev) => {
          const next = new Set(prev);
          usedIds.forEach((id) => next.delete(id));
          return next;
        });
      }
      const savedSuffix = savedDir ? ` Saved PSDs + 250 DPI Jpgs to: ${savedDir}` : '';
      pushToast(
        `Generated ${generatedSheets.length} album sheet(s) from your plan!${savedSuffix}`,
        'success'
      );
    },
    [pushToast, setZoomMode]
  );

  // System Auto Album completion handler: updates used photos & notifies WITHOUT opening sheets in tabs
  const handleSystemAlbumCompleted = useCallback(
    (info: SystemAlbumCompletionInfo) => {
      if (info.usedIds.length > 0 || info.usedFilenames.length > 0) {
        const lowerNames = new Set(info.usedFilenames.map((n) => n.toLowerCase()));
        const byNameIds = photosRef.current
          .filter((p) => lowerNames.has(p.name.toLowerCase()))
          .map((p) => p.id);
        const allUsedIds = Array.from(new Set([...info.usedIds, ...byNameIds]));
        setManualUsedIds((prev) => {
          const next = new Set(prev);
          allUsedIds.forEach((id) => next.add(id));
          return next;
        });
        setManualUnusedIds((prev) => {
          const next = new Set(prev);
          allUsedIds.forEach((id) => next.delete(id));
          return next;
        });
      }
      if (!info.cancelled) {
        pushToast(
          `Album Completed (${info.sheetCount} sheets)${info.savedDir ? ` — ${info.savedDir}` : ''}`,
          'success'
        );
      } else {
        pushToast(`System Auto Album stopped after ${info.sheetCount} sheet(s).`, 'warning');
      }
    },
    [pushToast]
  );

  // Hydrate a lazy stub tab on-demand when selected (keeps RAM flat up to 100 tabs)
  const hydratingDocIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!activeDocId) return;
    const target = docsRef.current.find((d) => d.id === activeDocId);
    if (!target || !target.isLazyStub || !target.filePath) return;
    if (hydratingDocIdsRef.current.has(activeDocId)) return;
    hydratingDocIdsRef.current.add(activeDocId);
    setLazyLoadingDocId(activeDocId);
    // Evict decoded bitmaps from previously viewed tabs so memory stays flat
    clearImageDecodeCache();

    void (async () => {
      try {
        const filePath = target.filePath!;
        const readFn = window.rapidElectron?.readFile;
        if (!readFn) {
          setDocs((prev) =>
            prev.map((d) => (d.id === target.id ? { ...d, isLazyStub: false } : d))
          );
          return;
        }
        const res = await readFn(filePath);
        if (!res.ok || !res.data) {
          throw new Error(res.error || 'Could not read PSD file from disk');
        }
        const u8 =
          res.data instanceof Uint8Array
            ? res.data
            : new Uint8Array(res.data as ArrayBufferLike);
        const copyBuf = new ArrayBuffer(u8.byteLength);
        new Uint8Array(copyBuf).set(u8);
        const file = new File([copyBuf], `${target.title}.psd`, {
          type: 'application/octet-stream',
        });
        const tplMeta: PsdTemplateItem = {
          id: `lazy-${target.id}`,
          name: `${target.title}.psd`,
          portraitCount: 0,
          landscapeCount: 0,
          totalSlots: 0,
          width: target.spec.workWidth,
          height: target.spec.workHeight,
          slots: [],
          source: 'local',
          file,
        };
        const { layers: parsedLayers, guides: parsedGuides } = await loadPsdTemplateToLayers(
          tplMeta,
          target.spec.workWidth,
          target.spec.workHeight
        );
        setDocs((prev) =>
          prev.map((d) =>
            d.id === target.id
              ? {
                  ...d,
                  layers: parsedLayers,
                  guides: parsedGuides || [],
                  isLazyStub: false,
                  isDirty: false,
                }
              : d
          )
        );
      } catch (err) {
        pushToast(
          `Failed to load ${target.title}.psd: ${err instanceof Error ? err.message : String(err)}`,
          'error'
        );
        setDocs((prev) =>
          prev.map((d) => (d.id === target.id ? { ...d, isLazyStub: false } : d))
        );
      } finally {
        hydratingDocIdsRef.current.delete(target.id);
        setLazyLoadingDocId((cur) => (cur === target.id ? null : cur));
      }
    })();
  }, [activeDocId, pushToast]);

  // Open up to 100 generated PSDs smoothly as lightweight metadata stubs (hydrates active tab only)
  const handleOpenLazySheets = useCallback(
    (entries: LazySheetEntry[]) => {
      if (entries.length === 0) return;
      const now = Date.now();
      const stubs: AlbumSheet[] = entries.slice(0, MAX_OPEN_DOCS).map((entry, idx) => ({
        id: `lazy-rs-${now}-${idx}-${entry.fileBase}`,
        title: entry.fileBase,
        spec: entry.spec,
        layers: [],
        guides: [],
        filePath: entry.psdPath,
        savedAt: now,
        isDirty: false,
        isLazyStub: true,
      }));
      setDocs((prev) => {
        const nonEmpty = prev.filter((d) => !isUntouchedBlankSheet(d));
        const allowed = Math.max(0, MAX_OPEN_DOCS - nonEmpty.length);
        const toAdd = stubs.slice(0, allowed);
        if (toAdd.length === 0) return prev;
        return [...nonEmpty, ...toAdd].slice(0, MAX_OPEN_DOCS);
      });
      setActiveDocId(stubs[0].id);
      setShowHome(false);
      pushToast(
        `Opened ${stubs.length} Rapid Sheet tab(s) (lazy-loaded for zero lag)`,
        'success'
      );
    },
    [pushToast]
  );

  // Interactive [Manual Save] Mode: build & open 1 sheet at a time (RS_01, RS_02...) directly in Workspace
  const buildAndOpenNextManualSheet = useCallback(
    async (
      cfg: NonNullable<typeof manualAlbumSessionRef.current>,
      nextSheetNumber: number,
      queue: PhotoItem[],
      sessionState: ManualSheetSessionState,
      savedCount: number,
      usedFilenames: string[]
    ) => {
      if (queue.length === 0 || nextSheetNumber > cfg.totalSheetsTarget) {
        const pathMsg = cfg.outputDir || 'Rapid Work';
        setManualAlbumSession(null);
        pushToast(
          `Album Completed — Saved Path: ${pathMsg} — Records Of This Album is stored`,
          'success'
        );
        return;
      }

      const planned = planNextManualSystemSheet({
        remainingPhotosQueue: queue,
        sheetNumber: nextSheetNumber,
        totalSheetsTarget: cfg.totalSheetsTarget,
        loadedLayouts: cfg.loadedLayouts,
        backgroundAssets: cfg.backgroundAssets,
        editorialTheme: cfg.editorialTheme,
        curatedLayoutNames: cfg.curatedLayoutNames,
        sessionState,
      });

      if (!planned.plan) {
        const pathMsg = cfg.outputDir || 'Rapid Work';
        setManualAlbumSession(null);
        pushToast(
          `Album Completed — Saved Path: ${pathMsg} — Records Of This Album is stored`,
          'success'
        );
        return;
      }

      const fileBase = formatRapidSheetName(nextSheetNumber);
      const sep = cfg.outputDir.includes('\\') ? '\\' : '/';
      const psdPath = cfg.outputDir
        ? `${cfg.outputDir.replace(/[\\/]+$/, '')}${sep}${fileBase}.psd`
        : undefined;

      // Photoshop Mode: build RS_XX directly inside Adobe Photoshop 2025 via RapidAlbumsBridge.jsx
      if (photoshopModeRef.current) {
        try {
          const layoutLookup = new Map(cfg.loadedLayouts.map((l) => [l.id, l]));
          const halves = (
            [
              { side: 'left' as const, sidePlan: planned.plan.left },
              { side: 'right' as const, sidePlan: planned.plan.right },
            ]
          ).map(({ side, sidePlan }) => {
            const tpl =
              sidePlan.layout.kind === 'loaded' && sidePlan.layout.templateId
                ? layoutLookup.get(sidePlan.layout.templateId)
                : undefined;
            const layoutPath =
              tpl?.serverDir && tpl.name
                ? `${tpl.serverDir.replace(/[\\/]+$/, '')}${tpl.serverDir.includes('\\') ? '\\' : '/'}${tpl.name}`
                : '';
            const imagePaths = sidePlan.photos
              .filter((p): p is PhotoItem => Boolean(p && p.serverDir))
              .map(
                (p) =>
                  `${p.serverDir!.replace(/[\\/]+$/, '')}${p.serverDir!.includes('\\') ? '\\' : '/'}${p.name}`
              );
            return {
              side,
              layoutPath,
              builderCount:
                sidePlan.layout.kind === 'builder'
                  ? sidePlan.layout.builderCount || sidePlan.photos.length
                  : 0,
              imagePaths,
            };
          });
          const bgAsset = cfg.backgroundAssets.find((b) => b.id === planned.plan!.backgroundAssetId);
          const bgDir = (studioSettingsRef.current.defaultPaths?.backgrounds || '').replace(/[\\/]+$/, '');
          const bgPath =
            bgAsset?.isLocal && bgDir && bgAsset.name
              ? `${bgDir}${bgDir.includes('\\') ? '\\' : '/'}${bgAsset.name}`
              : '';
          const res = await window.rapidElectron?.runPhotoshopCommand?.({
            cmd: 'build_manual_sheet',
            title: fileBase,
            widthIn: cfg.spec.widthInches,
            heightIn: cfg.spec.heightInches,
            dpi: cfg.spec.dpi,
            halves,
            ...(bgPath ? { bgPath } : {}),
            ...(psdPath ? { savePath: psdPath } : {}),
          });
          if (!res?.ok) {
            pushToast(
              res?.error || `Photoshop failed to build ${fileBase}. Ensure Photoshop 2025 is running.`,
              'warning'
            );
          }
          setManualAlbumSession({
            ...cfg,
            activeDocId: `ps-manual-${fileBase}`,
            sheetNumber: nextSheetNumber,
            remainingPhotosQueue: planned.remainingPhotosQueue,
            initialSheetPhotos: planned.usedPhotos,
            sessionState: planned.nextSessionState,
            savedCount,
            usedFilenames,
            buildingNext: false,
          });
          void refreshRapidWorkPsds();
          pushToast(
            `Photoshop Manual Mode: Opened ${fileBase} / ${formatRapidSheetName(cfg.totalSheetsTarget)} (${planned.remainingPhotosQueue.length} photos remaining)`,
            'info'
          );
        } catch (err) {
          pushToast(
            `Failed to generate ${fileBase} in Photoshop: ${err instanceof Error ? err.message : String(err)}`,
            'error'
          );
          setManualAlbumSession((prev) => (prev ? { ...prev, buildingNext: false } : null));
        }
        return;
      }

      const cache = createAutoLayoutCache();
      try {
        const built = await materializeSheetFromPlan(
          planned.plan,
          cfg.spec,
          cfg.loadedLayouts,
          cfg.backgroundAssets,
          cfg.clipAsSmartObject,
          cache,
          { anchorY: SYSTEM_HEAD_SAFE_ANCHOR_Y, sizeHierarchy: false }
        );
        const fileBase = formatRapidSheetName(nextSheetNumber);
        const sep = cfg.outputDir.includes('\\') ? '\\' : '/';
        const psdPath = cfg.outputDir
          ? `${cfg.outputDir.replace(/[\\/]+$/, '')}${sep}${fileBase}.psd`
          : undefined;
        const newDocId = `manual-rs-${Date.now()}-${fileBase}`;
        const newDoc: AlbumSheet = {
          ...built,
          id: newDocId,
          title: fileBase,
          filePath: psdPath,
          isDirty: true,
          isLazyStub: false,
        };
        setDocs((prev) => {
          const nonEmpty = prev.filter((d) => !isUntouchedBlankSheet(d));
          return [...nonEmpty, newDoc].slice(-MAX_OPEN_DOCS);
        });
        setActiveDocId(newDocId);
        setSelectedLayerIds([]);
        setHistoryPast([]);
        setHistoryFuture([]);
        setManualAlbumSession({
          ...cfg,
          activeDocId: newDocId,
          sheetNumber: nextSheetNumber,
          remainingPhotosQueue: planned.remainingPhotosQueue,
          initialSheetPhotos: planned.usedPhotos,
          sessionState: planned.nextSessionState,
          savedCount,
          usedFilenames,
          buildingNext: false,
        });
        pushToast(
          `Manual Save Mode: Opened ${fileBase} / ${formatRapidSheetName(cfg.totalSheetsTarget)} (${planned.remainingPhotosQueue.length} photos remaining)`,
          'info'
        );
      } catch (err) {
        pushToast(
          `Failed to generate ${formatRapidSheetName(nextSheetNumber)}: ${err instanceof Error ? err.message : String(err)}`,
          'error'
        );
        setManualAlbumSession((prev) => (prev ? { ...prev, buildingNext: false } : null));
      } finally {
        clearAutoLayoutCache(cache);
      }
    },
    [pushToast]
  );

  const startManualAutoAlbumSession = useCallback(
    (cfg: ManualAlbumStartConfig) => {
      setShowHome(false);
      const initialSession: NonNullable<typeof manualAlbumSessionRef.current> = {
        activeDocId: '',
        sheetNumber: 1,
        totalSheetsTarget: cfg.totalSheetsTarget,
        remainingPhotosQueue: [...cfg.photos],
        initialSheetPhotos: [],
        photoFolderName: cfg.photoFolderName,
        photoFolderPath: cfg.photoFolderPath,
        outputDir: cfg.outputDir,
        jpgsDir: cfg.jpgsDir,
        spec: cfg.spec,
        editorialTheme: cfg.editorialTheme,
        backgroundAssets: cfg.backgroundAssets,
        loadedLayouts: cfg.loadedLayouts,
        curatedLayoutNames: cfg.curatedLayoutNames,
        clipAsSmartObject: cfg.clipAsSmartObject,
        savedCount: 0,
        usedFilenames: [],
        sessionState: {
          usedLayoutCounts: {},
          lastUsedLayoutSheet: {},
          usedBackgroundIds: [],
        },
        buildingNext: true,
      };
      setManualAlbumSession(initialSession);
      void buildAndOpenNextManualSheet(
        initialSession,
        1,
        initialSession.remainingPhotosQueue,
        initialSession.sessionState,
        0,
        []
      );
    },
    [buildAndOpenNextManualSheet]
  );

  advanceManualSessionRef.current = (closedDocId: string) => {
    const sess = manualAlbumSessionRef.current;
    if (!sess || sess.activeDocId !== closedDocId) return;
    if (sess.buildingNext) return;
    const nextNum = sess.sheetNumber + 1;
    if (nextNum > sess.totalSheetsTarget || sess.remainingPhotosQueue.length === 0) {
      const pathMsg = sess.outputDir || 'Rapid Work';
      setManualAlbumSession(null);
      pushToast(
        `Album Completed — Saved Path: ${pathMsg} — Records Of This Album is stored`,
        'success'
      );
      return;
    }
    setManualAlbumSession((prev) => (prev ? { ...prev, buildingNext: true } : null));
    void buildAndOpenNextManualSheet(
      sess,
      nextNum,
      sess.remainingPhotosQueue,
      sess.sessionState,
      sess.savedCount,
      sess.usedFilenames
    );
  };

  // Apply GPU hardware acceleration preference from Performance settings
  useEffect(() => {
    const enabled = studioSettings.performance?.useGpu !== false;
    document.documentElement.setAttribute('data-gpu-accel', enabled ? '1' : '0');
  }, [studioSettings.performance?.useGpu]);

  // Refresh list of .psd files inside <LoadedImagesFolder>\Rapid Work
  const refreshRapidWorkPsds = useCallback(async () => {
    const baseDir = serverPhotosDir || studioSettings.defaultPaths.defaultImages || '';
    if (!baseDir) {
      setRapidWorkPsds([]);
      return;
    }
    try {
      if (window.rapidElectron?.listRapidWorkPsds) {
        const res = await window.rapidElectron.listRapidWorkPsds(baseDir);
        if (res?.ok && Array.isArray(res.files)) {
          setRapidWorkPsds(res.files);
          return;
        }
      }
      const httpRes = await fetch(`/api/fs/rapid-work-psds?dir=${encodeURIComponent(baseDir)}`);
      if (httpRes.ok) {
        const data = await httpRes.json();
        if (data?.ok && Array.isArray(data.files)) {
          setRapidWorkPsds(data.files);
          return;
        }
      }
    } catch {
      // non-fatal
    }
  }, [serverPhotosDir, studioSettings.defaultPaths.defaultImages]);
  refreshRapidWorkPsdsRef.current = refreshRapidWorkPsds;

  useEffect(() => {
    void refreshRapidWorkPsds();
  }, [refreshRapidWorkPsds]);

  const handleOpenRapidWorkPsd = useCallback(
    (filePath: string, fileName: string) => {
      const fileBase = fileName.replace(/\.psd$/i, '') || fileName;
      const existing = docsRef.current.find(
        (d) =>
          (d.filePath && d.filePath.toLowerCase() === filePath.toLowerCase()) ||
          d.title.replace(/\.psd$/i, '').toLowerCase() === fileBase.toLowerCase()
      );
      if (existing) {
        setActiveDocId(existing.id);
        setShowHome(false);
        return;
      }
      handleOpenLazySheets([
        {
          fileBase,
          psdPath: filePath,
          spec: { ...sheet.spec },
        },
      ]);
    },
    [handleOpenLazySheets, sheet.spec]
  );

  // Clear cached decoded bitmaps for the active sheet and force an immediate clean re-render
  const handleRefreshCanvas = useCallback(() => {
    clearImageDecodeCache();
    setDocs((prev) =>
      prev.map((d) =>
        d.id === activeDocId
          ? { ...d, layers: d.layers.map((l) => ({ ...l })) }
          : d
      )
    );
    pushToast('Canvas refreshed.', 'info');
  }, [activeDocId, pushToast]);

  // Real-time fs.watch sync for <LoadedImagesFolder> & .rapid_thumbs self-healing
  useEffect(() => {
    if (!serverPhotosDir) return;
    return subscribeFolderWatch(serverPhotosDir, (evt) => {
      if (evt.type === 'folder_changed' || evt.type === 'cache_deleted') {
        void loadServerPhotosDir(serverPhotosDir, false);
        void refreshRapidWorkPsds();
      }
    });
  }, [serverPhotosDir, loadServerPhotosDir, refreshRapidWorkPsds]);

  // Resume a paused Manual Save session by re-scanning currently available images on disk
  const handleContinuePausedSession = useCallback(async () => {
    const paused = pausedManualSession;
    if (!paused) return;

    const folderDir = paused.photoFolderPath || serverPhotosDir;
    let availablePhotos = paused.remainingPhotosQueue;

    if (folderDir) {
      try {
        const scanned = await apiScanImages(folderDir);
        const rec = await readAlbumRecordForFolder(folderDir);
        const usedNames = new Set([
          ...paused.usedFilenames.map((n) => n.toLowerCase()),
          ...(rec.exists ? rec.usedFilenames.map((n) => n.toLowerCase()) : []),
        ]);
        // Also exclude any images user manually marked as used
        const manualUsedNames = new Set(
          photos
            .filter((p) => manualUsedIds.has(p.id))
            .map((p) => p.name.toLowerCase())
        );
        availablePhotos = scanned.photos.filter((p) => {
          const lower = p.name.toLowerCase();
          return !usedNames.has(lower) && !manualUsedNames.has(lower);
        });
        setPhotos(scanned.photos);
      } catch {
        // Fallback to filtering remainingPhotosQueue against currently known photos/used IDs
        const liveNames = new Set(photos.map((p) => p.name.toLowerCase()));
        availablePhotos = paused.remainingPhotosQueue.filter((p) => {
          const lower = p.name.toLowerCase();
          if (manualUsedIds.has(p.id)) return false;
          return liveNames.size === 0 || liveNames.has(lower);
        });
      }
    }

    if (availablePhotos.length === 0) {
      setPausedManualSession(null);
      pushToast('No unused images left in the loaded folder to continue the session.', 'info');
      return;
    }

    const nextSheetNum = Math.min(paused.totalSheetsTarget, paused.sheetNumber + 1);
    const totalTarget = Math.max(nextSheetNum, paused.totalSheetsTarget);
    const resumed: NonNullable<typeof manualAlbumSession> = {
      ...paused,
      activeDocId: '',
      sheetNumber: nextSheetNum,
      totalSheetsTarget: totalTarget,
      remainingPhotosQueue: availablePhotos,
      buildingNext: true,
    };
    setPausedManualSession(null);
    setShowHome(false);
    setManualAlbumSession(resumed);
    pushToast(
      `Continuing session from ${formatRapidSheetName(nextSheetNum)} with ${availablePhotos.length} available image(s).`,
      'info'
    );
    void buildAndOpenNextManualSheet(
      resumed,
      nextSheetNum,
      availablePhotos,
      resumed.sessionState,
      resumed.savedCount,
      resumed.usedFilenames
    );
  }, [
    pausedManualSession,
    serverPhotosDir,
    photos,
    manualUsedIds,
    buildAndOpenNextManualSheet,
    pushToast,
  ]);

  const handleUpdateSharedThumbUrl = useCallback((name: string, thumbUrl: string) => {
    setPhotos((prev) => {
      let changed = false;
      const next = prev.map((p) => {
        if (p.name === name && p.thumbnailSrc !== thumbUrl) {
          changed = true;
          return { ...p, thumbnailSrc: thumbUrl };
        }
        return p;
      });
      return changed ? next : prev;
    });
  }, []);

  const handleUpdateSystemAutoThumbUrl = useCallback((name: string, thumbUrl: string) => {
    setSystemAutoPhotos((prev) => {
      let changed = false;
      const next = prev.map((p) => {
        if (p.name === name && p.thumbnailSrc !== thumbUrl) {
          changed = true;
          return { ...p, thumbnailSrc: thumbUrl };
        }
        return p;
      });
      return changed ? next : prev;
    });
  }, []);

  // Open generated Passport Photo print sheet as an editable multi-layer document tab
  const handleOpenPassportSheetInStudio = useCallback(
    (passportSheet: AlbumSheet) => {
      setDocs((prev) => {
        if (prev.length === 1 && isUntouchedBlankSheet(prev[0])) {
          return [passportSheet];
        }
        return [...prev, passportSheet].slice(0, MAX_OPEN_DOCS);
      });
      setActiveDocId(passportSheet.id);
      setHistoryPast([]);
      setHistoryFuture([]);
      historySnapshotRef.current = null;
      setSelectedLayerIds([]);
      setSelectedClipTarget('slot');
      setCropEditLayerId(null);
      setZoomMode('fit', passportSheet.id);
      setShowHome(false);
      pushToast(`Opened passport print sheet "${passportSheet.title}" in workspace.`, 'success');
    },
    [pushToast, setZoomMode]
  );

  // Batch Clip (like Rapid Album.jsx): pair N selected layers with N selected photos in order
  const handleBatchClipSelectedPhotos = useCallback(
    (photoIds: string[], overrideTargetIds?: string[]) => {
      const uniqueIds = Array.from(new Set(photoIds));
      if (uniqueIds.length === 0) return;

      const targetIds = overrideTargetIds && overrideTargetIds.length > 0 ? overrideTargetIds : selectedLayerIds;

      // Single photo with no layer selected falls back cleanly to standard double-click clip
      if (uniqueIds.length === 1 && targetIds.length === 0) {
        handleDoubleClickPhoto(uniqueIds[0]);
        return;
      }

      if (targetIds.length === 0) {
        pushToast('Select target layer(s) in the Layers panel first.', 'warning');
        return;
      }

      const targetLayers = sheet.layers.filter(
        (l) => targetIds.includes(l.id) && l.type !== 'background'
      );

      if (targetLayers.length !== uniqueIds.length) {
        pushToast('Select equal number of layers and images to clip', 'warning');
        return;
      }

      const chosenPhotos = uniqueIds
        .map((id) => photosById.get(id))
        .filter((p): p is PhotoItem => Boolean(p));

      if (chosenPhotos.length !== targetLayers.length) {
        pushToast('Some selected images are no longer available.', 'warning');
        return;
      }

      // Preserve user layer selection order when matching 1st->1st, 2nd->2nd, ...
      const orderedTargets = targetIds
        .map((id) => targetLayers.find((l) => l.id === id))
        .filter((l): l is AlbumLayer => Boolean(l));

      mutateSheet((prev) => {
        const nextLayers = [...prev.layers];
        const createdIds: string[] = [];

        for (let i = 0; i < orderedTargets.length; i++) {
          const targetMeta = orderedTargets[i];
          const photo = chosenPhotos[i];
          const tIdx = nextLayers.findIndex((l) => l.id === targetMeta.id);
          if (tIdx === -1) continue;
          const base = nextLayers[tIdx];

          // Compute Aspect-Fill / Cover rect centered inside target layer bounds
          const pw = Math.max(1, photo.width || 1200);
          const ph = Math.max(1, photo.height || 800);
          const tw = Math.max(1, base.width);
          const th = Math.max(1, base.height);
          const coverScale = Math.max(tw / pw, th / ph);
          const fitW = Math.round(pw * coverScale);
          const fitH = Math.round(ph * coverScale);
          const fitX = Math.round(base.x + (tw - fitW) / 2);
          const fitY = Math.round(base.y + (th - fitH) / 2);

          const clipLayer: AlbumLayer = {
            id: `img-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
            name: photo.name,
            type: 'image',
            x: fitX,
            y: fitY,
            width: fitW,
            height: fitH,
            ...DEFAULT_LAYER_STYLE,
            rotation: base.rotation || 0,
            isClippingMask: true,
            imageSrc: photo.src,
            sourcePhotoId: photo.id,
            naturalWidth: pw,
            naturalHeight: ph,
            isSmartObject: clipAsSmartObject,
            imageCrop: { scale: 1, panX: 0, panY: 0, fitMode: 'cover' },
            ...(base.psdGroupPath ? { psdGroupPath: [...base.psdGroupPath] } : {}),
          };

          // Place immediately above target layer (non-destructive, unlinked!)
          nextLayers.splice(tIdx + 1, 0, clipLayer);
          createdIds.push(clipLayer.id);
        }

        if (createdIds.length > 0) {
          setSelectedLayerIds(createdIds);
          setSelectedClipTarget('slot');
        }
        return { ...prev, layers: nextLayers };
      }, true);

      // Auto-mark all clipped images as USED
      setManualUsedIds((prev) => {
        const next = new Set(prev);
        chosenPhotos.forEach((p) => next.add(p.id));
        return next;
      });
      setManualUnusedIds((prev) => {
        const next = new Set(prev);
        chosenPhotos.forEach((p) => next.delete(p.id));
        return next;
      });
      pushToast(`Clipped ${chosenPhotos.length} image(s) into selected layer(s).`, 'success');
    },
    [
      clipAsSmartObject,
      handleDoubleClickPhoto,
      mutateSheet,
      photosById,
      pushToast,
      selectedLayerIds,
      sheet.layers,
    ]
  );

  const handleOpenPhotosFolder = useCallback(async () => {
    try {
      const picked = await apiPickFolder('Select Wedding Photos Folder');
      if (picked.native) {
        if (picked.path) await loadServerPhotosDir(picked.path, true);
        return;
      }
    } catch {
      // Fallback to built-in folder modal
    }
    setFolderModal({ open: true, mode: 'photos', title: 'Select Photos Folder' });
  }, [loadServerPhotosDir]);

  const handleClearPhotosFolder = useCallback(() => {
    setPhotos([]);
    setPhotoFolderName(null);
    setServerPhotosDir(null);
    setPhotoDirHandle(null);
    setSelectedPhotoIds(new Set());
    setManualUsedIds(new Set());
    setManualUnusedIds(new Set());
    pushToast('Cleared loaded images folder.', 'info');
  }, [pushToast]);

  const loadSystemAutoPhotosDir = useCallback(
    async (dirPath: string) => {
      try {
        const res = await apiScanImages(dirPath);
        setSystemAutoFolderPath(res.dir);
        setSystemAutoFolderName(res.name);
        setSystemAutoPhotos(res.photos);
        pushToast(`System Auto Album loaded ${res.photos.length} photos from "${res.name}"`, 'success');
        if (res.dir && res.photos.length > 0) {
          void syncSharedThumbsForFolder(res.dir, res.photos, (name, thumbUrl) => {
            setSystemAutoPhotos((prev) => {
              let changed = false;
              const next = prev.map((p) => {
                if (p.name === name && p.thumbnailSrc !== thumbUrl) {
                  changed = true;
                  return { ...p, thumbnailSrc: thumbUrl };
                }
                return p;
              });
              return changed ? next : prev;
            });
          });
        }
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Could not open System Auto Album photos folder', 'error');
      }
    },
    [pushToast]
  );

  const handleOpenSystemAutoPhotosFolder = useCallback(async () => {
    try {
      const picked = await apiPickFolder('Select Photos Folder for System Auto Album');
      if (picked.native) {
        if (picked.path) await loadSystemAutoPhotosDir(picked.path);
        return;
      }
    } catch {
      // Fallback to built-in folder modal
    }
    setFolderModal({
      open: true,
      mode: 'system_photos',
      title: 'Select Photos Folder (System Auto Album)',
    });
  }, [loadSystemAutoPhotosDir]);

  const handleMoveSystemAutoPlacedPhotosToUsed = useCallback(
    async (photoIds: string[]) => {
      if (photoIds.length === 0) return;
      const idSet = new Set(photoIds);
      const targets = systemAutoPhotos.filter((p) => idSet.has(p.id));
      if (targets.length === 0) return;
      setIsMoving(true);
      try {
        if (systemAutoFolderPath) {
          const res = await apiMoveFiles(
            systemAutoFolderPath,
            'used',
            targets.map((p) => p.name)
          );
          const movedNames = new Set(res.moved);
          setSystemAutoPhotos((prev) => prev.filter((p) => !movedNames.has(p.name)));
          pushToast(`Moved ${res.moved.length} placed photos to "used/" folder.`, 'success');
        } else {
          setSystemAutoPhotos((prev) => prev.filter((p) => !idSet.has(p.id)));
          pushToast(`Removed ${targets.length} placed photos from System Auto Album list.`, 'success');
        }
      } catch {
        pushToast('Could not move placed photos to "used/" folder.', 'error');
      } finally {
        setIsMoving(false);
      }
    },
    [pushToast, systemAutoFolderPath, systemAutoPhotos]
  );

  const handleOpenPsdFolder = useCallback(async () => {
    try {
      const picked = await apiPickFolder('Select PSD Templates Folder');
      if (picked.native) {
        if (picked.path) await loadServerPsdsDir(picked.path);
        return;
      }
    } catch {
      // Fallback to built-in folder modal
    }
    setFolderModal({ open: true, mode: 'psds', title: 'Select PSD Templates Folder' });
  }, [loadServerPsdsDir]);

  const handleOpenLayoutsFolder = useCallback(async () => {
    try {
      const picked = await apiPickFolder('Select Layouts Folder (.PSD)');
      if (picked.native) {
        if (picked.path) await loadServerLayoutsDir(picked.path);
        return;
      }
    } catch {
      // Fallback to built-in folder modal
    }
    setFolderModal({ open: true, mode: 'layouts', title: 'Select Layouts Folder (.PSD)' });
  }, [loadServerLayoutsDir]);

  // Lightweight 4-second real-time folder polling (preserves cached thumbnails, zero lag!)
  useEffect(() => {
    if (!serverPhotosDir) return;
    let inFlight = false;
    const id = setInterval(async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        await loadServerPhotosDir(serverPhotosDir, false);
      } finally {
        inFlight = false;
      }
    }, 4000);
    return () => clearInterval(id);
  }, [serverPhotosDir, loadServerPhotosDir]);

  useEffect(() => {
    if (!photoDirHandle) return;
    const id = setInterval(async () => {
      const existingMap = new Map<string, PhotoItem>();
      for (const p of photosRef.current) {
        existingMap.set(`${p.name}::${p.size}::${p.lastModified}`, p);
      }
      const { photos: scanned, addedCount, removedCount } = await readPhotosFromDirectory(
        photoDirHandle,
        existingMap
      );
      if (addedCount > 0 || removedCount > 0) setPhotos(scanned);
    }, 2000);
    return () => clearInterval(id);
  }, [photoDirHandle]);

  const handleFallbackUploadPhotos = useCallback(
    async (files: FileList) => {
      const loaded = await readPhotosFromFileList(files);
      if (loaded.length === 0) return;
      setPhotos((prev) => [...prev, ...loaded]);
      pushToast(`Added ${loaded.length} images (fast thumbnails generating).`, 'success');
    },
    [pushToast]
  );

  const handleMoveUsedToFolder = useCallback(async () => {
    const used = photos.filter((p) => usedPhotoIds.has(p.id));
    if (used.length === 0) return;
    setIsMoving(true);
    try {
      if (serverPhotosDir) {
        const res = await apiMoveFiles(
          serverPhotosDir,
          'used',
          used.map((p) => p.name)
        );
        const movedNames = new Set(res.moved);
        setPhotos((prev) => prev.filter((p) => !movedNames.has(p.name)));
        pushToast(`Moved ${res.moved.length} photos to "used/" folder.`, 'success');
      } else if (photoDirHandle) {
        const res = await moveFilesToSubfolder(photoDirHandle, 'used', used);
        const movedIds = new Set(res.movedIds);
        setPhotos((prev) => prev.filter((p) => !movedIds.has(p.id)));
        pushToast(`Moved ${res.movedIds.length} photos to "used/" folder.`, 'success');
      } else {
        const usedSet = new Set(used.map((p) => p.id));
        setPhotos((prev) => prev.filter((p) => !usedSet.has(p.id)));
        pushToast(`Removed ${used.length} used photos from active strip.`, 'success');
      }
    } finally {
      setIsMoving(false);
    }
  }, [photoDirHandle, photos, pushToast, serverPhotosDir, usedPhotoIds]);

  const handleMovePlacedPhotosToUsed = useCallback(
    async (photoIds: string[]) => {
      if (photoIds.length === 0) return;
      const idSet = new Set(photoIds);
      const targets = photos.filter((p) => idSet.has(p.id));
      if (targets.length === 0) return;
      setIsMoving(true);
      try {
        if (serverPhotosDir) {
          const res = await apiMoveFiles(
            serverPhotosDir,
            'used',
            targets.map((p) => p.name)
          );
          const movedNames = new Set(res.moved);
          setPhotos((prev) => prev.filter((p) => !movedNames.has(p.name)));
          pushToast(`Moved ${res.moved.length} placed photos to "used/" folder.`, 'success');
        } else if (photoDirHandle) {
          const res = await moveFilesToSubfolder(photoDirHandle, 'used', targets);
          const movedIds = new Set(res.movedIds);
          setPhotos((prev) => prev.filter((p) => !movedIds.has(p.id)));
          pushToast(`Moved ${res.movedIds.length} placed photos to "used/" folder.`, 'success');
        } else {
          setPhotos((prev) => prev.filter((p) => !idSet.has(p.id)));
          pushToast(`Removed ${targets.length} placed photos from active strip.`, 'success');
        }
      } catch {
        pushToast('Could not move placed photos to "used/" folder.', 'error');
      } finally {
        setIsMoving(false);
      }
    },
    [photoDirHandle, photos, pushToast, serverPhotosDir]
  );

  const handleMoveSelectedToNotUsed = useCallback(async () => {
    const chosen = photos.filter((p) => selectedPhotoIds.has(p.id));
    if (chosen.length === 0) return;
    setIsMoving(true);
    try {
      if (serverPhotosDir) {
        const res = await apiMoveFiles(
          serverPhotosDir,
          'not used',
          chosen.map((p) => p.name)
        );
        const movedNames = new Set(res.moved);
        setPhotos((prev) => prev.filter((p) => !movedNames.has(p.name)));
        setSelectedPhotoIds(new Set());
        pushToast(`Moved ${res.moved.length} photos to "not used/" folder.`, 'success');
      } else if (photoDirHandle) {
        const res = await moveFilesToSubfolder(photoDirHandle, 'not used', chosen);
        const movedIds = new Set(res.movedIds);
        setPhotos((prev) => prev.filter((p) => !movedIds.has(p.id)));
        setSelectedPhotoIds(new Set());
        pushToast(`Moved ${res.movedIds.length} photos to "not used/" folder.`, 'success');
      } else {
        const chosenSet = new Set(chosen.map((p) => p.id));
        setPhotos((prev) => prev.filter((p) => !chosenSet.has(p.id)));
        setSelectedPhotoIds(new Set());
        pushToast(`Moved ${chosen.length} selected photos out of queue.`, 'success');
      }
    } finally {
      setIsMoving(false);
    }
  }, [photoDirHandle, photos, pushToast, selectedPhotoIds, serverPhotosDir]);

  const handleSelectPhoto = useCallback(
    (id: string, mode: 'single' | 'toggle' | 'range') => {
      setSelectedPhotoIds((prev) => {
        const next = new Set(prev);
        if (mode === 'single') {
          next.clear();
          next.add(id);
        } else if (mode === 'toggle') {
          if (next.has(id)) next.delete(id);
          else next.add(id);
        } else if (mode === 'range' && lastClickedPhotoIdRef.current) {
          const idxA = photos.findIndex((p) => p.id === lastClickedPhotoIdRef.current);
          const idxB = photos.findIndex((p) => p.id === id);
          if (idxA !== -1 && idxB !== -1) {
            const [s, e] = idxA < idxB ? [idxA, idxB] : [idxB, idxA];
            for (let i = s; i <= e; i++) next.add(photos[i].id);
          }
        }
        lastClickedPhotoIdRef.current = id;
        return next;
      });
    },
    [photos]
  );

  const handleShuffleRefit = useCallback(() => {
    const selected = Array.from(selectedPhotoIds)
      .map((id) => photosById.get(id))
      .filter(Boolean) as PhotoItem[];
    const pool = selected.length > 0 ? selected : photos;
    if (pool.length === 0) {
      pushToast('Load photos first to shuffle and re-fit.', 'warning');
      return;
    }
    mutateSheet((prev) => {
      const { updatedLayers } = assignPhotosToLayers(prev.layers, pool, true, clipAsSmartObject);
      return { ...prev, layers: updatedLayers };
    }, true);
    pushToast('Shuffled photos across placeholders.', 'success');
  }, [clipAsSmartObject, mutateSheet, photos, photosById, pushToast, selectedPhotoIds]);

  const handleChangeSpec = useCallback(
    (nextSpec: SheetSpec) => {
      mutateSheet((prev) => {
        const sx = nextSpec.workWidth / prev.spec.workWidth;
        const sy = nextSpec.workHeight / prev.spec.workHeight;
        return {
          ...prev,
          spec: nextSpec,
          guides: prev.guides.map((g) => ({
            ...g,
            position: Math.round(g.orientation === 'v' ? g.position * sx : g.position * sy),
          })),
          layers: prev.layers.map((l) =>
            l.type === 'background'
              ? { ...l, width: nextSpec.workWidth, height: nextSpec.workHeight }
              : {
                  ...l,
                  x: Math.round(l.x * sx),
                  y: Math.round(l.y * sy),
                  width: Math.round(l.width * sx),
                  height: Math.round(l.height * sy),
                }
          ),
        };
      }, true);
      pushToast(
        `Sheet updated to ${nextSpec.widthInches}×${nextSpec.heightInches} in @ ${nextSpec.dpi} DPI`,
        'success'
      );
    },
    [mutateSheet, pushToast]
  );

  const startSaveProgress = useCallback((label: string, percent = 20) => {
    if (saveProgressTimerRef.current) {
      window.clearTimeout(saveProgressTimerRef.current);
      saveProgressTimerRef.current = null;
    }
    setSaveProgress({ label, percent, done: false });
  }, []);

  const finishSaveProgress = useCallback((label: string) => {
    if (saveProgressTimerRef.current) {
      window.clearTimeout(saveProgressTimerRef.current);
    }
    setSaveProgress({ label, percent: 100, done: true });
    saveProgressTimerRef.current = window.setTimeout(() => {
      setSaveProgress(null);
      saveProgressTimerRef.current = null;
    }, 2500);
  }, []);

  const clearSaveProgress = useCallback(() => {
    if (saveProgressTimerRef.current) {
      window.clearTimeout(saveProgressTimerRef.current);
      saveProgressTimerRef.current = null;
    }
    setSaveProgress(null);
  }, []);

  // Copy 120-DPI flattened preview of active sheet directly to system clipboard (WhatsApp / browser Ctrl+V)
  const handleSharePreview = useCallback(async () => {
    const activeDoc = docsRef.current.find((d) => d.id === activeDocIdRef.current);
    if (!activeDoc || isSharingPreview) return;
    setIsSharingPreview(true);
    try {
      const targetMaxDim = Math.max(
        1200,
        Math.round(Math.max(activeDoc.spec.widthInches, activeDoc.spec.heightInches) * 120)
      );
      let pngDataUrl: string | null = null;
      let pngBlob: Blob | null = null;

      try {
        const jpgBytes = await buildSheetJpgBytes(activeDoc, 120, 0.9);
        const blob = new Blob([new Uint8Array(jpgBytes)], { type: 'image/jpeg' });
        const url = URL.createObjectURL(blob);
        try {
          const img = new Image();
          await new Promise<void>((resolve, reject) => {
            img.onload = () => resolve();
            img.onerror = () => reject(new Error('Could not prepare share preview'));
            img.src = url;
          });
          const c = document.createElement('canvas');
          c.width = Math.max(1, img.naturalWidth);
          c.height = Math.max(1, img.naturalHeight);
          const ctx = c.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, c.width, c.height);
            ctx.drawImage(img, 0, 0);
            pngDataUrl = c.toDataURL('image/png');
            pngBlob = await new Promise<Blob | null>((resolve) =>
              c.toBlob((b) => resolve(b), 'image/png')
            );
            c.width = 0;
            c.height = 0;
          }
        } finally {
          URL.revokeObjectURL(url);
        }
      } catch {
        pngDataUrl = await renderSheetToDataUrl(activeDoc, Math.min(2400, targetMaxDim));
      }

      if (pngDataUrl && window.rapidElectron?.copyImageToClipboard) {
        const res = await window.rapidElectron.copyImageToClipboard(pngDataUrl);
        if (!res.ok) throw new Error(res.error || 'Clipboard write failed');
      } else if (pngBlob && typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
      } else if (pngDataUrl && typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        const fetched = await fetch(pngDataUrl);
        const b = await fetched.blob();
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': b })]);
      } else {
        throw new Error('Clipboard image copy is not supported in this browser context.');
      }

      setJustCopiedShare(true);
      if (shareCopiedTimerRef.current !== null) {
        window.clearTimeout(shareCopiedTimerRef.current);
      }
      shareCopiedTimerRef.current = window.setTimeout(() => {
        shareCopiedTimerRef.current = null;
        setJustCopiedShare(false);
      }, 2200);
      pushToast('Sheet copied to clipboard (120 DPI) — press Ctrl+V in WhatsApp to share!', 'success');
    } catch (err) {
      pushToast(
        `Share failed: ${err instanceof Error ? err.message : String(err)}`,
        'error'
      );
    } finally {
      setIsSharingPreview(false);
    }
  }, [isSharingPreview, pushToast]);

  const handleExportPsd = useCallback(() => {
    setExportModalOpen(true);
  }, []);

  const handleConfirmExportPsd = useCallback(
    async (dir: string, cleanBase: string) => {
      const trimmedDir = dir.trim();
      const safeBase = cleanBase.replace(/(\.psd)+$/i, '').trim() || 'spread';
      if (trimmedDir) {
        setExportDir(trimmedDir);
        try {
          localStorage.setItem('rapidalbum_export_dir', trimmedDir);
        } catch {
          // ignore
        }
      }

      setIsExporting('psd');
      startSaveProgress(`Saving ${safeBase}.psd...`, 20);
      try {
        const buffer = await buildSheetPsdBuffer(sheet);
        setSaveProgress({ label: `Saving ${safeBase}.psd...`, percent: 75, done: false });
        if (trimmedDir) {
          const resp = await fetch('/api/fs/save-psd', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/octet-stream',
              'x-export-dir': trimmedDir,
              'x-export-name': safeBase,
            },
            body: buffer,
          });
          const data = await resp.json().catch(() => ({}));
          if (!resp.ok) {
            throw new Error(data.error || 'Could not save PSD to folder');
          }
          const finalName = data.filename || `${safeBase}.psd`;
          const finalTitle = finalName.replace(/\.psd$/i, '') || safeBase;
          const savedPath = data.filePath || `${trimmedDir}\\${finalName}`;
          setDocs((prev) =>
            prev.map((d) =>
              d.id === sheet.id
                ? { ...d, title: finalTitle, filePath: savedPath, savedAt: Date.now(), isDirty: false }
                : d
            )
          );
          void appendWorkRecord({
            sheet,
            loadedFolderName: photoFolderName,
            action: 'export-psd',
            savedSheetName: finalName,
            filePath: savedPath,
          });
          setExportModalOpen(false);
          finishSaveProgress(`Saved: ${finalName}`);
          pushToast(`Saved "${finalName}" to ${trimmedDir}`, 'success');
        } else {
          const blob = new Blob([buffer], { type: 'application/octet-stream' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `${safeBase}.psd`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 4000);
          setDocs((prev) =>
            prev.map((d) =>
              d.id === sheet.id ? { ...d, savedAt: Date.now(), isDirty: false } : d
            )
          );
          void appendWorkRecord({
            sheet,
            loadedFolderName: photoFolderName,
            action: 'export-psd',
            savedSheetName: `${safeBase}.psd`,
          });
          setExportModalOpen(false);
          finishSaveProgress(`Saved: ${safeBase}.psd`);
          pushToast(`Downloaded "${safeBase}.psd"`, 'success');
        }
      } catch (err) {
        clearSaveProgress();
        pushToast(
          `PSD export failed: ${err instanceof Error ? err.message : String(err)}`,
          'error'
        );
      } finally {
        setIsExporting(null);
      }
    },
    [clearSaveProgress, finishSaveProgress, photoFolderName, pushToast, sheet, startSaveProgress]
  );

  // Real Photoshop Ctrl+S (silent overwrite when filePath exists) & Ctrl+Shift+S (Save As dialog)
  const handleSaveActivePsd = useCallback(
    async (saveAs: boolean, targetDocId?: string): Promise<boolean> => {
      const lookupId = targetDocId || activeDocIdRef.current;
      const activeDoc = docsRef.current.find((d) => d.id === lookupId);
      if (!activeDoc) return false;
      const safeBase = activeDoc.title.replace(/(\.psd)+$/i, '').trim() || 'spread';

      setIsExporting('psd');
      try {
        const mSess = manualAlbumSessionRef.current;
        const isManualSheet = Boolean(mSess && !saveAs && activeDoc.id === mSess.activeDocId);
        let targetPath = !saveAs ? activeDoc.filePath : undefined;

        if (isManualSheet && mSess?.outputDir) {
          const sep = mSess.outputDir.includes('\\') ? '\\' : '/';
          targetPath = `${mSess.outputDir.replace(/[\\/]+$/, '')}${sep}${formatRapidSheetName(mSess.sheetNumber)}.psd`;
        } else if (!targetPath && window.rapidElectron?.saveFileDialog) {
          const lastDir = activeDoc.filePath
            ? activeDoc.filePath.replace(/[\\/][^\\/]+$/, '')
            : exportDir || undefined;
          const picked = await apiSavePsdDialog(safeBase, lastDir);
          if (!picked.path) {
            return false;
          }
          targetPath = picked.path;
        }

        const displayName = targetPath
          ? targetPath.split(/[\\/]/).pop() || `${safeBase}.psd`
          : `${safeBase}.psd`;
        startSaveProgress(`Saving ${displayName}...`, 22);
        const buffer = await buildSheetPsdBuffer(activeDoc);
        setSaveProgress({ label: `Saving ${displayName}...`, percent: 78, done: false });

        // Manual Save Mode: write full-detail JPG alongside PSD & return removed photos to queue head
        const finalizeManualSheetSave = async (savedPsdPath?: string) => {
          if (!isManualSheet || !mSess) return;
          const fileBase = formatRapidSheetName(mSess.sheetNumber);
          if (mSess.jpgsDir && window.rapidElectron?.saveBinary) {
            try {
              const sep = mSess.jpgsDir.includes('\\') ? '\\' : '/';
              const jpgPath = `${mSess.jpgsDir.replace(/[\\/]+$/, '')}${sep}${fileBase}.jpg`;
              const jpgBytes = await buildSheetJpgBytes(activeDoc, activeDoc.spec.dpi, 0.94);
              await window.rapidElectron.saveBinary(jpgPath, jpgBytes);
            } catch (jpgErr) {
              console.warn('[ManualSave] JPG write warning:', jpgErr);
            }
          }
          const placedIds = new Set(extractPlacedPhotoIdsFromSheet(activeDoc));
          const removedPhotos = mSess.initialSheetPhotos.filter((ph) => !placedIds.has(ph.id));
          const keptPhotos = mSess.initialSheetPhotos.filter((ph) => placedIds.has(ph.id));
          const nextQueue = [
            ...removedPhotos,
            ...mSess.remainingPhotosQueue.filter((q) => !placedIds.has(q.id)),
          ];
          const nextUsedNames = Array.from(
            new Set([...mSess.usedFilenames, ...keptPhotos.map((p) => p.name).filter(Boolean)])
          );
          if (placedIds.size > 0) {
            setManualUsedIds((prev) => {
              const next = new Set(prev);
              placedIds.forEach((id) => next.add(id));
              return next;
            });
          }
          if (removedPhotos.length > 0) {
            setManualUnusedIds((prev) => {
              const next = new Set(prev);
              removedPhotos.forEach((p) => next.add(p.id));
              return next;
            });
          }
          setManualAlbumSession((prev) =>
            prev && prev.activeDocId === mSess.activeDocId
              ? {
                  ...prev,
                  remainingPhotosQueue: nextQueue,
                  savedCount: prev.savedCount + 1,
                  usedFilenames: nextUsedNames,
                }
              : prev
          );
          if (mSess.photoFolderPath) {
            try {
              await fetch('/api/fs/album-record', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  dir: mSess.photoFolderPath,
                  outputDir: mSess.outputDir || undefined,
                  record: {
                    version: 1,
                    mode: 'manual-save',
                    updatedAt: new Date().toISOString(),
                    photoFolderName: mSess.photoFolderName || '',
                    photoFolderPath: mSess.photoFolderPath,
                    outputDir: mSess.outputDir || '',
                    sheetCount: mSess.savedCount + 1,
                    usedFilenames: nextUsedNames,
                    lastSavedSheet: savedPsdPath || fileBase,
                  },
                }),
              });
            } catch {
              // non-fatal
            }
          }
          if (removedPhotos.length > 0) {
            pushToast(
              `Saved ${fileBase} (PSD + JPG) — ${removedPhotos.length} removed photo(s) queued for next sheet`,
              'success'
            );
          }
        };

        if (targetPath && window.rapidElectron?.writeFile) {
          const res = await apiWritePsdFile(targetPath, buffer);
          if (!res.ok) {
            throw new Error(res.error || 'Could not write PSD file to disk');
          }
          const finalPath = res.filePath || targetPath;
          const finalName = finalPath.split(/[\\/]/).pop() || `${safeBase}.psd`;
          const finalTitle = finalName.replace(/\.psd$/i, '') || safeBase;
          setDocs((prev) =>
            prev.map((d) =>
              d.id === activeDoc.id
                ? {
                    ...d,
                    title: finalTitle,
                    filePath: finalPath,
                    savedAt: Date.now(),
                    isDirty: false,
                  }
                : d
            )
          );
          void appendWorkRecord({
            sheet: activeDoc,
            loadedFolderName: isManualSheet ? mSess?.photoFolderName || photoFolderName : photoFolderName,
            action: saveAs ? 'save-as' : 'save',
            savedSheetName: finalName,
            filePath: finalPath,
          });
          await finalizeManualSheetSave(finalPath);
          finishSaveProgress(`Saved: ${finalName}`);
          if (!isManualSheet) pushToast(`Saved "${finalName}"`, 'success');
          return true;
        } else {
          // Web preview fallback: download PSD directly & clear unsaved *
          const blob = new Blob([buffer], { type: 'application/octet-stream' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `${safeBase}.psd`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 4000);
          setDocs((prev) =>
            prev.map((d) =>
              d.id === activeDoc.id ? { ...d, savedAt: Date.now(), isDirty: false } : d
            )
          );
          void appendWorkRecord({
            sheet: activeDoc,
            loadedFolderName: isManualSheet ? mSess?.photoFolderName || photoFolderName : photoFolderName,
            action: saveAs ? 'save-as' : 'save',
            savedSheetName: `${safeBase}.psd`,
          });
          await finalizeManualSheetSave(`${safeBase}.psd`);
          finishSaveProgress(`Saved: ${safeBase}.psd`);
          if (!isManualSheet) pushToast(`Saved "${safeBase}.psd"`, 'success');
          return true;
        }
      } catch (err) {
        clearSaveProgress();
        pushToast(
          `Save failed: ${err instanceof Error ? err.message : String(err)}`,
          'error'
        );
        return false;
      } finally {
        setIsExporting(null);
      }
    },
    [clearSaveProgress, exportDir, finishSaveProgress, photoFolderName, pushToast, startSaveProgress]
  );

  const handleExportJpg = useCallback(async () => {
    const jpgName = `${sheet.title.replace(/\.psd$/i, '')}.jpg`;
    setIsExporting('jpg');
    startSaveProgress(`Saving ${jpgName}...`, 25);
    try {
      await exportSheetToJpg(sheet);
      void appendWorkRecord({
        sheet,
        loadedFolderName: photoFolderName,
        action: 'export-jpg',
        savedSheetName: jpgName,
      });
      finishSaveProgress(`Saved: ${jpgName}`);
      pushToast(
        `Exported ${sheet.spec.widthInches}×${sheet.spec.heightInches} in @ ${sheet.spec.dpi} DPI .JPG`,
        'success'
      );
    } catch (err) {
      clearSaveProgress();
      pushToast(
        `JPG export failed: ${err instanceof Error ? err.message : String(err)}`,
        'error'
      );
    } finally {
      setIsExporting(null);
    }
  }, [clearSaveProgress, finishSaveProgress, photoFolderName, pushToast, sheet, startSaveProgress]);

  // ALL Photoshop Keyboard Shortcuts!
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showSplashRef.current || showHomeRef.current) return;

      const key = e.key.toLowerCase();

      // Photoshop Mode: keep native editing shortcuts routed to Photoshop 2025;
      // Ctrl+N captures mouse events and opens RapidAlbum's own New Sheet modal pre-filled with RS_XX!
      if (photoshopModeRef.current) {
        if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && key === 'n') {
          e.preventDefault();
          e.stopPropagation();
          psIgnoreMouseRef.current = false;
          void window.rapidElectron?.setIgnoreMouseEvents?.(false);
          setPsModalDefaultTitle(`RS_${String(psSheetSeqRef.current).padStart(2, '0')}`);
          setSheetModalMode('new');
          setSheetSizeOpen(true);
        }
        return;
      }

      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.altKey && key === 'i') {
        e.preventDefault();
        setSheetModalMode('resize');
        setSheetSizeOpen(true);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && key === 'n') {
        e.preventDefault();
        setSheetModalMode('new');
        setSheetSizeOpen(true);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && key === 'h') {
        e.preventDefault();
        setShowGuides((v) => !v);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && key === 'r') {
        e.preventDefault();
        setShowRulers((v) => !v);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.altKey && key === 'g') {
        e.preventDefault();
        // Exact Photoshop 2025 Ctrl+Alt+G rule: strictly toggle ONLY the active target layer — NEVER cascade to lower boxes!
        const targetId = selectedLayerIds[selectedLayerIds.length - 1];
        if (!targetId) return;
        mutateSheet((prev) => {
          const idx = prev.layers.findIndex((l) => l.id === targetId);
          if (idx <= 0) return prev; // bottom-most layer has nothing beneath it to clip to
          const target = prev.layers[idx];
          if (!target || target.type === 'background') return prev;
          const nextLayers = [...prev.layers];
          nextLayers[idx] = { ...target, isClippingMask: !target.isClippingMask };
          return { ...prev, layers: nextLayers };
        }, true);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && key === 'w') {
        e.preventDefault();
        e.stopPropagation();
        if (activeDocIdRef.current && docsRef.current.length > 0) {
          handleCloseDoc(activeDocIdRef.current);
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && key === 's') {
        e.preventDefault();
        void handleSaveActivePsd(true);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && key === 's') {
        e.preventDefault();
        const activeDoc = docsRef.current.find((d) => d.id === activeDocIdRef.current);
        if (activeDoc?.smartObjectSource) {
          void handleSaveSmartObject(activeDoc.id);
          return;
        }
        void handleSaveActivePsd(false);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && key === 'd') {
        e.preventDefault();
        setSelectionPath(null);
        setActiveSelectionMask(null);
        setSelectionFeather(0);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && key === 'e') {
        e.preventDefault();
        if (e.shiftKey && e.altKey) void handleStampVisible();
        else if (e.shiftKey) void handleMergeVisible();
        else void handleMergeSmart();
        return;
      }

      if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'Backspace' || e.key === 'Delete')) {
        if (!isInput) {
          e.preventDefault();
          void handleFillSelectionWithForeground(brushSettings.color);
          return;
        }
      }

      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'Backspace' || e.key === 'Delete')) {
        if (!isInput) {
          e.preventDefault();
          void handleFillSelectionWithForeground(backgroundColor);
          return;
        }
      }

      if ((e.ctrlKey || e.metaKey) && key === 't') {
        e.preventDefault();
        handleEnterFreeTransform();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && key === 'c') {
        if (!isInput) {
          e.preventDefault();
          handleCopySelectedLayers();
          return;
        }
      }

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && key === 'v') {
        if (!isInput) {
          e.preventDefault();
          handlePasteCopiedLayers();
          return;
        }
      }

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && key === 'k') {
        e.preventDefault();
        setSettingsOpen(true);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && key === 'j') {
        e.preventDefault();
        void handleDuplicateSelected();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && key === 'u') {
        e.preventDefault();
        const targetId = selectedLayerIds[selectedLayerIds.length - 1] || null;
        const target = latestSheetRef.current.layers.find((l) => l.id === targetId);
        if (target && target.type !== 'background') {
          setHueSatModal({
            open: true,
            layerId: target.id,
            orig: target.hueSat
              ? { ...target.hueSat }
              : { hue: 0, saturation: 0, lightness: 0, colorize: false },
          });
        }
        return;
      }

      if (e.shiftKey && e.key === 'F5') {
        e.preventDefault();
        if (selectionPath && selectionPath.length >= 3) {
          setFillModalOpen(true);
        } else {
          setBrushPopup({ open: true, x: window.innerWidth / 2 - 120, y: 120 });
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key === ';') {
        e.preventDefault();
        if (e.altKey) setGuidesLocked((v) => !v);
        else if (e.shiftKey) setSnapEnabled((v) => !v);
        else setShowGuides((v) => !v);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && key === 'i') {
        e.preventDefault();
        if (selectionPath && selectionPath.length >= 3) {
          pushToast('Selection inverted (apply Fill/Mask to constrain exterior).', 'info');
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && key === 'n') {
        e.preventDefault();
        handleNewEmptyLayer();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && key === 'g') {
        e.preventDefault();
        const grpName = `Group ${Date.now().toString().slice(-3)}`;
        const selSet = new Set(selectedLayerIds);
        if (selSet.size > 0) {
          mutateSheet(
            (prev) => ({
              ...prev,
              layers: prev.layers.map((l) =>
                selSet.has(l.id) && l.type !== 'background'
                  ? { ...l, psdGroupPath: [...(l.psdGroupPath || []), grpName] }
                  : l
              ),
            }),
            true
          );
          pushToast(`Grouped into "${grpName}".`, 'success');
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && key === 'g') {
        e.preventDefault();
        const selSet = new Set(selectedLayerIds);
        mutateSheet(
          (prev) => ({
            ...prev,
            layers: prev.layers.map((l) =>
              selSet.has(l.id) && l.psdGroupPath?.length
                ? { ...l, psdGroupPath: l.psdGroupPath.slice(0, -1) }
                : l
            ),
          }),
          true
        );
        return;
      }

      if ((e.ctrlKey || e.metaKey) && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && key === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key === '0') {
        e.preventDefault();
        setZoomMode('fit');
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === '1') {
        e.preventDefault();
        setZoomMode('custom');
        setZoomPercent(100);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        setZoomMode('custom');
        setZoomPercent((prev) => Math.min(1600, Math.round(prev * 1.2)));
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === '-') {
        e.preventDefault();
        setZoomMode('custom');
        setZoomPercent((prev) => Math.max(10, Math.round(prev / 1.2)));
        return;
      }

      if ((e.ctrlKey || e.metaKey) && (e.key === '[' || e.key === ']')) {
        e.preventDefault();
        const targetId = selectedLayerIds[selectedLayerIds.length - 1];
        if (!targetId) return;
        mutateSheet((prev) => {
          const idx = prev.layers.findIndex((l) => l.id === targetId);
          if (idx <= 0) return prev;
          const next = [...prev.layers];
          const [item] = next.splice(idx, 1);
          if (e.shiftKey) {
            if (e.key === ']') next.push(item);
            else next.splice(1, 0, item);
          } else {
            const dst = e.key === ']' ? Math.min(next.length, idx + 1) : Math.max(1, idx - 1);
            next.splice(dst, 0, item);
          }
          return { ...prev, layers: next };
        }, true);
        return;
      }

      if (isInput) return;

      // Numeric keys 1-9/0 set Brush Opacity (or Layer Opacity); Shift+1-9 sets Flow!
      if (!e.ctrlKey && !e.metaKey && !e.altKey && /^[0-9]$/.test(e.key)) {
        const num = e.key === '0' ? 100 : Number(e.key) * 10;
        if (tool === 'brush' || tool === 'eraser') {
          if (e.shiftKey) setBrushSettings((prev) => ({ ...prev, flow: num }));
          else setBrushSettings((prev) => ({ ...prev, opacity: num }));
        } else if (selectedLayerIds.length > 0) {
          handleUpdateSelectedLayers({ opacity: num }, true);
        }
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key === '\\') {
          e.preventDefault();
          setRubylithVisible((v) => !v);
          return;
        }
        if (e.key === '[') {
          e.preventDefault();
          if (e.shiftKey) {
            setBrushSettings((prev) => ({ ...prev, hardness: Math.max(0, prev.hardness - 25) }));
          } else {
            setBrushSettings((prev) => {
              const step = prev.size <= 20 ? 2 : prev.size <= 60 ? 5 : prev.size <= 200 ? 15 : prev.size <= 600 ? 35 : 80;
              return { ...prev, size: Math.max(1, prev.size - step) };
            });
          }
          return;
        }
        if (e.key === ']') {
          e.preventDefault();
          if (e.shiftKey) {
            setBrushSettings((prev) => ({ ...prev, hardness: Math.min(100, prev.hardness + 25) }));
          } else {
            setBrushSettings((prev) => {
              const step = prev.size < 20 ? 2 : prev.size < 60 ? 5 : prev.size < 200 ? 15 : prev.size < 600 ? 35 : 80;
              return { ...prev, size: Math.min(2000, prev.size + step) };
            });
          }
          return;
        }
        if (key === 'x') {
          e.preventDefault();
          handleSwapColors();
          return;
        }
        if (key === 'd') {
          e.preventDefault();
          handleResetColors();
          return;
        }
        if (key === 'v') {
          setTool('move');
          return;
        }
        if (key === 'm') {
          setTool((prev) =>
            e.shiftKey
              ? prev === 'marquee_rect'
                ? 'marquee_ellipse'
                : 'marquee_rect'
              : 'marquee_rect'
          );
          return;
        }
        if (key === 'l') {
          setTool((prev) =>
            e.shiftKey ? (prev === 'lasso' ? 'lasso_poly' : 'lasso') : 'lasso'
          );
          return;
        }
        if (key === 'j') {
          setTool((prev) => (prev === 'patch' ? 'spot_heal' : 'patch'));
          return;
        }
        if (key === 'w') {
          setTool((prev) =>
            e.shiftKey
              ? prev === 'object_select'
                ? 'quick_select'
                : prev === 'quick_select'
                ? 'magic_wand'
                : 'object_select'
              : prev === 'object_select' || prev === 'quick_select' || prev === 'magic_wand'
              ? prev
              : 'object_select'
          );
          return;
        }
        if (key === 'b') {
          setTool('brush');
          return;
        }
        if (key === 'e') {
          setTool('eraser');
          return;
        }
        if (key === 't') {
          setTool('text');
          return;
        }
        if (key === 'z') {
          setTool('zoom');
          return;
        }
      }

      if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey && !isInput) {
        e.preventDefault();
        setFullscreenClean((v) => !v);
        return;
      }

      if (e.key === 'Enter' && tool === 'transform' && !isInput) {
        e.preventDefault();
        void handleCommitTransform();
        setTool('move');
        return;
      }

      if (e.key === 'Escape') {
        if (tool === 'transform' && transformCancelSnapshotRef.current) {
          const snap = transformCancelSnapshotRef.current;
          transformCancelSnapshotRef.current = null;
          mutateSheet(() => snap, false);
          setTool('move');
          return;
        }
        setCropEditLayerId(null);
        setSelectionPath(null);
        setActiveSelectionMask(null);
        setSelectionFeather(0);
        setBrushPopup((p) => ({ ...p, open: false }));
        setContextMenu((p) => ({ ...p, visible: false }));
        if (tool === 'transform') setTool('move');
        return;
      }

      if (selectedLayerIds.length === 0) return;

      if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        !e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.shiftKey
      ) {
        e.preventDefault();
        handleDeleteSelected();
        return;
      }

      const step = e.shiftKey ? 10 : 1;
      let ndx = 0;
      let ndy = 0;
      if (e.key === 'ArrowLeft') ndx = -step;
      else if (e.key === 'ArrowRight') ndx = step;
      else if (e.key === 'ArrowUp') ndy = -step;
      else if (e.key === 'ArrowDown') ndy = step;

      if (ndx !== 0 || ndy !== 0) {
        if (tool === 'transform') return;
        e.preventDefault();
        if (selectedClipTarget === 'photo' && selectedLayerIds.length === 1) {
          const target = latestSheetRef.current.layers.find((l) => l.id === selectedLayerIds[0]);
          if (target && target.type === 'clip_box' && target.clippedPhoto && !target.locked) {
            const cp = target.clippedPhoto;
            const baseRect = cp.lockedRect
              ? { ...cp.lockedRect }
              : (() => {
                  const f = computeFittedImageRect(
                    cp.naturalWidth || target.width,
                    cp.naturalHeight || target.height,
                    target.width,
                    target.height,
                    cp.fitMode,
                    cp.scale,
                    cp.panX,
                    cp.panY
                  );
                  return { x: target.x + f.offsetX, y: target.y + f.offsetY, width: f.drawW, height: f.drawH };
                })();
            handleUpdateLayer(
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
            return;
          }
        }
        const selSet = new Set(selectedLayerIds);
        const moves = latestSheetRef.current.layers
          .filter((l) => selSet.has(l.id) && !l.locked && l.type !== 'background')
          .map((l) => ({ id: l.id, x: l.x + ndx, y: l.y + ndy }));
        if (moves.length > 0) handleMoveLayersBatch(moves, true);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeSelectionMask, backgroundColor, brushSettings.color, handleCloseDoc, handleCommitTransform, handleCopySelectedLayers, handleDeleteSelected, handleDuplicateSelected, handleEnterFreeTransform, handleFillSelectionWithForeground, handleMergeSmart, handleMergeVisible, handleMoveLayersBatch, handlePasteCopiedLayers, handleRedo, handleResetColors, handleSaveActivePsd, handleSaveSmartObject, handleStampVisible, handleSwapColors, handleUndo, handleUpdateLayer, mutateSheet, selectedClipTarget, selectedLayerIds, selectionPath, tool]);

  // 10-step per-sheet Background History (shared by Mobile Controller Change BG + Back/Next)
  type BgHistorySnapshot = {
    name: string;
    bgColor?: string;
    bgGradient?: string;
    bgImageSrc?: string;
  };
  const BG_HISTORY_LIMIT = 10;
  const bgHistoryByDocRef = useRef<Map<string, { items: BgHistorySnapshot[]; index: number }>>(
    new Map()
  );
  const [bgHistoryMeta, setBgHistoryMeta] = useState<{
    index: number;
    total: number;
    canBack: boolean;
    canNext: boolean;
  }>({ index: -1, total: 0, canBack: false, canNext: false });
  const bgHistoryMetaRef = useRef(bgHistoryMeta);
  bgHistoryMetaRef.current = bgHistoryMeta;

  const syncBgHistoryMeta = useCallback((docId: string) => {
    const entry = bgHistoryByDocRef.current.get(docId);
    const total = entry ? entry.items.length : 0;
    const index = entry ? entry.index : -1;
    const nextMeta = {
      index,
      total,
      canBack: index > 0,
      canNext: index >= 0 && index < total - 1,
    };
    bgHistoryMetaRef.current = nextMeta;
    setBgHistoryMeta(nextMeta);
  }, []);

  useEffect(() => {
    syncBgHistoryMeta(activeDocId);
  }, [activeDocId, syncBgHistoryMeta]);

  const recordBgHistory = useCallback(
    (prevSnap: BgHistorySnapshot | null, nextSnap: BgHistorySnapshot) => {
      const docId = latestSheetRef.current?.id || activeDocId;
      if (!docId) return;
      let entry = bgHistoryByDocRef.current.get(docId);
      if (!entry) {
        entry = { items: prevSnap ? [prevSnap] : [], index: prevSnap ? 0 : -1 };
        bgHistoryByDocRef.current.set(docId, entry);
      }
      const sliced = entry.index >= 0 ? entry.items.slice(0, entry.index + 1) : [];
      const last = sliced[sliced.length - 1];
      if (
        last &&
        last.name === nextSnap.name &&
        last.bgColor === nextSnap.bgColor &&
        last.bgGradient === nextSnap.bgGradient &&
        last.bgImageSrc === nextSnap.bgImageSrc
      ) {
        entry.items = sliced;
        entry.index = sliced.length - 1;
        syncBgHistoryMeta(docId);
        return;
      }
      sliced.push(nextSnap);
      if (sliced.length > BG_HISTORY_LIMIT) {
        sliced.splice(0, sliced.length - BG_HISTORY_LIMIT);
      }
      entry.items = sliced;
      entry.index = sliced.length - 1;
      syncBgHistoryMeta(docId);
    },
    [activeDocId, syncBgHistoryMeta]
  );
  recordBgHistoryRef.current = recordBgHistory;

  const applyBgSnapshotToActiveSheet = useCallback(
    (snap: BgHistorySnapshot) => {
      mutateSheet(
        (prev) => ({
          ...prev,
          layers: prev.layers.map((l) =>
            l.type === 'background'
              ? {
                  ...l,
                  name: snap.name,
                  bgColor: snap.bgColor || '#ffffff',
                  bgGradient: snap.bgGradient,
                  bgImageSrc: snap.bgImageSrc,
                  bgModified: true,
                }
              : l
          ),
        }),
        true
      );
    },
    [mutateSheet]
  );

  const recordAndApplyRandomBg = useCallback((): string | null => {
    const localBgs = assets.filter((a) => a.category === 'backgrounds' && a.isLocal);
    const pool =
      localBgs.length > 0 ? localBgs : assets.filter((a) => a.category === 'backgrounds');
    if (pool.length === 0) {
      return null;
    }
    const curSheet = latestSheetRef.current;
    const curBg = curSheet?.layers.find((l) => l.type === 'background');
    const prevSnap: BgHistorySnapshot | null = curBg
      ? {
          name: curBg.name,
          bgColor: curBg.bgColor,
          bgGradient: curBg.bgGradient,
          bgImageSrc: curBg.bgImageSrc,
        }
      : null;
    let picked = pool[Math.floor(Math.random() * pool.length)];
    if (pool.length > 1 && prevSnap) {
      for (let attempt = 0; attempt < 5; attempt++) {
        const candidateName = `Background — ${picked.name}`;
        if (candidateName !== prevSnap.name) break;
        picked = pool[Math.floor(Math.random() * pool.length)];
      }
    }
    const nextSnap: BgHistorySnapshot = {
      name: `Background — ${picked.name}`,
      bgColor: picked.bgColor || '#ffffff',
      bgGradient: picked.bgGradient,
      bgImageSrc: picked.isLocal ? picked.src : undefined,
    };
    recordBgHistory(prevSnap, nextSnap);
    applyBgSnapshotToActiveSheet(nextSnap);
    return picked.name;
  }, [applyBgSnapshotToActiveSheet, assets, recordBgHistory]);

  const stepBgHistory = useCallback(
    (delta: -1 | 1): { applied: boolean; label: string; index: number; total: number } => {
      const docId = latestSheetRef.current?.id || activeDocId;
      const entry = docId ? bgHistoryByDocRef.current.get(docId) : undefined;
      if (!entry || entry.items.length === 0) {
        return { applied: false, label: '', index: -1, total: 0 };
      }
      const nextIdx = entry.index + delta;
      if (nextIdx < 0 || nextIdx >= entry.items.length) {
        syncBgHistoryMeta(docId);
        return {
          applied: false,
          label: '',
          index: entry.index,
          total: entry.items.length,
        };
      }
      entry.index = nextIdx;
      const snap = entry.items[nextIdx];
      applyBgSnapshotToActiveSheet(snap);
      syncBgHistoryMeta(docId);
      return {
        applied: true,
        label: snap.name.replace(/^Background\s*—\s*/i, ''),
        index: nextIdx,
        total: entry.items.length,
      };
    },
    [activeDocId, applyBgSnapshotToActiveSheet, syncBgHistoryMeta]
  );

  // App-only Hinglish/Hindi/English Voice Command executor (never sends OS keys)
  const executeVoiceCommand = useCallback(
    (cmd: {
      action: string;
      transcript?: string;
      count?: number;
      side?: 'left' | 'right';
      rounded?: boolean;
      stroke?: boolean;
      layoutId?: string;
    }) => {
      const rawAction = String(cmd.action || '').trim();
      if (!rawAction) return;
      const ACTION_ALIASES: Record<string, string> = {
        save_psd: 'save_sheet',
        delete: 'delete_layer',
        apply: 'apply_enter',
        cancel: 'cancel_esc',
        move: 'move_tool',
      };
      const action = ACTION_ALIASES[rawAction] || rawAction;
      const said = cmd.transcript ? `"${cmd.transcript}" → ` : '';
      const list = photosRef.current;

      switch (action) {
        case 'new_sheet': {
          const s = studioSettingsRef.current;
          const w = s.defaultSheetWidth && s.defaultSheetWidth > 0 ? s.defaultSheetWidth : 36;
          const h = s.defaultSheetHeight && s.defaultSheetHeight > 0 ? s.defaultSheetHeight : 12;
          const dpi = s.defaultSheetDpi && s.defaultSheetDpi >= 72 ? Math.round(s.defaultSheetDpi) : 250;
          if (photoshopModeRef.current) {
            const seq = psSheetSeqRef.current++;
            const title = `RS_${String(seq).padStart(2, '0')}`;
            void window.rapidElectron?.runPhotoshopCommand?.({
              cmd: 'new_sheet',
              title,
              widthIn: w,
              heightIn: h,
              dpi,
            }).then((res) => {
              if (res?.ok) pushToast(`Photoshop: Created ${title}`, 'success');
              else pushToast(res?.error || 'Photoshop COM unavailable', 'warning');
            });
            break;
          }
          const workHeight = 600;
          const workWidth = Math.max(600, Math.round(workHeight * (w / h)));
          const seq = untitledSeqRef.current++;
          const nextSpec: SheetSpec = {
            id: `${w}x${h}-${dpi}`,
            label: `${w}×${h} in @ ${dpi} DPI`,
            widthInches: w,
            heightInches: h,
            dpi,
            workWidth,
            workHeight,
          };
          const useRandomBg =
            typeof s.randomBg === 'boolean'
              ? s.randomBg
              : (() => {
                  try {
                    const r = localStorage.getItem('rapidalbum_random_bg');
                    return r === null ? true : r === '1';
                  } catch {
                    return true;
                  }
                })();
          handleCreateNewEmptyPsd(`Untitled-${seq}`, nextSpec, '#ffffff', useRandomBg);
          setShowHome(false);
          pushToast(`Voice: ${said}Created Untitled-${seq}`, 'info');
          break;
        }
        case 'change_bg': {
          if (photoshopModeRef.current) {
            const bgList = assets.filter((a) => a.category === 'backgrounds' && a.isLocal && a.src);
            const pick = bgList.length > 0 ? bgList[Math.floor(Math.random() * bgList.length)] : null;
            if (pick) {
              const bgPath = studioSettingsRef.current.defaultPaths?.backgrounds
                ? `${studioSettingsRef.current.defaultPaths.backgrounds}\\${pick.name}`
                : pick.name;
              void window.rapidElectron?.runPhotoshopCommand?.({
                cmd: 'apply_background',
                filePath: bgPath,
              }).then((res) => {
                if (res?.ok) pushToast(`Photoshop: Applied BG "${pick.name}"`, 'success');
                else pushToast(res?.error || 'Failed to apply BG in Photoshop', 'warning');
              });
            }
            break;
          }
          const pickedName = recordAndApplyRandomBg();
          if (!pickedName) {
            handleGenerateBackground('gradient');
            pushToast(`Voice: ${said}Generated gradient background`, 'info');
            break;
          }
          pushToast(`Voice: ${said}Applied BG "${pickedName}"`, 'info');
          break;
        }
        case 'bg_back': {
          const res = stepBgHistory(-1);
          if (res.applied) {
            pushToast(
              `BG Back (${res.index + 1}/${res.total}): ${res.label}`,
              'info'
            );
          } else {
            pushToast('Already at oldest background in history', 'info');
          }
          break;
        }
        case 'bg_next': {
          const res = stepBgHistory(1);
          if (res.applied) {
            pushToast(
              `BG Next (${res.index + 1}/${res.total}): ${res.label}`,
              'info'
            );
          } else {
            pushToast('Already at latest background in history', 'info');
          }
          break;
        }
        case 'open_images': {
          setBottomCollapsed(false);
          voiceDockActiveRef.current = 'images';
          setDockTabSignal((prev) => ({ tab: 'images', nonce: (prev?.nonce || 0) + 1 }));
          if (list.length > 0) {
            setVoiceFocusedPhotoIdx(0);
            setVoiceShiftAnchorIdx(0);
            setSelectedPhotoIds(new Set([list[0].id]));
            pushToast(`Voice: ${said}Images focused (1/${list.length})`, 'info');
          } else {
            pushToast(`Voice: ${said}Opened Images tab (no photos loaded)`, 'warning');
          }
          break;
        }
        case 'img_shift_hold': {
          const idx = Math.max(0, Math.min(list.length - 1, voiceFocusedPhotoIdxRef.current >= 0 ? voiceFocusedPhotoIdxRef.current : 0));
          setVoiceStickyMod('shift');
          setVoiceFocusedPhotoIdx(idx);
          setVoiceShiftAnchorIdx(idx);
          pushToast(`Voice: ${said}Shift Hold anchor at #${idx + 1}`, 'info');
          break;
        }
        case 'img_select_range': {
          if (list.length === 0) {
            pushToast('No photos loaded to select.', 'warning');
            break;
          }
          const anchor =
            voiceShiftAnchorIdxRef.current !== null
              ? Math.max(0, Math.min(list.length - 1, voiceShiftAnchorIdxRef.current))
              : Math.max(0, Math.min(list.length - 1, voiceFocusedPhotoIdxRef.current >= 0 ? voiceFocusedPhotoIdxRef.current : 0));
          const count = Math.max(1, cmd.count || 1);
          const endIdx = Math.min(list.length - 1, anchor + count - 1);
          const ids = list.slice(anchor, endIdx + 1).map((p) => p.id);
          setSelectedPhotoIds(new Set(ids));
          setVoiceFocusedPhotoIdx(endIdx);
          setVoiceShiftAnchorIdx(anchor);
          pushToast(`Voice: ${said}Selected ${ids.length} image(s) (#${anchor + 1}–#${endIdx + 1})`, 'success');
          break;
        }
        case 'img_ctrl_hold': {
          setVoiceStickyMod('ctrl');
          if (voiceFocusedPhotoIdxRef.current < 0 && list.length > 0) {
            setVoiceFocusedPhotoIdx(0);
          }
          pushToast(`Voice: ${said}Ctrl Multi-Select mode active`, 'info');
          break;
        }
        case 'img_next': {
          if (list.length === 0) break;
          const cur = voiceFocusedPhotoIdxRef.current;
          const nextIdx = Math.min(list.length - 1, cur < 0 ? 0 : cur + 1);
          setVoiceFocusedPhotoIdx(nextIdx);
          setBottomCollapsed(false);
          pushToast(`Voice: Focused image #${nextIdx + 1} (${list[nextIdx].name})`, 'info');
          break;
        }
        case 'img_prev': {
          if (list.length === 0) break;
          const cur = voiceFocusedPhotoIdxRef.current;
          const prevIdx = Math.max(0, cur <= 0 ? 0 : cur - 1);
          setVoiceFocusedPhotoIdx(prevIdx);
          setBottomCollapsed(false);
          pushToast(`Voice: Focused image #${prevIdx + 1} (${list[prevIdx].name})`, 'info');
          break;
        }
        case 'img_select_current': {
          if (list.length === 0) break;
          const idx = Math.max(0, Math.min(list.length - 1, voiceFocusedPhotoIdxRef.current >= 0 ? voiceFocusedPhotoIdxRef.current : 0));
          const photo = list[idx];
          setSelectedPhotoIds((prev) => {
            const next = voiceStickyModRef.current === 'ctrl' ? new Set(prev) : new Set<string>();
            next.add(photo.id);
            return next;
          });
          setVoiceFocusedPhotoIdx(idx);
          pushToast(`Voice: ${said}Selected #${idx + 1} (${photo.name})`, 'success');
          break;
        }
        case 'img_deselect_current': {
          if (list.length > 0 && voiceFocusedPhotoIdxRef.current >= 0 && voiceFocusedPhotoIdxRef.current < list.length) {
            const photo = list[voiceFocusedPhotoIdxRef.current];
            setSelectedPhotoIds((prev) => {
              const next = new Set(prev);
              next.delete(photo.id);
              return next;
            });
            pushToast(`Voice: ${said}Deselected #${voiceFocusedPhotoIdxRef.current + 1}`, 'info');
          }
          break;
        }
        case 'img_release_keys': {
          setVoiceStickyMod(null);
          setVoiceShiftAnchorIdx(null);
          setSelectedPhotoIds(new Set());
          pushToast(`Voice: ${said}Released sticky keys & cleared selection`, 'info');
          break;
        }
        case 'layout_builder': {
          const count = Math.max(1, Math.min(9, cmd.count || 4));
          const side: BuilderSide = cmd.side === 'left' ? 'left' : 'right';
          handleBuilderCreateLayout(count, side, {
            rounded: Boolean(cmd.rounded),
            stroke: cmd.stroke !== false,
          });
          break;
        }
        case 'insert_layout': {
          if (cmd.layoutId) {
            const match = layouts.find((l) => l.id === cmd.layoutId);
            if (match) {
              void handleInsertLayout(match);
              pushToast(`Controller: Inserted layout "${match.name}"`, 'success');
            } else {
              pushToast('Selected layout is no longer loaded.', 'warning');
            }
          }
          break;
        }
        case 'clip_images': {
          const selPhotoList = Array.from(selectedPhotoIds);
          if (selPhotoList.length === 0) {
            pushToast('Select image(s) first before clipping.', 'warning');
            break;
          }
          const curLayers = latestSheetRef.current.layers;
          const nonBgSelected = curLayers.filter(
            (l) => selectedLayerIds.includes(l.id) && l.type !== 'background'
          );
          if (nonBgSelected.length > 0 && nonBgSelected.length === selPhotoList.length) {
            // Sort target boxes strictly Left-to-Right, Top-to-Bottom for serial clipping
            const sortedTargets = [...nonBgSelected].sort((a, b) => {
              const rowDiff = Math.abs(a.y - b.y);
              if (rowDiff > Math.min(a.height, b.height) * 0.35) return a.y - b.y;
              return a.x - b.x;
            });
            const sortedIds = sortedTargets.map((l) => l.id);
            setSelectedLayerIds(sortedIds);
            handleBatchClipSelectedPhotos(selPhotoList, sortedIds);
          } else {
            const availBoxes = curLayers
              .filter(
                (l) =>
                  l.visible &&
                  l.type !== 'background' &&
                  !(l.isClippingMask && l.type === 'image') &&
                  !l.clippedPhoto &&
                  (l.name || '').trim().toUpperCase().startsWith('RAPID_CLIP_BOX')
              )
              .sort((a, b) => {
                const rowDiff = Math.abs(a.y - b.y);
                if (rowDiff > Math.min(a.height, b.height) * 0.35) return a.y - b.y;
                return a.x - b.x;
              });
            if (availBoxes.length === selPhotoList.length && availBoxes.length > 0) {
              const sortedIds = availBoxes.map((l) => l.id);
              setSelectedLayerIds(sortedIds);
              handleBatchClipSelectedPhotos(selPhotoList, sortedIds);
            } else {
              handleBuilderQuickClip(cmd.side || 'right', { rounded: false, stroke: true });
            }
          }
          break;
        }
        case 'magic_box_v': {
          handleRenameSelectedClipBox('RAPID_CLIP_BOX_V');
          pushToast(`Controller: ${said}Renamed to RAPID_CLIP_BOX_V`, 'success');
          break;
        }
        case 'magic_box': {
          handleRenameSelectedClipBox('RAPID_CLIP_BOX');
          pushToast(`Controller: ${said}Renamed to RAPID_CLIP_BOX`, 'success');
          break;
        }
        case 'move_tool': {
          setTool('move');
          pushToast(`Controller: ${said}Move Tool active`, 'info');
          break;
        }
        case 'free_transform': {
          handleEnterFreeTransform();
          pushToast(`Controller: ${said}Free Transform active`, 'info');
          break;
        }
        case 'apply_enter': {
          if (tool === 'transform') {
            void handleCommitTransform();
            setTool('move');
            pushToast(`Controller: ${said}Applied transform`, 'success');
          } else {
            pushToast(`Controller: ${said}Done`, 'info');
          }
          break;
        }
        case 'cancel_esc': {
          if (tool === 'transform' && transformCancelSnapshotRef.current) {
            const snap = transformCancelSnapshotRef.current;
            transformCancelSnapshotRef.current = null;
            mutateSheet(() => snap, false);
          }
          setTool('move');
          setCropEditLayerId(null);
          setSelectionPath(null);
          setActiveSelectionMask(null);
          setSettingsOpen(false);
          pushToast(`Controller: ${said}Cancelled`, 'info');
          break;
        }
        case 'undo': {
          if (photoshopModeRef.current) {
            void window.rapidElectron?.runPhotoshopCommand?.({ cmd: 'undo' });
            pushToast(`Photoshop: ${said}Undo`, 'info');
            break;
          }
          handleUndo();
          pushToast(`Controller: ${said}Undo`, 'info');
          break;
        }
        case 'redo': {
          if (photoshopModeRef.current) {
            void window.rapidElectron?.runPhotoshopCommand?.({ cmd: 'redo' });
            pushToast(`Photoshop: ${said}Redo`, 'info');
            break;
          }
          handleRedo();
          pushToast(`Controller: ${said}Redo`, 'info');
          break;
        }
        case 'save_sheet': {
          if (photoshopModeRef.current) {
            void window.rapidElectron?.runPhotoshopCommand?.({ cmd: 'save_active' }).then((res) => {
              if (res?.ok) pushToast('Photoshop: Saved active PSD', 'success');
              else pushToast(res?.error || 'Photoshop save failed', 'warning');
            });
            break;
          }
          pushToast(`Controller: ${said}Saving sheet…`, 'info');
          void handleSaveActivePsd(false);
          break;
        }
        case 'delete_layer': {
          if (photoshopModeRef.current) {
            void window.rapidElectron?.runPhotoshopCommand?.({ cmd: 'delete_layer' });
            pushToast(`Photoshop: ${said}Deleted active layer`, 'info');
            break;
          }
          if (selectedLayerIds.length > 0) {
            handleDeleteSelected();
            pushToast(`Controller: ${said}Deleted selected`, 'info');
          } else {
            pushToast('Select a layer first to delete.', 'warning');
          }
          break;
        }
        case 'next_sheet': {
          const all = docsRef.current;
          if (all.length > 1) {
            const idx = all.findIndex((d) => d.id === activeDocIdRef.current);
            const next = all[(idx + 1) % all.length];
            setActiveDocId(next.id);
            pushToast(`Controller: Switched to ${next.title}`, 'info');
          }
          break;
        }
        case 'prev_sheet': {
          const all = docsRef.current;
          if (all.length > 1) {
            const idx = all.findIndex((d) => d.id === activeDocIdRef.current);
            const prev = all[(idx - 1 + all.length) % all.length];
            setActiveDocId(prev.id);
            pushToast(`Controller: Switched to ${prev.title}`, 'info');
          }
          break;
        }
        case 'share': {
          pushToast(`Controller: ${said}Copying share preview…`, 'info');
          void handleSharePreview();
          break;
        }
        case 'auto_album': {
          setSystemAutoAlbumOpen(true);
          pushToast(`Controller: ${said}Opened System Auto Album`, 'info');
          break;
        }
        default:
          pushToast(`Unknown voice action: ${action}`, 'warning');
      }
    },
    [
      assets,
      handleApplyAsset,
      handleBatchClipSelectedPhotos,
      handleBuilderCreateLayout,
      handleBuilderQuickClip,
      handleCommitTransform,
      handleCreateNewEmptyPsd,
      handleDeleteSelected,
      handleEnterFreeTransform,
      handleGenerateBackground,
      handleInsertLayout,
      handleRedo,
      handleRenameSelectedClipBox,
      handleSaveActivePsd,
      handleSharePreview,
      handleUndo,
      layouts,
      mutateSheet,
      pushToast,
      recordAndApplyRandomBg,
      selectedLayerIds,
      selectedPhotoIds,
      stepBgHistory,
      tool,
    ]
  );

  const executeVoiceCommandRef = useRef(executeVoiceCommand);
  executeVoiceCommandRef.current = executeVoiceCommand;

  // ── Mobile Controller Interactive Workspace: Actions + Sync + 160px JPEG Thumb Responder ──
  const studioWsRef = useRef<WebSocket | null>(null);
  const ctrlThumbCacheRef = useRef<Map<string, string>>(new Map());
  const ctrlThumbInflightRef = useRef<Set<string>>(new Set());
  const ctrlThumbQueueRef = useRef<Array<{ key: string; type: string; id: string }>>([]);
  const ctrlThumbActiveRef = useRef<number>(0);

  photosRef.current = photos;
  const layoutsRef = useRef(layouts);
  layoutsRef.current = layouts;
  const templatesRef = useRef(templates);
  templatesRef.current = templates;
  const selectedLayerIdsRef = useRef(selectedLayerIds);
  selectedLayerIdsRef.current = selectedLayerIds;
  const selectedPhotoIdsRef = useRef(selectedPhotoIds);
  selectedPhotoIdsRef.current = selectedPhotoIds;
  const usedPhotoIdsRef = useRef(usedPhotoIds);
  usedPhotoIdsRef.current = usedPhotoIds;

  const lastWorkspaceListsSigRef = useRef<string>('');
  const SPECIAL_BIG_RED_RE = /(big|highlight|half|hlaf|special)/i;

  const phoneConnectedRef = useRef(false);
  const httpPhoneActiveRef = useRef(false);
  const [phoneConnectTick, setPhoneConnectTick] = useState(0);
  const clipAsSmartObjectRef = useRef(clipAsSmartObject);
  clipAsSmartObjectRef.current = clipAsSmartObject;
  const wsLastSyncAtRef = useRef(0);
  const wsSyncTimerRef = useRef<number | null>(null);
  const previewLastPushAtRef = useRef(0);
  const previewTimerRef = useRef<number | null>(null);

  const pushControllerWorkspace = useCallback((forceLists = false) => {
    if (!forceLists && !phoneConnectedRef.current && !httpPhoneActiveRef.current) return;
    const curSheet = latestSheetRef.current;
    const selLayers = selectedLayerIdsRef.current;
    const selPhotos = selectedPhotoIdsRef.current;
    const usedSet = usedPhotoIdsRef.current;
    const smartObj = clipAsSmartObjectRef.current;
    const workW = Math.max(1, curSheet.spec.workWidth);
    const workH = Math.max(1, curSheet.spec.workHeight);

    const layerOrderMap = new Map<string, number>();
    selLayers.forEach((lid, i) => layerOrderMap.set(lid, i + 1));

    const wsLayers = curSheet.layers
      .filter((l) => l.visible && l.type !== 'background')
      .map((l) => ({
        id: l.id,
        name: l.name,
        type: l.type,
        x: l.x / workW,
        y: l.y / workH,
        w: l.width / workW,
        h: l.height / workH,
        rotation: l.rotation || 0,
        isClipBox: l.type === 'clip_box' || /RAPID_CLIP_BOX/i.test(l.name),
        isShapeLayer: Boolean(l.isShapeLayer),
        hasPhoto: Boolean(l.clippedPhoto?.src || (l.type === 'image' && l.sourcePhotoId)),
        selected: layerOrderMap.has(l.id),
        selectOrder: layerOrderMap.get(l.id),
      }));

    const payload: Record<string, unknown> = {
      sheet: {
        id: curSheet.id,
        title: curSheet.title,
        workWidth: workW,
        workHeight: workH,
        layers: wsLayers,
        boxCounts: computeSheetBoxCounts(curSheet.layers),
      },
      selectedLayerIds: selLayers,
      selectedPhotoIds: Array.from(selPhotos),
      smartObject: smartObj,
      autoClip: autoClipLayoutsRef.current,
      bgHistory: bgHistoryMetaRef.current,
    };

    const curPhotos = photosRef.current;
    const curLayouts = layoutsRef.current;
    const curPsds = templatesRef.current;

    const listsSig = [
      curPhotos.length,
      curPhotos[0]?.id || '',
      curPhotos[curPhotos.length - 1]?.id || '',
      usedSet.size,
      selPhotos.size,
      smartObj ? '1' : '0',
      curLayouts.length,
      curLayouts[0]?.id || '',
      curPsds.length,
      curPsds[0]?.id || '',
      Array.from(usedSet).sort().join(','),
      Array.from(selPhotos).join(','),
    ].join('|');

    if (forceLists || listsSig !== lastWorkspaceListsSigRef.current) {
      lastWorkspaceListsSigRef.current = listsSig;
      payload.images = curPhotos.map((p) => {
        const isBig = SPECIAL_BIG_RED_RE.test(p.name) || Boolean(p.isHighlight);
        const isPort = p.height > p.width || Boolean(p.isPortrait);
        const isSq = p.width > 0 && p.height > 0 && Math.abs(p.width - p.height) / Math.max(p.width, p.height) < 0.06;
        const inlineThumb =
          p.thumbnailSrc &&
          p.thumbnailSrc.startsWith('data:image/jpeg;base64,') &&
          p.thumbnailSrc.length < 60000
            ? p.thumbnailSrc
            : undefined;
        let thumbFile: string | undefined;
        if (p.thumbnailSrc && p.thumbnailSrc.includes('/api/fs/thumb') && p.thumbnailSrc.includes('file=')) {
          try {
            const u = new URL(p.thumbnailSrc, window.location.origin);
            thumbFile = u.searchParams.get('file') || undefined;
          } catch {
            // ignore
          }
        }
        return {
          id: p.id,
          name: p.name,
          width: p.width,
          height: p.height,
          orientation: isSq ? 'square' : isPort ? 'portrait' : 'landscape',
          border: isBig ? 'red' : isPort ? 'yellow' : 'normal',
          isUsed: usedSet.has(p.id),
          isSelected: selPhotos.has(p.id),
          serverDir: p.serverDir,
          ...(thumbFile ? { thumbFile } : {}),
          ...(inlineThumb ? { thumbDataUrl: inlineThumb } : {}),
        };
      });
      payload.layouts = curLayouts.map((lo) => {
        const cached = getCachedTemplateThumbnail(lo.id) || lo.thumbnailUrl;
        const inlineThumb =
          cached && cached.startsWith('data:image/jpeg;base64,') && cached.length < 180000
            ? cached
            : undefined;
        const filePath = lo.serverDir && lo.name ? `${lo.serverDir}/${lo.name}` : undefined;
        return {
          id: lo.id,
          name: lo.name.replace(/\.psd$/i, ''),
          totalSlots: lo.totalSlots,
          portraitCount: lo.portraitCount,
          landscapeCount: lo.landscapeCount,
          ...(filePath ? { filePath } : {}),
          ...(inlineThumb ? { thumbDataUrl: inlineThumb } : {}),
        };
      });
      payload.psds = curPsds.map((ps) => {
        const cached = getCachedTemplateThumbnail(ps.id) || ps.thumbnailUrl;
        const inlineThumb =
          cached && cached.startsWith('data:image/jpeg;base64,') && cached.length < 180000
            ? cached
            : undefined;
        const filePath = ps.serverDir && ps.name ? `${ps.serverDir}/${ps.name}` : undefined;
        return {
          id: ps.id,
          name: ps.name.replace(/\.psd$/i, ''),
          totalSlots: ps.totalSlots,
          portraitCount: ps.portraitCount,
          landscapeCount: ps.landscapeCount,
          ...(filePath ? { filePath } : {}),
          ...(inlineThumb ? { thumbDataUrl: inlineThumb } : {}),
        };
      });
    }

    wsLastSyncAtRef.current = Date.now();
    void fetch('/api/controller/items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).catch(() => {});
  }, [computeSheetBoxCounts]);

  const pushControllerWorkspaceRef = useRef(pushControllerWorkspace);
  pushControllerWorkspaceRef.current = pushControllerWorkspace;

  const encodeSmallThumbJpeg = useCallback(async (src: string): Promise<string | null> => {
    if (!src) return null;
    try {
      const img = new Image();
      if (!src.startsWith('data:') && !src.startsWith('blob:')) {
        img.crossOrigin = 'anonymous';
      }
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('load_failed'));
        img.src = src;
      });
      const nw = img.naturalWidth || img.width;
      const nh = img.naturalHeight || img.height;
      if (!nw || !nh) return null;
      const scale = Math.min(1, 160 / nw);
      const tw = Math.max(8, Math.round(nw * scale));
      const th = Math.max(8, Math.round(nh * scale));
      const canvas = document.createElement('canvas');
      canvas.width = tw;
      canvas.height = th;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.fillStyle = '#18181f';
      ctx.fillRect(0, 0, tw, th);
      ctx.drawImage(img, 0, 0, tw, th);
      return canvas.toDataURL('image/jpeg', 0.65);
    } catch {
      return null;
    }
  }, []);

  const sendThumbReply = useCallback((key: string, jpeg: string | null) => {
    const ws = studioWsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN && (!jpeg || jpeg.length < 220000)) {
      try {
        ws.send(JSON.stringify({ t: 'thumb_data', key, jpeg: jpeg || '' }));
        return;
      } catch {
        // fallback to HTTP
      }
    }
    void fetch('/api/controller/thumb', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key, jpeg: jpeg || '' }),
    }).catch(() => {});
  }, []);

  const pumpThumbQueue = useCallback(() => {
    while (ctrlThumbActiveRef.current < 4 && ctrlThumbQueueRef.current.length > 0) {
      const job = ctrlThumbQueueRef.current.shift()!;
      ctrlThumbActiveRef.current += 1;
      void (async () => {
        try {
          const cached = ctrlThumbCacheRef.current.get(job.key);
          if (cached) {
            sendThumbReply(job.key, cached);
            return;
          }
          let src = '';
          if (job.type === 'image') {
            const p = photosRef.current.find((x) => x.id === job.id);
            src = p?.thumbnailSrc || p?.src || '';
          } else if (job.type === 'layout') {
            const lo = layoutsRef.current.find((x) => x.id === job.id);
            src = (lo && (getCachedTemplateThumbnail(lo.id) || lo.thumbnailUrl)) || '';
            if (!src && lo) {
              src = (await upgradeTemplateThumbnail(lo)) || '';
            }
          } else if (job.type === 'psd') {
            const ps = templatesRef.current.find((x) => x.id === job.id);
            src = (ps && (getCachedTemplateThumbnail(ps.id) || ps.thumbnailUrl)) || '';
            if (!src && ps) {
              src = (await upgradeTemplateThumbnail(ps)) || '';
            }
          }
          const jpeg = src ? await encodeSmallThumbJpeg(src) : null;
          if (jpeg) {
            if (ctrlThumbCacheRef.current.size > 600) {
              const firstKey = ctrlThumbCacheRef.current.keys().next().value;
              if (firstKey) ctrlThumbCacheRef.current.delete(firstKey);
            }
            ctrlThumbCacheRef.current.set(job.key, jpeg);
          }
          sendThumbReply(job.key, jpeg);
        } finally {
          ctrlThumbInflightRef.current.delete(job.key);
          ctrlThumbActiveRef.current -= 1;
          pumpThumbQueue();
        }
      })();
    }
  }, [encodeSmallThumbJpeg, sendThumbReply]);

  const enqueueThumbReq = useCallback(
    (key: string, type: string, id: string) => {
      if (!key || ctrlThumbInflightRef.current.has(key)) return;
      const cached = ctrlThumbCacheRef.current.get(key);
      if (cached) {
        sendThumbReply(key, cached);
        return;
      }
      ctrlThumbInflightRef.current.add(key);
      ctrlThumbQueueRef.current.push({ key, type, id });
      pumpThumbQueue();
    },
    [pumpThumbQueue, sendThumbReply]
  );

  const enqueueThumbReqRef = useRef(enqueueThumbReq);
  enqueueThumbReqRef.current = enqueueThumbReq;

  const executeWorkspaceAction = useCallback(
    (msg: Record<string, unknown>) => {
      const action = String(msg.action || '');
      switch (action) {
        case 'refresh_workspace': {
          pushControllerWorkspaceRef.current(true);
          break;
        }
        case 'select_layer': {
          if (Array.isArray(msg.layerIds)) {
            const validIds = msg.layerIds
              .map(String)
              .filter((lid) => latestSheetRef.current.layers.some((l) => l.id === lid));
            setSelectedLayerIds(validIds);
            setSelectedClipTarget('slot');
          } else if (typeof msg.layerId === 'string') {
            const lid = msg.layerId;
            const mode = String(msg.mode || 'single');
            if (mode === 'toggle') {
              setSelectedLayerIds((prev) =>
                prev.includes(lid) ? prev.filter((x) => x !== lid) : [...prev, lid]
              );
            } else {
              setSelectedLayerIds([lid]);
            }
            setSelectedClipTarget('slot');
          }
          break;
        }
        case 'clip_photo_to_layer': {
          const photoId = typeof msg.photoId === 'string' ? msg.photoId : '';
          const layerId = typeof msg.layerId === 'string' ? msg.layerId : '';
          if (!photoId || !layerId) break;
          const targetLayer = latestSheetRef.current.layers.find((l) => l.id === layerId);
          if (!targetLayer || targetLayer.type === 'background') break;
          if (targetLayer.type === 'clip_box') {
            handleDropPhotoOnSlot(layerId, photoId);
          } else {
            handleBatchClipSelectedPhotos([photoId], [layerId]);
          }
          break;
        }
        case 'dblclick_photo': {
          const photoId = typeof msg.photoId === 'string' ? msg.photoId : '';
          if (!photoId) break;
          handleDoubleClickPhoto(photoId);
          // Auto-advance selection to next empty clip box if available
          window.setTimeout(() => {
            const curLayers = latestSheetRef.current.layers;
            const empties = curLayers
              .filter((l) => l.type === 'clip_box' && !l.clippedPhoto && l.visible)
              .sort((a, b) => {
                const rowDiff = Math.abs(a.y - b.y);
                if (rowDiff > Math.min(a.height, b.height) * 0.35) return a.y - b.y;
                return a.x - b.x;
              });
            if (empties.length > 0) {
              setSelectedLayerIds([empties[0].id]);
              setSelectedClipTarget('slot');
            }
          }, 40);
          break;
        }
        case 'batch_clip': {
          const pIds = Array.isArray(msg.photoIds) ? msg.photoIds.map(String) : [];
          const lIds = Array.isArray(msg.layerIds) ? msg.layerIds.map(String) : [];
          if (pIds.length === 0 || lIds.length === 0) break;
          setSelectedPhotoIds(new Set(pIds));
          setSelectedLayerIds(lIds);
          handleBatchClipSelectedPhotos(pIds, lIds);
          break;
        }
        case 'mark_photos_used': {
          const pIds = Array.isArray(msg.photoIds) ? msg.photoIds.map(String) : [];
          const used = Boolean(msg.used);
          if (pIds.length === 0) break;
          handleMarkPhotosUsed(pIds, used);
          setSelectedPhotoIds(new Set());
          break;
        }
        case 'fill_sheet': {
          const pIds = Array.isArray(msg.photoIds) ? msg.photoIds.map(String) : undefined;
          if (photoshopModeRef.current) {
            const ids = pIds && pIds.length > 0 ? pIds : Array.from(selectedPhotoIdsRef.current);
            const imagePaths = ids
              .map((id) => photosRef.current.find((p) => p.id === id))
              .filter((p): p is PhotoItem => Boolean(p && p.serverDir))
              .map((p) => `${p.serverDir}\\${p.name}`);
            if (imagePaths.length > 0) {
              void window.rapidElectron?.runPhotoshopCommand?.({
                cmd: 'fill_images',
                imagePaths,
              }).then((res) => {
                if (res?.ok) {
                  handleMarkPhotosUsed(ids, true);
                  pushToast(`Photoshop: Clipped ${res.usedPaths?.length || 0} images`, 'success');
                } else {
                  pushToast(res?.error || 'Photoshop Fill failed', 'warning');
                }
              });
            }
            break;
          }
          handleFillSheetFromSelectedPhotos(pIds);
          break;
        }
        case 'toggle_auto_clip': {
          const next = typeof msg.value === 'boolean' ? msg.value : !autoClipLayoutsRef.current;
          setAutoClipLayouts(next);
          pushToast(`Controller: Auto Clip ${next ? 'ON' : 'OFF'}`, 'info');
          break;
        }
        case 'apply_layout': {
          const layoutId = typeof msg.layoutId === 'string' ? msg.layoutId : '';
          const side =
            msg.side === 'left' || msg.side === 'right' || msg.side === 'center'
              ? msg.side
              : undefined;
          const useAutoClip =
            typeof msg.autoClip === 'boolean' ? msg.autoClip : autoClipLayoutsRef.current;
          const layout = layoutsRef.current.find((l) => l.id === layoutId);
          if (layout) {
            if (photoshopModeRef.current && layout.serverDir) {
              const imagePaths = useAutoClip
                ? Array.from(selectedPhotoIdsRef.current)
                    .map((id) => photosRef.current.find((p) => p.id === id))
                    .filter((p): p is PhotoItem => Boolean(p && p.serverDir))
                    .map((p) => `${p.serverDir}\\${p.name}`)
                : [];
              void window.rapidElectron?.runPhotoshopCommand?.({
                cmd: 'apply_layout',
                filePath: `${layout.serverDir}\\${layout.name}`,
                side: side === 'right' ? 'right' : 'left',
                autoClip: useAutoClip,
                imagePaths,
              }).then((res) => {
                if (res?.ok) pushToast(`Photoshop: Applied ${layout.name}`, 'success');
                else pushToast(res?.error || 'Photoshop layout apply failed', 'warning');
              });
              break;
            }
            void handleInsertLayout(layout, useAutoClip, side);
          } else {
            pushToast('Selected layout is no longer loaded.', 'warning');
          }
          break;
        }
        case 'open_psd': {
          const psdId = typeof msg.psdId === 'string' ? msg.psdId : '';
          const tpl = templatesRef.current.find((t) => t.id === psdId);
          if (tpl) {
            if (photoshopModeRef.current && tpl.serverDir) {
              void window.rapidElectron?.runPhotoshopCommand?.({
                cmd: 'open_psd',
                filePath: `${tpl.serverDir}\\${tpl.name}`,
              }).then((res) => {
                if (res?.ok) pushToast(`Photoshop: Opened ${tpl.name}`, 'success');
                else pushToast(res?.error || 'Failed to open PSD in Photoshop', 'warning');
              });
              break;
            }
            void handleSelectTemplate(tpl, { forceUntitled: true });
          } else {
            pushToast('Selected PSD template is no longer loaded.', 'warning');
          }
          break;
        }
        case 'drop_psd_on_sheet': {
          const psdId = typeof msg.psdId === 'string' ? msg.psdId : '';
          const tpl = templatesRef.current.find((t) => t.id === psdId);
          if (!tpl) {
            pushToast('Selected PSD template is no longer loaded.', 'warning');
            break;
          }
          void (async () => {
            try {
              let psdFile: File | null = tpl.file || null;
              if (!psdFile && tpl.handle) {
                psdFile = await tpl.handle.getFile();
              }
              if (!psdFile && tpl.fileUrl) {
                const resp = await fetch(tpl.fileUrl);
                if (!resp.ok) throw new Error('Could not read PSD file');
                const blob = await resp.blob();
                psdFile = new File([blob], tpl.name.endsWith('.psd') ? tpl.name : `${tpl.name}.psd`, {
                  type: 'image/vnd.adobe.photoshop',
                });
              }
              if (psdFile) {
                setPendingCanvasPsdDrop([psdFile]);
                pushToast(`Confirm placing "${tpl.name}" as layers on PC.`, 'info');
              } else {
                pushToast('Could not read PSD file bytes for placement.', 'error');
              }
            } catch (err) {
              pushToast(
                `Failed to load PSD: ${err instanceof Error ? err.message : String(err)}`,
                'error'
              );
            }
          })();
          break;
        }
        case 'delete_selected': {
          const reqIds = Array.isArray(msg.layerIds) ? msg.layerIds.map(String) : [];
          const activeIds = reqIds.length > 0 ? reqIds : selectedLayerIdsRef.current;
          const deleteMode = String(msg.deleteMode || 'auto');
          const curLayers = latestSheetRef.current.layers;
          if (activeIds.length === 0) {
            pushToast('Select a layer first to delete.', 'warning');
            break;
          }
          if (deleteMode !== 'layer' && activeIds.length === 1) {
            const target = curLayers.find((l) => l.id === activeIds[0]);
            if (target && target.type === 'clip_box' && target.clippedPhoto) {
              const removedPhotoId = target.clippedPhoto.photoId;
              mutateSheet(
                (prev) => ({
                  ...prev,
                  layers: prev.layers.map((l) =>
                    l.id === target.id ? { ...l, clippedPhoto: null } : l
                  ),
                }),
                true
              );
              releasePhotoIdsFromManualUsed([removedPhotoId]);
              setSelectedClipTarget('slot');
              if (cropEditLayerId === target.id) setCropEditLayerId(null);
              pushToast(`Controller: Cleared photo from "${target.name}" (box kept).`, 'info');
              break;
            }
          }
          const selSet = new Set(activeIds);
          const removedPhotoIds: string[] = [];
          for (const l of curLayers) {
            if (l.type === 'background' || !selSet.has(l.id)) continue;
            if (l.clippedPhoto?.photoId) removedPhotoIds.push(l.clippedPhoto.photoId);
            if (l.sourcePhotoId) removedPhotoIds.push(l.sourcePhotoId);
          }
          mutateSheet(
            (prev) => ({
              ...prev,
              layers: prev.layers.filter((l) => l.type === 'background' || !selSet.has(l.id)),
            }),
            true
          );
          releasePhotoIdsFromManualUsed(removedPhotoIds);
          setSelectedLayerIds([]);
          setSelectedClipTarget('slot');
          if (cropEditLayerId && selSet.has(cropEditLayerId)) setCropEditLayerId(null);
          pushToast(`Controller: Deleted ${activeIds.length} layer(s).`, 'info');
          break;
        }
        case 'toggle_smart_object': {
          const next =
            typeof msg.enabled === 'boolean' ? msg.enabled : !clipAsSmartObjectRef.current;
          setClipAsSmartObject(next);
          pushToast(`Controller: Smart Object clipping ${next ? 'ON' : 'OFF'}`, 'info');
          break;
        }
        case 'select_all_unused': {
          const unusedIds = photosRef.current
            .filter((p) => !usedPhotoIdsRef.current.has(p.id))
            .map((p) => p.id);
          setSelectedPhotoIds(new Set(unusedIds));
          pushToast(`Controller: Selected ${unusedIds.length} unused photo(s).`, 'info');
          break;
        }
        case 'clear_photo_selection': {
          setSelectedPhotoIds(new Set());
          break;
        }
        case 'move_used_to_folder': {
          void handleMoveUsedToFolder();
          break;
        }
        case 'move_selected_to_not_used': {
          if (Array.isArray(msg.photoIds) && msg.photoIds.length > 0) {
            setSelectedPhotoIds(new Set(msg.photoIds.map(String)));
            window.setTimeout(() => {
              void handleMoveSelectedToNotUsed();
            }, 25);
          } else {
            void handleMoveSelectedToNotUsed();
          }
          break;
        }
        default:
          break;
      }
    },
    [
      cropEditLayerId,
      handleBatchClipSelectedPhotos,
      handleDoubleClickPhoto,
      handleDropPhotoOnSlot,
      handleFillSheetFromSelectedPhotos,
      handleInsertLayout,
      handleMarkPhotosUsed,
      handleMoveSelectedToNotUsed,
      handleMoveUsedToFolder,
      handleSelectTemplate,
      mutateSheet,
      pushToast,
      releasePhotoIdsFromManualUsed,
    ]
  );

  const executeWorkspaceActionRef = useRef(executeWorkspaceAction);
  executeWorkspaceActionRef.current = executeWorkspaceAction;

  // Debounced compact sync (250ms, active only when a Mobile Controller client is connected)
  useEffect(() => {
    if (!phoneConnectedRef.current && !httpPhoneActiveRef.current) return;
    if (wsSyncTimerRef.current !== null) {
      window.clearTimeout(wsSyncTimerRef.current);
    }
    wsSyncTimerRef.current = window.setTimeout(() => {
      wsSyncTimerRef.current = null;
      pushControllerWorkspaceRef.current(false);
    }, 250);
    return () => {
      if (wsSyncTimerRef.current !== null) {
        window.clearTimeout(wsSyncTimerRef.current);
        wsSyncTimerRef.current = null;
      }
    };
  }, [sheet, photos, layouts, templates, selectedLayerIds, selectedPhotoIds, usedPhotoIds, clipAsSmartObject, autoClipLayouts, bgHistoryMeta]);

  // Unified Studio WebSocket + Offline HTTP Poll bridge so Mobile Controller works reliably over Local Wi-Fi / Hotspot
  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let pollTimer: number | null = null;
    let closedByCleanup = false;
    let lastSeq = 0;
    const seenCmdKeys = new Set<string>();

    const dispatchControllerMsg = (msg: Record<string, unknown>, fromPoll = false) => {
      if (typeof msg.seq === 'number' && Number.isFinite(msg.seq)) {
        if (msg.seq <= lastSeq && fromPoll) return;
        const seqKey = `seq:${msg.seq}`;
        if (seenCmdKeys.has(seqKey)) return;
        seenCmdKeys.add(seqKey);
        if (seenCmdKeys.size > 200) {
          const first = seenCmdKeys.values().next().value;
          if (first) seenCmdKeys.delete(first);
        }
        if (msg.seq > lastSeq) lastSeq = msg.seq;
      }

      const msgType = String(msg.t || '');
      if (msgType === 'phone_presence' || (msgType === 'state' && typeof msg.connectedCount === 'number')) {
        const wasConnected = phoneConnectedRef.current;
        const nowConnected = Number(msg.connectedCount || 0) > 0;
        phoneConnectedRef.current = nowConnected;
        if (!wasConnected && nowConnected) {
          pushControllerWorkspaceRef.current(true);
          setPhoneConnectTick((n) => n + 1);
        }
      } else if (msgType === 'voice' || msgType === 'studio_action' || msgType === 'canvas_cmd') {
        const rawText = String(msg.transcript || msg.text || '').trim();
        let resolvedAction = String(msg.action || '').trim();
        let resolvedCount = typeof msg.count === 'number' ? msg.count : undefined;
        let resolvedSide: 'left' | 'right' | undefined =
          msg.side === 'left' || msg.side === 'right' ? msg.side : undefined;

        // If phone couldn't match against rules (or user typed a phrase), match live against PC rules!
        if (!resolvedAction && rawText) {
          const pcRules = studioSettingsRef.current.voice?.commands || DEFAULT_VOICE_SETTINGS.commands;
          const pcMatch = matchVoiceCommand(rawText, pcRules);
          if (pcMatch) {
            resolvedAction = pcMatch.action;
            if (resolvedCount === undefined && typeof pcMatch.count === 'number') {
              resolvedCount = pcMatch.count;
            }
            if (!resolvedSide && (pcMatch.side === 'left' || pcMatch.side === 'right')) {
              resolvedSide = pcMatch.side;
            }
          }
        }

        if (resolvedAction) {
          executeVoiceCommandRef.current({
            action: resolvedAction,
            transcript: rawText || undefined,
            count: resolvedCount,
            side: resolvedSide,
            rounded: typeof msg.rounded === 'boolean' ? msg.rounded : undefined,
            stroke: typeof msg.stroke === 'boolean' ? msg.stroke : undefined,
            layoutId: typeof msg.layoutId === 'string' ? msg.layoutId : undefined,
          });
          showControllerToast(`Phone: ${rawText || resolvedAction.replace(/_/g, ' ')}`);
        }
      } else if (msgType === 'ws_action' && msg.action) {
        executeWorkspaceActionRef.current(msg);
        showControllerToast(`Phone Canvas: ${String(msg.action).replace(/_/g, ' ')}`);
      } else if (
        msgType === 'thumb_req' &&
        typeof msg.key === 'string' &&
        typeof msg.type === 'string' &&
        typeof msg.id === 'string'
      ) {
        enqueueThumbReqRef.current(msg.key, msg.type, msg.id);
      } else if (msgType === 'studio_layout' && Array.isArray(msg.items)) {
        const normalized = normalizeControllerStudioLayout(msg.items);
        setStudioSettings((prev) => {
          const next: StudioSettings = { ...prev, controllerStudioLayout: normalized };
          persistStudioSettings(next);
          return next;
        });
      }
    };

    const connect = () => {
      if (closedByCleanup) return;
      try {
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const url = `${proto}//${window.location.host}/ws/controller?role=studio`;
        ws = new WebSocket(url);
        studioWsRef.current = ws;
        ws.onopen = () => {
          syncControllerConfig(studioSettingsRef.current);
          if (phoneConnectedRef.current) {
            pushControllerWorkspaceRef.current(true);
          }
        };
        ws.onmessage = (ev) => {
          try {
            const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
            dispatchControllerMsg(msg, false);
          } catch {
            // ignore malformed frame
          }
        };
        ws.onclose = () => {
          phoneConnectedRef.current = false;
          if (studioWsRef.current === ws) studioWsRef.current = null;
          if (!closedByCleanup) {
            reconnectTimer = window.setTimeout(connect, 2500);
          }
        };
        ws.onerror = () => {
          try {
            ws?.close();
          } catch {
            // ignore
          }
        };
      } catch {
        if (!closedByCleanup) {
          reconnectTimer = window.setTimeout(connect, 3500);
        }
      }
    };

    // Offline hotspot safety net: poll server command ring buffer so dropped WS frames still execute
    const pollQueue = async () => {
      if (closedByCleanup) return;
      try {
        const res = await fetch(`/api/controller/poll?since=${lastSeq}`, { cache: 'no-store' });
        if (res.ok) {
          const data = (await res.json()) as {
            ok?: boolean;
            latestSeq?: number;
            phoneActive?: boolean;
            cmds?: Array<{ seq: number; msg?: Record<string, unknown> }>;
            commands?: Array<{ seq: number; payload?: Record<string, unknown> }>;
          };
          const wasHttpActive = httpPhoneActiveRef.current;
          const nowHttpActive = Boolean(data.phoneActive);
          httpPhoneActiveRef.current = nowHttpActive;
          if (!wasHttpActive && nowHttpActive) {
            pushControllerWorkspaceRef.current(true);
            setPhoneConnectTick((n) => n + 1);
          }
          const entries = Array.isArray(data.cmds)
            ? data.cmds.map((c) => ({ seq: c.seq, data: c.msg || {} }))
            : Array.isArray(data.commands)
            ? data.commands.map((c) => ({ seq: c.seq, data: c.payload || {} }))
            : [];
          if (entries.length > 0) {
            for (const entry of entries) {
              dispatchControllerMsg({ ...entry.data, seq: entry.seq }, true);
            }
          } else if (typeof data.latestSeq === 'number' && data.latestSeq > lastSeq) {
            lastSeq = data.latestSeq;
          }
        }
      } catch {
        // ignore offline poll blip
      } finally {
        if (!closedByCleanup) {
          pollTimer = window.setTimeout(() => void pollQueue(), 850);
        }
      }
    };

    connect();
    void pollQueue();
    return () => {
      closedByCleanup = true;
      if (studioWsRef.current === ws) studioWsRef.current = null;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (pollTimer !== null) window.clearTimeout(pollTimer);
      try {
        ws?.close();
      } catch {
        // ignore
      }
    };
  }, [persistStudioSettings, showControllerToast, syncControllerConfig]);

  // Optional PC/Laptop Mic SpeechRecognition (ONLY enabled when user explicitly turns it ON in Settings)
  useEffect(() => {
    const voiceCfg = studioSettings.voice;
    if (!voiceCfg?.enablePcMic) return;
    const SpeechRecCtor =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;
    if (!SpeechRecCtor) {
      pushToast('PC Mic speech recognition is not supported in this browser.', 'warning');
      return;
    }

    let stopped = false;
    const rec = new SpeechRecCtor() as {
      lang: string;
      continuous: boolean;
      interimResults: boolean;
      onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>>; resultIndex: number }) => void) | null;
      onend: (() => void) | null;
      onerror: (() => void) | null;
      start: () => void;
      stop: () => void;
    };
    rec.lang = voiceCfg.language || 'en-IN';
    rec.continuous = true;
    rec.interimResults = false;
    rec.onresult = (ev) => {
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        const transcript = res?.[0]?.transcript?.trim();
        if (!transcript) continue;
        const matched = matchVoiceCommand(
          transcript,
          voiceCfg.commands?.length ? voiceCfg.commands : DEFAULT_VOICE_SETTINGS.commands
        );
        if (matched) {
          executeVoiceCommandRef.current({
            action: matched.action,
            transcript: matched.transcript,
            count: matched.count,
            side: matched.side,
          });
        }
      }
    };
    rec.onend = () => {
      if (!stopped) {
        try {
          rec.start();
        } catch {
          // ignore restart collision
        }
      }
    };
    rec.onerror = () => {
      // let onend handle soft restart
    };
    try {
      rec.start();
    } catch {
      // ignore
    }

    return () => {
      stopped = true;
      try {
        rec.stop();
      } catch {
        // ignore
      }
    };
  }, [studioSettings.voice?.enablePcMic, studioSettings.voice?.language, studioSettings.voice?.commands, pushToast]);

  // Lightweight throttled 320px JPEG preview push (max once per 800ms, only while phone is actively connected)
  useEffect(() => {
    if (photoshopModeRef.current) return;
    if (!phoneConnectedRef.current && !httpPhoneActiveRef.current) return;
    if (!sheet || sheet.layers.length === 0) return;
    const elapsed = Date.now() - previewLastPushAtRef.current;
    const minInterval = photoshopModeRef.current ? 1000 : 800;
    const delay = phoneConnectTick > 0 && elapsed > minInterval ? 60 : Math.max(200, minInterval - elapsed);
    if (previewTimerRef.current !== null) {
      window.clearTimeout(previewTimerRef.current);
    }
    previewTimerRef.current = window.setTimeout(() => {
      previewTimerRef.current = null;
      if (!phoneConnectedRef.current && !httpPhoneActiveRef.current) return;
      previewLastPushAtRef.current = Date.now();
      void (async () => {
        try {
          const dataUrl = await renderSheetToDataUrl(sheet, 320);
          const img = new Image();
          img.decoding = 'async';
          img.src = dataUrl;
          await new Promise<void>((resolve) => {
            img.onload = () => resolve();
            img.onerror = () => resolve();
          });
          if (!img.naturalWidth || !img.naturalHeight) return;
          const scale = Math.min(1, 320 / Math.max(img.naturalWidth, img.naturalHeight));
          const c = document.createElement('canvas');
          c.width = Math.max(2, Math.round(img.naturalWidth * scale));
          c.height = Math.max(2, Math.round(img.naturalHeight * scale));
          const ctx = c.getContext('2d');
          if (!ctx) return;
          ctx.drawImage(img, 0, 0, c.width, c.height);
          const jpeg = c.toDataURL('image/jpeg', 0.5);
          c.width = 0;
          c.height = 0;
          if (jpeg.length < 280000) {
            void fetch('/api/controller/preview', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ jpeg }),
            }).catch(() => {});
          }
        } catch {
          // ignore preview errors
        }
      })();
    }, delay);
    return () => {
      if (previewTimerRef.current !== null) {
        window.clearTimeout(previewTimerRef.current);
        previewTimerRef.current = null;
      }
    };
  }, [sheet, phoneConnectTick]);

  // Detachable Full Images Window ("Split THIS") with live bidirectional sync
  const handleSplitImagesWindow = useCallback(async () => {
    if (window.rapidElectron?.openSplitImagesWindow) {
      await window.rapidElectron.openSplitImagesWindow();
      setIsImagesDetached(true);
      return;
    }
    pushToast('Detachable Images window works in the desktop (.exe) app.', 'info');
  }, [pushToast]);

  const handleDockImagesWindow = useCallback(async () => {
    if (window.rapidElectron?.closeSplitImagesWindow) {
      await window.rapidElectron.closeSplitImagesWindow();
    }
    setIsImagesDetached(false);
  }, []);

  const buildSplitPayload = useCallback((): SplitImagesPayload => {
    const tc = resolveActiveThemeColors(studioSettings);
    return {
      photos: photos.map((p) => ({
        id: p.id,
        name: p.name,
        src: p.src,
        thumbnailSrc: p.thumbnailSrc,
        width: p.width,
        height: p.height,
        isPortrait: p.isPortrait,
        isHighlight: p.isHighlight,
        size: p.size,
        lastModified: p.lastModified,
      })),
      selectedPhotoIds: Array.from(selectedPhotoIds),
      usedPhotoIds: Array.from(usedPhotoIds),
      photoFolderName,
      clipAsSmartObject,
      isMoving,
      thumbSize,
      selectedLayerCount: selectedLayerIds.length,
      themeVars: {
        '--t-bg': tc.bg,
        '--t-panel': tc.panel,
        '--t-panel-alt': tc.panelAlt,
        '--t-panel-elevated': tc.panelElevated,
        '--t-canvas-bg': tc.canvasBg,
        '--t-border': tc.border,
        '--t-text': tc.text,
        '--t-text-muted': tc.textMuted,
        '--t-accent': tc.accent,
        '--t-dot': tc.dot,
      },
    };
  }, [
    clipAsSmartObject,
    isMoving,
    photoFolderName,
    photos,
    selectedLayerIds.length,
    selectedPhotoIds,
    studioSettings,
    thumbSize,
    usedPhotoIds,
  ]);

  const splitChannelRef = useRef<BroadcastChannel | null>(null);
  const splitPayloadRef = useRef<SplitImagesPayload | null>(null);
  splitPayloadRef.current = buildSplitPayload();

  // Push live state updates to the detached Images window whenever anything changes
  useEffect(() => {
    const payload = splitPayloadRef.current;
    if (!payload) return;
    if (isImagesDetached && window.rapidElectron?.sendSplitImagesState) {
      window.rapidElectron.sendSplitImagesState(payload);
    }
    try {
      if (isImagesDetached && splitChannelRef.current) {
        splitChannelRef.current.postMessage({ type: 'state', payload });
      }
    } catch {
      // ignore BroadcastChannel clone errors
    }
  }, [
    clipAsSmartObject,
    isImagesDetached,
    isMoving,
    photoFolderName,
    photos,
    selectedLayerIds.length,
    selectedPhotoIds,
    studioSettings,
    thumbSize,
    usedPhotoIds,
  ]);

  // Listen for actions from the detached Images window + auto re-dock on close
  useEffect(() => {
    const handleAction = (raw: unknown) => {
      const action = raw as SplitImagesAction | null;
      if (!action || typeof action !== 'object') return;
      switch (action.type) {
        case 'request-state': {
          const payload = splitPayloadRef.current;
          if (!payload) return;
          if (window.rapidElectron?.sendSplitImagesState) {
            window.rapidElectron.sendSplitImagesState(payload);
          }
          try {
            splitChannelRef.current?.postMessage({ type: 'state', payload });
          } catch {
            // ignore
          }
          break;
        }
        case 'open-folder':
          void handleOpenPhotosFolder();
          break;
        case 'select':
          handleSelectPhoto(action.id, action.mode);
          break;
        case 'double-click':
          handleDoubleClickPhoto(action.id);
          break;
        case 'batch-clip':
          handleBatchClipSelectedPhotos(action.ids);
          break;
        case 'mark-used':
          handleMarkPhotosUsed(action.ids, action.used);
          break;
        case 'move-used':
          void handleMoveUsedToFolder();
          break;
        case 'move-not-used':
          void handleMoveSelectedToNotUsed();
          break;
        case 'select-unused':
          setSelectedPhotoIds(
            new Set(photos.filter((p) => !usedPhotoIds.has(p.id)).map((p) => p.id))
          );
          break;
        case 'clear-selection':
          setSelectedPhotoIds(new Set());
          break;
        case 'toggle-smart':
          setClipAsSmartObject(action.val);
          break;
        case 'thumb-size':
          setThumbSize(action.size);
          break;
        default:
          break;
      }
    };

    const unsubAction = window.rapidElectron?.onSplitImagesAction?.(handleAction);
    const unsubClosed = window.rapidElectron?.onSplitImagesClosed?.(() => {
      setIsImagesDetached(false);
    });

    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel('rapid-split-images');
      splitChannelRef.current = bc;
      bc.onmessage = (ev) => {
        if (ev.data?.type === 'action') handleAction(ev.data.action);
      };
    } catch {
      splitChannelRef.current = null;
    }

    return () => {
      unsubAction?.();
      unsubClosed?.();
      try {
        bc?.close();
      } catch {
        // ignore
      }
      splitChannelRef.current = null;
    };
  }, [
    handleBatchClipSelectedPhotos,
    handleDoubleClickPhoto,
    handleMarkPhotosUsed,
    handleMoveSelectedToNotUsed,
    handleMoveUsedToFolder,
    handleOpenPhotosFolder,
    handleSelectPhoto,
    photos,
    usedPhotoIds,
  ]);

  // Real Photoshop Full-App Close Guard (Electron window X, Alt+F4, File -> Exit, beforeunload)
  const cancelAppExit = useCallback(() => {
    setIsAppExitFlow(false);
    setExitQueue([]);
    setClosePromptDocId(null);
  }, []);

  const advanceExitAfterDoc = useCallback((handledDocId: string) => {
    setDocs((prev) =>
      prev.map((d) => (d.id === handledDocId ? { ...d, isDirty: false } : d))
    );
    const remaining = exitQueueRef.current.filter((id) => {
      if (id === handledDocId) return false;
      const doc = docsRef.current.find((d) => d.id === id);
      return Boolean(doc && doc.isDirty);
    });
    setExitQueue(remaining);
    if (remaining.length > 0) {
      setShowHome(false);
      setActiveDocId(remaining[0]);
      setClosePromptDocId(remaining[0]);
    } else {
      setIsAppExitFlow(false);
      setClosePromptDocId(null);
      if (window.rapidElectron?.confirmExit) {
        window.rapidElectron.confirmExit();
      } else {
        pushToast('All sheets handled. You can now close the browser tab.', 'success');
      }
    }
  }, [pushToast]);

  const handleRequestExitApp = useCallback(() => {
    const dirtyIds = docsRef.current.filter((d) => d.isDirty).map((d) => d.id);
    if (dirtyIds.length === 0) {
      if (window.rapidElectron?.confirmExit) {
        window.rapidElectron.confirmExit();
      } else {
        pushToast('No unsaved changes. You can close this browser tab safely.', 'info');
      }
      return;
    }
    setShowHome(false);
    setIsAppExitFlow(true);
    setExitQueue(dirtyIds);
    setActiveDocId(dirtyIds[0]);
    setClosePromptDocId(dirtyIds[0]);
  }, [pushToast]);

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (docsRef.current.some((d) => d.isDirty)) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    const unsubClose = window.rapidElectron?.onCloseRequested?.(() => {
      handleRequestExitApp();
    });
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      unsubClose?.();
    };
  }, [handleRequestExitApp]);

  useEffect(() => {
    return () => {
      if (shareCopiedTimerRef.current !== null) {
        window.clearTimeout(shareCopiedTimerRef.current);
      }
    };
  }, []);

  // Memoized callbacks passed to React.memo(CanvasEditor) to prevent unrelated re-renders
  const handleCanvasOpenBrushPopup = useCallback((x: number, y: number) => {
    setBrushPopup({ open: true, x, y });
  }, []);
  const handleCanvasAddGuide = useCallback(
    (orientation: 'v' | 'h', position: number) => {
      mutateSheet(
        (prev) => ({
          ...prev,
          guides: [...prev.guides, { id: `g-${Date.now()}`, orientation, position }],
        }),
        false
      );
    },
    [mutateSheet]
  );
  const handleCanvasUpdateGuide = useCallback(
    (id: string, position: number) => {
      mutateSheet(
        (prev) => ({
          ...prev,
          guides: prev.guides.map((g) => (g.id === id ? { ...g, position } : g)),
        }),
        false
      );
    },
    [mutateSheet]
  );
  const handleCanvasRemoveGuide = useCallback(
    (id: string) => {
      mutateSheet(
        (prev) => ({ ...prev, guides: prev.guides.filter((g) => g.id !== id) }),
        false
      );
    },
    [mutateSheet]
  );
  const handleCanvasOpenContextMenu = useCallback(
    (x: number, y: number, layerId: string | null, stackedIds: string[]) => {
      setContextMenu({ visible: true, x, y, layerId, stackedLayerIds: stackedIds });
    },
    []
  );
  const handleCanvasDropAsset = useCallback(
    (asset: StudioAsset, x: number, y: number, targetLayerId?: string | null) => {
      void handleApplyAsset(asset, x, y, targetLayerId);
    },
    [handleApplyAsset]
  );
  const handleCanvasDropExternalPsd = useCallback(
    (files: File[]) => {
      void handleDropExternalPsd(files, true);
    },
    [handleDropExternalPsd]
  );
  const handleCanvasDropPsdOnActive = useCallback((files: File[]) => {
    setPendingCanvasPsdDrop(files);
  }, []);
  const handleCanvasDropFilesOnTabBar = useCallback(
    (files: File[]) => {
      void handleDropFilesOnTabBar(files);
    },
    [handleDropFilesOnTabBar]
  );
  const handleCanvasZoomStep = useCallback((delta: number) => {
    setZoomMode('custom');
    setZoomPercent((prev) => Math.max(15, Math.min(400, prev + delta)));
  }, []);
  const handleCanvasZoomAt = useCallback((nextPercent: number) => {
    setZoomMode('custom');
    setZoomPercent(nextPercent);
  }, []);
  const handleCanvasSaveSmartObject = useCallback(
    (docId: string) => {
      void handleSaveSmartObject(docId);
    },
    [handleSaveSmartObject]
  );
  const handleCanvasChangeSelectionPath = useCallback((pts: SelectionPoint[] | null) => {
    setSelectionPath(pts);
    if (!pts) {
      setActiveSelectionMask(null);
      setSelectionFeather(0);
    }
  }, []);
  const handleCanvasFillSelection = useCallback(() => {
    void handleFillSelectionWithForeground();
  }, [handleFillSelectionWithForeground]);
  const handleCanvasPatchTransfer = useCallback(
    (layerId: string, pts: SelectionPoint[], dx: number, dy: number) => {
      void handleApplyPatchTransfer(layerId, pts, dx, dy);
    },
    [handleApplyPatchTransfer]
  );
  const handleCanvasSpotHeal = useCallback(
    (layerId: string, pts: SelectionPoint[], radius: number) => {
      void handleApplySpotHeal(layerId, pts, radius);
    },
    [handleApplySpotHeal]
  );
  const handleCanvasInvertSelection = useCallback(() => {
    pushToast('Selection inverted.', 'info');
  }, [pushToast]);
  const handleCanvasLayerViaCut = useCallback(() => {
    handleDuplicateSelected();
    pushToast('Layer via Cut created.', 'info');
  }, [handleDuplicateSelected, pushToast]);
  const handleCanvasOpenFillDialog = useCallback(() => setFillModalOpen(true), []);
  const handleCanvasOpenStrokeDialog = useCallback(() => setStrokeModalOpen(true), []);
  const handleCanvasChangeBrushSettings = useCallback((patch: Partial<BrushSettings>) => {
    setBrushSettings((prev) => ({ ...prev, ...patch }));
  }, []);
  const handleCanvasEditSmartObject = useCallback(
    (layerId: string) => {
      const target = latestSheetRef.current.layers.find((l) => l.id === layerId);
      if (!target) return;
      if (target.type === 'clip_box' && target.clippedPhoto) {
        void handleOpenSmartObject(target.id, 'clip_photo');
      } else {
        void handleOpenSmartObject(target.id, 'image');
      }
    },
    [handleOpenSmartObject]
  );
  const handleCanvasRasterizeSmartObject = useCallback(
    (layerId: string) => {
      mutateSheet(
        (prev) => ({
          ...prev,
          layers: prev.layers.map((l) => {
            if (l.id !== layerId) return l;
            if (l.type === 'clip_box' && l.clippedPhoto) {
              return {
                ...l,
                clippedPhoto: { ...l.clippedPhoto, isSmartObject: false },
              };
            }
            return { ...l, isSmartObject: false, smartObjectData: undefined };
          }),
        }),
        true
      );
      pushToast('Smart Object rasterized to normal editable layer.', 'success');
    },
    [mutateSheet, pushToast]
  );
  const handleCanvasRubberBandSelect = useCallback(
    (ids: string[], mode: 'replace' | 'add' | 'subtract') => {
      setActiveGroupKey(null);
      setActiveGroupIds([]);
      if (mode === 'replace') {
        setSelectedLayerIds(ids);
        setCanvasMarqueeIds(ids);
      } else if (mode === 'add') {
        setSelectedLayerIds((prev) => {
          const next = Array.from(new Set([...prev, ...ids]));
          setCanvasMarqueeIds(next);
          return next;
        });
      } else {
        const rm = new Set(ids);
        setSelectedLayerIds((prev) => {
          const next = prev.filter((id) => !rm.has(id));
          setCanvasMarqueeIds(next);
          return next;
        });
      }
    },
    []
  );

  const contextLayer = sheet.layers.find((l) => l.id === contextMenu.layerId) || null;
  const stackedLayers = contextMenu.stackedLayerIds
    .map((id) => sheet.layers.find((l) => l.id === id))
    .filter(Boolean) as AlbumLayer[];

  if (showSplash) {
    return (
      <SplashScreen
        open={true}
        themeColors={activeThemeColors}
        onComplete={() => setShowSplash(false)}
      />
    );
  }

  if (showHome) {
    return (
      <>
        <HomeScreen
          themeColors={activeThemeColors}
          onOpenWorkshop={() => {
            if (photoshopMode) {
              clearImageDecodeCache();
              void refreshRapidWorkPsds();
              void window.rapidElectron?.enterPhotoshopMode?.({
                exePath: studioSettingsRef.current.photoshopExePath,
              });
            }
            setShowHome(false);
          }}
          onDropFilesOnWorkshop={(files) => {
            setShowHome(false);
            void handleDropFilesOnTabBar(files);
          }}
          onOpenSystemAutoAlbum={() => setSystemAutoAlbumOpen(true)}
          onOpenPdfConverter={() => setPdfConverterOpen(true)}
          onOpenPassportPhoto={() => setPassportPhotoOpen(true)}
          photoshopModeEnabled={photoshopMode}
          onTogglePhotoshopMode={handleTogglePhotoshopMode}
        />

        <ErrorBoundary
          title="System Auto Album hit an error"
          onClose={() => setSystemAutoAlbumOpen(false)}
          resetKey={systemAutoAlbumOpen}
        >
          <SystemAutoAlbumModal
            open={systemAutoAlbumOpen}
            photos={systemAutoPhotos}
            photoFolderName={systemAutoFolderName}
            photoFolderPath={systemAutoFolderPath}
            loadedLayouts={autoLayouts}
            hasSettingsAutoLayoutsPath={Boolean(studioSettings.defaultPaths.autoLayouts?.trim())}
            backgroundAssets={assets.filter((a) => a.category === 'backgrounds')}
            hasSettingsBgPath={Boolean(studioSettings.defaultPaths.backgrounds?.trim())}
            clipAsSmartObject={clipAsSmartObject}
            curatedLayoutNames={studioSettings.systemAutoAlbumCuratedLayouts}
            onLoadPhotosFolder={() => void handleOpenSystemAutoPhotosFolder()}
            onLoadAutoLayoutsFolder={(saveToSettings) =>
              void handleOpenAutoLayoutsFolder(saveToSettings)
            }
            onLoadBackgroundsFolder={(saveToSettings) =>
              void handleOpenAssetsFolder('backgrounds', saveToSettings)
            }
            onCompletedAlbum={handleSystemAlbumCompleted}
            onStartManualSession={startManualAutoAlbumSession}
            onOpenLazySheets={handleOpenLazySheets}
            onUpdateThumbUrl={handleUpdateSystemAutoThumbUrl}
            onMovePlacedPhotosToUsed={handleMoveSystemAutoPlacedPhotosToUsed}
            onClose={() => setSystemAutoAlbumOpen(false)}
          />
        </ErrorBoundary>

        <PdfConverterModal
          open={pdfConverterOpen}
          onClose={() => setPdfConverterOpen(false)}
        />

        <ErrorBoundary
          title="Passport Photo Generator hit an error"
          onClose={() => setPassportPhotoOpen(false)}
          resetKey={passportPhotoOpen}
        >
          <PassportPhotoModal
            open={passportPhotoOpen}
            onClose={() => setPassportPhotoOpen(false)}
            onOpenInStudio={handleOpenPassportSheetInStudio}
          />
        </ErrorBoundary>
        <FolderBrowserModal
          open={folderModal.open}
          title={folderModal.title}
          mode={
            folderModal.mode === 'layouts'
              ? 'psds'
              : folderModal.mode === 'system_photos'
              ? 'photos'
              : folderModal.mode
          }
          onClose={() => setFolderModal((prev) => ({ ...prev, open: false }))}
          onSelectPath={async (dirPath) => {
            if (folderModal.mode === 'photos') {
              await loadServerPhotosDir(dirPath, true);
            } else if (folderModal.mode === 'system_photos') {
              await loadSystemAutoPhotosDir(dirPath);
            } else if (folderModal.mode === 'psds') {
              await loadServerPsdsDir(dirPath);
            } else if (folderModal.mode === 'layouts') {
              await loadServerLayoutsDir(dirPath);
            } else if (folderModal.mode === 'assets' && folderModal.assetCategory) {
              await loadAssetsCategoryFromDir(folderModal.assetCategory, dirPath, true, true);
              if (autoAlbumSaveBgRef.current) {
                setStudioSettings((prev) => {
                  const next: StudioSettings = {
                    ...prev,
                    defaultPaths: {
                      ...prev.defaultPaths,
                      [folderModal.assetCategory!]: dirPath,
                    },
                  };
                  persistStudioSettings(next);
                  return next;
                });
              }
            }
          }}
        />
      </>
    );
  }

  const anyPsModalOpen =
    sheetSizeOpen ||
    settingsOpen ||
    systemAutoAlbumOpen ||
    mobileControllerOpen ||
    exportModalOpen ||
    workRecordsOpen ||
    pdfConverterOpen ||
    passportPhotoOpen ||
    closePromptDocId !== null;

  return (
    <div
      className={`h-screen w-screen overflow-hidden flex flex-col text-[#E4E4E7] ${
        photoshopMode ? 'photoshop-mode-transparent-shell bg-transparent' : 'bg-[#0D0D0F]'
      }`}
      onPointerMove={
        photoshopMode
          ? (e) => {
              if (anyPsModalOpen) {
                if (psIgnoreMouseRef.current) {
                  psIgnoreMouseRef.current = false;
                  void window.rapidElectron?.setIgnoreMouseEvents?.(false);
                }
                return;
              }
              if (psMouseRafRef.current !== null) return;
              const cx = e.clientX;
              const cy = e.clientY;
              psMouseRafRef.current = requestAnimationFrame(() => {
                psMouseRafRef.current = null;
                const el = document.elementFromPoint(cx, cy) as HTMLElement | null;
                const passThrough = Boolean(el?.closest?.('[data-ps-passthrough="1"]'));
                if (passThrough !== psIgnoreMouseRef.current) {
                  psIgnoreMouseRef.current = passThrough;
                  void window.rapidElectron?.setIgnoreMouseEvents?.(passThrough);
                }
              });
            }
          : undefined
      }
    >
      <StudioTooltip enabled={studioSettings.showTooltips !== false} />
      {/* Photoshop-style 2-row Top Menu & Tool Options Bar */}
      <TopToolbar
        spec={sheet.spec}
        tool={tool}
        brushSettings={brushSettings}
        selectedLayer={selectedLayer}
        canUndo={historyPast.length > 0}
        canRedo={historyFuture.length > 0}
        zoomMode={zoomMode}
        zoomPercent={zoomPercent}
        showGuides={showGuides}
        showRulers={showRulers}
        isExporting={isExporting}
        onSelectTool={setTool}
        onChangeBrush={(patch) => setBrushSettings((prev) => ({ ...prev, ...patch }))}
        onOpenBrushPopup={() =>
          setBrushPopup({ open: true, x: window.innerWidth / 2 - 120, y: 120 })
        }
        onUpdateLayer={handleUpdateLayer}
        onAlignLayer={handleAlignLayer}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onOpenPhotosFolder={handleOpenPhotosFolder}
        onOpenPsdFolder={handleOpenPsdFolder}
        onCreateNewPsd={() => {
          setSheetModalMode('new');
          setSheetSizeOpen(true);
        }}
        onAddClipBox={handleAddClipBox}
        onAddDecorBox={handleAddDecorBox}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenSheetSize={() => {
          setSheetModalMode('resize');
          setSheetSizeOpen(true);
        }}
        onOpenHueSat={() => {
          const target = selectedLayerIds.length
            ? sheet.layers.find((l) => l.id === selectedLayerIds[selectedLayerIds.length - 1])
            : null;
          if (!target || target.type === 'background') {
            pushToast('Select a layer first to adjust Hue/Saturation.', 'info');
            return;
          }
          setHueSatModal({
            open: true,
            layerId: target.id,
            orig: target.hueSat
              ? { ...target.hueSat }
              : { hue: 0, saturation: 0, lightness: 0, colorize: false },
          });
        }}
        onToggleGuides={() => setShowGuides((v) => !v)}
        onToggleGuidesLocked={() => setGuidesLocked((v) => !v)}
        onToggleSnap={() => setSnapEnabled((v) => !v)}
        guidesLocked={guidesLocked}
        snapEnabled={snapEnabled}
        selectionCombineOp={selectionCombineOp}
        selectionFeather={selectionFeather}
        onChangeSelectionOp={setSelectionCombineOp}
        onChangeSelectionFeather={setSelectionFeather}
        onToggleRulers={() => setShowRulers((v) => !v)}
        onOpenNewGuideDialog={() => setNewGuideModalOpen(true)}
        onApplyAlbumSheetGuides={() => {
          const w = sheet.spec.workWidth;
          const h = sheet.spec.workHeight;
          const margin = Math.round(sheet.spec.dpi * 0.5);
          mutateSheet(
            (prev) => ({
              ...prev,
              guides: [
                { id: `ag-l-${Date.now()}`, orientation: 'v', position: margin },
                { id: `ag-r-${Date.now()}`, orientation: 'v', position: w - margin },
                { id: `ag-c-${Date.now()}`, orientation: 'v', position: Math.round(w / 2) },
                { id: `ag-t-${Date.now()}`, orientation: 'h', position: margin },
                { id: `ag-b-${Date.now()}`, orientation: 'h', position: h - margin },
              ],
            }),
            false
          );
          setShowGuides(true);
          pushToast('Applied Album Sheet Guides (0.5" margin + 50% center crease).', 'success');
        }}
        onAddGuide={(orientation) => {
          const pos =
            orientation === 'v'
              ? Math.round(sheet.spec.workWidth / 2)
              : Math.round(sheet.spec.workHeight / 2);
          mutateSheet(
            (prev) => ({
              ...prev,
              guides: [
                ...prev.guides,
                { id: `g-${Date.now()}`, orientation, position: pos },
              ],
            }),
            false
          );
          setShowGuides(true);
        }}
        onClearGuides={() => mutateSheet((prev) => ({ ...prev, guides: [] }), false)}
        onApplyMarginGuides={handleApplyMarginGuides}
        onAddCaption={handleAddCaption}
        onZoomFit={() => setZoomMode('fit')}
        onZoom100={() => {
          setZoomMode('custom');
          setZoomPercent(100);
        }}
        onZoomStep={(delta) => {
          setZoomMode('custom');
          setZoomPercent((prev) => Math.max(10, Math.min(1600, prev + delta)));
        }}
        onShuffleRefit={handleShuffleRefit}
        onAddText={handleAddTextLayer}
        onSavePsd={() => {
          const activeDoc = docsRef.current.find((d) => d.id === activeDocIdRef.current);
          if (activeDoc?.smartObjectSource) {
            void handleSaveSmartObject(activeDoc.id);
          } else {
            void handleSaveActivePsd(false);
          }
        }}
        onSaveAsPsd={() => void handleSaveActivePsd(true)}
        hasActiveDoc={docs.length > 0}
        onExportPsd={handleExportPsd}
        onExportJpg={handleExportJpg}
        autoSelect={autoSelect}
        autoSelectTarget={autoSelectTarget}
        onChangeAutoSelect={setAutoSelect}
        onChangeAutoSelectTarget={setAutoSelectTarget}
        wandOptions={wandOptions}
        onChangeWandOptions={(patch) => setWandOptions((prev) => ({ ...prev, ...patch }))}
        onSelectSubject={() => void handleSelectSubject()}
        onOpenSearchRecords={() => setWorkRecordsOpen(true)}
        onOpenAutoAlbum={() => setSystemAutoAlbumOpen(true)}
        onSharePreview={() => void handleSharePreview()}
        isSharingPreview={isSharingPreview}
        justCopiedShare={justCopiedShare}
        onOpenMobileController={() => setMobileControllerOpen(true)}
        onGoHome={() => setShowHome(true)}
        onRequestExitApp={handleRequestExitApp}
        shapeOptions={shapeOptions}
        onChangeShapeOptions={(patch) => setShapeOptions((prev) => ({ ...prev, ...patch }))}
        photoshopMode={photoshopMode}
        onExitPhotoshopMode={() => {
          setPhotoshopMode(false);
          psIgnoreMouseRef.current = false;
          void window.rapidElectron?.setIgnoreMouseEvents?.(false);
          void window.rapidElectron?.exitPhotoshopMode?.();
          pushToast('Exited Photoshop Mode', 'info');
        }}
        rapidWorkPsds={rapidWorkPsds}
        onRefreshRapidWorkPsds={() => void refreshRapidWorkPsds()}
        onOpenRapidWorkPsdInPhotoshop={(psdPath, name) => {
          void window.rapidElectron?.runPhotoshopCommand?.({
            cmd: 'open_psd',
            filePath: psdPath,
          }).then((res) => {
            if (res?.ok) pushToast(`Photoshop: Opened ${name}`, 'success');
            else pushToast(res?.error || `Could not open ${name} in Photoshop`, 'warning');
          });
        }}
      />

      {/* Main Split: Left Column (Canvas + Bottom Dock) | FULL-HEIGHT Right Sidebar */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Left Column: Tool Rail + Canvas on top, Bottom Dock flush underneath (NOT full-width!) */}
        <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
          <div className="flex-1 min-h-0 flex overflow-hidden relative">
            {!photoshopMode && !fullscreenClean && !leftCollapsed && (
              <LeftToolRail
                tool={tool}
                showGuides={showGuides}
                showRulers={showRulers}
                foregroundColor={brushSettings.color}
                backgroundColor={backgroundColor}
                onSelectTool={setTool}
                onToggleGuides={() => setShowGuides((v) => !v)}
                onToggleRulers={() => setShowRulers((v) => !v)}
                onOpenSheetSize={() => {
                  setSheetModalMode('resize');
                  setSheetSizeOpen(true);
                }}
                onAddDecorBox={handleAddDecorBox}
                onChangeForegroundColor={handlePickColor}
                onChangeBackgroundColor={setBackgroundColor}
                onSwapColors={handleSwapColors}
                onResetColors={handleResetColors}
              />
            )}
            {!photoshopMode && !fullscreenClean && (
              <button
                type="button"
                onClick={() => setLeftCollapsed((v) => !v)}
                title={leftCollapsed ? 'Expand Tools Rail' : 'Collapse Tools Rail'}
                className="w-2.5 shrink-0 bg-[#1E1E1E] hover:bg-[#3A3A40] border-r border-white/10 text-[9px] text-zinc-400 flex items-center justify-center cursor-pointer select-none"
              >
                {leftCollapsed ? '▸' : '◂'}
              </button>
            )}

            <div
              className={`relative flex-1 min-w-0 min-h-0 flex flex-col ${
                photoshopMode ? 'bg-transparent' : ''
              }`}
            >
              {photoshopMode ? (
                <div
                  data-ps-passthrough="1"
                  className="flex-1 min-h-0 w-full bg-transparent flex items-end justify-center pb-3 select-none"
                >
                  <div className="pointer-events-none px-3 py-1 rounded-full bg-[#001E36]/80 border border-[#31A8FF]/40 text-[10.5px] font-medium text-[#7dd3fc] backdrop-blur-sm">
                    Photoshop Mode Active — Center click-through to Adobe Photoshop 2025 (Ctrl+N = New Sheet Dialog)
                  </div>
                </div>
              ) : (
              <CanvasEditor
                sheet={sheet}
                openDocs={openDocsTabs}
                activeDocId={sheet.id}
                hasPsdContent={
                  Boolean(sheet.templateId) || sheet.layers.some((l) => l.type !== 'background')
                }
                tool={tool}
                brushSettings={brushSettings}
                zoomMode={zoomMode}
                zoomPercent={zoomPercent}
                selectedLayerIds={selectedLayerIds}
                selectedClipTarget={selectedClipTarget}
                cropEditLayerId={cropEditLayerId}
                showGuides={showGuides}
                showRulers={showRulers}
                onSwitchDoc={handleSwitchDoc}
                onCloseDoc={handleCloseDoc}
                onSelectLayer={handleSelectLayerCanvas}
                onEnterCropEdit={setCropEditLayerId}
                onUpdateLayer={handleUpdateLayer}
                onMoveLayersBatch={handleMoveLayersBatch}
                onCommitHistory={commitHistoryNow}
                onAddBrushStroke={handleAddBrushStroke}
                onAddMaskBrushStroke={handleAddMaskBrushStroke}
                onOpenBrushPopup={handleCanvasOpenBrushPopup}
                onAddGuide={handleCanvasAddGuide}
                onUpdateGuide={handleCanvasUpdateGuide}
                onRemoveGuide={handleCanvasRemoveGuide}
                onOpenContextMenu={handleCanvasOpenContextMenu}
                onDropPhotoOnSlot={handleDropPhotoOnSlot}
                onDropExternalImageOnSlot={handleDropExternalImageOnSlot}
                onDropPhotoOnBrushLayer={handleDropPhotoOnBrushLayer}
                onDropPhotoNewLayer={handleDropPhotoNewLayer}
                onDropExternalImage={handleDropExternalImage}
                onDropAssetOnCanvas={handleCanvasDropAsset}
                onDropExternalPsd={handleCanvasDropExternalPsd}
                onDropPsdOnActiveCanvas={handleCanvasDropPsdOnActive}
                onDropFilesOnTabBar={handleCanvasDropFilesOnTabBar}
                onOpenPsdFolder={handleOpenPsdFolder}
                onOpenPhotosFolder={handleOpenPhotosFolder}
                onZoomStep={handleCanvasZoomStep}
                onZoomAt={handleCanvasZoomAt}
                photosById={photosById}
                assetsById={assetsById}
                activeGroupIds={activeGroupIds}
                activeGroupKey={activeGroupKey}
                transformSyncNonce={transformSyncNonce}
                onTransformGroup={handleTransformGroup}
                pfixInteractiveTool={pfixInteractiveTool}
                pfixBrushSize={pfixBrushSize}
                pfixBrushFeather={pfixBrushFeather}
                onPFixHealPatch={handlePFixHealPatch}
                onPFixBgStroke={handlePFixBgStroke}
                onPickColor={handlePickColor}
                isSmartObjectDoc={Boolean(sheet.smartObjectSource)}
                onSaveSmartObject={handleCanvasSaveSmartObject}
                selectionPath={selectionPath}
                onChangeSelectionPath={handleCanvasChangeSelectionPath}
                activeSelectionMask={activeSelectionMask}
                onChangeSelectionMask={setActiveSelectionMask}
                onLiveMaskThumb={handleLiveMaskThumb}
                selectionFeather={selectionFeather}
                onChangeSelectionFeather={setSelectionFeather}
                onFillSelection={handleCanvasFillSelection}
                onApplyPatchTransfer={handleCanvasPatchTransfer}
                onApplySpotHeal={handleCanvasSpotHeal}
                guidesLocked={guidesLocked}
                snapEnabled={snapEnabled}
                previewBlendMode={previewBlendMode}
                soloMaskLayerId={soloMaskLayerId}
                rubylithVisible={rubylithVisible}
                selectionCombineOp={selectionCombineOp}
                onChangeSelectionCombineOp={setSelectionCombineOp}
                onInvertSelection={handleCanvasInvertSelection}
                onLayerViaCopy={handleDuplicateSelected}
                onLayerViaCut={handleCanvasLayerViaCut}
                onOpenFillDialog={handleCanvasOpenFillDialog}
                onOpenStrokeDialog={handleCanvasOpenStrokeDialog}
                onEnterFreeTransform={handleEnterFreeTransform}
                onChangeBrushSettings={handleCanvasChangeBrushSettings}
                activeEditTarget={activeEditTarget}
                autoSelect={autoSelect}
                autoSelectTarget={autoSelectTarget}
                wandOptions={wandOptions}
                onSelectClipPhoto={handleSelectClipPhoto}
                shapeOptions={shapeOptions}
                onCreateShapeLayer={handleCreateShapeLayer}
                onEditSmartObjectContents={handleCanvasEditSmartObject}
                onRasterizeSmartObject={handleCanvasRasterizeSmartObject}
                onRubberBandSelect={handleCanvasRubberBandSelect}
                onRefreshCanvas={handleRefreshCanvas}
                rapidWorkPsds={rapidWorkPsds}
                onOpenRapidWorkPsd={handleOpenRapidWorkPsd}
                onRefreshRapidWorkList={() => void refreshRapidWorkPsds()}
              />
              )}

              {/* Centered Floating Saving Progress Toast Box directly above Bottom Dock */}
              {saveProgress && (
                <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 z-[65] w-[360px] max-w-[92%] rounded-lg border border-white/15 bg-[#18181d]/95 backdrop-blur-md shadow-2xl px-4 py-2.5">
                  <div className="flex items-center justify-between gap-2 text-[11.5px] font-medium mb-1.5">
                    <span className="flex items-center gap-2 truncate text-zinc-100">
                      {saveProgress.done ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      ) : (
                        <Loader2 className="w-3.5 h-3.5 text-[#E5A93C] animate-spin shrink-0" />
                      )}
                      <span className={saveProgress.done ? 'text-emerald-300 truncate' : 'truncate'}>
                        {saveProgress.label}
                      </span>
                    </span>
                    <span className="font-mono-tabular text-[10.5px] text-zinc-300 shrink-0">
                      {Math.round(saveProgress.percent)}%
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-200 ${
                        saveProgress.done ? 'bg-emerald-400' : 'bg-[#E5A93C]'
                      }`}
                      style={{ width: `${Math.max(4, Math.min(100, saveProgress.percent))}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Subtle Toasts */}
              {toasts.length > 0 && (
                <div className="pointer-events-none absolute bottom-4 left-4 flex flex-col gap-2 z-40">
                  {toasts.map((t) => (
                    <div
                      key={t.id}
                      className={`px-3 py-1.5 rounded text-xs font-medium shadow-xl border backdrop-blur-sm ${
                        t.tone === 'success'
                          ? 'bg-[#171f1a]/95 border-emerald-500/40 text-emerald-200'
                          : t.tone === 'warning'
                          ? 'bg-[#221d14]/95 border-amber-500/40 text-amber-200'
                          : t.tone === 'error'
                          ? 'bg-[#241618]/95 border-rose-500/40 text-rose-200'
                          : 'bg-[#1c1c21]/95 border-white/15 text-zinc-200'
                      }`}
                    >
                      {t.message}
                    </div>
                  ))}
                </div>
              )}
              {controllerToast && (
                <div className="pointer-events-none fixed bottom-4 left-1/2 -translate-x-1/2 z-[600] px-3 py-1 rounded-full bg-[#18181f]/95 border border-[#C9A96E]/45 text-[11px] font-medium text-[#E5C585] shadow-lg backdrop-blur-sm">
                  {controllerToast}
                </div>
              )}
            </div>
          </div>

          {/* Bottom Filmstrip & Assets Dock (collapsible + draggable ns-resize splitter!) */}
          {!fullscreenClean && (
            <div className="shrink-0 flex flex-col border-t border-white/10 bg-[#1E1E1E]">
              <div
                onPointerDown={(e) => {
                  if (bottomCollapsed) return;
                  const startY = e.clientY;
                  const startH = bottomHeight;
                  const onMove = (me: PointerEvent) => {
                    const nextH = Math.max(92, Math.min(380, startH + (startY - me.clientY)));
                    setBottomHeight(nextH);
                  };
                  const onUp = () => {
                    window.removeEventListener('pointermove', onMove);
                    window.removeEventListener('pointerup', onUp);
                  };
                  window.addEventListener('pointermove', onMove);
                  window.addEventListener('pointerup', onUp);
                }}
                className="h-[22px] shrink-0 px-2 bg-[#252526] border-b border-white/10 flex items-center justify-between cursor-ns-resize select-none"
              >
                <button
                  type="button"
                  onClick={() => setBottomCollapsed((v) => !v)}
                  className="text-[10.5px] font-medium text-zinc-300 hover:text-white flex items-center gap-1"
                >
                  <span>{bottomCollapsed ? '▸' : '▾'}</span>
                  <span>Photo Grid &amp; Studio Assets</span>
                </button>
                <span className="text-[9.5px] text-zinc-500">Drag edge to resize</span>
              </div>
              {!bottomCollapsed && (
                <div style={{ height: bottomHeight }} className="min-h-0 flex flex-col overflow-hidden">
          <BottomDock
            photos={photos}
            selectedPhotoIds={selectedPhotoIds}
            usedPhotoIds={usedPhotoIds}
            photoFolderName={photoFolderName}
            isPolling={Boolean(serverPhotosDir || photoDirHandle)}
            isMoving={isMoving}
            clipAsSmartObject={clipAsSmartObject}
            assets={assets}
            onToggleSmartObject={setClipAsSmartObject}
            onOpenPhotosFolder={handleOpenPhotosFolder}
            onClearPhotosFolder={handleClearPhotosFolder}
            onFallbackUploadPhotos={handleFallbackUploadPhotos}
            onSelectPhoto={handleSelectPhoto}
            onDoubleClickPhoto={handleDoubleClickPhoto}
            onMarkPhotosUsed={handleMarkPhotosUsed}
            onSelectAllUnused={() =>
              setSelectedPhotoIds(
                new Set(photos.filter((p) => !usedPhotoIds.has(p.id)).map((p) => p.id))
              )
            }
            onClearSelection={() => setSelectedPhotoIds(new Set())}
            onMoveUsedToFolder={handleMoveUsedToFolder}
            onMoveSelectedToNotUsed={handleMoveSelectedToNotUsed}
            onOpenAssetsFolder={(category) => void handleOpenAssetsFolder(category)}
            onClearAssetsCategory={handleClearAssetsCategory}
            onBatchClipSelectedPhotos={handleBatchClipSelectedPhotos}
            isImagesDetached={isImagesDetached}
            onSplitImagesWindow={() => void handleSplitImagesWindow()}
            onDockImagesWindow={() => void handleDockImagesWindow()}
            thumbSize={thumbSize}
            onChangeThumbSize={setThumbSize}
            sheetBoxCounts={sheetBoxCounts}
            onFillSheetFromSelectedPhotos={() => handleFillSheetFromSelectedPhotos()}
            selectedLayerCount={selectedLayerIds.length}
            onApplyAsset={(asset) => void handleApplyAsset(asset)}
            onBuilderCreateLayout={handleBuilderCreateLayout}
            onBuilderQuickClip={handleBuilderQuickClip}
            onRenameSelectedClipBox={handleRenameSelectedClipBox}
            onGenerateBackground={handleGenerateBackground}
            pfixHasTarget={Boolean(pfixTarget)}
            pfixTargetName={pfixTarget?.name || null}
            pfixSettings={pfixTarget?.settings || DEFAULT_PFIX_SETTINGS}
            pfixCanUndo={Boolean(pfixTarget && pfixTarget.history.length > 0)}
            pfixCanRedo={Boolean(pfixTarget && pfixTarget.redoHistory.length > 0)}
            pfixHasCopied={Boolean(pfixClipboard)}
            pfixIsBusy={pfixBusy}
            pfixInteractiveTool={pfixInteractiveTool}
            pfixBrushSize={pfixBrushSize}
            pfixBrushFeather={pfixBrushFeather}
            onPFixChangeTool={setPFixInteractiveTool}
            onPFixChangeBrushSize={setPFixBrushSize}
            onPFixChangeBrushFeather={setPFixBrushFeather}
            onPFixApplyPatch={handlePFixApplyPatch}
            onPFixUndo={handlePFixUndo}
            onPFixRedo={handlePFixRedo}
            onPFixRevert={handlePFixRevert}
            onPFixCopy={handlePFixCopy}
            onPFixPaste={handlePFixPaste}
            onPFixBatchProcess={() => void handlePFixBatchProcess()}
            onPFixLoadCubeLut={(file) => void handlePFixLoadCubeLut(file)}
            onApplySkinFix={(settings) => void handleApplySkinFix(settings)}
            externalTabSignal={dockTabSignal}
            focusedPhotoId={
              voiceFocusedPhotoIdx >= 0 && voiceFocusedPhotoIdx < photos.length
                ? photos[voiceFocusedPhotoIdx]?.id || null
                : null
            }
            voiceStickyMod={voiceStickyMod}
            isThumbsLoading={isThumbsLoading}
            thumbsProgress={thumbsProgress}
          />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Dock Collapse Handle & Drag Splitter (ew-resize) */}
        {!fullscreenClean && (
          <div
            onPointerDown={(e) => {
              if (rightCollapsed) return;
              const startX = e.clientX;
              const startW = rightWidth;
              const onMove = (me: PointerEvent) => {
                const nextW = Math.max(220, Math.min(520, startW + (startX - me.clientX)));
                setRightWidth(nextW);
              };
              const onUp = () => {
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
              };
              window.addEventListener('pointermove', onMove);
              window.addEventListener('pointerup', onUp);
            }}
            className="w-2.5 shrink-0 bg-[#1E1E1E] hover:bg-[#3A3A40] border-l border-white/10 flex items-center justify-center cursor-ew-resize select-none"
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setRightCollapsed((v) => !v);
              }}
              title={rightCollapsed ? 'Expand Right Dock' : 'Collapse Right Dock'}
              className="text-[9px] text-zinc-400 hover:text-white cursor-pointer"
            >
              {rightCollapsed ? '◂' : '▸'}
            </button>
          </div>
        )}

        {/* FULL-HEIGHT Right Split Panel: PSD Templates + Layers / History */}
        {!fullscreenClean && !rightCollapsed && (
        <aside
          style={{ width: rightWidth }}
          className="shrink-0 h-full flex flex-col border-l border-white/10 bg-[#1E1E1E] min-h-0"
        >
          <TemplatePanel
            templates={templates}
            layouts={layouts}
            layoutPlacement={layoutPlacement}
            activeTemplateId={sheet.templateId}
            selectedPortraitCount={selectedCounts.portrait}
            selectedLandscapeCount={selectedCounts.landscape}
            isIndexingPsd={isIndexingPsd}
            isIndexingLayouts={isIndexingLayouts}
            indexProgress={indexProgress}
            psdFolderName={psdFolderName || undefined}
            layoutsFolderName={layoutsFolderName || undefined}
            onChangeLayoutPlacement={setLayoutPlacement}
            onLoadPsdFolder={handleOpenPsdFolder}
            onLoadLayoutsFolder={handleOpenLayoutsFolder}
            onCreateNewPsd={() => {
              setSheetModalMode('new');
              setSheetSizeOpen(true);
            }}
            onDropPsdFiles={(files) => void handleDropExternalPsd(files, false)}
            onDropLayoutFiles={(files) => void handleDropLayoutFiles(files)}
            onSelectTemplate={handleSelectTemplate}
            onInsertLayout={(layout, autoClip) => void handleInsertLayout(layout, autoClip)}
            canvasSelectionMatch={canvasSelectionMatch}
            onSwapLayoutOnSelectedSide={(layout) => void handleSwapLayoutOnSelectedSide(layout)}
            autoClip={autoClipLayouts}
            onChangeAutoClip={setAutoClipLayouts}
          />

          {!photoshopMode && (
            <>
              <div className="h-[24px] shrink-0 bg-[#252526] border-y border-white/10 flex items-center px-1 gap-1 select-none">
                <button
                  type="button"
                  onClick={() => setRightBottomTab('layers')}
                  className={`px-2 py-0.5 rounded text-[10.5px] font-medium ${
                    rightBottomTab === 'layers'
                      ? 'bg-[#2D2D30] text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Layers
                </button>
                <button
                  type="button"
                  onClick={() => setRightBottomTab('history')}
                  className={`px-2 py-0.5 rounded text-[10.5px] font-medium ${
                    rightBottomTab === 'history'
                      ? 'bg-[#2D2D30] text-[#E5A93C]'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  History ({historyPast.length})
                </button>
              </div>

              {rightBottomTab === 'history' ? (
                <div className="flex-1 min-h-0">
                  <HistoryPanel
                    past={historyPast}
                    future={historyFuture}
                    currentLabel={sheet.title}
                    onUndo={handleUndo}
                    onRedo={handleRedo}
                    onJumpToPast={handleJumpToPastHistory}
                    onJumpToFuture={handleJumpToFutureHistory}
                  />
                </div>
              ) : (
              <LayersPanel
            layers={sheet.layers}
            selectedLayerIds={selectedLayerIds}
            selectedClipTarget={selectedClipTarget}
            activeEditTarget={activeEditTarget}
            soloMaskLayerId={soloMaskLayerId}
            liveMaskThumbs={liveMaskThumbs}
            onSelectLayer={handleSelectLayerPanel}
            onSelectClipPhoto={handleSelectClipPhoto}
            onSelectEditTarget={handleSelectEditTarget}
            onSelectMaskTarget={handleSelectMaskTarget}
            onToggleSoloMask={(id) =>
              setSoloMaskLayerId((prev) => (prev === id ? null : id))
            }
            onOpenLayerContextMenu={handleOpenLayerContextMenu}
            onUpdateSelectedLayers={handleUpdateSelectedLayers}
            onUpdateSingleLayer={handleUpdateLayer}
            onUpdateStroke={handleUpdateStroke}
            onUpdateShadow={handleUpdateShadow}
            onUpdateColorOverlay={handleUpdateColorOverlay}
            onCommitHistory={commitHistoryNow}
            onReorderLayer={handleReorderLayer}
            onReorderTree={handleReorderTree}
            onSetLayersLabelColor={handleSetLayersLabelColor}
            onDropPhotoOnSlot={handleDropPhotoOnSlot}
            activeGroupKey={activeGroupKey}
            onSelectGroup={handleSelectGroup}
            onAddLayerMaskWithBrush={handleAddLayerMaskWithBrush}
            onMaskAction={(layerId, action) => {
              const target = latestSheetRef.current.layers.find((l) => l.id === layerId);
              if (!target) return;
              if (action === 'toggle') {
                handleUpdateLayer(
                  layerId,
                  { layerMaskEnabled: target.layerMaskEnabled === false },
                  true
                );
              } else if (action === 'delete') {
                handleUpdateLayer(
                  layerId,
                  {
                    hasLayerMask: false,
                    layerMaskSrc: undefined,
                    maskBrushStrokes: [],
                    layerMaskEnabled: true,
                    layerMaskInverted: false,
                    layerMaskOffsetX: 0,
                    layerMaskOffsetY: 0,
                  },
                  true
                );
                setActiveEditTarget('layer');
                if (soloMaskLayerId === layerId) setSoloMaskLayerId(null);
                pushToast('Layer Mask deleted (original pixels preserved).', 'info');
              } else if (action === 'apply') {
                void bakeLayerMaskIntoPixels(target).then((baked) => {
                  if (baked) {
                    handleUpdateLayer(
                      layerId,
                      {
                        imageSrc: baked.bakedUrl,
                        nativeSrc: baked.bakedUrl,
                        smartObjectKey: baked.smartObjectKey,
                        naturalWidth: baked.width,
                        naturalHeight: baked.height,
                        pfixOriginalSrc: baked.bakedUrl,
                        pfixPreviewSrc: undefined,
                        hasLayerMask: false,
                        layerMaskSrc: undefined,
                        maskBrushStrokes: [],
                        layerMaskEnabled: true,
                        layerMaskInverted: false,
                        layerMaskOffsetX: 0,
                        layerMaskOffsetY: 0,
                      },
                      true
                    );
                    pushToast('Layer Mask permanently baked into layer pixels.', 'success');
                  } else {
                    handleUpdateLayer(
                      layerId,
                      {
                        hasLayerMask: false,
                        layerMaskSrc: undefined,
                        maskBrushStrokes: [],
                        layerMaskEnabled: true,
                      },
                      true
                    );
                  }
                  setActiveEditTarget('layer');
                  if (soloMaskLayerId === layerId) setSoloMaskLayerId(null);
                });
              }
            }}
            onNewEmptyLayer={handleNewEmptyLayer}
            onAddTextLayer={handleAddTextLayer}
            onCreateGroup={() => {
              const grpName = `Group ${Date.now().toString().slice(-3)}`;
              const selSet = new Set(selectedLayerIds);
              if (selSet.size === 0) return;
              mutateSheet(
                (prev) => ({
                  ...prev,
                  layers: prev.layers.map((l) =>
                    selSet.has(l.id) && l.type !== 'background'
                      ? { ...l, psdGroupPath: [...(l.psdGroupPath || []), grpName] }
                      : l
                  ),
                }),
                true
              );
              pushToast(`Created group "${grpName}".`, 'success');
            }}
            onCreateAdjustmentLayer={(kind: AdjustmentType) => {
              const adjLayer: AlbumLayer = {
                id: `adj-${Date.now()}`,
                name: kind
                  .split('-')
                  .map((s) => s[0].toUpperCase() + s.slice(1))
                  .join(' '),
                type: 'adjustment',
                x: 0,
                y: 0,
                width: sheet.spec.workWidth,
                height: sheet.spec.workHeight,
                ...DEFAULT_LAYER_STYLE,
                opacity: 100,
                blendMode: 'normal',
                visible: true,
                adjustment: {
                  kind,
                  brightness: 0,
                  contrast: 0,
                  blackPoint: 0,
                  gamma: 1,
                  whitePoint: 255,
                  exposure: 0,
                  hue: 0,
                  saturation: 0,
                  lightness: 0,
                  filterColor: '#e68a35',
                  filterDensity: 25,
                },
              };
              mutateSheet((prev) => ({ ...prev, layers: [...prev.layers, adjLayer] }), true);
              setSelectedLayerIds([adjLayer.id]);
              setAdjustmentModalLayerId(adjLayer.id);
            }}
            onOpenAdjustment={(id) => setAdjustmentModalLayerId(id)}
            onOpenLayerStyles={(id) => setLayerStylesLayerId(id)}
            onPreviewBlendMode={setPreviewBlendMode}
            onToggleClippingAtLayer={(layerId) => {
              mutateSheet(
                (prev) => ({
                  ...prev,
                  layers: prev.layers.map((l) =>
                    l.id === layerId ? { ...l, isClippingMask: !l.isClippingMask } : l
                  ),
                }),
                true
              );
            }}
            onDuplicateSelected={handleDuplicateSelected}
            onDeleteSelected={handleDeleteSelected}
            onOpenSmartObject={handleOpenSmartObject}
          />
          )}
            </>
          )}
        </aside>
        )}
      </div>

      {/* Right-click Layer Stack Context Menu */}
      <ContextMenu
        visible={contextMenu.visible}
        x={contextMenu.x}
        y={contextMenu.y}
        layer={contextLayer}
        selectedCount={activeGroupIds.length > 0 ? activeGroupIds.length : selectedLayerIds.length}
        canSwapTwo={Boolean(swappablePair)}
        hasCopiedStyle={Boolean(copiedStyle)}
        mergeLabel={dynamicMergeLabel}
        stackedLayers={stackedLayers}
        selectedClipTarget={selectedClipTarget}
        onClose={() => setContextMenu((prev) => ({ ...prev, visible: false }))}
        onSelectStackedLayer={(id) => {
          setSelectedLayerIds([id]);
          setSelectedClipTarget('slot');
          setCropEditLayerId(null);
          setContextMenu((prev) => ({ ...prev, layerId: id }));
        }}
        onSelectStackedTarget={(id, target) => {
          setSelectedLayerIds([id]);
          setSelectedClipTarget(target);
          setCropEditLayerId(null);
          setContextMenu((prev) => ({ ...prev, layerId: id }));
        }}
        onUpdateCornerRadius={(radius, commit) =>
          handleUpdateSelectedLayers({ cornerRadius: radius }, commit)
        }
        onSetLabelColor={(color) => {
          const targets =
            activeGroupIds.length > 0 && contextMenu.layerId && activeGroupIds.includes(contextMenu.layerId)
              ? activeGroupIds
              : selectedLayerIds.length > 0 && contextMenu.layerId && selectedLayerIds.includes(contextMenu.layerId)
              ? selectedLayerIds
              : contextMenu.layerId
              ? [contextMenu.layerId]
              : [];
          handleSetLayersLabelColor(targets, color);
        }}
        onAction={handleContextMenuAction}
      />

      {/* Freely Draggable Re-Mask Floating Popup */}
      <ReMaskFloatingPopup
        open={reMaskPopup.open}
        initialX={reMaskPopup.x}
        initialY={reMaskPopup.y}
        targetName={reMaskPopup.targetName}
        maskAssets={assets.filter((a) => a.category === 'masks')}
        onApplyMask={(maskAsset) => {
          const targetId = reMaskPopup.targetLayerId;
          if (!targetId) return;
          void (async () => {
            const maskUrl = maskAsset.src
              ? await normalizeMaskImageToAlpha(maskAsset.src)
              : undefined;
            mutateSheet(
              (prev) => ({
                ...prev,
                layers: prev.layers.map((l) => {
                  if (l.id !== targetId) return l;
                  const isPortrait =
                    l.slotOrientation === 'portrait' ||
                    /_V$/i.test(l.name) ||
                    (l.slotOrientation !== 'landscape' && l.height > l.width);
                  const nextName =
                    l.type === 'clip_box' || /^RAPID_CLIP_BOX/i.test(l.name)
                      ? isPortrait
                        ? 'RAPID_CLIP_BOX_V'
                        : 'RAPID_CLIP_BOX'
                      : l.name;
                  return {
                    ...l,
                    name: nextName,
                    maskShape: maskUrl ? 'none' : maskAsset.maskShape || 'none',
                    maskUrl: maskUrl || undefined,
                    originalShapeSrc: undefined,
                    boxFillColor: 'transparent',
                    shapeFillColor: 'transparent',
                    cornerRadius: 0,
                    isShapeLayer: false,
                    shapeModified: false,
                    maskModified: true,
                    ...(l.type === 'clip_box' ? { isClipContainer: true } : {}),
                  };
                }),
              }),
              true
            );
            pushToast(`Re-Masked with "${maskAsset.name}"`, 'success');
          })();
        }}
        onRemoveMask={() => {
          const targetId = reMaskPopup.targetLayerId;
          if (!targetId) return;
          mutateSheet(
            (prev) => ({
              ...prev,
              layers: prev.layers.map((l) => {
                if (l.id !== targetId) return l;
                const isPortrait =
                  l.slotOrientation === 'portrait' ||
                  /_V$/i.test(l.name) ||
                  (l.slotOrientation !== 'landscape' && l.height > l.width);
                const nextName =
                  l.type === 'clip_box' || /^RAPID_CLIP_BOX/i.test(l.name)
                    ? isPortrait
                      ? 'RAPID_CLIP_BOX_V'
                      : 'RAPID_CLIP_BOX'
                    : l.name;
                return {
                  ...l,
                  name: nextName,
                  maskShape: 'none',
                  maskUrl: undefined,
                  originalShapeSrc: undefined,
                  boxFillColor: undefined,
                  shapeFillColor: undefined,
                  cornerRadius: 0,
                  shapeModified: true,
                  maskModified: true,
                };
              }),
            }),
            true
          );
          pushToast('Mask removed — reset to clean box.', 'info');
        }}
        onLoadMasksFolder={() => void handleOpenAssetsFolder('masks')}
        onClose={() => setReMaskPopup((prev) => ({ ...prev, open: false }))}
      />

      {/* Brush Settings HUD (Right-click in Brush tool or Shift+F5) */}
      <BrushSettingsPopup
        open={brushPopup.open}
        x={brushPopup.x}
        y={brushPopup.y}
        settings={brushSettings}
        customBrushes={customBrushes}
        canUseSelectedPngLayer={Boolean(
          selectedLayer && (selectedLayer.imageSrc || selectedLayer.clippedPhoto?.src)
        )}
        onUseSelectedPngAsBrush={() => {
          const src = selectedLayer?.imageSrc || selectedLayer?.clippedPhoto?.src;
          const name = selectedLayer?.name || 'Custom Tip';
          if (!src) return;
          const id = `tip-${Date.now()}`;
          setCustomBrushes((prev) => [{ id, name, src }, ...prev]);
          setBrushSettings((prev) => ({
            ...prev,
            presetId: 'custom',
            customBrushId: id,
            customBrushSrc: src,
            customBrushName: name,
          }));
          try {
            const raw = localStorage.getItem('rapidalbum_custom_brushes');
            const parsed = raw ? JSON.parse(raw) : [];
            localStorage.setItem(
              'rapidalbum_custom_brushes',
              JSON.stringify([{ id, name, src }, ...parsed].slice(0, 12))
            );
          } catch {
            // ignore quota errors
          }
          pushToast(`Saved "${name}" as custom Brush Tip!`, 'success');
        }}
        onAddCustomBrushes={handleAddCustomBrushes}
        onDeleteCustomBrush={handleDeleteCustomBrush}
        onChange={(patch) => setBrushSettings((prev) => ({ ...prev, ...patch }))}
        onClose={() => setBrushPopup((prev) => ({ ...prev, open: false }))}
      />

      {/* Photoshop Layer Styles (fx) Dialog */}
      {layerStylesLayerId && (() => {
        const target = sheet.layers.find((l) => l.id === layerStylesLayerId);
        if (!target) return null;
        return (
          <LayerStylesModal
            open={true}
            layer={target}
            onApply={(patch) => handleUpdateLayer(target.id, patch, true)}
            onClose={() => setLayerStylesLayerId(null)}
          />
        );
      })()}

      {/* Photoshop Adjustment Layer Properties Panel */}
      {adjustmentModalLayerId && (() => {
        const target = sheet.layers.find((l) => l.id === adjustmentModalLayerId);
        if (!target || !target.adjustment) return null;
        const idx = sheet.layers.findIndex((l) => l.id === target.id);
        const belowLayer = [...sheet.layers.slice(0, Math.max(0, idx))]
          .reverse()
          .find(
            (l) =>
              l.visible &&
              ((l.type === 'image' && l.imageSrc) ||
                (l.type === 'clip_box' && l.clippedPhoto?.src))
          );
        const previewImageSrc = belowLayer
          ? belowLayer.type === 'image'
            ? belowLayer.pfixPreviewSrc || belowLayer.imageSrc
            : belowLayer.clippedPhoto?.pfixPreviewSrc || belowLayer.clippedPhoto?.src
          : null;
        return (
          <AdjustmentModal
            open={true}
            layer={target}
            previewImageSrc={previewImageSrc}
            onUpdate={(adj) => handleUpdateLayer(target.id, { adjustment: adj }, true)}
            onClose={() => setAdjustmentModalLayerId(null)}
          />
        );
      })()}

      {/* View → New Guide… Dialog */}
      {newGuideModalOpen && (
        <div
          className="fixed inset-0 z-[9995] bg-black/55 flex items-center justify-center p-4"
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) setNewGuideModalOpen(false);
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const inches = Math.max(0, Number(newGuideDraft.value) || 0);
              const posPx = Math.round(inches * sheet.spec.dpi);
              mutateSheet(
                (prev) => ({
                  ...prev,
                  guides: [
                    ...prev.guides,
                    {
                      id: `g-${Date.now()}`,
                      orientation: newGuideDraft.orientation,
                      position: posPx,
                    },
                  ],
                }),
                false
              );
              setShowGuides(true);
              setNewGuideModalOpen(false);
            }}
            className="w-[290px] rounded-lg bg-[#1a1a1f] border border-white/15 shadow-2xl p-4 space-y-3 text-xs text-zinc-100"
          >
            <div className="font-semibold">New Guide</div>
            <div className="flex items-center gap-4">
              {(['v', 'h'] as const).map((o) => (
                <label key={o} className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    checked={newGuideDraft.orientation === o}
                    onChange={() => setNewGuideDraft((d) => ({ ...d, orientation: o }))}
                    className="accent-[#E5A93C]"
                  />
                  {o === 'v' ? 'Vertical' : 'Horizontal'}
                </label>
              ))}
            </div>
            <label className="flex items-center justify-between gap-2">
              <span className="text-zinc-400">Position (inches):</span>
              <input
                type="number"
                step={0.1}
                value={newGuideDraft.value}
                onChange={(e) => setNewGuideDraft((d) => ({ ...d, value: e.target.value }))}
                className="w-20 px-2 py-1 bg-[#111114] border border-white/15 rounded text-right font-mono-tabular text-white"
              />
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setNewGuideModalOpen(false)}
                className="px-3 py-1 rounded bg-white/8 hover:bg-white/15 text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3 py-1 rounded bg-[#E5A93C] text-[#0D0D0F] font-semibold"
              >
                OK
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Selection Fill… Dialog (Shift+F5) */}
      {fillModalOpen && (
        <div
          className="fixed inset-0 z-[9995] bg-black/55 flex items-center justify-center p-4"
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) setFillModalOpen(false);
          }}
        >
          <div className="w-[290px] rounded-lg bg-[#1a1a1f] border border-white/15 shadow-2xl p-4 space-y-3 text-xs text-zinc-100">
            <div className="font-semibold">Fill Selection</div>
            <select
              value={fillMode}
              onChange={(e) => setFillMode(e.target.value as typeof fillMode)}
              className="w-full px-2 py-1.5 bg-[#111114] border border-white/15 rounded text-zinc-100"
            >
              <option value="foreground">Foreground Color ({brushSettings.color})</option>
              <option value="background">Background Color ({backgroundColor})</option>
              <option value="white">White (#FFFFFF)</option>
              <option value="black">Black (#000000)</option>
              <option value="50gray">50% Gray (#808080)</option>
            </select>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setFillModalOpen(false)}
                className="px-3 py-1 rounded bg-white/8 hover:bg-white/15 text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const chosenColor =
                    fillMode === 'foreground'
                      ? brushSettings.color
                      : fillMode === 'background'
                      ? backgroundColor
                      : fillMode === 'white'
                      ? '#ffffff'
                      : fillMode === 'black'
                      ? '#000000'
                      : '#808080';
                  const prev = brushSettings.color;
                  setBrushSettings((b) => ({ ...b, color: chosenColor }));
                  setTimeout(() => {
                    void handleFillSelectionWithForeground().finally(() => {
                      if (fillMode !== 'foreground') {
                        setBrushSettings((b) => ({ ...b, color: prev }));
                      }
                    });
                  }, 10);
                  setFillModalOpen(false);
                }}
                className="px-3 py-1 rounded bg-[#E5A93C] text-[#0D0D0F] font-semibold"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Selection Stroke… Dialog */}
      {strokeModalOpen && (
        <div
          className="fixed inset-0 z-[9995] bg-black/55 flex items-center justify-center p-4"
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) setStrokeModalOpen(false);
          }}
        >
          <div className="w-[290px] rounded-lg bg-[#1a1a1f] border border-white/15 shadow-2xl p-4 space-y-3 text-xs text-zinc-100">
            <div className="font-semibold">Stroke Selection</div>
            <label className="flex items-center justify-between gap-2">
              <span className="text-zinc-400">Width (px):</span>
              <input
                type="number"
                min={1}
                max={250}
                value={strokeDraft.width}
                onChange={(e) => setStrokeDraft((s) => ({ ...s, width: e.target.value }))}
                className="w-20 px-2 py-1 bg-[#111114] border border-white/15 rounded text-right font-mono-tabular text-white"
              />
            </label>
            <label className="flex items-center justify-between gap-2">
              <span className="text-zinc-400">Color:</span>
              <input
                type="color"
                value={strokeDraft.color}
                onChange={(e) => setStrokeDraft((s) => ({ ...s, color: e.target.value }))}
                className="w-10 h-6 rounded border border-white/25 bg-transparent cursor-pointer"
              />
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setStrokeModalOpen(false)}
                className="px-3 py-1 rounded bg-white/8 hover:bg-white/15 text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = selectedLayerIds.length
                    ? sheet.layers.find((l) => l.id === selectedLayerIds[selectedLayerIds.length - 1])
                    : null;
                  if (target && target.type !== 'background') {
                    handleUpdateLayer(
                      target.id,
                      {
                        stroke: {
                          enabled: true,
                          width: Math.max(1, Number(strokeDraft.width) || 4),
                          color: strokeDraft.color,
                          position: 'inside',
                        },
                      },
                      true
                    );
                  }
                  setStrokeModalOpen(false);
                }}
                className="px-3 py-1 rounded bg-[#E5A93C] text-[#0D0D0F] font-semibold"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Studio Settings (Theme & Default Paths) */}
      <ErrorBoundary
        title="Settings panel hit an error"
        onClose={() => setSettingsOpen(false)}
        resetKey={settingsOpen}
      >
        <SettingsModal
          open={settingsOpen}
          settings={studioSettings}
          onSave={handleSaveStudioSettings}
          onClose={() => setSettingsOpen(false)}
        />
      </ErrorBoundary>

      {/* Automatic JSON Work Records Search Modal (Image -> Search Records) */}
      <WorkRecordsModal
        open={workRecordsOpen}
        onClose={() => setWorkRecordsOpen(false)}
      />

      {/* Mobile Controller QR Modal (60fps Full PC Native Mouse & Keys) */}
      <ErrorBoundary
        title="Mobile Controller hit an error"
        onClose={() => setMobileControllerOpen(false)}
        resetKey={mobileControllerOpen}
      >
        <MobileControllerModal
          open={mobileControllerOpen}
          onClose={() => setMobileControllerOpen(false)}
        />
      </ErrorBoundary>

      {/* Ctrl+Alt+I Sheet Size & DPI / Ctrl+N New Sheet Dialog */}
      <SheetSizeModal
        open={sheetSizeOpen}
        mode={sheetModalMode}
        spec={sheet.spec}
        onClose={() => {
          setSheetSizeOpen(false);
          setPsModalDefaultTitle(undefined);
        }}
        onApply={handleChangeSpec}
        onCreateNew={handleCreateNewEmptyPsd}
        defaultNewWidth={studioSettings.defaultSheetWidth}
        defaultNewHeight={studioSettings.defaultSheetHeight}
        defaultNewDpi={studioSettings.defaultSheetDpi}
        defaultTitle={photoshopMode ? psModalDefaultTitle || `RS_${String(psSheetSeqRef.current).padStart(2, '0')}` : undefined}
      />

      {/* Export Layered .PSD Modal (remembers folder path, enforces single .psd extension) */}
      <ExportPsdModal
        open={exportModalOpen}
        defaultName={sheet.title}
        initialDir={exportDir}
        specLabel={`${sheet.spec.widthInches}×${sheet.spec.heightInches} in @ ${sheet.spec.dpi} DPI (${Math.round(sheet.spec.widthInches * sheet.spec.dpi)}×${Math.round(sheet.spec.heightInches * sheet.spec.dpi)} px)`}
        isExporting={isExporting === 'psd'}
        onClose={() => setExportModalOpen(false)}
        onBrowseFolder={() =>
          setFolderModal({
            open: true,
            mode: 'export',
            title: 'Select Export Folder for .PSD',
          })
        }
        onConfirmExport={(dir, cleanBase) => void handleConfirmExportPsd(dir, cleanBase)}
      />

      {/* Photoshop-style Hue/Saturation popup (Ctrl+U) */}
      <HueSaturationModal
        open={hueSatModal.open}
        layerName={
          sheet.layers.find((l) => l.id === hueSatModal.layerId)?.name || 'Layer'
        }
        initial={hueSatModal.orig}
        onLiveChange={(val) => {
          if (!hueSatModal.layerId) return;
          const lid = hueSatModal.layerId;
          mutateSheet(
            (prev) => ({
              ...prev,
              layers: prev.layers.map((l) =>
                l.id === lid ? { ...l, hueSat: val || undefined } : l
              ),
            }),
            false
          );
        }}
        onConfirm={(val) => {
          if (hueSatModal.layerId) {
            const lid = hueSatModal.layerId;
            const isNeutral =
              !val.hue && !val.saturation && !val.lightness && !val.colorize;
            mutateSheet(
              (prev) => ({
                ...prev,
                layers: prev.layers.map((l) =>
                  l.id === lid
                    ? { ...l, hueSat: isNeutral ? undefined : { ...val } }
                    : l
                ),
              }),
              true
            );
          }
          setHueSatModal((p) => ({ ...p, open: false, layerId: null }));
        }}
        onCancel={() => {
          if (hueSatModal.layerId) {
            const lid = hueSatModal.layerId;
            const o = hueSatModal.orig;
            const isNeutral =
              !o.hue && !o.saturation && !o.lightness && !o.colorize;
            mutateSheet(
              (prev) => ({
                ...prev,
                layers: prev.layers.map((l) =>
                  l.id === lid
                    ? { ...l, hueSat: isNeutral ? undefined : { ...o } }
                    : l
                ),
              }),
              false
            );
          }
          setHueSatModal((p) => ({ ...p, open: false, layerId: null }));
        }}
      />

      {/* Server-backed Local Folder Browser Modal */}
      <FolderBrowserModal
        open={folderModal.open}
        title={folderModal.title}
        mode={
          folderModal.mode === 'layouts'
            ? 'psds'
            : folderModal.mode === 'system_photos'
            ? 'photos'
            : folderModal.mode
        }
        onClose={() => setFolderModal((prev) => ({ ...prev, open: false }))}
        onSelectPath={async (dirPath) => {
          if (folderModal.mode === 'export') {
            setExportDir(dirPath);
            try {
              localStorage.setItem('rapidalbum_export_dir', dirPath);
            } catch {
              // ignore
            }
            pushToast(`Export folder set: ${dirPath}`, 'success');
          } else if (folderModal.mode === 'photos') {
            await loadServerPhotosDir(dirPath, true);
          } else if (folderModal.mode === 'system_photos') {
            await loadSystemAutoPhotosDir(dirPath);
          } else if (folderModal.mode === 'psds') {
            await loadServerPsdsDir(dirPath);
          } else if (folderModal.mode === 'layouts') {
            await loadServerLayoutsDir(dirPath);
          } else if (folderModal.mode === 'assets' && folderModal.assetCategory) {
            try {
              const res = await fetch('/api/fs/scan-assets', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ dir: dirPath }),
              });
              const data = await res.json();
              const isMasks = folderModal.assetCategory === 'masks';
              const rawItems: Array<{ name: string; url: string }> = data.items || [];
              const added: StudioAsset[] = await Promise.all(
                rawItems.map(async (item) => ({
                  id: `srv-asset-${item.name}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                  name: item.name.replace(/\.[^.]+$/, ''),
                  category: folderModal.assetCategory!,
                  src: isMasks ? await normalizeMaskImageToAlpha(item.url) : item.url,
                  isLocal: true,
                  defaultBlendMode:
                    folderModal.assetCategory === 'overlays' ? 'screen' : 'normal',
                  defaultOpacity: folderModal.assetCategory === 'overlays' ? 60 : 100,
                }))
              );
              setAssets((prev) => [...added, ...prev]);
              if (autoAlbumSaveBgRef.current && folderModal.assetCategory === 'backgrounds') {
                setStudioSettings((prev) => {
                  const next: StudioSettings = {
                    ...prev,
                    defaultPaths: {
                      ...prev.defaultPaths,
                      backgrounds: dirPath,
                    },
                  };
                  persistStudioSettings(next);
                  return next;
                });
              }
              pushToast(`Loaded ${added.length} local assets.`, 'success');
            } catch {
              pushToast('Could not load local assets folder.', 'error');
            }
          }
        }}
      />

      <ErrorBoundary
        title="System Auto Album hit an error"
        onClose={() => setSystemAutoAlbumOpen(false)}
        resetKey={systemAutoAlbumOpen}
      >
        <SystemAutoAlbumModal
          open={systemAutoAlbumOpen}
          photos={systemAutoPhotos}
          photoFolderName={systemAutoFolderName}
          photoFolderPath={systemAutoFolderPath}
          loadedLayouts={autoLayouts}
          hasSettingsAutoLayoutsPath={Boolean(studioSettings.defaultPaths.autoLayouts?.trim())}
          backgroundAssets={assets.filter((a) => a.category === 'backgrounds')}
          hasSettingsBgPath={Boolean(studioSettings.defaultPaths.backgrounds?.trim())}
          clipAsSmartObject={clipAsSmartObject}
          curatedLayoutNames={studioSettings.systemAutoAlbumCuratedLayouts}
          onLoadPhotosFolder={() => void handleOpenSystemAutoPhotosFolder()}
          onLoadAutoLayoutsFolder={(saveToSettings) =>
            void handleOpenAutoLayoutsFolder(saveToSettings)
          }
          onLoadBackgroundsFolder={(saveToSettings) =>
            void handleOpenAssetsFolder('backgrounds', saveToSettings)
          }
          onCompletedAlbum={handleSystemAlbumCompleted}
          onStartManualSession={startManualAutoAlbumSession}
          onOpenLazySheets={handleOpenLazySheets}
          onUpdateThumbUrl={handleUpdateSystemAutoThumbUrl}
          onMovePlacedPhotosToUsed={handleMoveSystemAutoPlacedPhotosToUsed}
          onClose={() => setSystemAutoAlbumOpen(false)}
        />
      </ErrorBoundary>

      {/* Lazy 100-Tab Hydration Pill */}
      {lazyLoadingDocId && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-[880] flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#1a1a22]/95 border border-[#C9A96E]/50 text-[11.5px] font-medium text-[#DFBF82] shadow-xl backdrop-blur-sm">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          Loading PSD from disk…
        </div>
      )}

      {/* Interactive [Manual Save] Mode Compact Status Pill */}
      {manualAlbumSession && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-[875] flex flex-wrap items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-[#141418]/95 border border-[#C9A96E]/60 text-[11px] text-zinc-100 shadow-2xl backdrop-blur-sm">
          <span className="font-mono-tabular font-semibold text-[#DFBF82]">
            Manual Save Mode: {formatRapidSheetName(manualAlbumSession.sheetNumber)} /{' '}
            {formatRapidSheetName(manualAlbumSession.totalSheetsTarget)}
          </span>
          <span className="text-zinc-500">•</span>
          <span className="font-mono-tabular text-zinc-200">
            Remaining Photos: {manualAlbumSession.remainingPhotosQueue.length}
          </span>
          <span className="hidden xl:inline text-zinc-500">•</span>
          <span className="hidden xl:inline text-zinc-300">
            Save (Ctrl+S) to Rapid Work, then Close Tab for Next Sheet
          </span>
          <button
            type="button"
            disabled={isExporting !== null || manualAlbumSession.buildingNext}
            onClick={() => {
              void (async () => {
                const targetId = manualAlbumSession.activeDocId;
                const ok = await handleSaveActivePsd(false, targetId);
                if (ok) forceCloseDoc(targetId);
              })();
            }}
            className="px-2.5 py-0.5 rounded-full bg-[#C9A96E] hover:bg-[#d8ba82] text-[#0D0D0F] font-semibold text-[10.5px] disabled:opacity-50"
          >
            Save &amp; Next
          </button>
          <button
            type="button"
            onClick={() => {
              const pathMsg = manualAlbumSession.outputDir || 'Rapid Work';
              setPausedManualSession({
                ...manualAlbumSession,
                activeDocId: '',
                buildingNext: false,
              });
              setManualAlbumSession(null);
              pushToast(
                `Session paused — Saved Path: ${pathMsg}. Click "Continue Session" anytime to resume with available images.`,
                'info'
              );
            }}
            className="px-2.5 py-0.5 rounded-full border border-white/20 hover:bg-white/10 text-zinc-300 text-[10.5px]"
          >
            End Session
          </button>
        </div>
      )}

      {/* Floating [Continue Session] Recovery Pill after ending a Manual Save session */}
      {!manualAlbumSession && pausedManualSession && (
        <div className="fixed bottom-4 right-4 z-[875] flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#141418]/95 border border-[#C9A96E]/65 text-[11px] text-zinc-100 shadow-2xl backdrop-blur-sm">
          <span className="font-mono-tabular text-zinc-300">
            Paused at {formatRapidSheetName(pausedManualSession.sheetNumber)}
          </span>
          <button
            type="button"
            onClick={() => void handleContinuePausedSession()}
            className="px-2.5 py-0.5 rounded-full bg-[#C9A96E] hover:bg-[#d8ba82] text-[#0D0D0F] font-semibold text-[10.5px] cursor-pointer"
          >
            Continue Session
          </button>
          <button
            type="button"
            onClick={() => setPausedManualSession(null)}
            title="Dismiss paused session"
            className="px-1 text-zinc-400 hover:text-white cursor-pointer"
          >
            ×
          </button>
        </div>
      )}


      <PdfConverterModal
        open={pdfConverterOpen}
        onClose={() => setPdfConverterOpen(false)}
      />

      <ErrorBoundary
        title="Passport Photo Generator hit an error"
        onClose={() => setPassportPhotoOpen(false)}
        resetKey={passportPhotoOpen}
      >
        <PassportPhotoModal
          open={passportPhotoOpen}
          onClose={() => setPassportPhotoOpen(false)}
          onOpenInStudio={handleOpenPassportSheetInStudio}
        />
      </ErrorBoundary>

      {/* Active Canvas PSD Drop Confirmation Modal (OK / NOT) */}
      {pendingCanvasPsdDrop && pendingCanvasPsdDrop.length > 0 && (
        <div className="fixed inset-0 z-[960] flex items-center justify-center bg-black/65 backdrop-blur-[2px] p-4">
          <div className="w-full max-w-md rounded-lg bg-[#1c1c21] border border-white/15 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-white/10">
              <h3 className="text-[14px] font-semibold text-white leading-snug">
                Place PSD as layers into current sheet? (This PSD will be converted into layers inside the active document)
              </h3>
              <p className="mt-1.5 text-[12px] text-zinc-400 truncate">
                {pendingCanvasPsdDrop.length === 1
                  ? pendingCanvasPsdDrop[0].name
                  : `${pendingCanvasPsdDrop.length} PSD files`}
              </p>
            </div>
            <div className="px-5 py-3.5 bg-[#151519] flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isPlacingPsdLayers}
                onClick={() => setPendingCanvasPsdDrop(null)}
                className="px-4 py-1.5 text-[12px] font-medium rounded border border-white/15 text-zinc-200 hover:bg-white/10 disabled:opacity-50 transition-colors"
              >
                NOT
              </button>
              <button
                type="button"
                disabled={isPlacingPsdLayers}
                onClick={() => void handlePlacePsdFilesAsLayers(pendingCanvasPsdDrop)}
                className="px-5 py-1.5 text-[12px] font-semibold rounded bg-[#E5A93C] hover:bg-[#f0b951] text-[#0D0D0F] disabled:opacity-50 transition-colors"
              >
                {isPlacingPsdLayers ? 'Placing…' : 'OK'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unsaved Sheet Close Guard Modal (X button, Ctrl+W, & Full-App Exit) */}
      {closePromptDocId && (() => {
        const closingDoc = docs.find((d) => d.id === closePromptDocId);
        if (!closingDoc) return null;
        const isManualClosing = Boolean(
          !isAppExitFlow &&
            manualAlbumSession &&
            manualAlbumSession.activeDocId === closingDoc.id
        );
        return (
          <div className="fixed inset-0 z-[950] flex items-center justify-center bg-black/65 backdrop-blur-[2px] p-4">
            <div className="w-full max-w-md rounded-lg bg-[#1c1c21] border border-white/15 shadow-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-white/10">
                <h3 className="text-[14px] font-semibold text-white">
                  {isManualClosing
                    ? `Save ${closingDoc.title} to Rapid Work before closing and generating the next sheet?`
                    : isAppExitFlow
                    ? `Save changes to "${closingDoc.title}" before closing RapidAlbum Studio?`
                    : `Save changes to "${closingDoc.title}" before closing?`}
                </h3>
                <p className="mt-1.5 text-[12px] text-zinc-400">
                  {isManualClosing
                    ? 'Saving writes full-res PSD + JPG to Rapid Work and automatically queues any removed photos for the next sheet.'
                    : isAppExitFlow
                    ? `Your unsaved changes will be lost if you exit without saving.${
                        exitQueue.length > 1
                          ? ` (${exitQueue.length} unsaved sheets remaining)`
                          : ''
                      }`
                    : 'Your changes will be lost if you close this sheet without saving.'}
                </p>
              </div>
              <div className="px-5 py-3.5 bg-[#151519] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (isAppExitFlow) {
                      cancelAppExit();
                    } else {
                      setClosePromptDocId(null);
                    }
                  }}
                  className="px-3.5 py-1.5 text-[12px] font-medium rounded border border-white/15 text-zinc-200 hover:bg-white/10 transition-colors"
                >
                  {isManualClosing ? 'Cancel' : 'No'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (isAppExitFlow) {
                      advanceExitAfterDoc(closingDoc.id);
                    } else {
                      forceCloseDoc(closingDoc.id);
                    }
                  }}
                  className="px-3.5 py-1.5 text-[12px] font-medium rounded border border-red-400/35 bg-red-500/15 text-red-200 hover:bg-red-500/25 transition-colors"
                >
                  {isManualClosing ? 'Discard & Next' : "Don't Save & Close"}
                </button>
                <button
                  type="button"
                  disabled={isExporting !== null}
                  onClick={async () => {
                    if (closingDoc.smartObjectSource) {
                      await handleSaveSmartObject(closingDoc.id);
                      if (isAppExitFlow) {
                        advanceExitAfterDoc(closingDoc.id);
                      } else {
                        forceCloseDoc(closingDoc.id);
                      }
                      return;
                    }
                    const ok = await handleSaveActivePsd(false, closingDoc.id);
                    if (ok) {
                      if (isAppExitFlow) {
                        advanceExitAfterDoc(closingDoc.id);
                      } else {
                        forceCloseDoc(closingDoc.id);
                      }
                    }
                  }}
                  className="px-4 py-1.5 text-[12px] font-semibold rounded bg-[#E5A93C] hover:bg-[#f0b951] text-[#0D0D0F] disabled:opacity-50 transition-colors"
                >
                  {isExporting === 'psd' ? 'Saving…' : isManualClosing ? 'Save & Next' : 'Save'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
