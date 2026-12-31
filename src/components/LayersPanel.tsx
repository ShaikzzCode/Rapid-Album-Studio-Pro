import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Brush,
  Check,
  ChevronDown,
  ChevronRight,
  Contrast,
  CornerDownRight,
  Eye,
  EyeOff,
  FilePlus2,
  Folder,
  FolderOpen,
  GripVertical,
  Image as ImageIcon,
  Layers,
  Link2,
  Link2Off,
  Lock,
  Move,
  Paintbrush,
  SlidersHorizontal,
  Square,
  Trash2,
  Type,
  Unlock,
} from 'lucide-react';
import {
  AdjustmentType,
  AlbumLayer,
  BlendMode,
  LayerColorOverlay,
  LayerLabelColor,
  MaskShape,
  PHOTOSHOP_BLEND_MODE_GROUPS,
  PHOTOSHOP_LABEL_COLORS,
  StrokePosition,
} from '../types/album';

interface LayersPanelProps {
  layers: AlbumLayer[]; // bottom-to-top order
  selectedLayerIds: string[];
  selectedClipTarget: 'slot' | 'photo';
  activeEditTarget?: 'layer' | 'mask';
  soloMaskLayerId?: string | null;
  liveMaskThumbs?: Record<string, string>;
  onSelectLayer: (id: string, mode: 'single' | 'toggle' | 'range') => void;
  onSelectClipPhoto: (slotId: string) => void;
  onSelectEditTarget?: (layerId: string, target: 'layer' | 'mask') => void;
  onSelectMaskTarget?: (layerId: string, target: 'slot' | 'photo') => void;
  onToggleSoloMask?: (layerId: string) => void;
  onOpenLayerContextMenu: (x: number, y: number, layerId: string) => void;
  onUpdateSelectedLayers: (patch: Partial<AlbumLayer>, commitHistory?: boolean) => void;
  onUpdateSingleLayer: (id: string, patch: Partial<AlbumLayer>, commitHistory?: boolean) => void;
  onUpdateStroke: (patch: Partial<AlbumLayer['stroke']>, commitHistory?: boolean) => void;
  onUpdateShadow: (patch: Partial<AlbumLayer['shadow']>, commitHistory?: boolean) => void;
  onUpdateColorOverlay: (patch: Partial<LayerColorOverlay>, commitHistory?: boolean) => void;
  onCommitHistory: () => void;
  onReorderLayer: (sourceId: string, targetId: string) => void;
  onReorderTree?: (
    drag: { kind: 'layer'; id: string } | { kind: 'group'; groupKey: string },
    drop: { kind: 'layer'; id: string; position: 'above' | 'below' } | { kind: 'group'; groupKey: string; position: 'above' | 'below' | 'inside' }
  ) => void;
  onSetLayersLabelColor?: (layerIds: string[], color: LayerLabelColor) => void;
  onDropPhotoOnSlot?: (slotId: string, photoId: string) => void;
  activeGroupKey?: string | null;
  onSelectGroup?: (groupKey: string | null, layerIds: string[]) => void;
  onAddLayerMaskWithBrush: (inverted: boolean) => void;
  onMaskAction?: (layerId: string, action: 'toggle' | 'delete' | 'apply') => void;
  onNewEmptyLayer: () => void;
  onAddTextLayer: () => void;
  onCreateGroup?: () => void;
  onCreateAdjustmentLayer?: (kind: AdjustmentType) => void;
  onOpenAdjustment?: (layerId: string) => void;
  onOpenLayerStyles?: (layerId: string) => void;
  onPreviewBlendMode?: (mode: BlendMode | null) => void;
  onToggleClippingAtLayer?: (layerId: string) => void;
  onDuplicateSelected: () => void;
  onDeleteSelected: () => void;
  onOpenSmartObject?: (layerId: string, target: 'image' | 'clip_photo') => void;
}

const ADJUSTMENT_MENU: Array<{ kind: AdjustmentType; label: string }> = [
  { kind: 'brightness-contrast', label: 'Brightness/Contrast…' },
  { kind: 'levels', label: 'Levels…' },
  { kind: 'curves', label: 'Curves…' },
  { kind: 'exposure', label: 'Exposure…' },
  { kind: 'vibrance', label: 'Vibrance…' },
  { kind: 'hue-saturation', label: 'Hue/Saturation…' },
  { kind: 'color-balance', label: 'Color Balance…' },
  { kind: 'black-white', label: 'Black & White…' },
  { kind: 'photo-filter', label: 'Photo Filter…' },
];

const MASK_OPTIONS: Array<{ value: MaskShape; label: string }> = [
  { value: 'none', label: 'None' },
  { value: 'rounded', label: 'Rounded' },
  { value: 'arch', label: 'Arch' },
  { value: 'oval', label: 'Oval' },
  { value: 'diamond', label: 'Diamond' },
  { value: 'soft_edges', label: 'Soft Fade' },
];

type PanelRow =
  | {
      kind: 'group';
      groupKey: string;
      name: string;
      depth: number;
      layerIds: string[];
      allVisible: boolean;
      labelColor: LayerLabelColor;
    }
  | {
      kind: 'layer';
      layer: AlbumLayer;
      depth: number;
    };

function getLabelColorDef(color?: LayerLabelColor) {
  if (!color || color === 'none') return PHOTOSHOP_LABEL_COLORS[0];
  return PHOTOSHOP_LABEL_COLORS.find((c) => c.id === color) || PHOTOSHOP_LABEL_COLORS[0];
}

function getBlendModeLabel(mode: BlendMode): string {
  for (const g of PHOTOSHOP_BLEND_MODE_GROUPS) {
    const found = g.modes.find((m) => m.value === mode);
    if (found) return found.label;
  }
  return 'Normal';
}

function getActiveEffectsList(layer: AlbumLayer): string[] {
  const fx: string[] = [];
  if (layer.shadow.enabled) fx.push('Drop Shadow');
  if (layer.outerGlow?.enabled) fx.push('Outer Glow');
  if (layer.innerGlow?.enabled) fx.push('Inner Glow');
  if (layer.stroke.enabled) fx.push('Stroke');
  if (layer.colorOverlay?.enabled) fx.push('Color Overlay');
  if (layer.gradientOverlay?.enabled) fx.push('Gradient Overlay');
  return fx;
}

const LayersPanelInner: React.FC<LayersPanelProps> = ({
  layers,
  selectedLayerIds,
  selectedClipTarget,
  activeEditTarget = 'layer',
  soloMaskLayerId = null,
  liveMaskThumbs,
  onSelectLayer,
  onSelectClipPhoto,
  onSelectEditTarget,
  onSelectMaskTarget,
  onToggleSoloMask,
  onOpenLayerContextMenu,
  onUpdateSelectedLayers,
  onUpdateSingleLayer,
  onUpdateStroke,
  onUpdateShadow,
  onUpdateColorOverlay,
  onCommitHistory,
  onReorderLayer,
  onReorderTree,
  onSetLayersLabelColor,
  onDropPhotoOnSlot,
  activeGroupKey = null,
  onSelectGroup,
  onAddLayerMaskWithBrush,
  onMaskAction,
  onNewEmptyLayer,
  onCreateGroup,
  onCreateAdjustmentLayer,
  onOpenAdjustment,
  onOpenLayerStyles,
  onPreviewBlendMode,
  onToggleClippingAtLayer,
  onDeleteSelected,
  onOpenSmartObject,
}) => {
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [dragLayerId, setDragLayerId] = useState<string | null>(null);
  const [dragGroupKey, setDragGroupKey] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [dropIndicator, setDropIndicator] = useState<{
    kind: 'layer' | 'group';
    key: string;
    position: 'above' | 'below' | 'inside';
  } | null>(null);
  const [photoDragOverSlotId, setPhotoDragOverSlotId] = useState<string | null>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => new Set());
  const [activeTab, setActiveTab] = useState<'layers' | 'attributes'>('layers');
  const [blendMenuOpen, setBlendMenuOpen] = useState(false);
  const [adjMenuOpen, setAdjMenuOpen] = useState(false);
  const [maskMenu, setMaskMenu] = useState<{ x: number; y: number; layer: AlbumLayer } | null>(
    null
  );
  const [groupMenu, setGroupMenu] = useState<{
    x: number;
    y: number;
    groupKey: string;
    name: string;
    layerIds: string[];
    allVisible: boolean;
    currentColor: LayerLabelColor;
  } | null>(null);

  // Swipe-across eye visibility toggle state
  const swipeVisRef = useRef<{ active: boolean; targetVisible: boolean; changed: boolean }>({
    active: false,
    targetVisible: true,
    changed: false,
  });

  useEffect(() => {
    const endSwipe = () => {
      if (swipeVisRef.current.active) {
        if (swipeVisRef.current.changed) onCommitHistory();
        swipeVisRef.current.active = false;
        swipeVisRef.current.changed = false;
      }
    };
    window.addEventListener('pointerup', endSwipe);
    window.addEventListener('pointercancel', endSwipe);
    return () => {
      window.removeEventListener('pointerup', endSwipe);
      window.removeEventListener('pointercancel', endSwipe);
    };
  }, [onCommitHistory]);

  useEffect(() => {
    if (!groupMenu && !maskMenu && !blendMenuOpen && !adjMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setGroupMenu(null);
        setMaskMenu(null);
        setBlendMenuOpen(false);
        setAdjMenuOpen(false);
        onPreviewBlendMode?.(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [groupMenu, maskMenu, blendMenuOpen, adjMenuOpen, onPreviewBlendMode]);

  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const selectedSet = new Set(selectedLayerIds);
  const primaryId = selectedLayerIds[selectedLayerIds.length - 1] || null;
  const primaryLayer = layers.find((l) => l.id === primaryId) || null;
  const multiCount = selectedLayerIds.length;
  const isShapeSelected = Boolean(
    primaryLayer && (primaryLayer.isShapeLayer || primaryLayer.type === 'clip_box')
  );
  const canShowAttributes = Boolean(primaryLayer && primaryLayer.type !== 'background');

  useEffect(() => {
    if (!canShowAttributes && activeTab === 'attributes') {
      setActiveTab('layers');
    }
  }, [canShowAttributes, activeTab]);

  // Auto-expand collapsed groups & scroll selected layer into view
  useEffect(() => {
    if (!primaryId || activeTab !== 'layers') return;
    const layer = layers.find((l) => l.id === primaryId);
    if (!layer) return;

    if (layer.psdGroupPath && layer.psdGroupPath.length > 0) {
      setCollapsedGroups((prev) => {
        let changed = false;
        const next = new Set(prev);
        let prefix = '';
        for (const seg of layer.psdGroupPath!) {
          prefix = prefix ? `${prefix}/${seg}` : seg;
          if (next.has(prefix)) {
            next.delete(prefix);
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }

    const timer = requestAnimationFrame(() => {
      const el = rowRefs.current.get(primaryId);
      if (el) el.scrollIntoView({ block: 'nearest', behavior: 'auto' });
    });
    return () => cancelAnimationFrame(timer);
  }, [primaryId, activeTab]);

  const canSwapHint = useMemo(() => {
    if (selectedLayerIds.length !== 2) return false;
    const a = layers.find((l) => l.id === selectedLayerIds[0]);
    const b = layers.find((l) => l.id === selectedLayerIds[1]);
    if (!a || !b) return false;
    const isMedia = (l: AlbumLayer) => l.type === 'clip_box' || l.type === 'image';
    return isMedia(a) && isMedia(b);
  }, [layers, selectedLayerIds]);

  const panelRows = useMemo<PanelRow[]>(() => {
    const reversed = [...layers].reverse();
    const hasAnyGroups = reversed.some((l) => l.psdGroupPath && l.psdGroupPath.length > 0);
    if (!hasAnyGroups) {
      return reversed.map((layer) => ({ kind: 'layer', layer, depth: 0 }));
    }

    const groupLayerIds = new Map<string, string[]>();
    const groupAllVisible = new Map<string, boolean>();
    const groupLabelColor = new Map<string, LayerLabelColor>();
    for (const l of reversed) {
      const path = l.psdGroupPath || [];
      let prefix = '';
      for (let i = 0; i < path.length; i++) {
        prefix = prefix ? `${prefix}/${path[i]}` : path[i];
        const ids = groupLayerIds.get(prefix) || [];
        ids.push(l.id);
        groupLayerIds.set(prefix, ids);
        const prevVis = groupAllVisible.get(prefix);
        groupAllVisible.set(prefix, prevVis === undefined ? l.visible : prevVis || l.visible);
        if (l.labelColor && l.labelColor !== 'none' && !groupLabelColor.has(prefix)) {
          groupLabelColor.set(prefix, l.labelColor);
        }
      }
    }

    const emittedGroups = new Set<string>();
    const rows: PanelRow[] = [];

    for (const l of reversed) {
      const path = l.psdGroupPath || [];
      let prefix = '';
      let hiddenByCollapsedAncestor = false;

      for (let i = 0; i < path.length; i++) {
        const seg = path[i];
        prefix = prefix ? `${prefix}/${seg}` : seg;
        if (hiddenByCollapsedAncestor) break;
        if (!emittedGroups.has(prefix)) {
          emittedGroups.add(prefix);
          rows.push({
            kind: 'group',
            groupKey: prefix,
            name: seg,
            depth: i,
            layerIds: groupLayerIds.get(prefix) || [],
            allVisible: groupAllVisible.get(prefix) ?? true,
            labelColor: groupLabelColor.get(prefix) || 'none',
          });
        }
        if (collapsedGroups.has(prefix)) {
          hiddenByCollapsedAncestor = true;
        }
      }

      if (!hiddenByCollapsedAncestor) {
        rows.push({ kind: 'layer', layer: l, depth: path.length });
      }
    }
    return rows;
  }, [layers, collapsedGroups]);

  const flatVisibleLayerOrder = useMemo(
    () =>
      panelRows
        .filter((r): r is { kind: 'layer'; layer: AlbumLayer; depth: number } => r.kind === 'layer')
        .map((r) => r.layer),
    [panelRows]
  );

  const toggleGroupCollapse = (groupKey: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(groupKey)) next.delete(groupKey);
      else next.add(groupKey);
      return next;
    });
  };

  const toggleGroupVisibility = (layerIds: string[], makeVisible: boolean) => {
    for (const id of layerIds) {
      onUpdateSingleLayer(id, { visible: makeVisible }, false);
    }
    onCommitHistory();
  };

  const startRename = (layer: AlbumLayer) => {
    setRenamingId(layer.id);
    setRenameDraft(layer.name);
  };

  const commitRename = (id: string, jumpNext = false) => {
    const trimmed = renameDraft.trim();
    if (trimmed) onUpdateSingleLayer(id, { name: trimmed }, true);
    if (jumpNext) {
      const idx = flatVisibleLayerOrder.findIndex((l) => l.id === id);
      const nextLayer = flatVisibleLayerOrder[idx + 1];
      if (nextLayer) {
        onSelectLayer(nextLayer.id, 'single');
        setRenamingId(nextLayer.id);
        setRenameDraft(nextLayer.name);
        return;
      }
    }
    setRenamingId(null);
  };

  const toggleLockFlag = (flag: 'transparent' | 'pixels' | 'position' | 'all') => {
    if (!primaryLayer) return;
    const prev = primaryLayer.lockFlags || {};
    const nextVal = flag === 'all' ? !(prev.all || primaryLayer.locked) : !prev[flag];
    const nextFlags = { ...prev, [flag]: nextVal };
    const lockedPatch =
      flag === 'all' ? { locked: nextVal, lockFlags: nextFlags } : { lockFlags: nextFlags };
    onUpdateSingleLayer(primaryLayer.id, lockedPatch, true);
  };

  const getLayerThumb = (layer: AlbumLayer) => {
    if (layer.type === 'adjustment') {
      return (
        <div
          onDoubleClick={(e) => {
            e.stopPropagation();
            onOpenAdjustment?.(layer.id);
          }}
          className="w-7 h-5 rounded-[2px] border border-sky-400/70 bg-gradient-to-br from-white via-zinc-300 to-black flex items-center justify-center shrink-0 cursor-pointer"
          title="Double-click to edit Adjustment Layer"
        >
          <Contrast className="w-3 h-3 text-zinc-900 drop-shadow-[0_0_2px_rgba(255,255,255,0.9)]" />
        </div>
      );
    }
    if (layer.type === 'background') {
      return (
        <div
          className="w-7 h-5 rounded-[2px] border border-white/20 shrink-0"
          style={{
            backgroundColor: layer.bgColor || '#ffffff',
            backgroundImage: layer.bgImageSrc
              ? `url(${layer.bgImageSrc})`
              : layer.bgGradient,
            backgroundSize: 'cover',
          }}
        />
      );
    }
    if (layer.type === 'brush') {
      return (
        <div className="w-7 h-5 rounded-[2px] flex items-center justify-center bg-white/8 border border-white/15 text-zinc-200 shrink-0">
          <Brush className="w-3 h-3" />
        </div>
      );
    }
    if (layer.type === 'clip_box') {
      if (layer.originalShapeSrc) {
        return (
          <div
            className={`w-7 h-5 rounded-[2px] overflow-hidden border alpha-checker shrink-0 flex items-center justify-center ${
              layer.slotOrientation === 'portrait' ? 'border-yellow-400/80' : 'border-white/25'
            }`}
          >
            <img
              src={layer.originalShapeSrc}
              alt={layer.name}
              decoding="async"
              loading="lazy"
              className="w-full h-full object-contain"
            />
          </div>
        );
      }
      return (
        <div
          className={`w-7 h-5 rounded-[2px] flex items-center justify-center shrink-0 border border-dashed ${
            layer.slotOrientation === 'portrait'
              ? 'border-yellow-400/80 text-yellow-400'
              : 'border-zinc-400/70 text-zinc-400'
          }`}
          style={{ backgroundColor: layer.shapeFillColor || layer.boxFillColor || '#23232a' }}
        >
          <Square className="w-3 h-3" />
        </div>
      );
    }
    if (layer.type === 'text') {
      return (
        <div className="w-7 h-5 rounded-[2px] flex items-center justify-center bg-white/8 border border-white/15 text-zinc-200 shrink-0">
          <Type className="w-3 h-3" />
        </div>
      );
    }
    return (
      <div
        onDoubleClick={(e) => {
          if (layer.isSmartObject && onOpenSmartObject) {
            e.stopPropagation();
            onOpenSmartObject(layer.id, 'image');
          }
        }}
        title={
          layer.isSmartObject
            ? 'Smart Object — Double-click thumbnail to edit full-resolution contents'
            : undefined
        }
        className={`relative w-7 h-5 rounded-[2px] overflow-hidden border alpha-checker shrink-0 flex items-center justify-center ${
          layer.isSmartObject
            ? 'border-sky-400/80 ring-1 ring-sky-400/30 cursor-pointer'
            : 'border-white/20'
        }`}
        style={{
          backgroundColor:
            !layer.imageSrc && layer.isShapeLayer ? layer.shapeFillColor || '#3b3b44' : undefined,
        }}
      >
        {layer.imageSrc ? (
          <img
            src={layer.pfixPreviewSrc || layer.imageSrc}
            alt={layer.name}
            referrerPolicy="no-referrer"
            decoding="async"
            loading="lazy"
            className="w-full h-full object-contain"
          />
        ) : layer.isShapeLayer ? (
          <Square className="w-3 h-3 text-white/70" />
        ) : (
          <ImageIcon className="w-3 h-3 text-zinc-400" />
        )}
        {layer.isSmartObject && (
          <span
            className="absolute bottom-0 right-0 px-[2px] leading-none bg-zinc-950 border border-sky-400 text-[6px] font-bold text-sky-300"
            title="Smart Object"
          >
            SO
          </span>
        )}
      </div>
    );
  };

  const lockFlags = primaryLayer?.lockFlags || {};
  const isAllLocked = Boolean(lockFlags.all || primaryLayer?.locked);

  return (
    <div className="flex flex-col flex-1 min-h-0 bg-[#18181B]">
      {/* Header Tabs */}
      <div className="h-[26px] shrink-0 flex items-center justify-between px-1.5 border-b border-white/8 bg-[#141417]">
        <div className="flex items-center h-full gap-0.5">
          <button
            onClick={() => setActiveTab('layers')}
            className={`h-full px-2 flex items-center gap-1 text-[11px] font-semibold border-b-2 transition-colors whitespace-nowrap ${
              activeTab === 'layers'
                ? 'border-[#E5A93C] text-white'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Layers className="w-3.5 h-3.5 text-[#E5A93C]" />
            <span>Layers</span>
            <span className="text-[10px] font-mono-tabular text-zinc-500">{layers.length}</span>
          </button>

          {canShowAttributes && (
            <button
              onClick={() => setActiveTab('attributes')}
              className={`h-full px-2.5 flex items-center gap-1.5 text-[11px] font-semibold border-b-2 transition-colors whitespace-nowrap ${
                activeTab === 'attributes'
                  ? 'border-[#E5A93C] text-white'
                  : 'border-transparent text-sky-300 hover:text-white'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400" />
              <span>Attributes</span>
            </button>
          )}
        </div>

        {canSwapHint ? (
          <span className="text-[9px] font-mono-tabular text-[#E5A93C] bg-[#E5A93C]/12 border border-[#E5A93C]/25 px-1.5 py-0.5 rounded-sm whitespace-nowrap">
            Right-click Swap
          </span>
        ) : multiCount > 1 ? (
          <span className="text-[10px] font-mono-tabular text-[#E5A93C] px-1">
            {multiCount} sel
          </span>
        ) : null}
      </div>

      {activeTab === 'attributes' && primaryLayer && canShowAttributes ? (
        <div className="flex-1 overflow-y-auto p-3 space-y-3 text-[11px]">
          <div className="text-[10px] font-mono-tabular text-zinc-400 border-b border-white/8 pb-1.5 flex items-center justify-between gap-2">
            <span className="truncate font-semibold text-zinc-200">{primaryLayer.name}</span>
            <span className="text-sky-400 shrink-0 capitalize">
              {isShapeSelected ? 'Shape / Box' : primaryLayer.type}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['X', 'x', primaryLayer.x],
                ['Y', 'y', primaryLayer.y],
                ['Width', 'width', primaryLayer.width],
                ['Height', 'height', primaryLayer.height],
                ['Rotate °', 'rotation', primaryLayer.rotation || 0],
              ] as const
            ).map(([label, key, val]) => (
              <label
                key={key}
                className="flex items-center justify-between gap-2 bg-[#121215] px-2 py-1 rounded border border-white/8"
              >
                <span className="text-[10px] text-zinc-400">{label}</span>
                <input
                  type="number"
                  value={Math.round(val)}
                  onChange={(e) =>
                    onUpdateSingleLayer(
                      primaryLayer.id,
                      {
                        [key]:
                          key === 'width' || key === 'height'
                            ? Math.max(12, Number(e.target.value) || 12)
                            : Number(e.target.value) || 0,
                      },
                      true
                    )
                  }
                  className="w-16 bg-transparent text-right font-mono-tabular text-white outline-none"
                />
              </label>
            ))}
            <label className="flex items-center justify-between gap-2 bg-[#121215] px-2 py-1 rounded border border-white/8">
              <span className="text-[10px] text-zinc-400">Fill %</span>
              <input
                type="number"
                min={0}
                max={100}
                value={Math.round(primaryLayer.fillOpacity ?? 100)}
                onChange={(e) =>
                  onUpdateSingleLayer(
                    primaryLayer.id,
                    { fillOpacity: Math.max(0, Math.min(100, Number(e.target.value) || 0)) },
                    true
                  )
                }
                className="w-14 bg-transparent text-right font-mono-tabular text-white outline-none"
              />
            </label>
          </div>

          <div className="space-y-2 pt-2 border-t border-white/8">
            {isShapeSelected && (
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-zinc-400">Fill Color</span>
                <input
                  type="color"
                  value={primaryLayer.shapeFillColor || primaryLayer.boxFillColor || '#25252b'}
                  onChange={(e) =>
                    onUpdateSingleLayer(
                      primaryLayer.id,
                      { shapeFillColor: e.target.value, boxFillColor: e.target.value },
                      true
                    )
                  }
                  className="w-6 h-5 rounded border border-white/25 bg-transparent cursor-pointer"
                />
              </div>
            )}

            <div className="flex items-center gap-2">
              <span className="text-[10px] text-zinc-400 w-16">Radius</span>
              <input
                type="range"
                min={0}
                max={220}
                value={primaryLayer.cornerRadius || 0}
                onChange={(e) =>
                  onUpdateSelectedLayers({ cornerRadius: Number(e.target.value) }, false)
                }
                onMouseUp={onCommitHistory}
                className="studio-slider flex-1"
              />
              <span className="text-[10px] font-mono-tabular text-[#E5A93C] w-9 text-right">
                {primaryLayer.cornerRadius || 0}px
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] text-zinc-400">Mask Shape</span>
              <select
                value={primaryLayer.maskShape}
                onChange={(e) =>
                  onUpdateSelectedLayers(
                    { maskShape: e.target.value as MaskShape, maskUrl: undefined },
                    true
                  )
                }
                className="bg-[#222227] text-zinc-200 text-[10px] px-2 py-1 rounded border border-white/10 outline-none"
              >
                {MASK_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-white/8">
            <label className="flex items-center justify-between cursor-pointer">
              <span className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-200">
                <input
                  type="checkbox"
                  checked={primaryLayer.stroke.enabled}
                  onChange={(e) => onUpdateStroke({ enabled: e.target.checked }, true)}
                  className="accent-[#E5A93C] w-3 h-3"
                />
                Border / Stroke
              </span>
              <input
                type="color"
                value={primaryLayer.stroke.color}
                onChange={(e) => onUpdateStroke({ color: e.target.value, enabled: true }, true)}
                className="w-5 h-4 rounded border border-white/25 bg-transparent cursor-pointer"
              />
            </label>
            <div className="flex items-center gap-2">
              <span className="text-[10px] text-zinc-400 w-10">Size</span>
              <input
                type="range"
                min={1}
                max={48}
                value={primaryLayer.stroke.width}
                onChange={(e) =>
                  onUpdateStroke({ width: Number(e.target.value), enabled: true }, false)
                }
                onMouseUp={onCommitHistory}
                className="studio-slider flex-1"
              />
              <span className="text-[10px] font-mono-tabular text-zinc-200 w-8 text-right">
                {primaryLayer.stroke.width}px
              </span>
            </div>
            <div className="flex items-center gap-3 text-[10px] text-zinc-300">
              {(['inside', 'outside', 'center'] as StrokePosition[]).map((pos) => (
                <label key={pos} className="flex items-center gap-1 cursor-pointer capitalize">
                  <input
                    type="radio"
                    name="attrStrokePos"
                    value={pos}
                    checked={(primaryLayer.stroke.position || 'inside') === pos}
                    onChange={() => onUpdateStroke({ position: pos, enabled: true }, true)}
                    className="accent-[#E5A93C] w-3 h-3"
                  />
                  {pos}
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-white/8">
            <label className="flex items-center justify-between cursor-pointer">
              <span className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-200">
                <input
                  type="checkbox"
                  checked={Boolean(primaryLayer.colorOverlay?.enabled)}
                  onChange={(e) => onUpdateColorOverlay({ enabled: e.target.checked }, true)}
                  className="accent-[#E5A93C] w-3 h-3"
                />
                Color Overlay
              </span>
              <input
                type="color"
                value={primaryLayer.colorOverlay?.color || '#e5a93c'}
                onChange={(e) =>
                  onUpdateColorOverlay({ color: e.target.value, enabled: true }, true)
                }
                className="w-5 h-4 rounded border border-white/25 bg-transparent cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between cursor-pointer">
              <span className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-200">
                <input
                  type="checkbox"
                  checked={primaryLayer.shadow.enabled}
                  onChange={(e) => onUpdateShadow({ enabled: e.target.checked }, true)}
                  className="accent-[#E5A93C] w-3 h-3"
                />
                Drop Shadow
              </span>
              <input
                type="color"
                value={primaryLayer.shadow.color}
                onChange={(e) => onUpdateShadow({ color: e.target.value, enabled: true }, true)}
                className="w-5 h-4 rounded border border-white/25 bg-transparent cursor-pointer"
              />
            </label>
            {onOpenLayerStyles && (
              <button
                type="button"
                onClick={() => onOpenLayerStyles(primaryLayer.id)}
                className="w-full py-1.5 rounded bg-[#E5A93C]/15 border border-[#E5A93C]/40 text-[#E5A93C] text-[10.5px] font-semibold hover:bg-[#E5A93C] hover:text-[#0D0D0F] transition-colors"
              >
                Open Full Layer Styles (fx)…
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Top Photoshop Controls: Grouped Blend Mode (with Live Hover Preview), Opacity, Fill, 4 Lock Toggles */}
          <div className="px-1.5 py-1 bg-[#141416] border-b border-white/8 space-y-1 shrink-0">
            <div className="h-[24px] flex items-center gap-1.5 min-w-0 relative">
              {/* Custom Grouped Blend Mode Dropdown with live canvas preview */}
              <div className="relative flex-1 min-w-0">
                <button
                  type="button"
                  disabled={!primaryLayer}
                  onClick={() => setBlendMenuOpen((v) => !v)}
                  className="w-full h-[22px] flex items-center justify-between gap-1 bg-[#222227] text-zinc-200 text-[10.5px] px-1.5 rounded border border-white/10 hover:border-[#E5A93C]/60 disabled:opacity-40"
                >
                  <span className="truncate">
                    {getBlendModeLabel(primaryLayer?.blendMode || 'normal')}
                  </span>
                  <ChevronDown className="w-3 h-3 shrink-0 opacity-70" />
                </button>
                {blendMenuOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-40"
                      onClick={() => {
                        setBlendMenuOpen(false);
                        onPreviewBlendMode?.(null);
                      }}
                    />
                    <div
                      onMouseLeave={() => onPreviewBlendMode?.(null)}
                      className="absolute left-0 top-full mt-0.5 z-50 w-48 max-h-72 overflow-y-auto py-1 bg-[#1e1e23] border border-white/15 rounded shadow-2xl"
                    >
                      {PHOTOSHOP_BLEND_MODE_GROUPS.map((grp, gIdx) => (
                        <div
                          key={grp.label}
                          className={gIdx > 0 ? 'mt-1 pt-1 border-t border-white/10' : ''}
                        >
                          {grp.modes.map((m) => {
                            const active = primaryLayer?.blendMode === m.value;
                            return (
                              <button
                                key={m.value}
                                type="button"
                                onMouseEnter={() => onPreviewBlendMode?.(m.value)}
                                onClick={() => {
                                  onUpdateSelectedLayers({ blendMode: m.value }, true);
                                  onPreviewBlendMode?.(null);
                                  setBlendMenuOpen(false);
                                }}
                                className={`w-full flex items-center justify-between px-2.5 py-1 text-left text-[10.5px] transition-colors ${
                                  active
                                    ? 'bg-[#E5A93C] text-[#0D0D0F] font-semibold'
                                    : 'text-zinc-200 hover:bg-white/10'
                                }`}
                              >
                                <span>{m.label}</span>
                                {active && <Check className="w-3 h-3" />}
                              </button>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>

              {/* Opacity slider */}
              <div className="flex items-center gap-1 w-[104px] shrink-0" title="Layer Opacity (affects pixels AND fx)">
                <span className="text-[9.5px] text-zinc-400">Op</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  disabled={!primaryLayer}
                  value={primaryLayer?.opacity ?? 100}
                  onChange={(e) =>
                    onUpdateSelectedLayers({ opacity: Number(e.target.value) }, false)
                  }
                  onMouseUp={onCommitHistory}
                  className="studio-slider flex-1 min-w-0 disabled:opacity-40"
                />
                <span className="text-[9px] font-mono-tabular text-zinc-200 w-7 text-right">
                  {primaryLayer?.opacity ?? 100}%
                </span>
              </div>
            </div>

            {/* Lock Toggles + Fill Slider */}
            <div className="h-[22px] flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-0.5">
                <span className="text-[9px] text-zinc-500 mr-0.5">Lock:</span>
                <button
                  type="button"
                  disabled={!primaryLayer || primaryLayer.type === 'background'}
                  onClick={() => toggleLockFlag('transparent')}
                  title="Lock Transparent Pixels"
                  className={`p-1 rounded border transition-colors disabled:opacity-30 ${
                    lockFlags.transparent
                      ? 'bg-[#E5A93C]/25 border-[#E5A93C] text-[#E5A93C]'
                      : 'border-transparent text-zinc-400 hover:bg-white/10'
                  }`}
                >
                  <div className="w-2.5 h-2.5 rounded-[1px] alpha-checker border border-current" />
                </button>
                <button
                  type="button"
                  disabled={!primaryLayer || primaryLayer.type === 'background'}
                  onClick={() => toggleLockFlag('pixels')}
                  title="Lock Image Pixels"
                  className={`p-1 rounded border transition-colors disabled:opacity-30 ${
                    lockFlags.pixels
                      ? 'bg-[#E5A93C]/25 border-[#E5A93C] text-[#E5A93C]'
                      : 'border-transparent text-zinc-400 hover:bg-white/10'
                  }`}
                >
                  <Paintbrush className="w-2.5 h-2.5" />
                </button>
                <button
                  type="button"
                  disabled={!primaryLayer || primaryLayer.type === 'background'}
                  onClick={() => toggleLockFlag('position')}
                  title="Lock Position"
                  className={`p-1 rounded border transition-colors disabled:opacity-30 ${
                    lockFlags.position
                      ? 'bg-[#E5A93C]/25 border-[#E5A93C] text-[#E5A93C]'
                      : 'border-transparent text-zinc-400 hover:bg-white/10'
                  }`}
                >
                  <Move className="w-2.5 h-2.5" />
                </button>
                <button
                  type="button"
                  disabled={!primaryLayer || primaryLayer.type === 'background'}
                  onClick={() => toggleLockFlag('all')}
                  title="Lock All"
                  className={`p-1 rounded border transition-colors disabled:opacity-30 ${
                    isAllLocked
                      ? 'bg-[#E5A93C]/25 border-[#E5A93C] text-[#E5A93C]'
                      : 'border-transparent text-zinc-400 hover:bg-white/10'
                  }`}
                >
                  <Lock className="w-2.5 h-2.5" />
                </button>
              </div>

              <div
                className="flex items-center gap-1 w-[104px] shrink-0"
                title="Fill Opacity (fades layer interior WITHOUT fading fx Drop Shadow / Stroke / Glow!)"
              >
                <span className="text-[9.5px] text-zinc-400">Fill</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  disabled={!primaryLayer}
                  value={primaryLayer?.fillOpacity ?? 100}
                  onChange={(e) =>
                    onUpdateSelectedLayers({ fillOpacity: Number(e.target.value) }, false)
                  }
                  onMouseUp={onCommitHistory}
                  className="studio-slider flex-1 min-w-0 disabled:opacity-40"
                />
                <span className="text-[9px] font-mono-tabular text-zinc-200 w-7 text-right">
                  {primaryLayer?.fillOpacity ?? 100}%
                </span>
              </div>
            </div>
          </div>

          {/* Scrollable Layer Stack */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain divide-y divide-white/[0.04]">
            {panelRows.map((row) => {
              if (row.kind === 'group') {
                const isCollapsed = collapsedGroups.has(row.groupKey);
                const isGroupSelected = activeGroupKey === row.groupKey;
                const grpColorDef = getLabelColorDef(row.labelColor);
                const hasGrpColor = grpColorDef.id !== 'none';
                const grpDropPos =
                  dropIndicator?.kind === 'group' && dropIndicator.key === row.groupKey
                    ? dropIndicator.position
                    : null;
                return (
                  <div
                    key={`grp-${row.groupKey}`}
                    draggable
                    onDragStart={(e) => {
                      e.stopPropagation();
                      setDragGroupKey(row.groupKey);
                      setDragLayerId(null);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('application/x-rapid-group', row.groupKey);
                    }}
                    onDragOver={(e) => {
                      if (!dragLayerId && !dragGroupKey) return;
                      // Prevent dropping a parent group inside itself or any descendant child group!
                      if (
                        dragGroupKey &&
                        (row.groupKey === dragGroupKey ||
                          row.groupKey.startsWith(`${dragGroupKey}/`))
                      ) {
                        return;
                      }
                      e.preventDefault();
                      e.stopPropagation();
                      const rect = e.currentTarget.getBoundingClientRect();
                      const relY = (e.clientY - rect.top) / Math.max(1, rect.height);
                      const pos: 'above' | 'below' | 'inside' =
                        relY < 0.25 ? 'above' : relY > 0.75 ? 'below' : 'inside';
                      setDropIndicator({ kind: 'group', key: row.groupKey, position: pos });
                      setDragOverId(null);
                    }}
                    onDragLeave={() => {
                      if (dropIndicator?.kind === 'group' && dropIndicator.key === row.groupKey) {
                        setDropIndicator(null);
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      const pos =
                        dropIndicator?.kind === 'group' && dropIndicator.key === row.groupKey
                          ? dropIndicator.position
                          : 'inside';
                      if (
                        dragGroupKey &&
                        row.groupKey !== dragGroupKey &&
                        !row.groupKey.startsWith(`${dragGroupKey}/`)
                      ) {
                        onReorderTree?.(
                          { kind: 'group', groupKey: dragGroupKey },
                          { kind: 'group', groupKey: row.groupKey, position: pos }
                        );
                      } else if (dragLayerId) {
                        if (onReorderTree) {
                          onReorderTree(
                            { kind: 'layer', id: dragLayerId },
                            { kind: 'group', groupKey: row.groupKey, position: pos }
                          );
                        } else if (row.layerIds[0]) {
                          onReorderLayer(dragLayerId, row.layerIds[0]);
                        }
                      }
                      setDragGroupKey(null);
                      setDragLayerId(null);
                      setDragOverId(null);
                      setDropIndicator(null);
                    }}
                    onDragEnd={() => {
                      setDragGroupKey(null);
                      setDragLayerId(null);
                      setDragOverId(null);
                      setDropIndicator(null);
                    }}
                    className={`flex items-stretch pr-2 text-[11px] cursor-pointer select-none transition-colors ${
                      isGroupSelected
                        ? 'bg-[#E5A93C]/22 text-white ring-1 ring-inset ring-[#E5A93C]/60'
                        : 'bg-[#1d1d22] hover:bg-[#23232a] text-zinc-200'
                    } ${grpDropPos === 'above' ? 'border-t-2 border-t-sky-400' : ''} ${
                      grpDropPos === 'below' ? 'border-b-2 border-b-sky-400' : ''
                    } ${
                      grpDropPos === 'inside'
                        ? 'ring-2 ring-inset ring-sky-400 bg-sky-500/18'
                        : ''
                    }`}
                    onClick={() => {
                      if (onSelectGroup) {
                        onSelectGroup(isGroupSelected ? null : row.groupKey, row.layerIds);
                      } else {
                        toggleGroupCollapse(row.groupKey);
                      }
                    }}
                    onDoubleClick={() => toggleGroupCollapse(row.groupKey)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setGroupMenu({
                        x: e.clientX,
                        y: e.clientY,
                        groupKey: row.groupKey,
                        name: row.name,
                        layerIds: row.layerIds,
                        allVisible: row.allVisible,
                        currentColor: row.labelColor,
                      });
                    }}
                  >
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleGroupVisibility(row.layerIds, !row.allVisible);
                      }}
                      style={hasGrpColor ? { backgroundColor: grpColorDef.tint } : undefined}
                      className="w-6 shrink-0 flex items-center justify-center border-r border-white/[0.06] text-zinc-400 hover:text-white transition-colors"
                      title="Toggle Group Visibility"
                    >
                      {row.allVisible ? (
                        <Eye className="w-3.5 h-3.5" />
                      ) : (
                        <EyeOff className="w-3.5 h-3.5 text-zinc-600" />
                      )}
                    </button>
                    <div
                      className="flex items-center gap-1.5 flex-1 min-w-0 py-1"
                      style={{
                        paddingLeft: 6 + row.depth * 14,
                        backgroundColor:
                          !isGroupSelected && hasGrpColor ? grpColorDef.tint : undefined,
                      }}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleGroupCollapse(row.groupKey);
                        }}
                        className="p-0.5 text-zinc-400 hover:text-white shrink-0"
                      >
                        {isCollapsed ? (
                          <ChevronRight className="w-3 h-3" />
                        ) : (
                          <ChevronDown className="w-3 h-3" />
                        )}
                      </button>
                      {isCollapsed ? (
                        <Folder
                          className="w-3.5 h-3.5 shrink-0"
                          style={{
                            color: hasGrpColor ? grpColorDef.swatch : 'rgba(229,169,60,0.9)',
                          }}
                        />
                      ) : (
                        <FolderOpen
                          className="w-3.5 h-3.5 shrink-0"
                          style={{ color: hasGrpColor ? grpColorDef.swatch : '#E5A93C' }}
                        />
                      )}
                      <span className="truncate font-semibold flex-1">{row.name}</span>
                      <span className="text-[9px] font-mono-tabular text-zinc-400">
                        {row.layerIds.length}
                      </span>
                    </div>
                  </div>
                );
              }

              const { layer, depth } = row;
              const isSelected = selectedSet.has(layer.id);
              const isPhotoSubSelected = isSelected && selectedClipTarget === 'photo';
              const isBoxSelected = isSelected && !isPhotoSubSelected;
              const isDragOver = dragOverId === layer.id && dragLayerId !== layer.id;
              const activeFxList = getActiveEffectsList(layer);
              const hasFx = Boolean(layer.hasEffects) || activeFxList.length > 0;
              const clipPhoto = layer.type === 'clip_box' ? layer.clippedPhoto : null;
              const colorDef = getLabelColorDef(layer.labelColor);
              const hasLabelColor = colorDef.id !== 'none';
              const isPhotoDropTarget = photoDragOverSlotId === layer.id;
              const maskEnabled = layer.layerMaskEnabled !== false;
              const maskLinked = layer.layerMaskLinked !== false;
              const isSolo = soloMaskLayerId === layer.id;

              return (
                <React.Fragment key={layer.id}>
                  {/* Clipped Photo Sub-Row */}
                  {clipPhoto && (
                    <div
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectClipPhoto(layer.id);
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onOpenLayerContextMenu(e.clientX, e.clientY, layer.id);
                      }}
                      style={{ paddingLeft: 22 + depth * 14 }}
                      className={`flex items-center gap-1.5 pr-2 py-1 text-[11px] cursor-pointer transition-colors ${
                        isPhotoSubSelected
                          ? 'bg-sky-500/25 text-white ring-1 ring-inset ring-sky-400/60'
                          : isSelected
                          ? 'bg-[#E5A93C]/12 text-zinc-100'
                          : 'bg-[#16161b] text-zinc-200 hover:bg-white/[0.06]'
                      }`}
                    >
                      <CornerDownRight className="w-3 h-3 text-[#E5A93C] shrink-0" />
                      <div
                        onDoubleClick={(e) => {
                          if (clipPhoto.isSmartObject && onOpenSmartObject) {
                            e.stopPropagation();
                            onOpenSmartObject(layer.id, 'clip_photo');
                          }
                        }}
                        className="relative shrink-0"
                      >
                        <img
                          src={clipPhoto.pfixPreviewSrc || clipPhoto.src}
                          alt={clipPhoto.photoName}
                          referrerPolicy="no-referrer"
                          decoding="async"
                          loading="lazy"
                          className={`w-6 h-4 object-cover rounded-[2px] shrink-0 border ${
                            clipPhoto.isSmartObject
                              ? 'border-sky-400 ring-1 ring-sky-400/30 cursor-pointer'
                              : layer.slotOrientation === 'portrait'
                              ? 'border-yellow-400'
                              : 'border-sky-400/70'
                          }`}
                        />
                        {clipPhoto.isSmartObject && (
                          <span className="absolute bottom-0 right-0 px-[1px] bg-zinc-950 border border-sky-400 text-[5px] font-bold text-sky-300 leading-none">
                            SO
                          </span>
                        )}
                      </div>
                      {layer.photoMask?.enabled && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (onSelectMaskTarget) onSelectMaskTarget(layer.id, 'photo');
                            else onSelectClipPhoto(layer.id);
                          }}
                          className={`w-3.5 h-4 rounded-[2px] border shrink-0 cursor-pointer ${
                            isPhotoSubSelected ? 'ring-1 ring-white ring-offset-1 ring-offset-black' : ''
                          } ${
                            layer.photoMask.inverted
                              ? 'bg-black border-[#E5A93C]'
                              : 'bg-white border-sky-400'
                          }`}
                        />
                      )}
                      <span className="truncate flex-1 font-medium text-[10.5px]">
                        {clipPhoto.photoName}
                      </span>
                    </div>
                  )}

                  {/* Alt+Click divider line between layers toggles Clipping Mask */}
                  <div
                    onClick={(e) => {
                      if (e.altKey && onToggleClippingAtLayer && layer.type !== 'background') {
                        e.stopPropagation();
                        onToggleClippingAtLayer(layer.id);
                      }
                    }}
                    title="Alt+Click divider line to create/release Clipping Mask"
                    className="h-[3px] -mb-[3px] relative z-10 hover:bg-sky-400/50 transition-colors cursor-pointer"
                  />

                  {/* Layer Row */}
                  <div
                    ref={(el) => {
                      if (el) rowRefs.current.set(layer.id, el);
                      else rowRefs.current.delete(layer.id);
                    }}
                    draggable={layer.type !== 'background' && !layer.lockFlags?.all}
                    onDragStart={(e) => {
                      setDragLayerId(layer.id);
                      setDragGroupKey(null);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', layer.id);
                    }}
                    onDragOver={(e) => {
                      const isPhotoDrag = e.dataTransfer.types.includes('application/x-rapid-photo');
                      if (isPhotoDrag && (layer.type === 'clip_box' || layer.isClipContainer)) {
                        e.preventDefault();
                        e.stopPropagation();
                        e.dataTransfer.dropEffect = 'copy';
                        setPhotoDragOverSlotId(layer.id);
                        return;
                      }
                      if ((!dragLayerId && !dragGroupKey) || layer.type === 'background') return;
                      e.preventDefault();
                      const rect = e.currentTarget.getBoundingClientRect();
                      const pos: 'above' | 'below' =
                        e.clientY - rect.top < rect.height / 2 ? 'above' : 'below';
                      setDropIndicator({ kind: 'layer', key: layer.id, position: pos });
                      setDragOverId(layer.id);
                    }}
                    onDragLeave={() => {
                      if (dragOverId === layer.id) setDragOverId(null);
                      if (dropIndicator?.kind === 'layer' && dropIndicator.key === layer.id) {
                        setDropIndicator(null);
                      }
                      if (photoDragOverSlotId === layer.id) setPhotoDragOverSlotId(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const photoId = e.dataTransfer.getData('application/x-rapid-photo');
                      if (
                        photoId &&
                        (layer.type === 'clip_box' || layer.isClipContainer) &&
                        onDropPhotoOnSlot
                      ) {
                        e.stopPropagation();
                        onDropPhotoOnSlot(layer.id, photoId);
                        setPhotoDragOverSlotId(null);
                        setDragLayerId(null);
                        setDragGroupKey(null);
                        setDragOverId(null);
                        setDropIndicator(null);
                        return;
                      }
                      const pos: 'above' | 'below' =
                        dropIndicator?.kind === 'layer' && dropIndicator.key === layer.id && dropIndicator.position === 'below'
                          ? 'below'
                          : 'above';
                      if (dragGroupKey && layer.type !== 'background') {
                        onReorderTree?.(
                          { kind: 'group', groupKey: dragGroupKey },
                          { kind: 'layer', id: layer.id, position: pos }
                        );
                      } else if (dragLayerId && dragLayerId !== layer.id && layer.type !== 'background') {
                        if (onReorderTree) {
                          onReorderTree(
                            { kind: 'layer', id: dragLayerId },
                            { kind: 'layer', id: layer.id, position: pos }
                          );
                        } else {
                          onReorderLayer(dragLayerId, layer.id);
                        }
                      }
                      setDragLayerId(null);
                      setDragGroupKey(null);
                      setDragOverId(null);
                      setDropIndicator(null);
                      setPhotoDragOverSlotId(null);
                    }}
                    onDragEnd={() => {
                      setDragLayerId(null);
                      setDragGroupKey(null);
                      setDragOverId(null);
                      setDropIndicator(null);
                      setPhotoDragOverSlotId(null);
                    }}
                    onClick={(e) => {
                      if (e.shiftKey) onSelectLayer(layer.id, 'range');
                      else if (e.ctrlKey || e.metaKey) onSelectLayer(layer.id, 'toggle');
                      else onSelectLayer(layer.id, 'single');
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      onOpenLayerContextMenu(e.clientX, e.clientY, layer.id);
                    }}
                    onDoubleClick={() => {
                      if (layer.type === 'adjustment' && onOpenAdjustment) {
                        onOpenAdjustment(layer.id);
                      } else {
                        startRename(layer);
                      }
                    }}
                    className={`group flex items-stretch pr-2 text-xs transition-colors cursor-pointer ${
                      isBoxSelected
                        ? 'bg-[#E5A93C]/22 text-white'
                        : 'text-zinc-300 hover:bg-white/[0.05]'
                    } ${
                      dropIndicator?.kind === 'layer' && dropIndicator.key === layer.id && dropIndicator.position === 'above'
                        ? 'border-t-2 border-t-sky-400'
                        : dropIndicator?.kind === 'layer' && dropIndicator.key === layer.id && dropIndicator.position === 'below'
                        ? 'border-b-2 border-b-sky-400'
                        : isDragOver
                        ? 'border-t-2 border-t-sky-400'
                        : ''
                    } ${
                      isPhotoDropTarget ? 'ring-1 ring-inset ring-[#E5A93C] bg-[#E5A93C]/18' : ''
                    }`}
                  >
                    {/* Swipe-across Eye Visibility Toggle */}
                    <button
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        const nextVis = !layer.visible;
                        swipeVisRef.current = {
                          active: true,
                          targetVisible: nextVis,
                          changed: true,
                        };
                        onUpdateSingleLayer(layer.id, { visible: nextVis }, false);
                      }}
                      onPointerEnter={() => {
                        if (
                          swipeVisRef.current.active &&
                          layer.visible !== swipeVisRef.current.targetVisible
                        ) {
                          swipeVisRef.current.changed = true;
                          onUpdateSingleLayer(
                            layer.id,
                            { visible: swipeVisRef.current.targetVisible },
                            false
                          );
                        }
                      }}
                      onClick={(e) => e.stopPropagation()}
                      style={hasLabelColor ? { backgroundColor: colorDef.tint } : undefined}
                      className="w-6 shrink-0 flex items-center justify-center border-r border-white/[0.06] text-zinc-400 hover:text-white transition-colors"
                      title="Click or swipe across eyes to toggle visibility"
                    >
                      {layer.visible ? (
                        <Eye className="w-3.5 h-3.5" />
                      ) : (
                        <EyeOff className="w-3.5 h-3.5 text-zinc-600" />
                      )}
                    </button>

                    <div
                      className="flex items-center gap-1 flex-1 min-w-0 h-[34px] py-0.5"
                      style={{
                        paddingLeft: 4 + depth * 14,
                        boxShadow: hasLabelColor ? `inset 3px 0 0 ${colorDef.swatch}` : undefined,
                      }}
                    >
                      <GripVertical
                        className={`w-3 h-3 shrink-0 ${
                          layer.type === 'background'
                            ? 'text-transparent'
                            : 'text-zinc-600 group-hover:text-zinc-400 cursor-grab'
                        }`}
                      />

                      {layer.isClippingMask && (
                        <CornerDownRight className="w-3 h-3 text-[#E5A93C] shrink-0" />
                      )}

                      <div
                        onClick={(e) => {
                          if (onSelectEditTarget && layer.type !== 'background') {
                            e.stopPropagation();
                            onSelectEditTarget(layer.id, 'layer');
                          }
                        }}
                        className={`shrink-0 rounded-[2px] ${
                          isBoxSelected && (!layer.hasLayerMask || activeEditTarget === 'layer')
                            ? 'ring-1 ring-white ring-offset-1 ring-offset-black'
                            : ''
                        }`}
                      >
                        {getLayerThumb(layer)}
                      </div>

                      {/* Chain link icon + Layer Mask Thumbnail */}
                      {layer.hasLayerMask && (
                        <>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onUpdateSingleLayer(
                                layer.id,
                                { layerMaskLinked: !maskLinked },
                                true
                              );
                            }}
                            title={maskLinked ? 'Mask Linked (click to unlink)' : 'Mask Unlinked'}
                            className={`p-0.5 shrink-0 ${
                              maskLinked ? 'text-zinc-300 hover:text-white' : 'text-zinc-600'
                            }`}
                          >
                            {maskLinked ? (
                              <Link2 className="w-2.5 h-2.5" />
                            ) : (
                              <Link2Off className="w-2.5 h-2.5" />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (e.altKey) {
                                onToggleSoloMask?.(layer.id);
                              } else if (e.shiftKey) {
                                onMaskAction?.(layer.id, 'toggle');
                              } else if (onSelectMaskTarget) {
                                onSelectMaskTarget(layer.id, 'slot');
                              } else {
                                onSelectLayer(layer.id, 'single');
                              }
                            }}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setMaskMenu({ x: e.clientX, y: e.clientY, layer });
                            }}
                            title="Click: Focus Mask · Alt+Click: Solo View · Shift+Click: Disable/Enable · Right-click: Mask Menu"
                            className={`relative w-5 h-5 rounded-[2px] border shrink-0 overflow-hidden cursor-pointer ${
                              (isBoxSelected && activeEditTarget === 'mask') || isSolo
                                ? 'ring-1 ring-white ring-offset-1 ring-offset-black'
                                : ''
                            } ${
                              layer.layerMaskInverted
                                ? 'bg-black border-[#E5A93C]'
                                : 'bg-white border-sky-400'
                            }`}
                          >
                            {(liveMaskThumbs?.[layer.id] || layer.layerMaskSrc) && (
                              <img
                                src={liveMaskThumbs?.[layer.id] || layer.layerMaskSrc}
                                alt="Mask"
                                className="w-full h-full object-contain bg-black"
                              />
                            )}
                            {!maskEnabled && (
                              <span className="absolute inset-0 flex items-center justify-center text-rose-500 font-bold text-[14px] leading-none bg-black/40">
                                ×
                              </span>
                            )}
                          </button>
                        </>
                      )}

                      <div className="flex-1 min-w-0 ml-0.5">
                        {renamingId === layer.id ? (
                          <input
                            autoFocus
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onBlur={() => commitRename(layer.id)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                commitRename(layer.id, false);
                              } else if (e.key === 'Tab') {
                                e.preventDefault();
                                commitRename(layer.id, true);
                              } else if (e.key === 'Escape') {
                                setRenamingId(null);
                              }
                              e.stopPropagation();
                            }}
                            onClick={(e) => e.stopPropagation()}
                            className="w-full px-1 py-0 text-[11px] bg-[#0D0D0F] text-white border border-[#E5A93C] rounded outline-none"
                          />
                        ) : (
                          <div className="truncate text-[11px] font-medium leading-tight flex items-center gap-1">
                            <span className="truncate">{layer.name}</span>
                            {layer.isClipContainer && (
                              <span className="text-[7px] font-mono-tabular px-1 bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 rounded-sm shrink-0">
                                CLIP
                              </span>
                            )}
                          </div>
                        )}
                        <div className="text-[9px] font-mono-tabular text-zinc-500 truncate leading-tight mt-0.5">
                          {layer.type === 'clip_box'
                            ? `${layer.slotOrientation === 'portrait' ? 'Portrait' : 'Landscape'}${
                                clipPhoto ? ' · clipped' : ' · empty'
                              }`
                            : layer.type === 'adjustment'
                            ? layer.adjustment?.kind || 'adjustment'
                            : `${layer.type} · ${layer.opacity}%`}
                        </div>
                      </div>

                      {hasFx && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (activeFxList.length > 0) {
                              onUpdateSingleLayer(
                                layer.id,
                                { effectsCollapsed: !layer.effectsCollapsed },
                                false
                              );
                            } else {
                              onOpenLayerStyles?.(layer.id);
                            }
                          }}
                          title="Click to expand/collapse Layer Styles (fx)"
                          className="text-[9px] font-serif italic font-bold px-1 text-[#E5A93C] border border-[#E5A93C]/35 bg-[#E5A93C]/10 rounded-sm shrink-0 flex items-center gap-0.5"
                        >
                          fx
                          {activeFxList.length > 0 &&
                            (layer.effectsCollapsed ? (
                              <ChevronRight className="w-2.5 h-2.5" />
                            ) : (
                              <ChevronDown className="w-2.5 h-2.5" />
                            ))}
                        </button>
                      )}

                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onUpdateSingleLayer(
                            layer.id,
                            {
                              locked: !layer.locked,
                              lockFlags: { ...(layer.lockFlags || {}), all: !layer.locked },
                            },
                            true
                          );
                        }}
                        className={`p-0.5 shrink-0 ${
                          layer.locked || layer.lockFlags?.all
                            ? 'text-[#E5A93C]'
                            : 'text-zinc-600 opacity-0 group-hover:opacity-100 hover:text-zinc-300'
                        }`}
                      >
                        {layer.locked || layer.lockFlags?.all ? (
                          <Lock className="w-3 h-3" />
                        ) : (
                          <Unlock className="w-3 h-3" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Collapsible fx sub-rows */}
                  {activeFxList.length > 0 && !layer.effectsCollapsed && (
                    <div
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenLayerStyles?.(layer.id);
                      }}
                      style={{ paddingLeft: 42 + depth * 14 }}
                      className="bg-[#151519] pr-2 py-1 space-y-0.5 cursor-pointer hover:bg-[#1b1b21]"
                    >
                      <div className="text-[9px] text-[#E5A93C] font-semibold">Effects</div>
                      {activeFxList.map((fxName) => (
                        <div
                          key={fxName}
                          className="text-[9.5px] text-zinc-400 pl-2 flex items-center gap-1"
                        >
                          <span className="w-1 h-1 rounded-full bg-zinc-500" />
                          <span>{fxName}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </>
      )}

      {/* Exact 6-Icon Photoshop Footer Bar: fx | [o] | (◐) | [📁] | [+] | [🗑️] */}
      <div className="h-9 shrink-0 flex items-center justify-end gap-1 px-2.5 bg-[#141417] border-t border-white/10 relative">
        {/* 1. fx Layer Styles */}
        <button
          type="button"
          onClick={() => primaryLayer && onOpenLayerStyles?.(primaryLayer.id)}
          disabled={!primaryLayer || primaryLayer.type === 'background'}
          title="Add a Layer Style (fx)"
          className="px-1.5 py-1 rounded text-[12px] font-serif italic font-bold text-zinc-300 hover:text-[#E5A93C] hover:bg-white/10 disabled:opacity-30 transition-colors"
        >
          fx
        </button>

        {/* 2. [o] Add Layer Mask (Alt+Click = Black Hide-All) */}
        <button
          type="button"
          onClick={(e) => onAddLayerMaskWithBrush(e.altKey)}
          disabled={!primaryLayer || primaryLayer.type === 'background'}
          title="Add Layer Mask (Click: Reveal All White · Alt+Click: Hide All Black)"
          className="p-1.5 rounded text-zinc-300 hover:text-[#E5A93C] hover:bg-white/10 disabled:opacity-30 transition-colors"
        >
          <span className="w-3.5 h-3 border border-current rounded-[1px] flex items-center justify-center">
            <span className="w-1.5 h-1.5 rounded-full border border-current" />
          </span>
        </button>

        {/* 3. (◐) Adjustment Layer Dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setAdjMenuOpen((v) => !v)}
            title="Create new fill or adjustment layer"
            className="p-1.5 rounded text-zinc-300 hover:text-[#E5A93C] hover:bg-white/10 transition-colors"
          >
            <Contrast className="w-3.5 h-3.5" />
          </button>
          {adjMenuOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setAdjMenuOpen(false)} />
              <div className="absolute right-0 bottom-full mb-1 z-50 w-48 py-1 bg-[#1e1e23] border border-white/15 rounded shadow-2xl">
                {ADJUSTMENT_MENU.map((item) => (
                  <button
                    key={item.kind}
                    type="button"
                    onClick={() => {
                      onCreateAdjustmentLayer?.(item.kind);
                      setAdjMenuOpen(false);
                    }}
                    className="w-full px-3 py-1.5 text-left text-[11px] text-zinc-200 hover:bg-[#E5A93C] hover:text-[#0D0D0F] transition-colors"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        {/* 4. [📁] Create Group */}
        <button
          type="button"
          onClick={() => onCreateGroup?.()}
          title="Create a new Group (Ctrl+G)"
          className="p-1.5 rounded text-zinc-300 hover:text-white hover:bg-white/10 transition-colors"
        >
          <Folder className="w-3.5 h-3.5" />
        </button>

        {/* 5. [+] New Layer */}
        <button
          type="button"
          onClick={onNewEmptyLayer}
          title="Create a new Layer (Ctrl+Shift+N)"
          className="p-1.5 rounded text-zinc-300 hover:text-white hover:bg-white/10 transition-colors"
        >
          <FilePlus2 className="w-3.5 h-3.5" />
        </button>

        {/* 6. [🗑️] Delete Layer */}
        <button
          type="button"
          onClick={onDeleteSelected}
          disabled={multiCount === 0}
          title={
            selectedClipTarget === 'photo'
              ? 'Remove Clipped Photo Only'
              : 'Delete Layer(s)'
          }
          className="p-1.5 rounded text-zinc-300 hover:text-rose-400 hover:bg-rose-500/15 disabled:opacity-30 transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Layer Mask Right-Click Context Menu */}
      {maskMenu && (
        <div
          className="fixed inset-0 z-50"
          onMouseDown={() => setMaskMenu(null)}
          onContextMenu={(e) => {
            e.preventDefault();
            setMaskMenu(null);
          }}
        >
          <div
            style={{
              left: Math.min(maskMenu.x, window.innerWidth - 200),
              top: Math.max(8, Math.min(maskMenu.y, window.innerHeight - 180)),
            }}
            onMouseDown={(e) => e.stopPropagation()}
            className="fixed z-50 w-48 py-1 bg-[#1F1F24] border border-white/15 rounded-md shadow-2xl"
          >
            <button
              type="button"
              onClick={() => {
                onMaskAction?.(maskMenu.layer.id, 'toggle');
                setMaskMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left text-[11px] text-zinc-200 hover:bg-[#E5A93C] hover:text-[#0D0D0F]"
            >
              {maskMenu.layer.layerMaskEnabled === false
                ? 'Enable Layer Mask'
                : 'Disable Layer Mask'}
            </button>
            <button
              type="button"
              onClick={() => {
                onMaskAction?.(maskMenu.layer.id, 'delete');
                setMaskMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left text-[11px] text-zinc-200 hover:bg-[#E5A93C] hover:text-[#0D0D0F]"
            >
              Delete Layer Mask
            </button>
            <button
              type="button"
              onClick={() => {
                onMaskAction?.(maskMenu.layer.id, 'apply');
                setMaskMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left text-[11px] text-zinc-200 hover:bg-[#E5A93C] hover:text-[#0D0D0F]"
            >
              Apply Layer Mask
            </button>
          </div>
        </div>
      )}

      {/* Group Right-Click Menu */}
      {groupMenu && (
        <div
          className="fixed inset-0 z-50"
          onMouseDown={() => setGroupMenu(null)}
          onContextMenu={(e) => {
            e.preventDefault();
            setGroupMenu(null);
          }}
        >
          <div
            style={{
              left: Math.min(groupMenu.x, window.innerWidth - 230),
              top: Math.max(8, Math.min(groupMenu.y, window.innerHeight - 340)),
            }}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            className="fixed z-50 w-56 py-1.5 bg-[#1F1F24] border border-white/15 rounded-md shadow-[0_16px_42px_rgba(0,0,0,0.82)]"
          >
            <div className="px-3 py-1 border-b border-white/10 mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-zinc-100">
              <Folder className="w-3.5 h-3.5 text-[#E5A93C] shrink-0" />
              <span className="truncate">{groupMenu.name}</span>
              <span className="ml-auto text-[9px] font-mono-tabular text-zinc-400">
                {groupMenu.layerIds.length}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                toggleGroupVisibility(groupMenu.layerIds, !groupMenu.allVisible);
                setGroupMenu(null);
              }}
              className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-xs text-zinc-200 hover:bg-[#E5A93C] hover:text-[#0D0D0F] transition-colors"
            >
              {groupMenu.allVisible ? (
                <EyeOff className="w-3.5 h-3.5" />
              ) : (
                <Eye className="w-3.5 h-3.5" />
              )}
              {groupMenu.allVisible ? 'Hide Group' : 'Show Group'}
            </button>
            <button
              type="button"
              onClick={() => {
                toggleGroupCollapse(groupMenu.groupKey);
                setGroupMenu(null);
              }}
              className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-xs text-zinc-200 hover:bg-[#E5A93C] hover:text-[#0D0D0F] transition-colors"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              {collapsedGroups.has(groupMenu.groupKey) ? 'Expand Group' : 'Collapse Group'}
            </button>

            <div className="mt-1 pt-1.5 border-t border-white/10 px-2.5 pb-0.5">
              <div className="text-[10px] font-medium text-zinc-400 mb-1 px-0.5">Label Color</div>
              <div className="grid grid-cols-2 gap-0.5">
                {PHOTOSHOP_LABEL_COLORS.map((c) => {
                  const active = groupMenu.currentColor === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        onSetLayersLabelColor?.(groupMenu.layerIds, c.id);
                        setGroupMenu(null);
                      }}
                      className={`flex items-center gap-1.5 px-1.5 py-1 rounded text-[10.5px] transition-colors ${
                        active
                          ? 'bg-[#E5A93C]/22 text-white font-semibold'
                          : 'text-zinc-300 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <span
                        className={`w-2.5 h-2.5 rounded-[2px] shrink-0 border ${
                          c.id === 'none' ? 'border-zinc-500 bg-transparent' : 'border-white/25'
                        }`}
                        style={c.id !== 'none' ? { backgroundColor: c.swatch } : undefined}
                      />
                      <span className="truncate flex-1 text-left">{c.label}</span>
                      {active && <Check className="w-2.5 h-2.5 text-[#E5A93C] shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const LayersPanel = React.memo(LayersPanelInner);
