import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleSlash,
  ExternalLink,
  FolderInput,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Minus,
  Paintbrush,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import { AssetCategory, PhotoItem, StudioAsset } from '../types/album';
import { BuilderOptions, BuilderSide } from '../utils/layoutBuilder';
import { PFixSettings } from '../utils/pfixEngine';
import { SkinFixSettings } from '../utils/skinFixEngine';
import { PFixInteractiveTool, PFixPanel } from './PFixPanel';

interface BottomDockProps {
  photos: PhotoItem[];
  selectedPhotoIds: Set<string>;
  usedPhotoIds: Set<string>;
  photoFolderName: string | null;
  isPolling: boolean;
  isMoving: boolean;
  clipAsSmartObject: boolean;
  assets: StudioAsset[];
  onToggleSmartObject: (val: boolean) => void;
  onOpenPhotosFolder: () => void;
  onClearPhotosFolder?: () => void;
  onFallbackUploadPhotos: (files: FileList) => void;
  onSelectPhoto: (id: string, mode: 'single' | 'toggle' | 'range') => void;
  onDoubleClickPhoto: (photoId: string) => void;
  onMarkPhotosUsed: (ids: string[], used: boolean) => void;
  onSelectAllUnused: () => void;
  onClearSelection: () => void;
  onMoveUsedToFolder: () => void;
  onMoveSelectedToNotUsed: () => void;
  selectedLayerCount: number;
  onOpenAssetsFolder: (category: AssetCategory) => void;
  onClearAssetsCategory?: (category: AssetCategory) => void;
  onBatchClipSelectedPhotos?: (photoIds: string[]) => void;
  isImagesDetached?: boolean;
  onSplitImagesWindow?: () => void;
  onDockImagesWindow?: () => void;
  thumbSize?: number;
  onChangeThumbSize?: (size: number) => void;
  sheetBoxCounts?: { total: number; portrait: number; landscape: number };
  onFillSheetFromSelectedPhotos?: () => void;
  onApplyAsset: (asset: StudioAsset) => void;
  onBuilderCreateLayout: (count: number, side: BuilderSide, options: BuilderOptions) => void;
  onBuilderQuickClip: (side: BuilderSide, options: BuilderOptions) => void;
  onRenameSelectedClipBox: (targetName: 'RAPID_CLIP_BOX' | 'RAPID_CLIP_BOX_V') => void;
  onGenerateBackground?: (mode: 'gradient' | 'split' | 'half') => void;
  // P-Fix console props
  pfixHasTarget: boolean;
  pfixTargetName: string | null;
  pfixSettings: PFixSettings;
  pfixCanUndo: boolean;
  pfixCanRedo: boolean;
  pfixHasCopied: boolean;
  pfixIsBusy: boolean;
  pfixInteractiveTool: PFixInteractiveTool;
  pfixBrushSize: number;
  pfixBrushFeather: number;
  onPFixChangeTool: (tool: PFixInteractiveTool) => void;
  onPFixChangeBrushSize: (size: number) => void;
  onPFixChangeBrushFeather: (feather: number) => void;
  onPFixApplyPatch: (updater: (prev: PFixSettings) => PFixSettings, label?: string) => void;
  onPFixUndo: () => void;
  onPFixRedo: () => void;
  onPFixRevert: () => void;
  onPFixCopy: () => void;
  onPFixPaste: () => void;
  onPFixBatchProcess: () => void;
  onPFixLoadCubeLut: (file: File) => void;
  onApplySkinFix?: (settings: SkinFixSettings) => void;
  // Optional voice navigation props
  externalTabSignal?: { tab: 'images' | 'assets' | 'pfix' | 'builder'; nonce: number } | null;
  focusedPhotoId?: string | null;
  voiceStickyMod?: 'shift' | 'ctrl' | null;
  isThumbsLoading?: boolean;
  thumbsProgress?: { done: number; total: number } | null;
}

type PhotoFilter = 'all' | 'red' | 'yellow' | 'landscape' | 'unused';

const SPECIAL_RED_RE = /(big|highlight|half|hlaf|special)/i;

function classifyPhotoCard(p: PhotoItem): 'red' | 'yellow' | 'normal' {
  if (SPECIAL_RED_RE.test(p.name) || p.isHighlight) return 'red';
  if (p.height > p.width || p.isPortrait) return 'yellow';
  return 'normal';
}

const ASSET_TABS: Array<{ id: AssetCategory; label: string }> = [
  { id: 'masks', label: 'Masks' },
  { id: 'backgrounds', label: 'Backgrounds' },
  { id: 'stickers', label: 'Stickers / Clipart' },
  { id: 'overlays', label: 'Overlays' },
];

const GRID_GAP = 8;

const BottomDockInner: React.FC<BottomDockProps> = ({
  photos,
  selectedPhotoIds,
  usedPhotoIds,
  photoFolderName,
  isPolling,
  isMoving,
  clipAsSmartObject,
  assets,
  onToggleSmartObject,
  onOpenPhotosFolder,
  onClearPhotosFolder,
  onFallbackUploadPhotos,
  onSelectPhoto,
  onDoubleClickPhoto,
  onMarkPhotosUsed,
  onSelectAllUnused,
  onClearSelection,
  onMoveUsedToFolder,
  onMoveSelectedToNotUsed,
  selectedLayerCount,
  onOpenAssetsFolder,
  onClearAssetsCategory,
  onBatchClipSelectedPhotos,
  isImagesDetached = false,
  onSplitImagesWindow,
  onDockImagesWindow,
  thumbSize: controlledThumbSize,
  onChangeThumbSize,
  sheetBoxCounts,
  onFillSheetFromSelectedPhotos,
  onApplyAsset,
  onBuilderCreateLayout,
  onBuilderQuickClip,
  onRenameSelectedClipBox,
  onGenerateBackground,
  pfixHasTarget,
  pfixTargetName,
  pfixSettings,
  pfixCanUndo,
  pfixCanRedo,
  pfixHasCopied,
  pfixIsBusy,
  pfixInteractiveTool,
  pfixBrushSize,
  pfixBrushFeather,
  onPFixChangeTool,
  onPFixChangeBrushSize,
  onPFixChangeBrushFeather,
  onPFixApplyPatch,
  onPFixUndo,
  onPFixRedo,
  onPFixRevert,
  onPFixCopy,
  onPFixPaste,
  onPFixBatchProcess,
  onPFixLoadCubeLut,
  onApplySkinFix,
  externalTabSignal,
  focusedPhotoId,
  voiceStickyMod,
  isThumbsLoading = false,
  thumbsProgress = null,
}) => {
  const [activeTab, setActiveTab] = useState<'images' | 'assets' | 'pfix' | 'builder'>('images');
  const [bgGenMode, setBgGenMode] = useState<'gradient' | 'split' | 'half'>('gradient');
  const [builderSide, setBuilderSide] = useState<BuilderSide>('right');
  const [builderRounded, setBuilderRounded] = useState(false);
  const [builderStroke, setBuilderStroke] = useState(true);
  const [photoFilter, setPhotoFilter] = useState<PhotoFilter>('all');
  const [assetSubTab, setAssetSubTab] = useState<AssetCategory>('masks');
  const [localThumbSize, setLocalThumbSize] = useState<number>(118);
  const thumbSize = controlledThumbSize ?? localThumbSize;
  const setThumbSize = (val: number | ((prev: number) => number)) => {
    const next = typeof val === 'function' ? val(thumbSize) : val;
    const clamped = Math.max(60, Math.min(280, next));
    setLocalThumbSize(clamped);
    onChangeThumbSize?.(clamped);
  };
  const fileInputRef = useRef<HTMLInputElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportWidth, setViewportWidth] = useState(960);
  const [viewportHeight, setViewportHeight] = useState(190);
  const [photoMenu, setPhotoMenu] = useState<{
    visible: boolean;
    x: number;
    y: number;
    targetIds: string[];
  }>({ visible: false, x: 0, y: 0, targetIds: [] });

  useEffect(() => {
    const el = stripRef.current;
    if (!el) return;
    const measure = () => {
      setViewportWidth(el.clientWidth || 960);
      setViewportHeight(el.clientHeight || 190);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [activeTab]);

  // Ctrl + Scroll Wheel over Image Grid dynamically zooms thumbnails 60px..280px in 15px steps!
  useEffect(() => {
    const el = stripRef.current;
    if (!el || activeTab !== 'images') return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        e.stopPropagation();
        const delta = e.deltaY < 0 ? 15 : -15;
        setThumbSize((prev) => Math.max(60, Math.min(280, prev + delta)));
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [activeTab]);

  const dockHeight = Math.max(248, Math.min(340, thumbSize + 132));

  // Ordered selection map (1, 2, 3...) preserving exact user click order!
  const selectionOrderMap = useMemo(() => {
    const map = new Map<string, number>();
    let idx = 1;
    for (const id of selectedPhotoIds) {
      map.set(id, idx++);
    }
    return map;
  }, [selectedPhotoIds]);

  const filteredPhotos = useMemo(() => {
    switch (photoFilter) {
      case 'unused':
        return photos.filter((p) => !usedPhotoIds.has(p.id));
      case 'red':
        return photos.filter((p) => classifyPhotoCard(p) === 'red');
      case 'yellow':
        return photos.filter((p) => classifyPhotoCard(p) === 'yellow');
      case 'landscape':
        return photos.filter((p) => classifyPhotoCard(p) === 'normal');
      default:
        return photos;
    }
  }, [photos, photoFilter, usedPhotoIds]);

  const counts = useMemo(() => {
    let red = 0;
    let yellow = 0;
    let normal = 0;
    let used = 0;
    for (const p of photos) {
      const cls = classifyPhotoCard(p);
      if (cls === 'red') red++;
      else if (cls === 'yellow') yellow++;
      else normal++;
      if (usedPhotoIds.has(p.id)) used++;
    }
    return {
      total: photos.length,
      red,
      yellow,
      landscape: normal,
      used,
      unused: photos.length - used,
    };
  }, [photos, usedPhotoIds]);

  // High-speed row-level virtualization for CSS Grid auto-fill columns
  const usableWidth = Math.max(200, viewportWidth - 24);
  const cols = Math.max(1, Math.floor((usableWidth + GRID_GAP) / (thumbSize + GRID_GAP)));
  const cardHeight = Math.round(thumbSize * 0.86);
  const rowStride = cardHeight + GRID_GAP;
  const totalRows = Math.ceil(filteredPhotos.length / cols);
  const startRow = Math.max(0, Math.floor(scrollTop / rowStride) - 1);
  const endRow = Math.min(totalRows, Math.ceil((scrollTop + viewportHeight) / rowStride) + 2);
  const startIdx = startRow * cols;
  const endIdx = Math.min(filteredPhotos.length, endRow * cols);
  const virtualSlice = filteredPhotos.slice(startIdx, endIdx);
  const topPad = startRow * rowStride;
  const bottomPad = Math.max(0, (totalRows - endRow) * rowStride);

  const visibleAssets = useMemo(
    () => assets.filter((a) => a.category === assetSubTab),
    [assets, assetSubTab]
  );

  // Switch active tab when voice command requests it (e.g., "open images")
  useEffect(() => {
    if (!externalTabSignal) return;
    setActiveTab(externalTabSignal.tab);
    if (externalTabSignal.tab === 'images') {
      setPhotoFilter('all');
    }
  }, [externalTabSignal]);

  // Smoothly scroll the focused photo row into view during voice Next/Back navigation
  useEffect(() => {
    if (!focusedPhotoId || activeTab !== 'images') return;
    const el = stripRef.current;
    if (!el) return;
    const idx = filteredPhotos.findIndex((p) => p.id === focusedPhotoId);
    if (idx === -1) return;
    const row = Math.floor(idx / cols);
    const rowTop = row * rowStride;
    const rowBottom = rowTop + cardHeight;
    if (rowTop < el.scrollTop) {
      el.scrollTop = Math.max(0, rowTop - 8);
    } else if (rowBottom > el.scrollTop + el.clientHeight) {
      el.scrollTop = Math.max(0, rowBottom - el.clientHeight + 16);
    }
  }, [focusedPhotoId, activeTab, filteredPhotos, cols, rowStride, cardHeight]);

  return (
    <section className="flex-1 min-h-0 flex flex-col bg-[#1E1E1E]">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onFallbackUploadPhotos(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* Toolbar */}
      <div className="h-9 shrink-0 flex items-center justify-between gap-2 px-3 bg-[#1B1B1F] border-b border-white/8 overflow-x-auto">
        <div className="flex items-center gap-1 shrink-0 h-full">
          <button
            onClick={() => setActiveTab('images')}
            title="Browse & select photos to drag or clip onto sheets"
            className={`h-full px-2.5 flex items-center gap-1.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
              activeTab === 'images'
                ? 'border-[#E5A93C] text-white'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>Images</span>
            <span className="font-mono-tabular text-[10px] text-zinc-400">{counts.total}</span>
          </button>

          <button
            onClick={() => setActiveTab('assets')}
            title="Backgrounds, masks, stickers & overlays library"
            className={`h-full px-2.5 flex items-center gap-1.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
              activeTab === 'assets'
                ? 'border-[#E5A93C] text-white'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Assets</span>
          </button>

          <button
            onClick={() => setActiveTab('pfix')}
            title="Non-destructive portrait retouch, lighting, LUTs & BG removal"
            className={`h-full px-2.5 flex items-center gap-1.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
              activeTab === 'pfix'
                ? 'border-[#E5A93C] text-[#E5A93C]'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Wand2 className="w-3.5 h-3.5" />
            <span>P-Fix</span>
          </button>

          <button
            onClick={() => setActiveTab('builder')}
            title="1–9 rapid album layout box builder & auto-rename tools"
            className={`h-full px-2.5 flex items-center gap-1.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
              activeTab === 'builder'
                ? 'border-[#E5A93C] text-white'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>Builder</span>
          </button>

          <div className="flex items-center gap-0.5 pl-1 ml-0.5 border-l border-white/10">
            <button
              type="button"
              onClick={() =>
                onBuilderQuickClip('left', { rounded: builderRounded, stroke: builderStroke })
              }
              title="Build layout on LEFT half & clip selected images"
              className="w-6 h-6 flex items-center justify-center rounded bg-[#121215] hover:bg-[#E5A93C] text-zinc-200 hover:text-[#0D0D0F] border border-white/12 transition-colors"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                onBuilderQuickClip('right', { rounded: builderRounded, stroke: builderStroke })
              }
              title="Build layout on RIGHT half & clip selected images"
              className="w-6 h-6 flex items-center justify-center rounded bg-[#121215] hover:bg-[#E5A93C] text-zinc-200 hover:text-[#0D0D0F] border border-white/12 transition-colors"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {activeTab === 'images' ? (
          <div className="flex items-center gap-1.5 shrink-0">
            {isPolling && (
              <span className="flex items-center gap-1 text-[10px] font-mono-tabular text-emerald-400 whitespace-nowrap">
                <RefreshCw className="w-3 h-3 animate-spin" style={{ animationDuration: '6s' }} />
                {photoFolderName}
              </span>
            )}

            <button
              onClick={onOpenPhotosFolder}
              title="Open a local folder of photos into the filmstrip"
              className="flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-[#E5A93C] hover:bg-[#f0b951] text-[#0D0D0F] rounded whitespace-nowrap"
            >
              <FolderOpen className="w-3 h-3" />
              Open Folder
            </button>

            {onClearPhotosFolder && (
              <button
                type="button"
                onClick={onClearPhotosFolder}
                disabled={photos.length === 0 && !photoFolderName}
                title="Clear Loaded Images Folder"
                aria-label="Clear Loaded Images Folder"
                className="flex items-center justify-center p-1.5 text-zinc-300 hover:text-rose-200 hover:bg-rose-500/15 border border-white/10 hover:border-rose-500/35 rounded transition-colors disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
              >
                <Paintbrush className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              onClick={() => fileInputRef.current?.click()}
              title="Import individual image files into the filmstrip"
              className="flex items-center gap-1 px-2 py-1 text-[11px] text-zinc-300 hover:text-white hover:bg-white/10 border border-white/10 rounded whitespace-nowrap"
            >
              <Upload className="w-3 h-3" />
              Add Files
            </button>

            <label
              className="flex items-center gap-1.5 px-2 py-1 rounded bg-[#121215] border border-white/10 text-[10px] text-zinc-200 cursor-pointer select-none whitespace-nowrap"
              title="Clip photos as real Photoshop Smart Objects (uncropped original embedded)"
            >
              <input
                type="checkbox"
                checked={clipAsSmartObject}
                onChange={(e) => onToggleSmartObject(e.target.checked)}
                className="accent-[#E5A93C] w-3 h-3"
              />
              Smart Object
            </label>

            <div className="flex items-center gap-0.5 bg-[#121215] p-0.5 rounded border border-white/8">
              {(
                [
                  ['all', `All (${counts.total})`],
                  ['red', `Red (${counts.red})`],
                  ['yellow', `Yellow (${counts.yellow})`],
                  ['landscape', `Landscape (${counts.landscape})`],
                  ['unused', `Free (${counts.unused})`],
                ] as Array<[PhotoFilter, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => {
                    setPhotoFilter(key);
                    if (stripRef.current) stripRef.current.scrollTop = 0;
                    setScrollTop(0);
                  }}
                  title={
                    key === 'red'
                      ? 'Red (Big/Highlight/Half/Hlaf/Special)'
                      : key === 'yellow'
                      ? 'Yellow (Portrait photos)'
                      : undefined
                  }
                  className={`px-1.5 py-0.5 text-[10px] font-medium rounded-sm whitespace-nowrap ${
                    photoFilter === key
                      ? key === 'red'
                        ? 'bg-[#7F1D1D] text-red-100 border border-[#EF4444]/60'
                        : key === 'yellow'
                        ? 'bg-[#713F12] text-yellow-100 border border-[#FACC15]/60'
                        : 'bg-[#2a2a32] text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              onClick={onMoveUsedToFolder}
              disabled={counts.used === 0 || isMoving}
              title="Move all placed/used photos into a 'used' subfolder"
              className="flex items-center gap-1 px-2 py-1 text-[10px] font-medium bg-emerald-500/12 hover:bg-emerald-500/22 text-emerald-300 border border-emerald-500/25 rounded whitespace-nowrap disabled:opacity-35"
            >
              <FolderInput className="w-3 h-3" />
              Used→folder
            </button>

            <button
              onClick={onMoveSelectedToNotUsed}
              disabled={selectedPhotoIds.size === 0 || isMoving}
              title="Move selected photos into a 'not used' subfolder"
              className="flex items-center gap-1 px-2 py-1 text-[10px] font-medium bg-rose-500/12 hover:bg-rose-500/22 text-rose-300 border border-rose-500/25 rounded whitespace-nowrap disabled:opacity-35"
            >
              <FolderInput className="w-3 h-3" />
              Sel→not used
            </button>
          </div>
        ) : activeTab === 'assets' ? (
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="flex items-center gap-1 bg-[#121215] p-0.5 rounded border border-white/8">
              {ASSET_TABS.map((sub) => {
                const isCurr = assetSubTab === sub.id;
                const catCount = assets.filter((a) => a.category === sub.id && a.isLocal).length;
                return (
                  <div
                    key={sub.id}
                    className={`flex items-center rounded-sm overflow-hidden transition-colors ${
                      isCurr
                        ? 'bg-[#E5A93C] text-[#0D0D0F]'
                        : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/5'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setAssetSubTab(sub.id)}
                      className="px-2 py-0.5 text-[11px] font-medium whitespace-nowrap cursor-pointer"
                    >
                      {sub.label}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setAssetSubTab(sub.id);
                        onOpenAssetsFolder(sub.id);
                      }}
                      title="Load Folder"
                      className={`p-1 transition-colors cursor-pointer ${
                        isCurr
                          ? 'hover:bg-black/15 text-[#0D0D0F]'
                          : 'hover:bg-white/10 text-[#E5A93C]'
                      }`}
                    >
                      <FolderOpen className="w-3 h-3" />
                    </button>
                    {onClearAssetsCategory && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onClearAssetsCategory(sub.id);
                        }}
                        disabled={catCount === 0}
                        title="Clear Loaded Folder"
                        className={`p-1 transition-colors cursor-pointer disabled:opacity-30 ${
                          isCurr
                            ? 'hover:bg-black/15 text-[#0D0D0F]'
                            : 'hover:bg-rose-500/20 text-rose-400'
                        }`}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ) : activeTab === 'pfix' ? (
          <div className="flex items-center gap-2 shrink-0 text-[10.5px] font-mono-tabular text-zinc-400">
            <span className="text-[#E5A93C] font-semibold">Studio Retouch Console</span>
            <span>· Non-destructive pixel engine</span>
          </div>
        ) : (
          <div className="flex items-center gap-3 shrink-0 text-[11px] text-zinc-300 font-mono-tabular">
            <span>
              Side: <span className="text-[#E5A93C] uppercase font-semibold">{builderSide}</span>
            </span>
            <span>
              Selected Photos: <span className="text-white font-semibold">{selectedPhotoIds.size}</span>
            </span>
            <span>
              Selected Layers: <span className="text-white font-semibold">{selectedLayerCount}</span>
            </span>
          </div>
        )}
      </div>

      {/* Body */}
      {activeTab === 'images' ? (
        isImagesDetached ? (
          <div className="flex-1 min-h-0 flex items-center justify-center gap-3 px-4 py-3 text-xs text-zinc-300 bg-[#18181c]">
            <ExternalLink className="w-4 h-4 text-[#E5A93C]" />
            <span>Images Browser is open in a separate resizable window.</span>
            {onDockImagesWindow && (
              <button
                type="button"
                onClick={onDockImagesWindow}
                className="px-3 py-1 rounded bg-[#E5A93C] hover:bg-[#f0b951] text-[#0D0D0F] text-xs font-semibold cursor-pointer"
              >
                Dock Back Here
              </button>
            )}
          </div>
        ) : (
        <div className="flex-1 min-h-0 flex flex-col">
          <div className="flex items-center justify-between px-3 py-1 text-[10px] text-zinc-400 border-b border-white/[0.04] shrink-0 gap-2">
            <div className="flex items-center gap-3 overflow-hidden">
              {onSplitImagesWindow && (
                <button
                  type="button"
                  onClick={onSplitImagesWindow}
                  title="Detach Images tab into its own resizable window"
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/8 hover:bg-[#E5A93C] text-zinc-100 hover:text-[#0D0D0F] border border-white/15 font-semibold whitespace-nowrap transition-colors cursor-pointer"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>Split THIS</span>
                </button>
              )}
              <span className="font-mono-tabular text-zinc-200 font-semibold whitespace-nowrap">
                Total: <span className="text-white">{counts.total}</span> · Used:{' '}
                <span className="text-emerald-400">{counts.used}</span>
              </span>
              {voiceStickyMod && (
                <span
                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider whitespace-nowrap ${
                    voiceStickyMod === 'shift'
                      ? 'bg-sky-500/20 text-sky-300 border border-sky-400/50'
                      : 'bg-amber-500/20 text-amber-300 border border-amber-400/50'
                  }`}
                >
                  Voice: {voiceStickyMod === 'shift' ? 'Shift Hold' : 'Ctrl Hold'}
                </span>
              )}
              <span className="flex items-center gap-1 whitespace-nowrap">
                <span className="inline-block w-2.5 h-2.5 bg-[#7F1D1D] border-2 border-[#EF4444] rounded-[1px]" />
                Big/Highlight
              </span>
              <span className="flex items-center gap-1 whitespace-nowrap">
                <span className="inline-block w-2.5 h-2.5 bg-[#713F12] border-2 border-[#FACC15] rounded-[1px]" />
                Portrait
              </span>
              <span className="flex items-center gap-1 whitespace-nowrap">
                <span className="inline-block w-2.5 h-2.5 bg-[#1E1E24] border-2 border-[#33333D] rounded-[1px]" />
                Landscape
              </span>
              <span className="text-zinc-500 hidden xl:inline whitespace-nowrap">
                Ctrl+Scroll resize · Ctrl/Shift select
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {sheetBoxCounts && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <span
                    className="px-2 py-0.5 rounded bg-[#121215] border border-white/12 text-[10px] font-mono-tabular text-zinc-200 whitespace-nowrap"
                    title="Clip boxes detected on the active sheet"
                  >
                    Sheet Boxes:{' '}
                    <strong className="text-white">{sheetBoxCounts.total}</strong> (
                    <span className="text-yellow-400">{sheetBoxCounts.portrait}P</span> ·{' '}
                    <span className="text-zinc-300">{sheetBoxCounts.landscape}L</span>)
                  </span>
                  {onFillSheetFromSelectedPhotos && (
                    <button
                      type="button"
                      onClick={onFillSheetFromSelectedPhotos}
                      disabled={sheetBoxCounts.total === 0}
                      title="Fill active sheet boxes with selected matching Portrait & Landscape images"
                      className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-[#E5A93C] hover:bg-[#f0b951] disabled:opacity-35 disabled:cursor-not-allowed text-[#0D0D0F] text-[10px] font-bold whitespace-nowrap transition-colors cursor-pointer"
                    >
                      <Sparkles className="w-2.5 h-2.5" />
                      Fill
                    </button>
                  )}
                </div>
              )}
              <div className="flex items-center gap-1 bg-[#121215] px-1.5 py-0.5 rounded border border-white/10">
                <button
                  type="button"
                  onClick={() => setThumbSize((s) => Math.max(60, s - 15))}
                  title="Decrease thumbnail size"
                  className="text-zinc-400 hover:text-white"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <input
                  type="range"
                  min={60}
                  max={280}
                  step={15}
                  value={thumbSize}
                  onChange={(e) => setThumbSize(Number(e.target.value))}
                  className="studio-slider w-16"
                  title="Thumbnail grid size (60–280px)"
                />
                <button
                  type="button"
                  onClick={() => setThumbSize((s) => Math.min(280, s + 15))}
                  title="Increase thumbnail size"
                  className="text-zinc-400 hover:text-white"
                >
                  <Plus className="w-3 h-3" />
                </button>
                <span className="text-[9.5px] font-mono-tabular text-zinc-300 w-7 text-right">
                  {thumbSize}
                </span>
              </div>
              <button onClick={onSelectAllUnused} className="text-zinc-300 hover:text-[#E5A93C] whitespace-nowrap">
                Select unused
              </button>
              {selectedPhotoIds.size > 0 && (
                <button onClick={onClearSelection} className="text-[#E5A93C] hover:underline whitespace-nowrap">
                  Clear ({selectedPhotoIds.size})
                </button>
              )}
            </div>
          </div>

          <div
            ref={stripRef}
            onScroll={(e) => setScrollTop((e.target as HTMLDivElement).scrollTop)}
            className="flex-1 overflow-y-auto overflow-x-hidden px-3 py-2 relative overscroll-contain"
            title="Ctrl+Scroll wheel to smoothly resize thumbnail cards (60px–280px)"
            style={{ ['--thumb-size' as string]: `${thumbSize}px` }}
          >
            {isThumbsLoading && (
              <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-[#121215]/90 backdrop-blur-[2px]">
                <RefreshCw className="w-5 h-5 text-[#E5A93C] animate-spin" />
                <span className="text-[12px] font-medium text-zinc-200">
                  Loading images...
                  {thumbsProgress && thumbsProgress.total > 0
                    ? ` (${thumbsProgress.done}/${thumbsProgress.total})`
                    : ''}
                </span>
              </div>
            )}
            {filteredPhotos.length === 0 ? (
              <div className="h-full flex items-center justify-center gap-3 text-xs text-zinc-500">
                <span>
                  {photos.length === 0
                    ? 'No photos loaded yet. Open a local folder to start.'
                    : 'No photos match this filter.'}
                </span>
                <button
                  onClick={onOpenPhotosFolder}
                  className="px-3 py-1.5 bg-[#E5A93C] hover:bg-[#f0b951] text-[#0D0D0F] font-semibold rounded"
                >
                  Open Photos Folder
                </button>
              </div>
            ) : (
              <div style={{ paddingTop: topPad, paddingBottom: bottomPad }}>
                <div
                  className="grid"
                  style={{
                    gridTemplateColumns: `repeat(auto-fill, minmax(${thumbSize}px, 1fr))`,
                    gap: GRID_GAP,
                  }}
                >
                  {virtualSlice.map((photo) => {
                    const selOrder = selectionOrderMap.get(photo.id);
                    const isSelected = selOrder !== undefined;
                    const isUsed = usedPhotoIds.has(photo.id);
                    const cls = classifyPhotoCard(photo);

                    const cardBg =
                      cls === 'red' ? '#7F1D1D' : cls === 'yellow' ? '#713F12' : '#1E1E24';
                    const cardBorder =
                      cls === 'red'
                        ? '2px solid #EF4444'
                        : cls === 'yellow'
                        ? '2px solid #FACC15'
                        : '2px solid #33333D';

                    const isFocused = Boolean(focusedPhotoId && photo.id === focusedPhotoId);
                    return (
                      <div
                        key={photo.id}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData('application/x-rapid-photo', photo.id);
                          e.dataTransfer.effectAllowed = 'copy';
                        }}
                        onClick={(e) => {
                          if (e.shiftKey) onSelectPhoto(photo.id, 'range');
                          else if (e.ctrlKey || e.metaKey) onSelectPhoto(photo.id, 'toggle');
                          else onSelectPhoto(photo.id, 'single');
                        }}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          onDoubleClickPhoto(photo.id);
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          const ids = selectedPhotoIds.has(photo.id)
                            ? Array.from(selectedPhotoIds)
                            : [photo.id];
                          if (!selectedPhotoIds.has(photo.id)) {
                            onSelectPhoto(photo.id, 'single');
                          }
                          setPhotoMenu({
                            visible: true,
                            x: e.clientX,
                            y: e.clientY,
                            targetIds: ids,
                          });
                        }}
                        className={`group relative rounded-[4px] cursor-pointer overflow-hidden flex flex-col transition-transform ${
                          isFocused
                            ? isSelected
                              ? 'ring-2 ring-cyan-400 ring-offset-2 ring-offset-[#E5A93C]'
                              : 'ring-2 ring-cyan-400 ring-offset-2 ring-offset-[#161619]'
                            : isSelected
                            ? 'ring-2 ring-[#E5A93C] ring-offset-2 ring-offset-[#161619]'
                            : 'hover:brightness-110'
                        }`}
                        style={{
                          height: cardHeight,
                          padding: 6,
                          backgroundColor: cardBg,
                          border: cardBorder,
                        }}
                        title={`${photo.name} (${photo.width}×${photo.height})`}
                      >
                        <div className="relative flex-1 min-h-0 w-full flex items-center justify-center rounded-[2px] overflow-hidden bg-black/30">
                          <img
                            src={photo.thumbnailSrc}
                            alt={photo.name}
                            loading="lazy"
                            decoding="async"
                            draggable={false}
                            referrerPolicy="no-referrer"
                            className={`w-full h-full object-contain ${
                              isUsed ? 'opacity-40 grayscale-[35%]' : 'opacity-100'
                            }`}
                          />

                          {cls === 'red' && (
                            <span className="absolute top-1 left-1 px-1.5 py-px bg-[#DC2626] text-white text-[8px] font-bold tracking-wider rounded-[2px] shadow">
                              SPECIAL
                            </span>
                          )}

                          {cls === 'yellow' && (
                            <span className="absolute top-1 left-1 px-1 py-px bg-[#FACC15] text-zinc-950 text-[8px] font-bold tracking-wider rounded-[2px] shadow">
                              PORTRAIT
                            </span>
                          )}

                          {isSelected && (
                            <span
                              title={`Selection order #${selOrder}`}
                              className="absolute top-1 right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#E5A93C] text-[#0D0D0F] text-[9.5px] font-mono-tabular font-bold flex items-center justify-center shadow"
                            >
                              {selOrder}
                            </span>
                          )}

                          {isUsed && (
                            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                              <span className="px-1.5 py-0.5 bg-[#0D0D0F]/85 border border-white/25 text-zinc-200 text-[9px] font-mono-tabular font-semibold tracking-wider rounded-[2px]">
                                USED
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="pt-1 text-[9px] font-mono-tabular text-zinc-100 truncate leading-none">
                          {photo.name}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
        )
      ) : activeTab === 'assets' ? (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {assetSubTab === 'backgrounds' && onGenerateBackground && (
            <div className="shrink-0 flex items-center gap-3 px-3 py-1.5 bg-[#121216] border-b border-white/8 text-[11px]">
              <span className="text-zinc-400 font-semibold uppercase tracking-wider text-[10px]">
                Generate BG
              </span>
              {(['gradient', 'split', 'half'] as const).map((m) => (
                <label
                  key={m}
                  className="flex items-center gap-1.5 text-zinc-200 cursor-pointer select-none capitalize"
                >
                  <input
                    type="radio"
                    name="bg-gen-mode"
                    value={m}
                    checked={bgGenMode === m}
                    onChange={() => setBgGenMode(m)}
                    className="accent-[#E5A93C] w-3.5 h-3.5"
                  />
                  <span>{m}</span>
                </label>
              ))}
              <button
                type="button"
                onClick={() => onGenerateBackground(bgGenMode)}
                className="flex items-center gap-1 px-3 py-1 rounded bg-[#E5A93C] hover:bg-[#f0b951] text-[#0D0D0F] font-bold text-[11px] transition-colors"
              >
                <Sparkles className="w-3 h-3" />
                Generate
              </button>
            </div>
          )}
          <div className="flex-1 overflow-x-auto overflow-y-hidden px-3 py-2 flex items-center gap-3">
            {visibleAssets.map((asset) => (
              <button
                key={asset.id}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData('application/x-rapid-asset', asset.id);
                  e.dataTransfer.effectAllowed = 'copy';
                }}
                onClick={() => onApplyAsset(asset)}
                className="group relative shrink-0 w-[138px] h-[118px] rounded border border-white/10 hover:border-[#E5A93C] bg-[#101013] overflow-hidden flex flex-col transition-all"
              >
                <div
                  className={`flex-1 w-full flex items-center justify-center overflow-hidden p-2 ${
                    asset.category === 'stickers' || asset.category === 'masks'
                      ? 'alpha-checker'
                      : ''
                  }`}
                >
                  <img
                    src={asset.src}
                    alt={asset.name}
                    draggable={false}
                    referrerPolicy="no-referrer"
                    className="max-w-full max-h-full object-contain"
                  />
                </div>
                <div className="w-full px-2 py-1 bg-[#1b1b1f] border-t border-white/8 text-[10px] font-medium text-zinc-200 truncate text-left">
                  {asset.name}
                </div>
              </button>
            ))}
          </div>
        </div>
      ) : activeTab === 'pfix' ? (
        <PFixPanel
          hasTargetPhoto={pfixHasTarget}
          targetName={pfixTargetName}
          settings={pfixSettings}
          canUndo={pfixCanUndo}
          canRedo={pfixCanRedo}
          hasCopied={pfixHasCopied}
          isBusy={pfixIsBusy}
          interactiveTool={pfixInteractiveTool}
          brushSize={pfixBrushSize}
          brushFeather={pfixBrushFeather}
          onChangeInteractiveTool={onPFixChangeTool}
          onChangeBrushSize={onPFixChangeBrushSize}
          onChangeBrushFeather={onPFixChangeBrushFeather}
          onApplyPatch={onPFixApplyPatch}
          onUndo={onPFixUndo}
          onRedo={onPFixRedo}
          onRevert={onPFixRevert}
          onCopy={onPFixCopy}
          onPaste={onPFixPaste}
          onBatchProcess={onPFixBatchProcess}
          onLoadCubeLut={onPFixLoadCubeLut}
          onApplySkinFix={onApplySkinFix}
        />
      ) : (
        <div className="flex-1 min-h-0 px-4 py-3 flex flex-col justify-center gap-3 overflow-x-auto">
          {/* Options row: Side radios + Rounded / Stroke checkboxes */}
          <div className="flex flex-wrap items-center gap-5">
            <div className="flex items-center gap-3 bg-[#121215] px-3 py-1.5 rounded border border-white/10">
              <span className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">
                Side
              </span>
              <label className="flex items-center gap-1.5 text-xs text-zinc-200 cursor-pointer select-none">
                <input
                  type="radio"
                  name="builder-side"
                  value="left"
                  checked={builderSide === 'left'}
                  onChange={() => setBuilderSide('left')}
                  className="accent-[#E5A93C] w-3.5 h-3.5"
                />
                <span>LEFT</span>
              </label>
              <label className="flex items-center gap-1.5 text-xs text-zinc-200 cursor-pointer select-none">
                <input
                  type="radio"
                  name="builder-side"
                  value="right"
                  checked={builderSide === 'right'}
                  onChange={() => setBuilderSide('right')}
                  className="accent-[#E5A93C] w-3.5 h-3.5"
                />
                <span>RIGHT</span>
              </label>
            </div>

            <div className="flex items-center gap-4 bg-[#121215] px-3 py-1.5 rounded border border-white/10">
              <label className="flex items-center gap-1.5 text-xs text-zinc-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={builderRounded}
                  onChange={(e) => setBuilderRounded(e.target.checked)}
                  className="accent-[#E5A93C] w-3.5 h-3.5"
                />
                <span>Rounded</span>
              </label>
              <label className="flex items-center gap-1.5 text-xs text-zinc-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={builderStroke}
                  onChange={(e) => setBuilderStroke(e.target.checked)}
                  className="accent-[#E5A93C] w-3.5 h-3.5"
                />
                <span>Stroke</span>
              </label>
            </div>
          </div>

          {/* 1–9 layout buttons */}
          <div className="flex items-center gap-2 flex-wrap">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() =>
                  onBuilderCreateLayout(n, builderSide, {
                    rounded: builderRounded,
                    stroke: builderStroke,
                  })
                }
                className="w-11 h-9 rounded bg-[#222228] hover:bg-[#E5A93C] text-zinc-100 hover:text-[#0D0D0F] border border-white/12 hover:border-[#E5A93C] font-mono-tabular text-sm font-bold transition-colors"
                title={`Create ${n}-box RAPID_CLIP_BOX layout on ${builderSide.toUpperCase()} half`}
              >
                {n}
              </button>
            ))}
          </div>

          {/* AUTO SHEET / AUTO SHEET - V rename buttons */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onRenameSelectedClipBox('RAPID_CLIP_BOX')}
              className="px-4 py-1.5 rounded bg-[#E5A93C] hover:bg-[#f0b951] text-[#0D0D0F] text-xs font-bold tracking-wide transition-colors"
              title="Rename selected layer(s) to RAPID_CLIP_BOX"
            >
              AUTO SHEET
            </button>
            <button
              type="button"
              onClick={() => onRenameSelectedClipBox('RAPID_CLIP_BOX_V')}
              className="px-4 py-1.5 rounded bg-white/10 hover:bg-[#E5A93C] text-zinc-100 hover:text-[#0D0D0F] border border-white/15 text-xs font-bold tracking-wide transition-colors"
              title="Rename selected layer(s) to RAPID_CLIP_BOX_V"
            >
              AUTO SHEET - V
            </button>
            <span className="text-[10px] text-zinc-500 whitespace-nowrap">
              {selectedLayerCount > 0
                ? `${selectedLayerCount} layer(s) selected for rename`
                : 'Select layer(s) to rename'}
            </span>
          </div>
        </div>
      )}

      {/* Filmstrip Right-Click Context Menu */}
      {photoMenu.visible && (
        <div
          className="fixed inset-0 z-50"
          onMouseDown={() => setPhotoMenu((p) => ({ ...p, visible: false }))}
          onContextMenu={(e) => {
            e.preventDefault();
            setPhotoMenu((p) => ({ ...p, visible: false }));
          }}
        >
          <div
            style={{
              left: Math.min(photoMenu.x, window.innerWidth - 210),
              top: Math.max(8, Math.min(photoMenu.y, window.innerHeight - 160)),
            }}
            onMouseDown={(e) => e.stopPropagation()}
            className="fixed w-48 py-1.5 bg-[#1f1f24] border border-white/15 rounded-md shadow-2xl"
          >
            <div className="px-3 py-1 text-[10px] font-mono-tabular text-zinc-400 border-b border-white/10 mb-1">
              {photoMenu.targetIds.length} photo(s) selected
            </div>
            <button
              onClick={() => {
                onMarkPhotosUsed(photoMenu.targetIds, true);
                setPhotoMenu((p) => ({ ...p, visible: false }));
              }}
              className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-zinc-200 hover:bg-[#E5A93C] hover:text-[#0D0D0F]"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Mark as Used
            </button>
            <button
              onClick={() => {
                onMarkPhotosUsed(photoMenu.targetIds, false);
                setPhotoMenu((p) => ({ ...p, visible: false }));
              }}
              className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-zinc-200 hover:bg-[#E5A93C] hover:text-[#0D0D0F]"
            >
              <CircleSlash className="w-3.5 h-3.5" />
              Mark as Not Used
            </button>
            <div className="my-1 border-t border-white/10" />
            <button
              onClick={() => {
                if (onBatchClipSelectedPhotos && photoMenu.targetIds.length >= 1) {
                  onBatchClipSelectedPhotos(photoMenu.targetIds);
                } else {
                  onDoubleClickPhoto(photoMenu.targetIds[0]);
                }
                setPhotoMenu((p) => ({ ...p, visible: false }));
              }}
              className="w-full flex items-center gap-2 px-3 py-1.5 text-xs font-semibold text-[#E5A93C] hover:bg-[#E5A93C] hover:text-[#0D0D0F]"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              {photoMenu.targetIds.length > 1
                ? `Clip Selected (${photoMenu.targetIds.length})`
                : 'Clip'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
};

export const BottomDock = React.memo(BottomDockInner);
