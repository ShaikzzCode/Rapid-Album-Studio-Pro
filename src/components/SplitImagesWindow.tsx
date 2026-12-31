import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  CircleSlash,
  FolderInput,
  FolderOpen,
  Image as ImageIcon,
  Minus,
  Plus,
} from 'lucide-react';
import { PhotoItem } from '../types/album';

export interface SplitImagesPayload {
  photos: Array<{
    id: string;
    name: string;
    src: string;
    thumbnailSrc: string;
    width: number;
    height: number;
    isPortrait: boolean;
    isHighlight: boolean;
    size: number;
    lastModified: number;
  }>;
  selectedPhotoIds: string[];
  usedPhotoIds: string[];
  photoFolderName: string | null;
  clipAsSmartObject: boolean;
  isMoving: boolean;
  thumbSize: number;
  selectedLayerCount: number;
  themeVars?: Record<string, string>;
}

export type SplitImagesAction =
  | { type: 'request-state' }
  | { type: 'open-folder' }
  | { type: 'select'; id: string; mode: 'single' | 'toggle' | 'range' }
  | { type: 'double-click'; id: string }
  | { type: 'batch-clip'; ids: string[] }
  | { type: 'mark-used'; ids: string[]; used: boolean }
  | { type: 'move-used' }
  | { type: 'move-not-used' }
  | { type: 'select-unused' }
  | { type: 'clear-selection' }
  | { type: 'toggle-smart'; val: boolean }
  | { type: 'thumb-size'; size: number };

type PhotoFilter = 'all' | 'used' | 'unused' | 'red' | 'yellow' | 'landscape';
const SPECIAL_RED_RE = /(big|highlight|half|hlaf|special)/i;
const GRID_GAP = 8;

function classifyPhotoCard(p: Pick<PhotoItem, 'name' | 'isHighlight' | 'width' | 'height' | 'isPortrait'>): 'red' | 'yellow' | 'normal' {
  if (SPECIAL_RED_RE.test(p.name) || p.isHighlight) return 'red';
  if (p.height > p.width || p.isPortrait) return 'yellow';
  return 'normal';
}

export const SplitImagesWindow: React.FC = () => {
  const [state, setState] = useState<SplitImagesPayload>({
    photos: [],
    selectedPhotoIds: [],
    usedPhotoIds: [],
    photoFolderName: null,
    clipAsSmartObject: true,
    isMoving: false,
    thumbSize: 120,
    selectedLayerCount: 0,
  });
  const [photoFilter, setPhotoFilter] = useState<PhotoFilter>('all');
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportWidth, setViewportWidth] = useState(960);
  const [viewportHeight, setViewportHeight] = useState(320);
  const [photoMenu, setPhotoMenu] = useState<{
    visible: boolean;
    x: number;
    y: number;
    targetIds: string[];
  }>({ visible: false, x: 0, y: 0, targetIds: [] });

  const stripRef = useRef<HTMLDivElement>(null);
  const bcRef = useRef<BroadcastChannel | null>(null);

  const sendAction = (action: SplitImagesAction) => {
    if (window.rapidElectron?.sendSplitImagesAction) {
      window.rapidElectron.sendSplitImagesAction(action);
      return;
    }
    bcRef.current?.postMessage({ kind: 'action', action });
  };

  useEffect(() => {
    document.title = 'RapidAlbum Studio — Images Browser';

    const applyIncoming = (raw: unknown) => {
      const payload = raw as SplitImagesPayload;
      if (!payload || !Array.isArray(payload.photos)) return;
      setState(payload);
      if (payload.themeVars) {
        const root = document.documentElement;
        for (const [k, v] of Object.entries(payload.themeVars)) {
          root.style.setProperty(k, v);
        }
      }
    };

    let unsubIpc: (() => void) | undefined;
    if (window.rapidElectron?.onSplitImagesState) {
      unsubIpc = window.rapidElectron.onSplitImagesState(applyIncoming);
    }

    const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('rapid-split-images') : null;
    bcRef.current = bc;
    if (bc) {
      bc.onmessage = (ev) => {
        if (ev.data?.kind === 'state') {
          applyIncoming(ev.data.state);
        }
      };
    }

    sendAction({ type: 'request-state' });

    return () => {
      unsubIpc?.();
      bc?.close();
      bcRef.current = null;
    };
  }, []);

  useEffect(() => {
    const el = stripRef.current;
    if (!el) return;
    const measure = () => {
      setViewportWidth(el.clientWidth || 960);
      setViewportHeight(el.clientHeight || 320);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Scroll / Ctrl+Scroll zooms thumbnails smoothly
  useEffect(() => {
    const el = stripRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        e.stopPropagation();
        const delta = e.deltaY < 0 ? 15 : -15;
        const next = Math.max(60, Math.min(280, state.thumbSize + delta));
        setState((prev) => ({ ...prev, thumbSize: next }));
        sendAction({ type: 'thumb-size', size: next });
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [state.thumbSize]);

  const selectedSet = useMemo(() => new Set(state.selectedPhotoIds), [state.selectedPhotoIds]);
  const usedSet = useMemo(() => new Set(state.usedPhotoIds), [state.usedPhotoIds]);
  const selectionOrderMap = useMemo(() => {
    const map = new Map<string, number>();
    state.selectedPhotoIds.forEach((id, i) => map.set(id, i + 1));
    return map;
  }, [state.selectedPhotoIds]);

  const filteredPhotos = useMemo(() => {
    switch (photoFilter) {
      case 'used':
        return state.photos.filter((p) => usedSet.has(p.id));
      case 'unused':
        return state.photos.filter((p) => !usedSet.has(p.id));
      case 'red':
        return state.photos.filter((p) => classifyPhotoCard(p) === 'red');
      case 'yellow':
        return state.photos.filter((p) => classifyPhotoCard(p) === 'yellow');
      case 'landscape':
        return state.photos.filter((p) => classifyPhotoCard(p) === 'normal');
      default:
        return state.photos;
    }
  }, [photoFilter, state.photos, usedSet]);

  const counts = useMemo(() => {
    let red = 0;
    let yellow = 0;
    let normal = 0;
    let used = 0;
    for (const p of state.photos) {
      const cls = classifyPhotoCard(p);
      if (cls === 'red') red++;
      else if (cls === 'yellow') yellow++;
      else normal++;
      if (usedSet.has(p.id)) used++;
    }
    return {
      total: state.photos.length,
      used,
      unused: state.photos.length - used,
      red,
      yellow,
      landscape: normal,
    };
  }, [state.photos, usedSet]);

  const thumbSize = state.thumbSize || 120;
  const usableWidth = Math.max(200, viewportWidth - 24);
  const cols = Math.max(1, Math.floor((usableWidth + GRID_GAP) / (thumbSize + GRID_GAP)));
  const cardHeight = Math.round(thumbSize * 0.86);
  const rowStride = cardHeight + GRID_GAP;
  const totalRows = Math.ceil(filteredPhotos.length / cols);
  const startRow = Math.max(0, Math.floor(scrollTop / rowStride) - 1);
  const endRow = Math.min(totalRows, Math.ceil((scrollTop + viewportHeight) / rowStride) + 2);
  const virtualSlice = filteredPhotos.slice(
    startRow * cols,
    Math.min(filteredPhotos.length, endRow * cols)
  );
  const topPad = startRow * rowStride;
  const bottomPad = Math.max(0, (totalRows - endRow) * rowStride);

  return (
    <div
      className="h-screen w-screen flex flex-col overflow-hidden select-none"
      style={{
        backgroundColor: 'var(--t-panel, #1E1E1E)',
        color: 'var(--t-text, #e4e4e7)',
      }}
    >
      {/* Top Action Bar */}
      <div className="h-10 shrink-0 px-3 bg-[#1B1B1F] border-b border-white/10 flex items-center justify-between gap-2 overflow-x-auto">
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => sendAction({ type: 'open-folder' })}
            className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-[#E5A93C] hover:bg-[#f0b951] text-[#0D0D0F] rounded cursor-pointer whitespace-nowrap"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Open Folder
          </button>

          <label className="flex items-center gap-1.5 px-2 py-1 rounded bg-[#121215] border border-white/10 text-[10.5px] text-zinc-200 cursor-pointer whitespace-nowrap">
            <input
              type="checkbox"
              checked={state.clipAsSmartObject}
              onChange={(e) => sendAction({ type: 'toggle-smart', val: e.target.checked })}
              className="accent-[#E5A93C] w-3 h-3"
            />
            Smart Object
          </label>

          <div className="flex items-center gap-0.5 bg-[#121215] p-0.5 rounded border border-white/8">
            {(
              [
                ['all', `Main (${counts.total})`],
                ['used', `Used (${counts.used})`],
                ['unused', `Not Used (${counts.unused})`],
                ['red', `Big (${counts.red})`],
                ['yellow', `Port (${counts.yellow})`],
                ['landscape', `Land (${counts.landscape})`],
              ] as Array<[PhotoFilter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setPhotoFilter(key);
                  if (stripRef.current) stripRef.current.scrollTop = 0;
                  setScrollTop(0);
                }}
                className={`px-2 py-0.5 text-[10px] font-medium rounded-sm whitespace-nowrap cursor-pointer ${
                  photoFilter === key
                    ? 'bg-[#2a2a32] text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={counts.used === 0 || state.isMoving}
            onClick={() => sendAction({ type: 'move-used' })}
            className="flex items-center gap-1 px-2 py-1 text-[10px] font-medium bg-emerald-500/12 hover:bg-emerald-500/22 text-emerald-300 border border-emerald-500/25 rounded disabled:opacity-35 whitespace-nowrap cursor-pointer"
          >
            <FolderInput className="w-3 h-3" />
            --&gt; Used
          </button>
          <button
            type="button"
            disabled={state.selectedPhotoIds.length === 0 || state.isMoving}
            onClick={() => sendAction({ type: 'move-not-used' })}
            className="flex items-center gap-1 px-2 py-1 text-[10px] font-medium bg-rose-500/12 hover:bg-rose-500/22 text-rose-300 border border-rose-500/25 rounded disabled:opacity-35 whitespace-nowrap cursor-pointer"
          >
            <FolderInput className="w-3 h-3" />
            --&gt; Not Used
          </button>
        </div>
      </div>

      {/* Sub Info + Zoom Bar */}
      <div className="px-3 py-1.5 bg-[#16161a] border-b border-white/8 flex items-center justify-between gap-3 text-[10.5px] text-zinc-400 shrink-0">
        <div className="flex items-center gap-3 overflow-hidden">
          <span className="font-mono-tabular text-zinc-200 font-semibold whitespace-nowrap">
            Total: <span className="text-white">{counts.total}</span> · Used:{' '}
            <span className="text-emerald-400">{counts.used}</span>
          </span>
          {state.photoFolderName && (
            <span className="font-mono-tabular text-emerald-400 truncate">
              {state.photoFolderName}
            </span>
          )}
          <span className="font-mono-tabular text-zinc-500 whitespace-nowrap hidden sm:inline">
            Selected: {state.selectedPhotoIds.length} · Active Layers: {state.selectedLayerCount}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 bg-[#121215] px-1.5 py-0.5 rounded border border-white/10">
            <button
              type="button"
              onClick={() => {
                const next = Math.max(60, thumbSize - 15);
                setState((prev) => ({ ...prev, thumbSize: next }));
                sendAction({ type: 'thumb-size', size: next });
              }}
              className="text-zinc-400 hover:text-white cursor-pointer"
            >
              <Minus className="w-3 h-3" />
            </button>
            <input
              type="range"
              min={60}
              max={280}
              step={15}
              value={thumbSize}
              onChange={(e) => {
                const next = Number(e.target.value);
                setState((prev) => ({ ...prev, thumbSize: next }));
                sendAction({ type: 'thumb-size', size: next });
              }}
              className="studio-slider w-20"
            />
            <button
              type="button"
              onClick={() => {
                const next = Math.min(280, thumbSize + 15);
                setState((prev) => ({ ...prev, thumbSize: next }));
                sendAction({ type: 'thumb-size', size: next });
              }}
              className="text-zinc-400 hover:text-white cursor-pointer"
            >
              <Plus className="w-3 h-3" />
            </button>
            <span className="text-[9.5px] font-mono-tabular text-zinc-300 w-7 text-right">
              {thumbSize}
            </span>
          </div>
          <button
            type="button"
            onClick={() => sendAction({ type: 'select-unused' })}
            className="text-zinc-300 hover:text-[#E5A93C] whitespace-nowrap cursor-pointer"
          >
            Select unused
          </button>
          {state.selectedPhotoIds.length > 0 && (
            <button
              type="button"
              onClick={() => sendAction({ type: 'clear-selection' })}
              className="text-[#E5A93C] hover:underline whitespace-nowrap cursor-pointer"
            >
              Clear ({state.selectedPhotoIds.length})
            </button>
          )}
        </div>
      </div>

      {/* Virtualized Grid */}
      <div
        ref={stripRef}
        onScroll={(e) => setScrollTop((e.target as HTMLDivElement).scrollTop)}
        className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-3 overscroll-contain"
      >
        {filteredPhotos.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs text-zinc-500">
            {state.photos.length === 0
              ? 'No photos loaded yet. Open a folder to begin.'
              : 'No photos match this filter.'}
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
                const isUsed = usedSet.has(photo.id);
                const cls = classifyPhotoCard(photo);
                const cardBg =
                  cls === 'red' ? '#7F1D1D' : cls === 'yellow' ? '#713F12' : '#1E1E24';
                const cardBorder =
                  cls === 'red'
                    ? '2px solid #EF4444'
                    : cls === 'yellow'
                    ? '2px solid #FACC15'
                    : '2px solid #33333D';

                return (
                  <div
                    key={photo.id}
                    onClick={(e) => {
                      if (e.shiftKey) sendAction({ type: 'select', id: photo.id, mode: 'range' });
                      else if (e.ctrlKey || e.metaKey)
                        sendAction({ type: 'select', id: photo.id, mode: 'toggle' });
                      else sendAction({ type: 'select', id: photo.id, mode: 'single' });
                    }}
                    onDoubleClick={() => sendAction({ type: 'double-click', id: photo.id })}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      const ids = selectedSet.has(photo.id)
                        ? state.selectedPhotoIds
                        : [photo.id];
                      if (!selectedSet.has(photo.id)) {
                        sendAction({ type: 'select', id: photo.id, mode: 'single' });
                      }
                      setPhotoMenu({ visible: true, x: e.clientX, y: e.clientY, targetIds: ids });
                    }}
                    className={`relative rounded-[4px] cursor-pointer overflow-hidden flex flex-col ${
                      isSelected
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
                        className={`w-full h-full object-contain ${
                          isUsed ? 'opacity-40 grayscale-[35%]' : 'opacity-100'
                        }`}
                      />
                      {isSelected && (
                        <span className="absolute top-1 right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#E5A93C] text-[#0D0D0F] text-[9.5px] font-mono-tabular font-bold flex items-center justify-center shadow">
                          {selOrder}
                        </span>
                      )}
                      {isUsed && (
                        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                          <span className="px-1.5 py-0.5 bg-[#0D0D0F]/85 border border-white/25 text-zinc-200 text-[9px] font-mono-tabular font-semibold rounded-[2px]">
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

      {/* Context Menu */}
      {photoMenu.visible && (
        <div
          className="fixed inset-0 z-50"
          onMouseDown={() => setPhotoMenu((p) => ({ ...p, visible: false }))}
        >
          <div
            style={{
              left: Math.min(photoMenu.x, window.innerWidth - 205),
              top: Math.max(8, Math.min(photoMenu.y, window.innerHeight - 150)),
            }}
            onMouseDown={(e) => e.stopPropagation()}
            className="fixed w-48 py-1.5 bg-[#1f1f24] border border-white/15 rounded-md shadow-2xl"
          >
            <div className="px-3 py-1 text-[10px] font-mono-tabular text-zinc-400 border-b border-white/10 mb-1">
              {photoMenu.targetIds.length} photo(s) selected
            </div>
            <button
              type="button"
              onClick={() => {
                sendAction({ type: 'mark-used', ids: photoMenu.targetIds, used: true });
                setPhotoMenu((p) => ({ ...p, visible: false }));
              }}
              className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-zinc-200 hover:bg-[#E5A93C] hover:text-[#0D0D0F]"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Mark as Used
            </button>
            <button
              type="button"
              onClick={() => {
                sendAction({ type: 'mark-used', ids: photoMenu.targetIds, used: false });
                setPhotoMenu((p) => ({ ...p, visible: false }));
              }}
              className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-zinc-200 hover:bg-[#E5A93C] hover:text-[#0D0D0F]"
            >
              <CircleSlash className="w-3.5 h-3.5" />
              Mark as Not Used
            </button>
            <div className="my-1 border-t border-white/10" />
            <button
              type="button"
              onClick={() => {
                sendAction({ type: 'batch-clip', ids: photoMenu.targetIds });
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
    </div>
  );
};
