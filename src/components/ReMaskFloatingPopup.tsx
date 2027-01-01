import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FolderOpen, GripHorizontal, RotateCcw, Shapes, X } from 'lucide-react';
import { StudioAsset } from '../types/album';

interface ReMaskFloatingPopupProps {
  open: boolean;
  initialX: number;
  initialY: number;
  targetName: string;
  maskAssets: StudioAsset[];
  onApplyMask: (asset: StudioAsset) => void;
  onRemoveMask: () => void;
  onLoadMasksFolder?: () => void;
  onClose: () => void;
}

export const ReMaskFloatingPopup: React.FC<ReMaskFloatingPopupProps> = ({
  open,
  initialX,
  initialY,
  targetName,
  maskAssets,
  onApplyMask,
  onRemoveMask,
  onLoadMasksFolder,
  onClose,
}) => {
  const [pos, setPos] = useState<{ x: number; y: number }>(() => ({
    x: Math.max(12, Math.min(window.innerWidth - 360, initialX)),
    y: Math.max(12, Math.min(window.innerHeight - 400, initialY)),
  }));
  const dragRef = useRef<{ startX: number; startY: number; originX: number; originY: number } | null>(
    null
  );

  useEffect(() => {
    if (!open) return;
    setPos({
      x: Math.max(12, Math.min(window.innerWidth - 360, initialX)),
      y: Math.max(12, Math.min(window.innerHeight - 400, initialY)),
    });
  }, [open, initialX, initialY]);

  useEffect(() => {
    if (!open) return;
    const onMove = (e: PointerEvent) => {
      if (!dragRef.current) return;
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      setPos({
        x: Math.max(4, Math.min(window.innerWidth - 120, dragRef.current.originX + dx)),
        y: Math.max(4, Math.min(window.innerHeight - 80, dragRef.current.originY + dy)),
      });
    };
    const onUp = () => {
      dragRef.current = null;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      style={{ position: 'fixed', left: pos.x, top: pos.y, zIndex: 99960 }}
      className="w-[340px] max-h-[440px] rounded-xl bg-[#1b1b21] border border-white/15 shadow-[0_20px_50px_rgba(0,0,0,0.85)] flex flex-col overflow-hidden text-zinc-100 select-none"
      onMouseDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Draggable Header */}
      <div
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('button')) return;
          dragRef.current = {
            startX: e.clientX,
            startY: e.clientY,
            originX: pos.x,
            originY: pos.y,
          };
        }}
        className="px-3 py-2 bg-[#141418] border-b border-white/10 flex items-center justify-between gap-2 cursor-move shrink-0"
      >
        <div className="flex items-center gap-2 min-w-0">
          <GripHorizontal className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
          <Shapes className="w-3.5 h-3.5 text-[#E5A93C] shrink-0" />
          <div className="min-w-0">
            <div className="text-[11.5px] font-semibold leading-tight text-white">Re-Mask</div>
            <div className="text-[9.5px] text-zinc-400 truncate max-w-[205px]">{targetName}</div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded text-zinc-400 hover:text-white hover:bg-white/10"
          title="Close Re-Mask popup"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Quick Action Bar */}
      <div className="px-2.5 py-2 bg-[#16161b] border-b border-white/8 flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={onRemoveMask}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-white/8 hover:bg-white/15 border border-white/12 text-[10.5px] font-medium text-zinc-200 transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3 h-3 text-[#E5A93C]" />
          Remove Mask / Reset to Clean Box
        </button>
        {onLoadMasksFolder && (
          <button
            type="button"
            onClick={onLoadMasksFolder}
            title="Load Masks folder"
            className="p-1 rounded bg-white/8 hover:bg-white/15 border border-white/12 text-zinc-300 cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5 text-[#E5A93C]" />
          </button>
        )}
      </div>

      {/* Mask Thumbnails Grid */}
      <div className="flex-1 min-h-0 overflow-y-auto p-2.5">
        {maskAssets.length === 0 ? (
          <div className="py-8 text-center text-[11px] text-zinc-400 space-y-2">
            <p>No mask thumbnails loaded yet.</p>
            {onLoadMasksFolder && (
              <button
                type="button"
                onClick={onLoadMasksFolder}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#E5A93C] text-[#0D0D0F] font-semibold text-[11px]"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                Load Masks Folder
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {maskAssets.map((mask) => (
              <button
                key={mask.id}
                type="button"
                onClick={() => onApplyMask(mask)}
                title={`Apply ${mask.name}`}
                className="group rounded-lg border border-white/10 hover:border-[#E5A93C] bg-[#101014] p-1.5 flex flex-col gap-1 transition-all cursor-pointer"
              >
                <div className="aspect-square w-full rounded bg-[linear-gradient(45deg,#222_25%,transparent_25%),linear-gradient(-45deg,#222_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#222_75%),linear-gradient(-45deg,transparent_75%,#222_75%)] bg-[length:10px_10px] bg-[position:0_0,0_5px,5px_-5px,-5px_0] overflow-hidden flex items-center justify-center">
                  <img
                    src={mask.src}
                    alt={mask.name}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-contain group-hover:scale-105 transition-transform"
                  />
                </div>
                <span className="text-[9px] text-zinc-300 group-hover:text-white truncate w-full text-center">
                  {mask.name.replace(/\.[^.]+$/, '')}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
