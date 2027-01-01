import React, { useEffect, useMemo, useState } from 'react';
import { FilePlus2, FolderOpen, LayoutGrid, LayoutTemplate } from 'lucide-react';
import { LayoutPlacement, PsdTemplateItem } from '../types/album';
import { getCachedTemplateThumbnail, upgradeTemplateThumbnail } from '../utils/psdEngine';

interface TemplatePanelProps {
  templates: PsdTemplateItem[];
  layouts: PsdTemplateItem[];
  layoutPlacement: LayoutPlacement;
  activeTemplateId?: string;
  selectedPortraitCount: number;
  selectedLandscapeCount: number;
  isIndexingPsd: boolean;
  isIndexingLayouts: boolean;
  indexProgress?: { done: number; total: number } | null;
  psdFolderName?: string;
  layoutsFolderName?: string;
  onChangeLayoutPlacement: (placement: LayoutPlacement) => void;
  onLoadPsdFolder: () => void;
  onLoadLayoutsFolder: () => void;
  onCreateNewPsd: () => void;
  onDropPsdFiles: (files: File[]) => void;
  onDropLayoutFiles: (files: File[]) => void;
  onSelectTemplate: (template: PsdTemplateItem) => void;
  onInsertLayout: (layout: PsdTemplateItem, autoClip?: boolean) => void;
  canvasSelectionMatch?: {
    side: 'left' | 'right' | 'center';
    count: number;
    portrait: number;
    landscape: number;
    big: number;
    label: string;
  } | null;
  onSwapLayoutOnSelectedSide?: (layout: PsdTemplateItem, autoClip?: boolean) => void;
  autoClip?: boolean;
  onChangeAutoClip?: (value: boolean) => void;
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

const PsdThumbImage: React.FC<{ item: PsdTemplateItem }> = React.memo(({ item }) => {
  const [src, setSrc] = useState<string | undefined>(
    () => getCachedTemplateThumbnail(item.id) || item.thumbnailUrl
  );

  useEffect(() => {
    let active = true;
    const cached = getCachedTemplateThumbnail(item.id);
    if (cached) {
      setSrc(cached);
      return;
    }
    setSrc(item.thumbnailUrl);
    if (item.file || item.handle || item.fileUrl) {
      void upgradeTemplateThumbnail(item).then((realUrl) => {
        if (active && realUrl) setSrc(realUrl);
      });
    }
    return () => {
      active = false;
    };
  }, [item]);

  if (!src) {
    return (
      <svg viewBox="0 0 1800 600" className="w-full h-full" preserveAspectRatio="none">
        <rect width="1800" height="600" fill="#18181c" />
        <line
          x1="900"
          y1="0"
          x2="900"
          y2="600"
          stroke="rgba(56,189,248,0.45)"
          strokeDasharray="12 10"
          strokeWidth="4"
        />
        {item.slots.map((slot) => (
          <rect
            key={slot.id}
            x={slot.x + 4}
            y={slot.y + 4}
            width={Math.max(10, slot.width - 8)}
            height={Math.max(10, slot.height - 8)}
            fill={
              slot.orientation === 'portrait'
                ? 'rgba(250, 204, 21, 0.22)'
                : 'rgba(228, 228, 231, 0.16)'
            }
            stroke={slot.orientation === 'portrait' ? '#facc15' : '#a1a1aa'}
            strokeWidth="8"
          />
        ))}
      </svg>
    );
  }

  return (
    <img
      src={src}
      alt={item.name}
      loading="lazy"
      decoding="async"
      className="w-full h-full object-contain bg-[#0e0e11]"
    />
  );
});

const TemplatePanelInner: React.FC<TemplatePanelProps> = ({
  templates,
  layouts,
  layoutPlacement,
  activeTemplateId,
  selectedPortraitCount,
  selectedLandscapeCount,
  isIndexingPsd,
  isIndexingLayouts,
  indexProgress,
  psdFolderName,
  layoutsFolderName,
  onChangeLayoutPlacement,
  onLoadPsdFolder,
  onLoadLayoutsFolder,
  onCreateNewPsd,
  onDropPsdFiles,
  onDropLayoutFiles,
  onSelectTemplate,
  onInsertLayout,
  canvasSelectionMatch,
  onSwapLayoutOnSelectedSide,
  autoClip: controlledAutoClip,
  onChangeAutoClip,
}) => {
  const [panelTab, setPanelTab] = useState<'templates' | 'layouts'>('templates');
  const [filterMode, setFilterMode] = useState<'match' | 'all'>('match');
  const [autoDetectLayouts, setAutoDetectLayouts] = useState<boolean>(true);
  const [localAutoClipLayouts, setLocalAutoClipLayouts] = useState<boolean>(true);
  const autoClipLayouts = controlledAutoClip !== undefined ? controlledAutoClip : localAutoClipLayouts;
  const setAutoClipLayouts = (next: boolean) => {
    setLocalAutoClipLayouts(next);
    onChangeAutoClip?.(next);
  };
  const [isDragOver, setIsDragOver] = useState(false);
  const totalSelected = selectedPortraitCount + selectedLandscapeCount;

  // Deduplicate PSD templates & layouts strictly so repeated filenames NEVER appear twice!
  const uniqueTemplates = useMemo(() => dedupeByName(templates), [templates]);
  const uniqueLayouts = useMemo(() => dedupeByName(layouts), [layouts]);

  // Prioritize canvas marquee selection match when user drags a selection box on the canvas!
  const activeLayoutMatchCount = canvasSelectionMatch
    ? canvasSelectionMatch.count
    : totalSelected;
  const activeLayoutPortrait = canvasSelectionMatch
    ? canvasSelectionMatch.portrait
    : selectedPortraitCount;
  const activeLayoutLandscape = canvasSelectionMatch
    ? canvasSelectionMatch.landscape
    : selectedLandscapeCount;

  const { displayedLayouts, matchedLayoutIds } = useMemo(() => {
    const matchedIds = new Set<string>();
    if (canvasSelectionMatch && canvasSelectionMatch.count > 0) {
      const exact: PsdTemplateItem[] = [];
      const countOnly: PsdTemplateItem[] = [];
      const rest: PsdTemplateItem[] = [];
      for (const l of uniqueLayouts) {
        const lTotal = l.portraitCount + l.landscapeCount;
        if (
          lTotal === canvasSelectionMatch.count &&
          l.portraitCount === canvasSelectionMatch.portrait &&
          l.landscapeCount === canvasSelectionMatch.landscape
        ) {
          exact.push(l);
          matchedIds.add(l.id);
        } else if (lTotal === canvasSelectionMatch.count) {
          countOnly.push(l);
          matchedIds.add(l.id);
        } else {
          rest.push(l);
        }
      }
      return {
        displayedLayouts: [...exact, ...countOnly, ...rest],
        matchedLayoutIds: matchedIds,
      };
    }

    if (!autoDetectLayouts || totalSelected === 0) {
      return { displayedLayouts: uniqueLayouts, matchedLayoutIds: matchedIds };
    }
    const filtered = uniqueLayouts.filter(
      (l) =>
        l.portraitCount === selectedPortraitCount &&
        l.landscapeCount === selectedLandscapeCount
    );
    filtered.forEach((l) => matchedIds.add(l.id));
    return { displayedLayouts: filtered, matchedLayoutIds: matchedIds };
  }, [
    uniqueLayouts,
    autoDetectLayouts,
    totalSelected,
    selectedPortraitCount,
    selectedLandscapeCount,
    canvasSelectionMatch,
  ]);

  // STRICT matching: ONLY show PSDs where Portrait count AND Landscape count both match EXACTLY!
  const { displayed, exactCount } = useMemo(() => {
    if (filterMode === 'all') {
      return {
        displayed: uniqueTemplates.map((t) => ({ template: t, matchKind: 'none' as const })),
        exactCount: 0,
      };
    }
    if (totalSelected === 0) {
      return {
        displayed: [],
        exactCount: 0,
      };
    }

    const exact = uniqueTemplates.filter(
      (t) =>
        t.portraitCount === selectedPortraitCount &&
        t.landscapeCount === selectedLandscapeCount
    );

    return {
      displayed: exact.map((t) => ({ template: t, matchKind: 'exact' as const })),
      exactCount: exact.length,
    };
  }, [uniqueTemplates, totalSelected, selectedPortraitCount, selectedLandscapeCount, filterMode]);

  const renderThumbCard = (
    item: PsdTemplateItem,
    isActive: boolean,
    matchKind: 'exact' | 'none',
    onClick: () => void,
    aspectClass = 'aspect-[3/1]'
  ) => (
    <button
      key={item.id}
      onClick={onClick}
      style={{
        contentVisibility: 'auto',
        containIntrinsicSize: aspectClass === 'aspect-[3/2]' ? '115px' : '105px',
      }}
      className={`group w-full text-left rounded border transition-all overflow-hidden bg-[#121215] hover:border-[#E5A93C]/70 ${
        isActive ? 'border-[#E5A93C] ring-1 ring-[#E5A93C]/40' : 'border-white/10'
      }`}
    >
      <div className={`relative w-full ${aspectClass} bg-[#0e0e11] overflow-hidden`}>
        <PsdThumbImage item={item} />
      </div>

      <div className="flex items-center justify-between gap-2 px-2 py-1.5 bg-[#1b1b1f]">
        <span className="text-[11px] font-medium text-zinc-200 truncate group-hover:text-white">
          {item.name.replace(/\.psd$/i, '')}
        </span>
        <span className="flex items-center gap-1.5 text-[10px] font-mono-tabular shrink-0 whitespace-nowrap">
          {matchKind === 'exact' && <span className="text-emerald-400">Match</span>}
          <span className="text-yellow-400">{item.portraitCount}P</span>
          <span className="text-zinc-500">·</span>
          <span className="text-zinc-300">{item.landscapeCount}L</span>
        </span>
      </div>
    </button>
  );

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragOver(false);
        const files = Array.from(e.dataTransfer.files || []).filter((f) =>
          /\.psd$/i.test(f.name)
        );
        if (files.length === 0) return;
        if (panelTab === 'layouts') onDropLayoutFiles(files);
        else onDropPsdFiles(files);
      }}
      className={`flex flex-col h-[46%] min-h-[195px] border-b border-white/10 bg-[#18181B] transition-colors ${
        isDragOver ? 'ring-2 ring-inset ring-[#E5A93C]' : ''
      }`}
    >
      {/* Top Tabs: PSD Templates | Layouts */}
      <div className="h-8 shrink-0 flex items-center justify-between bg-[#141417] border-b border-white/10 px-1.5">
        <div className="flex items-center h-full gap-0.5">
          <button
            onClick={() => setPanelTab('templates')}
            title="Full-spread PSD templates matched to selected photo counts"
            className={`h-full px-2.5 flex items-center gap-1.5 text-[11px] font-semibold border-b-2 transition-colors whitespace-nowrap ${
              panelTab === 'templates'
                ? 'border-[#E5A93C] text-white'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <LayoutTemplate className="w-3.5 h-3.5 text-[#E5A93C]" />
            PSD Templates
          </button>
          <button
            onClick={() => setPanelTab('layouts')}
            title="Single-side reusable PSD layouts placed on left or right half"
            className={`h-full px-2.5 flex items-center gap-1.5 text-[11px] font-semibold border-b-2 transition-colors whitespace-nowrap ${
              panelTab === 'layouts'
                ? 'border-[#E5A93C] text-white'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5 text-[#E5A93C]" />
            Layouts
            {canvasSelectionMatch && matchedLayoutIds.size > 0 && (
              <span className="ml-0.5 px-1.5 py-0 rounded-sm bg-emerald-500/20 text-emerald-300 text-[9px] font-mono-tabular">
                {matchedLayoutIds.size}
              </span>
            )}
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {panelTab === 'templates' ? (
            <>
              <button
                onClick={onCreateNewPsd}
                title="Create New Empty PSD Sheet"
                className="flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium bg-white/8 hover:bg-white/14 text-zinc-200 border border-white/12 rounded transition-colors whitespace-nowrap"
              >
                <FilePlus2 className="w-3 h-3 text-[#E5A93C]" />
                New
              </button>
              <button
                onClick={onLoadPsdFolder}
                disabled={isIndexingPsd}
                title="Load local folder containing .psd templates"
                className="flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium bg-white/8 hover:bg-white/14 text-zinc-200 border border-white/12 rounded transition-colors whitespace-nowrap disabled:opacity-50"
              >
                <FolderOpen className="w-3 h-3 text-[#E5A93C]" />
                {isIndexingPsd ? '…' : 'Load'}
              </button>
            </>
          ) : (
            <button
              onClick={onLoadLayoutsFolder}
              disabled={isIndexingLayouts}
              title="Load local folder containing half-sheet layout .psd files"
              className="flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium bg-white/8 hover:bg-white/14 text-zinc-200 border border-white/12 rounded transition-colors whitespace-nowrap disabled:opacity-50"
            >
              <FolderOpen className="w-3 h-3 text-[#E5A93C]" />
              {isIndexingLayouts ? '…' : 'Load Layouts'}
            </button>
          )}
        </div>
      </div>

      {/* Sub-strip: Filter (Templates) OR Placement Radio Buttons (Layouts) */}
      {panelTab === 'templates' ? (
        <div className="flex items-center justify-between px-3 py-1.5 bg-[#141416] border-b border-white/6 shrink-0">
          <div className="flex items-center gap-1 bg-[#1f1f24] p-0.5 rounded">
            <button
              onClick={() => setFilterMode('match')}
              className={`px-2 py-0.5 text-[10px] font-medium rounded-sm transition-colors whitespace-nowrap ${
                filterMode === 'match'
                  ? 'bg-[#E5A93C] text-[#0D0D0F]'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Match ({totalSelected > 0 ? exactCount : 0})
            </button>
            <button
              onClick={() => setFilterMode('all')}
              className={`px-2 py-0.5 text-[10px] font-medium rounded-sm transition-colors whitespace-nowrap ${
                filterMode === 'all'
                  ? 'bg-[#E5A93C] text-[#0D0D0F]'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              All ({uniqueTemplates.length})
            </button>
          </div>

          <span className="text-[10px] font-mono-tabular text-zinc-400 truncate max-w-[145px]">
            {indexProgress
              ? `${indexProgress.done}/${indexProgress.total}…`
              : totalSelected > 0
              ? `${selectedPortraitCount}P·${selectedLandscapeCount}L`
              : psdFolderName || `${uniqueTemplates.length} PSDs`}
          </span>
        </div>
      ) : (
        <div className="px-3 py-1.5 bg-[#141416] border-b border-white/6 shrink-0 space-y-1">
          <div className="flex items-center justify-between text-[10px]">
            <span className="text-zinc-400 font-medium">
              {canvasSelectionMatch ? 'Swap Selected Side:' : 'Place as Layers:'}
            </span>
            <span className="text-[9px] font-mono-tabular text-zinc-500 truncate max-w-[130px]">
              {layoutsFolderName || `${uniqueLayouts.length} layouts`}
            </span>
          </div>
          {canvasSelectionMatch && (
            <div className="px-2 py-1 rounded bg-emerald-500/15 border border-emerald-500/35 text-[9.5px] text-emerald-200 font-medium truncate">
              Matched: {canvasSelectionMatch.label} ({canvasSelectionMatch.side.toUpperCase()}) · Click layout to swap &amp; re-clip
            </div>
          )}
          <div className="flex items-center justify-between gap-2 text-[10px] text-zinc-200">
            <div className="flex items-center gap-3">
              {(
                [
                  ['left', 'Left Half'],
                  ['right', 'Right Half'],
                ] as Array<[LayoutPlacement, string]>
              ).map(([val, lbl]) => (
                <label key={val} className="flex items-center gap-1 cursor-pointer select-none whitespace-nowrap">
                  <input
                    type="radio"
                    name="layoutPlacement"
                    value={val}
                    checked={(layoutPlacement === 'center' ? 'left' : layoutPlacement) === val}
                    onChange={() => onChangeLayoutPlacement(val)}
                    className="accent-[#E5A93C] w-3 h-3"
                  />
                  <span>{lbl}</span>
                </label>
              ))}
            </div>
            <div className="flex items-center gap-2.5">
              <label
                className="flex items-center gap-1 cursor-pointer select-none whitespace-nowrap text-[#E5A93C]"
                title="Automatically show only layouts matching the selected Portrait & Landscape photo counts"
              >
                <input
                  type="checkbox"
                  checked={autoDetectLayouts}
                  onChange={(e) => setAutoDetectLayouts(e.target.checked)}
                  className="accent-[#E5A93C] w-3 h-3 rounded-sm"
                />
                <span>Auto Detect</span>
              </label>
              <label
                className="flex items-center gap-1 cursor-pointer select-none whitespace-nowrap text-emerald-300"
                title="When checked, clicking a layout auto-clips selected images into its boxes. Uncheck to insert an empty layout."
              >
                <input
                  type="checkbox"
                  checked={autoClipLayouts}
                  onChange={(e) => setAutoClipLayouts(e.target.checked)}
                  className="accent-emerald-400 w-3 h-3 rounded-sm"
                />
                <span>Auto Clip</span>
              </label>
            </div>
          </div>
        </div>
      )}

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
        {panelTab === 'templates' ? (
          uniqueTemplates.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-4 py-6">
              <p className="text-xs text-zinc-300 font-medium">No PSD Templates Loaded</p>
              <p className="text-[11px] text-zinc-500 mt-1">
                Click <strong>Load</strong> or drag <code className="font-mono-tabular">.psd</code> files here.
              </p>
              <div className="flex items-center gap-2 mt-3">
                <button
                  onClick={onCreateNewPsd}
                  className="px-2.5 py-1.5 text-[11px] font-medium bg-white/8 hover:bg-white/14 text-zinc-200 border border-white/12 rounded"
                >
                  New Empty PSD
                </button>
                <button
                  onClick={onLoadPsdFolder}
                  className="px-3 py-1.5 text-[11px] font-semibold bg-[#E5A93C] text-[#0D0D0F] rounded hover:bg-[#f0b951]"
                >
                  Load PSD
                </button>
              </div>
            </div>
          ) : displayed.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-4 py-6">
              <p className="text-xs text-zinc-300 font-medium">
                {totalSelected === 0
                  ? 'No images selected (Match: 0)'
                  : `No match for ${selectedPortraitCount}P · ${selectedLandscapeCount}L (${totalSelected})`}
              </p>
              {totalSelected === 0 && (
                <p className="text-[11px] text-zinc-500 mt-1">
                  Load a Photos folder and select images to see matching PSD templates.
                </p>
              )}
              <button
                onClick={() => setFilterMode('all')}
                className="mt-3 px-3 py-1 text-[11px] font-medium bg-white/8 hover:bg-white/14 text-zinc-200 rounded"
              >
                Show All ({uniqueTemplates.length})
              </button>
            </div>
          ) : (
            displayed.map(({ template, matchKind }) =>
              renderThumbCard(
                template,
                activeTemplateId === template.id,
                matchKind,
                () => onSelectTemplate(template),
                'aspect-[3/1]'
              )
            )
          )
        ) : uniqueLayouts.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 py-6">
            <p className="text-xs text-zinc-300 font-medium">No Layouts Loaded</p>
            <p className="text-[11px] text-zinc-500 mt-1">
              Load half-sheet <code className="font-mono-tabular">.psd</code> layouts and click to convert to layers on the chosen half.
            </p>
            <button
              onClick={onLoadLayoutsFolder}
              className="mt-3 px-3 py-1.5 text-[11px] font-semibold bg-[#E5A93C] text-[#0D0D0F] rounded hover:bg-[#f0b951]"
            >
              Load Layouts Folder
            </button>
          </div>
        ) : displayedLayouts.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 py-6">
            <p className="text-xs text-zinc-300 font-medium">
              No layout matches {selectedPortraitCount}P · {selectedLandscapeCount}L
            </p>
            <button
              onClick={() => setAutoDetectLayouts(false)}
              className="mt-3 px-3 py-1 text-[11px] font-medium bg-white/8 hover:bg-white/14 text-zinc-200 rounded"
            >
              Show All ({uniqueLayouts.length})
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {displayedLayouts.map((layout) => {
              const isMatched = matchedLayoutIds.has(layout.id);
              const handleClick = () => {
                if (canvasSelectionMatch && onSwapLayoutOnSelectedSide) {
                  onSwapLayoutOnSelectedSide(layout, autoClipLayouts);
                } else {
                  onInsertLayout(layout, autoClipLayouts);
                }
              };
              return renderThumbCard(
                layout,
                false,
                isMatched && (canvasSelectionMatch || (autoDetectLayouts && activeLayoutMatchCount > 0))
                  ? 'exact'
                  : 'none',
                handleClick,
                'aspect-[3/2]'
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export const TemplatePanel = React.memo(TemplatePanelInner);
