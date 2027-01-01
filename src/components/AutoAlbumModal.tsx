import React, { useMemo, useState } from 'react';
import JSZip from 'jszip';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FolderOpen,
  FolderOutput,
  Image as ImageIcon,
  Lock,
  RefreshCw,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import { AlbumSheet, PhotoItem, PsdTemplateItem, StudioAsset } from '../types/album';
import {
  AutoSheetPlan,
  AutoSideLayoutOption,
  buildSmartAlbumPlan,
  buildSpecFromSize,
  classifyAutoPhoto,
  clearAutoLayoutCache,
  countPortraitCapableAutoLayouts,
  createAutoLayoutCache,
  extractPlacedPhotoIdsFromSheet,
  formatRapidSheetName,
  getAvailableSideLayouts,
  materializeSheetFromPlan,
  preindexAutoLayoutsForPlans,
  summarizeSidePhotos,
} from '../utils/autoAlbumPlanner';
import {
  buildSheetJpgBytes,
  buildSheetPsdBuffer,
  clearImageDecodeCache,
} from '../utils/psdEngine';

interface AutoAlbumModalProps {
  open: boolean;
  photos: PhotoItem[];
  photoFolderName: string | null;
  photoFolderPath?: string | null;
  loadedLayouts: PsdTemplateItem[];
  hasSettingsAutoLayoutsPath?: boolean;
  backgroundAssets: StudioAsset[];
  hasSettingsBgPath: boolean;
  clipAsSmartObject: boolean;
  onLoadPhotosFolder: () => void;
  onLoadAutoLayoutsFolder?: (saveToSettings: boolean) => void;
  onLoadBackgroundsFolder: (saveToSettings: boolean) => void;
  onGeneratedSheets: (sheets: AlbumSheet[], usedIds: string[], savedDir?: string | null) => void;
  onClose: () => void;
}

interface DragChipRef {
  sheetId: string;
  side: 'left' | 'right';
  photoId: string;
}

const OUTPUT_DIR_KEY = 'rapidalbum_auto_output_dir';

function joinPath(base: string, ...parts: string[]): string {
  const sep = base.includes('\\') ? '\\' : '/';
  const cleanBase = base.replace(/[\\/]+$/, '');
  return [cleanBase, ...parts.map((p) => p.replace(/^[\\/]+|[\\/]+$/g, ''))].join(sep);
}

export const AutoAlbumModal: React.FC<AutoAlbumModalProps> = ({
  open,
  photos,
  photoFolderName,
  photoFolderPath,
  loadedLayouts,
  hasSettingsAutoLayoutsPath = false,
  backgroundAssets,
  hasSettingsBgPath,
  clipAsSmartObject,
  onLoadPhotosFolder,
  onLoadAutoLayoutsFolder,
  onLoadBackgroundsFolder,
  onGeneratedSheets,
  onClose,
}) => {
  const [step, setStep] = useState<'setup' | 'preview'>('setup');
  const [sheetCount, setSheetCount] = useState<number>(30);
  const [widthInches, setWidthInches] = useState<number>(36);
  const [heightInches, setHeightInches] = useState<number>(12);
  const FIXED_AUTO_DPI = 250;
  const [saveBgToSettings, setSaveBgToSettings] = useState<boolean>(true);
  const [saveAutoLayoutsToSettings, setSaveAutoLayoutsToSettings] = useState<boolean>(true);
  const [downloadZipInWeb, setDownloadZipInWeb] = useState<boolean>(false);

  const [plans, setPlans] = useState<AutoSheetPlan[]>([]);
  const [previewPage, setPreviewPage] = useState<number>(0);
  const PREVIEW_PAGE_SIZE = 10;
  const [customOutputDir, setCustomOutputDir] = useState<string>(() => {
    try {
      return localStorage.getItem(OUTPUT_DIR_KEY) || '';
    } catch {
      return '';
    }
  });
  const [draggedChip, setDraggedChip] = useState<DragChipRef | null>(null);
  const [dropTargetKey, setDropTargetKey] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [genProgress, setGenProgress] = useState<{ done: number; total: number; label: string }>({
    done: 0,
    total: 0,
    label: '',
  });

  const stats = useMemo(() => {
    let big = 0;
    let portrait = 0;
    let landscape = 0;
    for (const p of photos) {
      const t = classifyAutoPhoto(p);
      if (t === 'big') big++;
      else if (t === 'portrait') portrait++;
      else landscape++;
    }
    return { total: photos.length, big, portrait, landscape };
  }, [photos]);

  const localBgAssets = useMemo(
    () => backgroundAssets.filter((a) => a.isLocal),
    [backgroundAssets]
  );
  const effectiveBgPool = localBgAssets.length > 0 ? localBgAssets : backgroundAssets;
  const bgLoadedFromSettings = hasSettingsBgPath && localBgAssets.length > 0;
  const autoLayoutsLoadedFromSettings = hasSettingsAutoLayoutsPath && loadedLayouts.length > 0;

  const layoutOptions = useMemo(
    () => getAvailableSideLayouts(loadedLayouts),
    [loadedLayouts]
  );
  const portraitLayoutCount = useMemo(
    () => countPortraitCapableAutoLayouts(loadedLayouts),
    [loadedLayouts]
  );

  if (!open) return null;

  const isElectronSave = Boolean(window.rapidElectron?.saveBinary);
  const autoOutputDir = photoFolderPath?.trim()
    ? joinPath(photoFolderPath.trim(), 'Rapid Work')
    : '';
  const effectiveOutputDir = customOutputDir.trim() || autoOutputDir;
  const effectiveJpgsDir = effectiveOutputDir ? joinPath(effectiveOutputDir, 'Jpgs') : '';

  const handlePickCustomOutputDir = async () => {
    if (window.rapidElectron?.openFolderDialog) {
      const picked = await window.rapidElectron.openFolderDialog({
        title: 'Choose Output Folder for Auto Album Sheets',
        memoryKey: 'auto-album-output',
        defaultPath: effectiveOutputDir || undefined,
      });
      if (picked && typeof picked === 'string') {
        const clean = picked.trim();
        setCustomOutputDir(clean);
        try {
          localStorage.setItem(OUTPUT_DIR_KEY, clean);
        } catch {
          // ignore
        }
      }
      return;
    }
    try {
      const res = await fetch('/api/fs/pick-folder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Choose Output Folder for Auto Album Sheets',
          defaultPath: effectiveOutputDir || undefined,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { path?: string };
        if (data.path) {
          setCustomOutputDir(data.path);
          localStorage.setItem(OUTPUT_DIR_KEY, data.path);
        }
      }
    } catch {
      // ignore in pure web mode
    }
  };

  const handleResetOutputDir = () => {
    setCustomOutputDir('');
    try {
      localStorage.removeItem(OUTPUT_DIR_KEY);
    } catch {
      // ignore
    }
  };

  const buildFreshPlan = (): AutoSheetPlan[] => {
    const safeSheets = Math.max(1, Math.min(200, Math.round(sheetCount) || 1));
    return buildSmartAlbumPlan({
      photos,
      sheetCount: safeSheets,
      loadedLayouts,
      backgroundAssets: effectiveBgPool,
    });
  };

  const handleOpenPreview = () => {
    if (photos.length === 0) return;
    setPlans(buildFreshPlan());
    setPreviewPage(0);
    setStep('preview');
  };

  const runGenerate = async (targetPlans: AutoSheetPlan[]) => {
    if (targetPlans.length === 0) return;
    setIsGenerating(true);
    setGenProgress({ done: 0, total: targetPlans.length, label: 'Preparing sheets…' });
    const spec = buildSpecFromSize(widthInches, heightInches, FIXED_AUTO_DPI);
    const created: AlbumSheet[] = [];
    const usedIds = new Set<string>();

    const shouldElectronWrite = isElectronSave && Boolean(effectiveOutputDir);
    const shouldWebZip = !shouldElectronWrite && downloadZipInWeb;
    const zip = shouldWebZip ? new JSZip() : null;
    const autoLayoutCache = createAutoLayoutCache();

    try {
      // Pre-index all referenced autoLayouts PSD templates ONCE before the sheet loop starts
      if (loadedLayouts.length > 0) {
        setGenProgress({
          done: 0,
          total: targetPlans.length,
          label: 'Caching Auto Layout PSD templates…',
        });
        await preindexAutoLayoutsForPlans(targetPlans, loadedLayouts, spec, autoLayoutCache);
      }

      for (let i = 0; i < targetPlans.length; i++) {
        const plan = targetPlans[i];
        const fileBase = formatRapidSheetName(plan.sheetNumber);
        setGenProgress({
          done: i,
          total: targetPlans.length,
          label: `Generating ${fileBase} (${i + 1} of ${targetPlans.length})…`,
        });

        try {
          const built = await materializeSheetFromPlan(
            plan,
            spec,
            loadedLayouts,
            effectiveBgPool,
            clipAsSmartObject,
            autoLayoutCache
          );

          // Save PSD into output folder + 250 DPI JPG into output\Jpgs\
          if (shouldElectronWrite || zip) {
            setGenProgress({
              done: i,
              total: targetPlans.length,
              label: `Saving ${fileBase}.psd + Jpgs/${fileBase}.jpg (250 DPI)…`,
            });
            const psdBuffer = await buildSheetPsdBuffer(built);
            const jpgBytes = await buildSheetJpgBytes(built, 250, 0.93);

            if (shouldElectronWrite && window.rapidElectron?.saveBinary) {
              const psdPath = joinPath(effectiveOutputDir, `${fileBase}.psd`);
              const jpgPath = joinPath(effectiveJpgsDir, `${fileBase}.jpg`);
              await window.rapidElectron.saveBinary(psdPath, psdBuffer);
              await window.rapidElectron.saveBinary(jpgPath, jpgBytes);
              built.filePath = psdPath;
              built.savedAt = Date.now();
              built.isDirty = false;
            } else if (zip) {
              zip.file(`Rapid Work/${fileBase}.psd`, psdBuffer);
              zip.file(`Rapid Work/Jpgs/${fileBase}.jpg`, jpgBytes);
              built.savedAt = Date.now();
              built.isDirty = false;
            }
          }

          created.push(built);
          for (const pid of extractPlacedPhotoIdsFromSheet(built)) usedIds.add(pid);
        } catch (sheetErr) {
          console.error(`[AutoAlbum] Failed generating ${fileBase}:`, sheetErr);
        }

        setGenProgress({
          done: i + 1,
          total: targetPlans.length,
          label: `Completed ${i + 1} of ${targetPlans.length}`,
        });
        // Yield cleanly to main thread so Chromium can flush GPU textures & keep RAM flat
        await new Promise<void>((r) => setTimeout(r, 0));
      }

      if (zip) {
        setGenProgress({
          done: targetPlans.length,
          total: targetPlans.length,
          label: 'Packaging RapidAlbum_Sheets.zip…',
        });
        const zipBlob = await zip.generateAsync({ type: 'blob' });
        const url = URL.createObjectURL(zipBlob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'RapidAlbum_Sheets.zip';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      }

      const savedDir = shouldElectronWrite
        ? effectiveOutputDir
        : zip
        ? 'RapidAlbum_Sheets.zip'
        : null;

      if (created.length > 0) {
        onGeneratedSheets(created, Array.from(usedIds), savedDir);
      }
      setStep('setup');
      onClose();
    } finally {
      clearAutoLayoutCache(autoLayoutCache);
      clearImageDecodeCache();
      setIsGenerating(false);
    }
  };

  const handleGenerateDirect = async () => {
    if (photos.length === 0) return;
    const nextPlan = buildFreshPlan();
    setPlans(nextPlan);
    await runGenerate(nextPlan);
  };

  const handleChangeSideLayout = (
    sheetId: string,
    side: 'left' | 'right',
    optionId: string
  ) => {
    const found: AutoSideLayoutOption | undefined = layoutOptions.find(
      (opt) => opt.id === optionId
    );
    if (!found) return;
    setPlans((prev) =>
      prev.map((sh) => {
        if (sh.id !== sheetId) return sh;
        return {
          ...sh,
          [side]: {
            ...sh[side],
            layout: {
              ...found,
              rounded: found.kind === 'builder' ? Math.random() < 0.55 : undefined,
              stroke: found.kind === 'builder' ? Math.random() < 0.65 : undefined,
            },
          },
        };
      })
    );
  };

  const movePhotoBetweenSides = (
    source: DragChipRef,
    destSheetId: string,
    destSide: 'left' | 'right'
  ) => {
    if (source.sheetId === destSheetId && source.side === destSide) return;
    setPlans((prev) => {
      let movedPhoto: PhotoItem | null = null;
      const without = prev.map((sh) => {
        if (sh.id !== source.sheetId) return sh;
        const found = sh[source.side].photos.find((p) => p.id === source.photoId) || null;
        if (found) movedPhoto = found;
        return {
          ...sh,
          [source.side]: {
            ...sh[source.side],
            photos: sh[source.side].photos.filter((p) => p.id !== source.photoId),
          },
        };
      });
      if (!movedPhoto) return prev;
      return without.map((sh) => {
        if (sh.id !== destSheetId) return sh;
        return {
          ...sh,
          [destSide]: {
            ...sh[destSide],
            photos: [...sh[destSide].photos, movedPhoto!],
          },
        };
      });
    });
  };

  const renderSidePanel = (plan: AutoSheetPlan, side: 'left' | 'right') => {
    const sidePlan = plan[side];
    const targetKey = `${plan.id}:${side}`;
    const isDropTarget = dropTargetKey === targetKey;
    const summary = summarizeSidePhotos(sidePlan.photos);

    return (
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (dropTargetKey !== targetKey) setDropTargetKey(targetKey);
        }}
        onDragLeave={() => {
          if (dropTargetKey === targetKey) setDropTargetKey(null);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDropTargetKey(null);
          if (draggedChip) {
            movePhotoBetweenSides(draggedChip, plan.id, side);
            setDraggedChip(null);
          }
        }}
        className={`flex-1 min-w-0 rounded-lg border p-2.5 transition-colors ${
          isDropTarget
            ? 'border-[#E5A93C] bg-[#E5A93C]/10'
            : 'border-white/10 bg-[#141418]'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[10px] uppercase tracking-wider font-semibold px-1.5 py-0.5 rounded bg-white/8 text-zinc-200">
              {side === 'left' ? 'Left' : 'Right'}
            </span>
            <span className="text-[11px] font-medium text-zinc-300 truncate">
              {summary}
            </span>
          </div>
          <select
            value={sidePlan.layout.id}
            onChange={(e) => handleChangeSideLayout(plan.id, side, e.target.value)}
            className="text-[10.5px] bg-[#1e1e24] border border-white/15 rounded px-2 py-1 text-zinc-200 focus:outline-none focus:border-[#E5A93C] max-w-[205px]"
          >
            {!sidePlan.photos.some((p) => classifyAutoPhoto(p) === 'portrait') && (
              <optgroup label="Layout Builder (Landscape Only — No 2 / 3)">
                {layoutOptions
                  .filter((o) => o.kind === 'builder')
                  .map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
              </optgroup>
            )}
            {layoutOptions.some((o) => o.kind === 'loaded') && (
              <optgroup label="Auto Layouts">
                {layoutOptions
                  .filter((o) => o.kind === 'loaded')
                  .map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
              </optgroup>
            )}
          </select>
        </div>

        <div className="flex flex-wrap gap-1.5 min-h-[48px]">
          {sidePlan.photos.length === 0 ? (
            <span className="text-[10.5px] text-zinc-500 italic self-center px-1">
              Drop photos here
            </span>
          ) : (
            sidePlan.photos.map((photo) => {
              const tag = classifyAutoPhoto(photo);
              const borderClass =
                tag === 'big'
                  ? 'border-red-500/85 bg-red-500/12 text-red-100'
                  : tag === 'portrait'
                  ? 'border-amber-400/80 bg-amber-400/10 text-amber-100'
                  : 'border-white/15 bg-white/5 text-zinc-200';
              return (
                <div
                  key={photo.id}
                  draggable
                  onDragStart={() =>
                    setDraggedChip({ sheetId: plan.id, side, photoId: photo.id })
                  }
                  onDragEnd={() => {
                    setDraggedChip(null);
                    setDropTargetKey(null);
                  }}
                  title={`${photo.name} (${photo.width}×${photo.height}) — Drag to move to another side or sheet`}
                  className={`flex items-center gap-1.5 px-1.5 py-1 rounded border text-[10px] cursor-grab active:cursor-grabbing max-w-[165px] transition-transform hover:scale-[1.02] ${borderClass}`}
                >
                  <img
                    src={photo.thumbnailSrc || photo.src}
                    alt={photo.name}
                    className="w-7 h-7 rounded-sm object-cover shrink-0 bg-black/40"
                    loading="lazy"
                    decoding="async"
                  />
                  <div className="min-w-0 leading-tight">
                    <div className="truncate font-medium">{photo.name}</div>
                    <div className="text-[8.5px] font-mono-tabular opacity-75">
                      {tag === 'big' ? 'BIG/HALF' : tag === 'portrait' ? 'PORTRAIT' : 'LANDSCAPE'}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  };

  const displayOutputText = effectiveOutputDir
    ? effectiveOutputDir
    : photoFolderName
    ? `${photoFolderName}\\Rapid Work`
    : downloadZipInWeb
    ? 'RapidAlbum_Sheets.zip'
    : 'Auto-created inside loaded Images folder (Rapid Work)';

  const totalPreviewPages = Math.max(1, Math.ceil(plans.length / PREVIEW_PAGE_SIZE));
  const safePreviewPage = Math.min(previewPage, totalPreviewPages - 1);
  const pageStart = safePreviewPage * PREVIEW_PAGE_SIZE;
  const visiblePlans = plans.slice(pageStart, pageStart + PREVIEW_PAGE_SIZE);

  return (
    <div className="fixed inset-0 z-[920] flex items-center justify-center bg-black/70 backdrop-blur-[2px] p-4">
      <div
        className={`w-full ${
          step === 'preview' ? 'max-w-6xl h-[88vh]' : 'max-w-xl'
        } rounded-xl bg-[#1b1b20] border border-white/15 shadow-2xl flex flex-col overflow-hidden text-zinc-100`}
      >
        {/* Header */}
        <div className="px-5 py-3.5 bg-[#141418] border-b border-white/10 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#E5A93C]/15 border border-[#E5A93C]/40 flex items-center justify-center">
              <Sparkles className="w-4 h-4 text-[#E5A93C]" />
            </div>
            <div>
              <h2 className="text-[14px] font-semibold leading-tight">
                {step === 'setup'
                  ? 'Auto Album Sheets'
                  : `Preview Plan — ${plans.length} Sheets`}
              </h2>
              <p className="text-[10.5px] text-zinc-400">
                {step === 'setup'
                  ? 'Smartly distributes photos & auto-saves PSDs + 250 DPI Jpgs subfolder'
                  : 'Drag photo chips between sides/sheets or switch any layout before generating'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isGenerating}
            onClick={onClose}
            className="p-1.5 rounded text-zinc-400 hover:text-white hover:bg-white/10 disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Generation Progress Overlay */}
        {isGenerating && (
          <div className="px-5 py-3 bg-[#E5A93C]/12 border-b border-[#E5A93C]/30 shrink-0">
            <div className="flex items-center justify-between text-[11.5px] font-medium text-[#E5A93C] mb-1.5">
              <span className="truncate">{genProgress.label || 'Generating album sheets…'}</span>
              <span className="font-mono-tabular shrink-0 ml-2">
                {genProgress.done} / {genProgress.total}
              </span>
            </div>
            <div className="h-2 rounded-full bg-black/40 overflow-hidden">
              <div
                className="h-full bg-[#E5A93C] transition-all duration-150"
                style={{
                  width: `${
                    genProgress.total > 0
                      ? Math.round((genProgress.done / genProgress.total) * 100)
                      : 0
                  }%`,
                }}
              />
            </div>
          </div>
        )}

        {/* Body */}
        {step === 'setup' ? (
          <div className="p-5 space-y-3.5 overflow-y-auto">
            {/* Load Images Folder */}
            <div className="rounded-lg border border-white/10 bg-[#141418] p-3.5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-[12px] font-semibold text-white">Images Folder</div>
                  <div className="text-[10.5px] text-zinc-400 mt-0.5">
                    {photoFolderName ? `Folder: ${photoFolderName}` : 'No folder loaded yet'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onLoadPhotosFolder}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#E5A93C] hover:bg-[#f0b951] text-[#0D0D0F] text-[11.5px] font-semibold transition-colors"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  Load Images Folder
                </button>
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[10.5px] font-mono-tabular">
                <span className="px-2 py-0.5 rounded bg-white/8 text-zinc-200 flex items-center gap-1">
                  <ImageIcon className="w-3 h-3 text-[#E5A93C]" />
                  Loaded: {stats.total} photos
                </span>
                {stats.big > 0 && (
                  <span className="px-2 py-0.5 rounded border border-red-500/50 bg-red-500/15 text-red-200">
                    {stats.big} Big / Half
                  </span>
                )}
                <span className="px-2 py-0.5 rounded border border-amber-400/45 bg-amber-400/10 text-amber-200">
                  {stats.portrait} Portrait
                </span>
                <span className="px-2 py-0.5 rounded border border-white/15 bg-white/5 text-zinc-300">
                  {stats.landscape} Landscape
                </span>
              </div>
            </div>

            {/* Conditional Auto Layouts Folder Input (Separate from Right-Sidebar Layouts) */}
            {autoLayoutsLoadedFromSettings ? (
              <div className="flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 text-[11.5px] text-emerald-200">
                <span className="flex items-center gap-2 font-medium">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  Auto Layouts: Loaded from Settings ({loadedLayouts.length} layouts)
                </span>
                {onLoadAutoLayoutsFolder && (
                  <button
                    type="button"
                    onClick={() => onLoadAutoLayoutsFolder(saveAutoLayoutsToSettings)}
                    className="text-[10.5px] underline text-emerald-300 hover:text-white cursor-pointer"
                  >
                    Change
                  </button>
                )}
              </div>
            ) : (
              <div className="rounded-lg border border-white/10 bg-[#141418] p-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-[12px] font-semibold text-white">
                      Auto Layouts Folder
                    </div>
                    <div className="text-[10.5px] text-zinc-400 mt-0.5">
                      {loadedLayouts.length > 0
                        ? `${loadedLayouts.length} auto layout(s) loaded`
                        : 'Optional — load separate PSD layouts for Auto Album'}
                    </div>
                  </div>
                  {onLoadAutoLayoutsFolder && (
                    <button
                      type="button"
                      onClick={() => onLoadAutoLayoutsFolder(saveAutoLayoutsToSettings)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-white/10 hover:bg-white/15 border border-white/15 text-zinc-100 text-[11.5px] font-medium transition-colors cursor-pointer"
                    >
                      <FolderOpen className="w-3.5 h-3.5 text-[#E5A93C]" />
                      Load Auto Layouts Folder
                    </button>
                  )}
                </div>
                <label className="mt-2.5 flex items-center gap-2 text-[11px] text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveAutoLayoutsToSettings}
                    onChange={(e) => setSaveAutoLayoutsToSettings(e.target.checked)}
                    className="accent-[#E5A93C]"
                  />
                  Also save this Auto Layouts path to Settings
                </label>
              </div>
            )}

            {/* Conditional Backgrounds Folder Input */}
            {bgLoadedFromSettings ? (
              <div className="flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 text-[11.5px] text-emerald-200">
                <span className="flex items-center gap-2 font-medium">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  Backgrounds: Loaded from Settings ({localBgAssets.length})
                </span>
                <span className="text-[10px] opacity-80">Random BG per sheet</span>
              </div>
            ) : (
              <div className="rounded-lg border border-white/10 bg-[#141418] p-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-[12px] font-semibold text-white">
                      Backgrounds Folder
                    </div>
                    <div className="text-[10.5px] text-zinc-400 mt-0.5">
                      {localBgAssets.length > 0
                        ? `${localBgAssets.length} background image(s) loaded`
                        : 'Optional — pick a folder for random sheet backgrounds'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onLoadBackgroundsFolder(saveBgToSettings)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-white/10 hover:bg-white/15 border border-white/15 text-zinc-100 text-[11.5px] font-medium transition-colors"
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-[#E5A93C]" />
                    Load Backgrounds Folder
                  </button>
                </div>
                <label className="mt-2.5 flex items-center gap-2 text-[11px] text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveBgToSettings}
                    onChange={(e) => setSaveBgToSettings(e.target.checked)}
                    className="accent-[#E5A93C]"
                  />
                  Also save this Backgrounds path to Settings
                </label>
              </div>
            )}

            {/* Output Save Folder (PSDs + auto Jpgs/ at 250 DPI) */}
            <div className="rounded-lg border border-white/10 bg-[#141418] p-3.5">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[12px] font-semibold text-white">
                    {customOutputDir ? 'Custom Output Path' : 'Auto Output Path (Rapid Work)'}
                  </div>
                  <div
                    className="text-[10.5px] text-emerald-300 mt-0.5 truncate font-mono-tabular"
                    title={displayOutputText}
                  >
                    {displayOutputText}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {customOutputDir && (
                    <button
                      type="button"
                      onClick={handleResetOutputDir}
                      title="Reset to default <ImagesFolder>\Rapid Work"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/8 hover:bg-white/15 border border-white/12 text-zinc-300 text-[10.5px] font-medium"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Auto
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handlePickCustomOutputDir()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-[10.5px] font-semibold transition-colors"
                  >
                    <FolderOutput className="w-3 h-3" />
                    Change Folder
                  </button>
                </div>
              </div>
              <p className="text-[10px] text-zinc-400 mt-2">
                Automatically saves PSDs in <code className="font-mono-tabular text-zinc-200">&lt;ImagesFolder&gt;\Rapid Work\</code> and{' '}
                <strong className="text-zinc-200">250 DPI</strong> JPGs in{' '}
                <code className="font-mono-tabular text-zinc-200">&lt;ImagesFolder&gt;\Rapid Work\Jpgs\</code>.
              </p>
              {!isElectronSave && (
                <label className="mt-2 flex items-center gap-2 text-[10.5px] text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={downloadZipInWeb}
                    onChange={(e) => setDownloadZipInWeb(e.target.checked)}
                    className="accent-[#E5A93C]"
                  />
                  Web fallback: Download Rapid Work + Jpgs (250 DPI) as ZIP
                </label>
              )}
            </div>

            {/* Number of Sheets & Size / DPI */}
            <div className="grid grid-cols-4 gap-3">
              <label className="col-span-1 block">
                <span className="text-[10.5px] text-zinc-400 block mb-1">Sheets</span>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={sheetCount}
                  onChange={(e) =>
                    setSheetCount(Math.max(1, Math.min(200, Number(e.target.value) || 1)))
                  }
                  className="w-full px-2.5 py-1.5 text-[12px] font-mono-tabular bg-[#121216] border border-white/15 rounded text-white focus:outline-none focus:border-[#E5A93C]"
                />
              </label>
              <label className="col-span-1 block">
                <span className="text-[10.5px] text-zinc-400 block mb-1">Width (in)</span>
                <input
                  type="number"
                  min={4}
                  max={120}
                  step="0.5"
                  value={widthInches}
                  onChange={(e) => setWidthInches(Math.max(4, Number(e.target.value) || 36))}
                  className="w-full px-2.5 py-1.5 text-[12px] font-mono-tabular bg-[#121216] border border-white/15 rounded text-white focus:outline-none focus:border-[#E5A93C]"
                />
              </label>
              <label className="col-span-1 block">
                <span className="text-[10.5px] text-zinc-400 block mb-1">Height (in)</span>
                <input
                  type="number"
                  min={4}
                  max={80}
                  step="0.5"
                  value={heightInches}
                  onChange={(e) => setHeightInches(Math.max(4, Number(e.target.value) || 12))}
                  className="w-full px-2.5 py-1.5 text-[12px] font-mono-tabular bg-[#121216] border border-white/15 rounded text-white focus:outline-none focus:border-[#E5A93C]"
                />
              </label>
              <label className="col-span-1 block">
                <span className="text-[10.5px] text-zinc-400 flex items-center gap-1 mb-1">
                  DPI
                  <Lock className="w-2.5 h-2.5 text-[#E5A93C]" />
                </span>
                <input
                  type="number"
                  value={FIXED_AUTO_DPI}
                  readOnly
                  disabled
                  aria-readonly="true"
                  title="Fixed at 250 DPI (not editable)"
                  className="w-full px-2.5 py-1.5 text-[12px] font-mono-tabular bg-[#0e0e12] border border-white/10 rounded text-zinc-400 cursor-not-allowed select-none"
                />
              </label>
            </div>

            <div className="text-[10.5px] text-zinc-400 bg-white/5 rounded-lg px-3 py-2 border border-white/8 space-y-1">
              <div>
                Using <strong className="text-zinc-200">Landscape-only Builder presets 1, 4, 5, 6, 7, 8, 9</strong> (2, 3 excluded)
                {loadedLayouts.length > 0 && (
                  <>
                    {' '}
                    + <strong className="text-zinc-200">{loadedLayouts.length} Auto Layouts</strong>
                  </>
                )}
                . Output named <strong className="text-zinc-200 font-mono-tabular">RS_01, RS_02…</strong> Avg ~<strong className="text-zinc-200">{(stats.total / Math.max(1, sheetCount)).toFixed(1)}</strong> photos/sheet.
              </div>
              {stats.portrait > 0 && portraitLayoutCount === 0 && (
                <div className="text-amber-300 font-medium">
                  Note: {stats.portrait} Portrait photo(s) detected, but no Auto Layout PSD with RAPID_CLIP_BOX_V (2+ portrait slots) is loaded. Load an Auto Layouts folder so portrait photos are never placed into landscape boxes.
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col">
            <div className="px-4 py-2 bg-[#16161b] border-b border-white/10 flex flex-wrap items-center justify-between gap-3 text-[11px]">
              <span className="text-zinc-400 truncate">
                Output: <strong className="text-emerald-300 font-mono-tabular">{displayOutputText}</strong>
                <span className="ml-2 text-zinc-300">(PSDs + Jpgs\ @ 250 DPI)</span>
              </span>
              {totalPreviewPages > 1 && (
                <div className="flex items-center gap-1.5 shrink-0 font-mono-tabular text-[10.5px]">
                  <button
                    type="button"
                    disabled={safePreviewPage === 0}
                    onClick={() => setPreviewPage((p) => Math.max(0, p - 1))}
                    className="p-1 rounded bg-white/8 hover:bg-white/15 border border-white/12 text-zinc-200 disabled:opacity-35"
                    title="Previous page"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-zinc-300 px-1">
                    Sheets {pageStart + 1}–{Math.min(plans.length, pageStart + PREVIEW_PAGE_SIZE)} of {plans.length}
                  </span>
                  <button
                    type="button"
                    disabled={safePreviewPage >= totalPreviewPages - 1}
                    onClick={() => setPreviewPage((p) => Math.min(totalPreviewPages - 1, p + 1))}
                    className="p-1 rounded bg-white/8 hover:bg-white/15 border border-white/12 text-zinc-200 disabled:opacity-35"
                    title="Next page"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3 bg-[#111114]">
              {visiblePlans.map((plan) => (
                <div
                  key={plan.id}
                  style={{ contentVisibility: 'auto', containIntrinsicSize: '150px' }}
                  className="rounded-lg border border-white/12 bg-[#1a1a20] p-3"
                >
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <span className="text-[12px] font-semibold text-white">
                        {plan.title}
                      </span>
                      <span className="text-[10px] font-mono-tabular px-1.5 py-0.5 rounded bg-white/8 text-zinc-300">
                        {plan.left.photos.length + plan.right.photos.length} Photos
                      </span>
                    </div>
                    <span className="text-[10px] text-zinc-400 truncate max-w-[260px]">
                      BG: {plan.backgroundName || 'Clean White'}
                    </span>
                  </div>
                  <div className="flex flex-col lg:flex-row gap-2.5">
                    {renderSidePanel(plan, 'left')}
                    {renderSidePanel(plan, 'right')}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="px-5 py-3 bg-[#141418] border-t border-white/10 flex items-center justify-between shrink-0">
          {step === 'setup' ? (
            <>
              <button
                type="button"
                onClick={onClose}
                disabled={isGenerating}
                className="px-3.5 py-1.5 text-[12px] rounded border border-white/15 text-zinc-300 hover:bg-white/10 disabled:opacity-40"
              >
                Cancel
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={photos.length === 0 || isGenerating}
                  onClick={handleOpenPreview}
                  className="px-4 py-1.5 text-[12px] font-medium rounded border border-[#E5A93C]/50 bg-[#E5A93C]/12 text-[#E5A93C] hover:bg-[#E5A93C]/22 disabled:opacity-40"
                >
                  Preview Plan
                </button>
                <button
                  type="button"
                  disabled={photos.length === 0 || isGenerating}
                  onClick={() => void handleGenerateDirect()}
                  className="px-4 py-1.5 text-[12px] font-semibold rounded bg-[#E5A93C] hover:bg-[#f0b951] text-[#0D0D0F] disabled:opacity-40"
                >
                  Generate Sheets
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={() => setStep('setup')}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-[12px] rounded border border-white/15 text-zinc-300 hover:bg-white/10 disabled:opacity-40"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to Setup
                </button>
                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={() => setPlans(buildFreshPlan())}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-[12px] rounded border border-white/15 text-zinc-300 hover:bg-white/10 disabled:opacity-40"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Re-Shuffle Plan
                </button>
              </div>
              <button
                type="button"
                disabled={isGenerating || plans.length === 0}
                onClick={() => void runGenerate(plans)}
                className="flex items-center gap-1.5 px-4 py-1.5 text-[12px] font-semibold rounded bg-[#E5A93C] hover:bg-[#f0b951] text-[#0D0D0F] disabled:opacity-40"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Confirm &amp; Generate All Sheets
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
