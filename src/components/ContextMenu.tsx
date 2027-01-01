import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpToLine,
  Box,
  Check,
  ClipboardCopy,
  ClipboardPaste,
  Copy,
  Eraser,
  FlipHorizontal,
  FlipVertical,
  Layers,
  Lock,
  Maximize,
  Maximize2,
  Paperclip,
  RotateCw,
  Shapes,
  Tag,
  Trash2,
  Unlock,
  Unlink,
} from 'lucide-react';
import { AlbumLayer, LayerLabelColor, PHOTOSHOP_LABEL_COLORS } from '../types/album';

export type ContextMenuAction =
  | 'bring_front'
  | 'send_back'
  | 'flip_h'
  | 'flip_v'
  | 'rotate_90'
  | 'fit_width'
  | 'fit_cover'
  | 'release_clip'
  | 'clear_box'
  | 'toggle_smart'
  | 'convert_smart'
  | 'rasterize_smart'
  | 'new_smart_copy'
  | 'convert_to_layers'
  | 'edit_smart'
  | 'merge_smart'
  | 'merge_visible'
  | 'stamp_visible'
  | 'toggle_clip_mask'
  | 'toggle_lock'
  | 'copy_style'
  | 'paste_style'
  | 'rename_clip_h'
  | 'rename_clip_v'
  | 'swap_two'
  | 're_mask'
  | 'duplicate'
  | 'delete';

interface ContextMenuProps {
  visible: boolean;
  x: number;
  y: number;
  layer: AlbumLayer | null;
  selectedCount: number;
  canSwapTwo: boolean;
  hasCopiedStyle?: boolean;
  mergeLabel?: string;
  stackedLayers: AlbumLayer[];
  selectedClipTarget?: 'slot' | 'photo';
  onClose: () => void;
  onSelectStackedLayer: (id: string) => void;
  onSelectStackedTarget?: (id: string, target: 'slot' | 'photo') => void;
  onUpdateCornerRadius: (radius: number, commit: boolean) => void;
  onSetLabelColor?: (color: LayerLabelColor) => void;
  onAction: (action: ContextMenuAction) => void;
}

export const ContextMenu: React.FC<ContextMenuProps> = ({
  visible,
  x,
  y,
  layer,
  selectedCount,
  canSwapTwo,
  hasCopiedStyle = false,
  mergeLabel = 'Merge Down',
  stackedLayers,
  selectedClipTarget = 'slot',
  onClose,
  onSelectStackedLayer,
  onSelectStackedTarget,
  onUpdateCornerRadius,
  onSetLabelColor,
  onAction,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const [clampedPos, setClampedPos] = useState<{ left: number; top: number }>({
    left: x,
    top: y,
  });

  useEffect(() => {
    if (!visible) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [visible, onClose]);

  useLayoutEffect(() => {
    if (!visible || !layer || !menuRef.current) return;
    const margin = 12;
    const rect = menuRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // Horizontal flip & clamp
    let nextLeft = x;
    if (x + rect.width > vw - margin) {
      nextLeft = Math.max(margin, x - rect.width);
    }
    nextLeft = Math.max(margin, Math.min(nextLeft, vw - rect.width - margin));

    // Vertical flip & clamp
    let nextTop = y;
    if (y + rect.height > vh - margin) {
      nextTop = Math.max(margin, y - rect.height);
    }
    if (nextTop + rect.height > vh - margin) {
      nextTop = Math.max(margin, vh - rect.height - margin);
    }

    setClampedPos((prev) =>
      prev.left === nextLeft && prev.top === nextTop ? prev : { left: nextLeft, top: nextTop }
    );
  }, [visible, layer, x, y, stackedLayers.length, canSwapTwo, hasCopiedStyle, selectedCount]);

  if (!visible || !layer) return null;

  const isBg = layer.type === 'background';
  const isClipBox = layer.type === 'clip_box';
  const isClippedImage = (isClipBox && Boolean(layer.clippedPhoto)) || Boolean(layer.isClippingMask && layer.type === 'image');
  const canRound = layer.type === 'clip_box' || layer.type === 'image' || selectedCount > 1;

  const itemClass =
    'w-full flex items-center justify-between gap-2 px-3 py-1.5 text-left text-xs text-zinc-200 hover:bg-[#E5A93C] hover:text-[#0D0D0F] disabled:opacity-35 disabled:pointer-events-none transition-colors';

  return createPortal(
    <div
      className="fixed inset-0 z-[99990]"
      onMouseDown={onClose}
      onContextMenu={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div
        ref={menuRef}
        style={{
          position: 'fixed',
          left: clampedPos.left,
          top: clampedPos.top,
          maxHeight: 'calc(100vh - 24px)',
          overflowY: 'auto',
          zIndex: 99991,
        }}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.preventDefault()}
        className="fixed w-64 py-1.5 bg-[#1F1F24] border border-white/15 rounded-md shadow-[0_16px_42px_rgba(0,0,0,0.82)]"
      >
        {/* Dynamic SWAP option when 2 image / clip_box layers are selected! */}
        {canSwapTwo && (
          <div className="border-b border-white/10 pb-1 mb-1">
            <button
              className="w-full flex items-center gap-2.5 px-3 py-1.5 text-left text-xs font-semibold text-[#E5A93C] bg-[#E5A93C]/10 hover:bg-[#E5A93C] hover:text-[#0D0D0F] transition-colors"
              onClick={() => {
                onAction('swap_two');
                onClose();
              }}
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              Swap Two Selected Images
            </button>
          </div>
        )}

        {/* Re-Mask floating popup option on already-clipped images */}
        {isClippedImage && (
          <div className="border-b border-white/10 pb-1 mb-1">
            <button
              className="w-full flex items-center gap-2.5 px-3 py-1.5 text-left text-xs font-semibold text-emerald-300 bg-emerald-500/10 hover:bg-[#E5A93C] hover:text-[#0D0D0F] transition-colors"
              onClick={() => {
                onAction('re_mask');
                onClose();
              }}
            >
              <Shapes className="w-3.5 h-3.5" />
              Re-Mask…
            </button>
          </div>
        )}

        {/* Overlapping Layer Stack Picker */}
        {stackedLayers.length > 0 && (
          <div className="border-b border-white/10 pb-1.5 mb-1">
            <div className="px-3 py-1 text-[10px] font-medium text-zinc-400 flex items-center gap-1.5">
              <Layers className="w-3 h-3 text-[#E5A93C]" />
              Select Layer Here
            </div>
            {stackedLayers.map((sl) => {
              const selectTarget = (target: 'slot' | 'photo') => {
                if (onSelectStackedTarget) {
                  onSelectStackedTarget(sl.id, target);
                } else {
                  onSelectStackedLayer(sl.id);
                }
              };

              const getBadge = (l: AlbumLayer): { label: string; cls: string } => {
                if (l.isShapeLayer) {
                  return { label: 'SHAPE', cls: 'bg-sky-500/20 text-sky-300 border-sky-400/30' };
                }
                if (l.type === 'clip_box') {
                  return { label: 'BOX', cls: 'bg-[#E5A93C]/20 text-[#E5A93C] border-[#E5A93C]/35' };
                }
                if (l.isClippingMask) {
                  return { label: 'CLIP', cls: 'bg-violet-500/20 text-violet-300 border-violet-400/30' };
                }
                if (l.hasLayerMask) {
                  return { label: 'MASK', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30' };
                }
                if (l.type === 'text') {
                  return { label: 'TEXT', cls: 'bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-400/30' };
                }
                if (l.type === 'brush') {
                  return { label: 'BRUSH', cls: 'bg-orange-500/20 text-orange-300 border-orange-400/30' };
                }
                if (l.type === 'background') {
                  return { label: 'BG', cls: 'bg-zinc-600/30 text-zinc-300 border-zinc-500/40' };
                }
                return { label: 'IMG', cls: 'bg-zinc-500/20 text-zinc-200 border-zinc-400/30' };
              };

              if (sl.type === 'clip_box' && sl.clippedPhoto) {
                const isPhotoActive = sl.id === layer.id && selectedClipTarget === 'photo';
                const isSlotActive = sl.id === layer.id && selectedClipTarget === 'slot';
                const slotBadge = sl.isShapeLayer
                  ? { label: 'SHAPE', cls: 'bg-sky-500/20 text-sky-300 border-sky-400/30' }
                  : { label: 'BOX', cls: 'bg-[#E5A93C]/20 text-[#E5A93C] border-[#E5A93C]/35' };
                return (
                  <React.Fragment key={sl.id}>
                    <button
                      onClick={() => selectTarget('photo')}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-1 text-left text-[11px] transition-colors ${
                        isPhotoActive
                          ? 'bg-[#E5A93C]/22 text-[#E5A93C] font-semibold'
                          : 'text-zinc-200 hover:bg-white/10'
                      }`}
                    >
                      <span className="truncate flex items-center gap-1.5 min-w-0">
                        <span className="text-[8px] font-bold px-1 py-px rounded border bg-indigo-500/20 text-indigo-300 border-indigo-400/30 shrink-0">
                          PHOTO
                        </span>
                        {sl.locked && <Lock className="w-2.5 h-2.5 text-[#E5A93C] shrink-0" />}
                        <span className="truncate">{sl.clippedPhoto.photoName}</span>
                      </span>
                      {isPhotoActive && <Check className="w-3 h-3 shrink-0" />}
                    </button>
                    <button
                      onClick={() => selectTarget('slot')}
                      className={`w-full flex items-center justify-between gap-2 pl-5 pr-3 py-1 text-left text-[11px] transition-colors ${
                        isSlotActive
                          ? 'bg-[#E5A93C]/22 text-[#E5A93C] font-semibold'
                          : 'text-zinc-300 hover:bg-white/10'
                      }`}
                    >
                      <span className="truncate flex items-center gap-1.5 min-w-0">
                        <span className={`text-[8px] font-bold px-1 py-px rounded border shrink-0 ${slotBadge.cls}`}>
                          {slotBadge.label}
                        </span>
                        {sl.locked && <Lock className="w-2.5 h-2.5 text-[#E5A93C] shrink-0" />}
                        <span className="truncate">{sl.name}</span>
                      </span>
                      {isSlotActive && <Check className="w-3 h-3 shrink-0" />}
                    </button>
                  </React.Fragment>
                );
              }

              const isActive = sl.id === layer.id;
              const badge = getBadge(sl);
              return (
                <button
                  key={sl.id}
                  onClick={() => selectTarget('slot')}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-1 text-left text-[11px] transition-colors ${
                    isActive
                      ? 'bg-[#E5A93C]/22 text-[#E5A93C] font-semibold'
                      : 'text-zinc-200 hover:bg-white/10'
                  }`}
                >
                  <span className="truncate flex items-center gap-1.5 min-w-0">
                    <span className={`text-[8px] font-bold px-1 py-px rounded border shrink-0 ${badge.cls}`}>
                      {badge.label}
                    </span>
                    {sl.locked && <Lock className="w-2.5 h-2.5 text-[#E5A93C] shrink-0" />}
                    <span className="truncate">{sl.name}</span>
                  </span>
                  {isActive && <Check className="w-3 h-3 shrink-0" />}
                </button>
              );
            })}
          </div>
        )}

        {/* Corner Radius Slider */}
        {canRound && (
          <div className="px-3 py-2 border-b border-white/10 mb-1 space-y-1">
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-zinc-300">
                Corner Radius {selectedCount > 1 ? `(${selectedCount})` : ''}
              </span>
              <span className="font-mono-tabular text-[#E5A93C]">
                {layer.cornerRadius || 0} px
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={200}
              value={layer.cornerRadius || 0}
              onChange={(e) => onUpdateCornerRadius(Number(e.target.value), false)}
              onMouseUp={(e) =>
                onUpdateCornerRadius(Number((e.target as HTMLInputElement).value), true)
              }
              className="studio-slider w-full"
            />
          </div>
        )}

        {/* Quick Lock/Unlock & Clipping Mask (Ctrl+Alt+G) */}
        <button
          className={itemClass}
          onClick={() => {
            onAction('toggle_lock');
            onClose();
          }}
        >
          <span className="flex items-center gap-2.5">
            {layer.locked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
            {layer.locked ? 'Unlock Layer' : 'Lock Layer'}
          </span>
        </button>

        {!isBg && (
          <button
            className={itemClass}
            onClick={() => {
              onAction('toggle_clip_mask');
              onClose();
            }}
          >
            <span className="flex items-center gap-2.5">
              <Paperclip className="w-3.5 h-3.5" />
              {layer.isClippingMask ? 'Release Clipping Mask' : 'Create Clipping Mask'}
            </span>
            <span className="text-[9px] font-mono-tabular opacity-70">Ctrl+Alt+G</span>
          </button>
        )}

        {/* Copy & Paste Layer Style / Attributes */}
        {!isBg && (
          <>
            <div className="my-1 border-t border-white/10" />
            <button
              className={itemClass}
              onClick={() => {
                onAction('copy_style');
                onClose();
              }}
            >
              <span className="flex items-center gap-2.5">
                <ClipboardCopy className="w-3.5 h-3.5 text-sky-400" />
                Copy Layer Style / Attributes
              </span>
            </button>
            <button
              className={itemClass}
              disabled={!hasCopiedStyle}
              onClick={() => {
                onAction('paste_style');
                onClose();
              }}
            >
              <span className="flex items-center gap-2.5">
                <ClipboardPaste className="w-3.5 h-3.5 text-emerald-400" />
                Paste Layer Style / Attributes
              </span>
            </button>
          </>
        )}

        {/* Quick Rename as RAPID_CLIP_BOX / RAPID_CLIP_BOX_V */}
        {!isBg && (
          <>
            <div className="my-1 border-t border-white/10" />
            <button
              className={itemClass}
              onClick={() => {
                onAction('rename_clip_h');
                onClose();
              }}
            >
              <span className="flex items-center gap-2.5">
                <Tag className="w-3.5 h-3.5 text-zinc-400" />
                Rename → RAPID_CLIP_BOX
              </span>
            </button>
            <button
              className={itemClass}
              onClick={() => {
                onAction('rename_clip_v');
                onClose();
              }}
            >
              <span className="flex items-center gap-2.5">
                <Tag className="w-3.5 h-3.5 text-yellow-400" />
                Rename → RAPID_CLIP_BOX_V
              </span>
            </button>
          </>
        )}

        <div className="my-1 border-t border-white/10" />

        <button
          className={itemClass}
          disabled={isBg}
          onClick={() => {
            onAction('bring_front');
            onClose();
          }}
        >
          <span className="flex items-center gap-2.5">
            <ArrowUpToLine className="w-3.5 h-3.5" />
            Bring to Front
          </span>
        </button>
        <button
          className={itemClass}
          disabled={isBg}
          onClick={() => {
            onAction('send_back');
            onClose();
          }}
        >
          <span className="flex items-center gap-2.5">
            <ArrowDownToLine className="w-3.5 h-3.5" />
            Send to Back
          </span>
        </button>

        <div className="my-1 border-t border-white/10" />

        <button
          className={itemClass}
          disabled={isBg}
          onClick={() => {
            onAction('flip_h');
            onClose();
          }}
        >
          <span className="flex items-center gap-2.5">
            <FlipHorizontal className="w-3.5 h-3.5" />
            Flip Horizontal
          </span>
        </button>
        <button
          className={itemClass}
          disabled={isBg}
          onClick={() => {
            onAction('flip_v');
            onClose();
          }}
        >
          <span className="flex items-center gap-2.5">
            <FlipVertical className="w-3.5 h-3.5" />
            Flip Vertical
          </span>
        </button>
        <button
          className={itemClass}
          disabled={isBg}
          onClick={() => {
            onAction('rotate_90');
            onClose();
          }}
        >
          <span className="flex items-center gap-2.5">
            <RotateCw className="w-3.5 h-3.5 text-[#E5A93C]" />
            Rotate 90°
          </span>
          <span className="text-[9px] font-mono-tabular opacity-70">+90°</span>
        </button>

        {isClipBox && (
          <>
            <div className="my-1 border-t border-white/10" />
            <button
              className={itemClass}
              disabled={!layer.clippedPhoto}
              onClick={() => {
                onAction('fit_width');
                onClose();
              }}
            >
              <span className="flex items-center gap-2.5">
                <Maximize className="w-3.5 h-3.5" />
                Fit Inside Box (Keep Ratio)
              </span>
            </button>
            <button
              className={itemClass}
              disabled={!layer.clippedPhoto}
              onClick={() => {
                onAction('fit_cover');
                onClose();
              }}
            >
              <span className="flex items-center gap-2.5">
                <Maximize2 className="w-3.5 h-3.5" />
                Fill Frame (Cover)
              </span>
            </button>
            <button
              className={itemClass}
              disabled={!layer.clippedPhoto}
              onClick={() => {
                onAction('release_clip');
                onClose();
              }}
            >
              <span className="flex items-center gap-2.5">
                <Unlink className="w-3.5 h-3.5 text-[#E5A93C]" />
                Release Clip (Keep Photo Unclipped)
              </span>
            </button>
            <button
              className={itemClass}
              disabled={!layer.clippedPhoto}
              onClick={() => {
                onAction('clear_box');
                onClose();
              }}
            >
              <span className="flex items-center gap-2.5">
                <Eraser className="w-3.5 h-3.5" />
                Remove Clipped Photo Only
              </span>
            </button>
          </>
        )}

        {/* Smart Object & Merge Engine (Photoshop 2025) */}
        {!isBg && (
          <>
            <div className="my-1 border-t border-white/10" />
            {layer.isSmartObject || layer.clippedPhoto?.isSmartObject ? (
              <>
                <button
                  className={itemClass}
                  onClick={() => {
                    onAction('edit_smart');
                    onClose();
                  }}
                >
                  <span className="flex items-center gap-2.5 text-sky-300">
                    <Box className="w-3.5 h-3.5" />
                    Edit Smart Object Contents
                  </span>
                </button>
                <button
                  className={itemClass}
                  onClick={() => {
                    onAction('new_smart_copy');
                    onClose();
                  }}
                >
                  <span className="flex items-center gap-2.5">
                    <Copy className="w-3.5 h-3.5 text-sky-300" />
                    New Smart Object via Copy
                  </span>
                </button>
                {(layer.smartObjectData?.layers?.length || layer.clippedPhoto?.isSmartObject) && (
                  <button
                    className={itemClass}
                    onClick={() => {
                      onAction('convert_to_layers');
                      onClose();
                    }}
                  >
                    <span className="flex items-center gap-2.5">
                      <Layers className="w-3.5 h-3.5 text-[#E5A93C]" />
                      Convert to Layers
                    </span>
                  </button>
                )}
                <button
                  className={itemClass}
                  onClick={() => {
                    onAction('rasterize_smart');
                    onClose();
                  }}
                >
                  <span className="flex items-center gap-2.5">
                    <Box className="w-3.5 h-3.5" />
                    Rasterize Smart Object
                  </span>
                </button>
              </>
            ) : (
              <button
                className={itemClass}
                onClick={() => {
                  onAction('convert_smart');
                  onClose();
                }}
              >
                <span className="flex items-center gap-2.5">
                  <Box className="w-3.5 h-3.5 text-sky-300" />
                  Convert to Smart Object
                </span>
              </button>
            )}
          </>
        )}

        <div className="my-1 border-t border-white/10" />

        <button
          className={itemClass}
          disabled={isBg && selectedCount < 2}
          onClick={() => {
            onAction('merge_smart');
            onClose();
          }}
        >
          <span className="flex items-center gap-2.5">
            <Layers className="w-3.5 h-3.5" />
            {mergeLabel}
          </span>
          <span className="text-[9px] font-mono-tabular opacity-70">Ctrl+E</span>
        </button>
        <button
          className={itemClass}
          onClick={() => {
            onAction('merge_visible');
            onClose();
          }}
        >
          <span className="flex items-center gap-2.5">
            <Layers className="w-3.5 h-3.5" />
            Merge Visible
          </span>
          <span className="text-[9px] font-mono-tabular opacity-70">Ctrl+Shift+E</span>
        </button>
        <button
          className={itemClass}
          onClick={() => {
            onAction('stamp_visible');
            onClose();
          }}
        >
          <span className="flex items-center gap-2.5">
            <Copy className="w-3.5 h-3.5 text-emerald-400" />
            Stamp Visible
          </span>
          <span className="text-[9px] font-mono-tabular opacity-70">Ctrl+Shift+Alt+E</span>
        </button>

        <div className="my-1 border-t border-white/10" />

        <button
          className={itemClass}
          disabled={isBg}
          onClick={() => {
            onAction('duplicate');
            onClose();
          }}
        >
          <span className="flex items-center gap-2.5">
            <Copy className="w-3.5 h-3.5" />
            Duplicate Layer{selectedCount > 1 ? `s (${selectedCount})` : ''}
          </span>
        </button>
        <button
          className="w-full flex items-center gap-2.5 px-3 py-1.5 text-left text-xs text-rose-400 hover:bg-rose-500 hover:text-white disabled:opacity-35 disabled:pointer-events-none transition-colors"
          disabled={isBg}
          onClick={() => {
            onAction('delete');
            onClose();
          }}
        >
          <Trash2 className="w-3.5 h-3.5" />
          Delete Layer{selectedCount > 1 ? `s (${selectedCount})` : ''}
        </button>

        {/* Photoshop-style Layer Color Label Picker (No Color + 11 Colors) */}
        {onSetLabelColor && (
          <div className="mt-1 pt-1.5 border-t border-white/10 px-3 pb-1">
            <div className="text-[10px] font-medium text-zinc-400 mb-1.5">Label Color</div>
            <div className="grid grid-cols-2 gap-0.5">
              {PHOTOSHOP_LABEL_COLORS.map((c) => {
                const active = (layer.labelColor || 'none') === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      onSetLabelColor(c.id);
                      onClose();
                    }}
                    className={`flex items-center gap-1.5 px-1.5 py-1 rounded text-[10.5px] transition-colors ${
                      active
                        ? 'bg-[#E5A93C]/22 text-white font-semibold'
                        : 'text-zinc-300 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <span
                      className={`w-2.5 h-2.5 rounded-[2px] shrink-0 border ${
                        c.id === 'none'
                          ? 'border-zinc-500 bg-transparent'
                          : 'border-white/25'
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
        )}
      </div>
    </div>,
    document.body
  );
};
