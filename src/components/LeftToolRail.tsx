import React, { useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Bandage,
  BoxSelect,
  Brush,
  CircleDashed,
  Eraser,
  Grid,
  Lasso,
  MousePointer2,
  Pentagon,
  Ruler,
  ScanSearch,
  Sparkles,
  Square,
  Type,
  Wand2,
  ZoomIn,
} from 'lucide-react';
import { ToolMode } from '../types/album';

interface LeftToolRailProps {
  tool: ToolMode;
  showGuides: boolean;
  showRulers: boolean;
  foregroundColor: string;
  backgroundColor: string;
  onSelectTool: (tool: ToolMode) => void;
  onChangeForegroundColor: (color: string) => void;
  onChangeBackgroundColor: (color: string) => void;
  onSwapColors: () => void;
  onResetColors: () => void;
  onToggleGuides: () => void;
  onToggleRulers: () => void;
  onOpenSheetSize: () => void;
  onAddDecorBox: () => void;
}

const FlyoutCorner = () => (
  <span
    className="pointer-events-none absolute right-[2px] bottom-[2px] w-0 h-0"
    style={{
      borderLeft: '3px solid transparent',
      borderBottom: '3px solid rgba(255,255,255,0.55)',
    }}
  />
);

export const LeftToolRail: React.FC<LeftToolRailProps> = ({
  tool,
  showGuides,
  showRulers,
  foregroundColor,
  backgroundColor,
  onSelectTool,
  onChangeForegroundColor,
  onChangeBackgroundColor,
  onSwapColors,
  onResetColors,
  onToggleGuides,
  onToggleRulers,
  onOpenSheetSize,
  onAddDecorBox,
}) => {
  const fgInputRef = useRef<HTMLInputElement>(null);
  const bgInputRef = useRef<HTMLInputElement>(null);
  const [openFlyout, setOpenFlyout] = useState<'m' | 'l' | 'w' | 'j' | null>(null);
  const isWTool =
    tool === 'object_select' || tool === 'quick_select' || tool === 'magic_wand';

  const btn = (active: boolean) =>
    `relative w-[26px] h-[26px] flex items-center justify-center rounded-[3px] transition-colors ${
      active
        ? 'bg-[#4B4B4B] text-white ring-1 ring-white/20'
        : 'text-zinc-400 hover:text-zinc-100 hover:bg-[#3C3C3C]'
    }`;

  const flyoutBox = (
    items: Array<{ label: string; key: string; active: boolean; onClick: () => void }>
  ) => (
    <>
      <div className="fixed inset-0 z-[560]" onClick={() => setOpenFlyout(null)} />
      <div className="absolute left-full top-0 ml-1 z-[570] w-44 py-1 bg-[#252526] border border-white/15 rounded shadow-2xl">
        {items.map((it) => (
          <button
            key={it.label}
            type="button"
            onClick={() => {
              it.onClick();
              setOpenFlyout(null);
            }}
            className={`w-full px-2.5 py-1.5 text-left text-[11px] flex items-center justify-between transition-colors ${
              it.active
                ? 'bg-[#4B4B4B] text-white font-medium'
                : 'text-zinc-200 hover:bg-[#3C3C3C]'
            }`}
          >
            <span>{it.label}</span>
            <span className="text-[9px] font-mono-tabular opacity-65">{it.key}</span>
          </button>
        ))}
      </div>
    </>
  );

  return (
    <aside className="relative w-[36px] shrink-0 bg-[#252526] border-r border-white/10 flex flex-col items-center py-1.5 gap-[3px] select-none z-[550]">
      <button
        onClick={() => onSelectTool('move')}
        title="Move Tool (V)"
        className={btn(tool === 'move')}
      >
        <MousePointer2 className="w-[14px] h-[14px]" />
      </button>

      {/* Marquee (M) */}
      <div className="relative">
        <button
          onClick={() => onSelectTool(tool === 'marquee_rect' ? 'marquee_ellipse' : 'marquee_rect')}
          onContextMenu={(e) => {
            e.preventDefault();
            setOpenFlyout(openFlyout === 'm' ? null : 'm');
          }}
          title="Marquee Tool (M)"
          className={btn(tool === 'marquee_rect' || tool === 'marquee_ellipse')}
        >
          {tool === 'marquee_ellipse' ? (
            <CircleDashed className="w-[14px] h-[14px]" />
          ) : (
            <BoxSelect className="w-[14px] h-[14px]" />
          )}
          <FlyoutCorner />
        </button>
        {openFlyout === 'm' &&
          flyoutBox([
            {
              label: 'Rectangular Marquee',
              key: 'M',
              active: tool === 'marquee_rect',
              onClick: () => onSelectTool('marquee_rect'),
            },
            {
              label: 'Elliptical Marquee',
              key: 'M',
              active: tool === 'marquee_ellipse',
              onClick: () => onSelectTool('marquee_ellipse'),
            },
          ])}
      </div>

      {/* Lasso (L) */}
      <div className="relative">
        <button
          onClick={() => onSelectTool(tool === 'lasso' ? 'lasso_poly' : 'lasso')}
          onContextMenu={(e) => {
            e.preventDefault();
            setOpenFlyout(openFlyout === 'l' ? null : 'l');
          }}
          title="Lasso Tool (L)"
          className={btn(tool === 'lasso' || tool === 'lasso_poly')}
        >
          {tool === 'lasso_poly' ? (
            <Pentagon className="w-[14px] h-[14px]" />
          ) : (
            <Lasso className="w-[14px] h-[14px]" />
          )}
          <FlyoutCorner />
        </button>
        {openFlyout === 'l' &&
          flyoutBox([
            {
              label: 'Lasso Tool',
              key: 'L',
              active: tool === 'lasso',
              onClick: () => onSelectTool('lasso'),
            },
            {
              label: 'Polygonal Lasso',
              key: 'L',
              active: tool === 'lasso_poly',
              onClick: () => onSelectTool('lasso_poly'),
            },
          ])}
      </div>

      {/* W Selection Suite */}
      <div className="relative">
        <button
          onClick={() => {
            if (tool === 'object_select') onSelectTool('quick_select');
            else if (tool === 'quick_select') onSelectTool('magic_wand');
            else onSelectTool('object_select');
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            setOpenFlyout(openFlyout === 'w' ? null : 'w');
          }}
          title="Object / Quick / Magic Wand (W)"
          className={btn(isWTool)}
        >
          {tool === 'magic_wand' ? (
            <Wand2 className="w-[14px] h-[14px]" />
          ) : tool === 'quick_select' ? (
            <Sparkles className="w-[14px] h-[14px]" />
          ) : (
            <ScanSearch className="w-[14px] h-[14px]" />
          )}
          <FlyoutCorner />
        </button>
        {openFlyout === 'w' &&
          flyoutBox([
            {
              label: 'Object Selection Tool',
              key: 'W',
              active: tool === 'object_select',
              onClick: () => onSelectTool('object_select'),
            },
            {
              label: 'Quick Selection Tool',
              key: 'W',
              active: tool === 'quick_select',
              onClick: () => onSelectTool('quick_select'),
            },
            {
              label: 'Magic Wand Tool',
              key: 'W',
              active: tool === 'magic_wand',
              onClick: () => onSelectTool('magic_wand'),
            },
          ])}
      </div>

      {/* Healing Suite (J) */}
      <div className="relative">
        <button
          onClick={() => onSelectTool(tool === 'patch' ? 'spot_heal' : 'patch')}
          onContextMenu={(e) => {
            e.preventDefault();
            setOpenFlyout(openFlyout === 'j' ? null : 'j');
          }}
          title={
            tool === 'spot_heal' ? 'Spot Healing Brush (J)' : 'Patch Tool (J)'
          }
          className={btn(tool === 'patch' || tool === 'spot_heal')}
        >
          <Bandage className="w-[14px] h-[14px]" />
          <FlyoutCorner />
        </button>
        {openFlyout === 'j' &&
          flyoutBox([
            {
              label: 'Spot Healing Brush',
              key: 'J',
              active: tool === 'spot_heal',
              onClick: () => onSelectTool('spot_heal'),
            },
            {
              label: 'Patch Tool',
              key: 'J',
              active: tool === 'patch',
              onClick: () => onSelectTool('patch'),
            },
          ])}
      </div>

      <button
        onClick={() => onSelectTool('brush')}
        title="Brush Tool (B)"
        className={btn(tool === 'brush')}
      >
        <Brush className="w-[14px] h-[14px]" />
      </button>

      <button
        onClick={() => onSelectTool('eraser')}
        title="Eraser Tool (E)"
        className={btn(tool === 'eraser')}
      >
        <Eraser className="w-[14px] h-[14px]" />
      </button>

      <button
        onClick={() => onSelectTool('text')}
        title="Type Tool (T)"
        className={btn(tool === 'text')}
      >
        <Type className="w-[14px] h-[14px]" />
      </button>

      <button
        onClick={onAddDecorBox}
        title="Add Decor Box Layer"
        className={btn(false)}
      >
        <Square className="w-[13px] h-[13px] fill-current/25" />
      </button>

      <button
        onClick={() => onSelectTool('zoom')}
        title="Zoom Tool (Z)"
        className={btn(tool === 'zoom')}
      >
        <ZoomIn className="w-[14px] h-[14px]" />
      </button>

      <div className="w-5 h-px bg-white/10 my-0.5" />

      <button
        onClick={onToggleGuides}
        title="Toggle Guidelines (Ctrl+H)"
        className={btn(showGuides)}
      >
        <Grid className="w-[13px] h-[13px]" />
      </button>

      <button
        onClick={onToggleRulers}
        title="Toggle Rulers (Ctrl+R)"
        className={btn(showRulers)}
      >
        <Ruler className="w-[13px] h-[13px]" />
      </button>

      {/* Bottom Foreground / Background Swatches */}
      <div className="mt-auto flex flex-col items-center gap-1.5 pb-1">
        <div className="relative w-[28px] h-[28px] shrink-0">
          <button
            type="button"
            onClick={() => bgInputRef.current?.click()}
            title={`Background Color (${backgroundColor.toUpperCase()})`}
            style={{ backgroundColor }}
            className="absolute right-0 bottom-0 w-[18px] h-[18px] rounded-[2px] border border-zinc-300/80 shadow-sm hover:ring-1 hover:ring-[#E5A93C]"
          />
          <button
            type="button"
            onClick={() => fgInputRef.current?.click()}
            title={`Foreground Color (${foregroundColor.toUpperCase()})`}
            style={{ backgroundColor: foregroundColor }}
            className="absolute left-0 top-0 w-[18px] h-[18px] rounded-[2px] border border-white shadow ring-1 ring-black/60 hover:ring-[#E5A93C]"
          />
          <button
            type="button"
            onClick={onSwapColors}
            title="Swap Colors (X)"
            className="absolute -top-1 -right-1 w-3 h-3 rounded-sm bg-[#252526] text-zinc-300 hover:text-white flex items-center justify-center border border-white/15"
          >
            <ArrowLeftRight className="w-2 h-2 -rotate-45" />
          </button>
          <button
            type="button"
            onClick={onResetColors}
            title="Default B/W (D)"
            className="absolute -bottom-0.5 -left-0.5 w-3 h-3 flex items-center justify-center"
          >
            <span className="relative w-2.5 h-2.5 block">
              <span className="absolute right-0 bottom-0 w-1.5 h-1.5 bg-white border border-black/60" />
              <span className="absolute left-0 top-0 w-1.5 h-1.5 bg-black border border-white/70" />
            </span>
          </button>
          <input
            ref={fgInputRef}
            type="color"
            value={foregroundColor}
            onChange={(e) => onChangeForegroundColor(e.target.value)}
            className="sr-only"
          />
          <input
            ref={bgInputRef}
            type="color"
            value={backgroundColor}
            onChange={(e) => onChangeBackgroundColor(e.target.value)}
            className="sr-only"
          />
        </div>

        <button
          onClick={onOpenSheetSize}
          title="Sheet Size & DPI (Ctrl+Alt+I)"
          className="w-[28px] h-5 flex items-center justify-center rounded text-[8.5px] font-mono-tabular font-semibold text-zinc-400 hover:text-white hover:bg-[#3C3C3C] transition-colors"
        >
          DPI
        </button>
      </div>
    </aside>
  );
};
