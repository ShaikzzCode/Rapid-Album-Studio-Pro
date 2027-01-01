import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  ArrowLeft,
  CheckCircle2,
  FolderOpen,
  FolderOutput,
  GripVertical,
  Image as ImageIcon,
  Layers,
  Lock,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import { AlbumSheet, PhotoItem, PsdTemplateItem, SheetSpec, StudioAsset } from '../types/album';
import {
  AutoSheetPlan,
  AutoSideLayoutOption,
  buildSpecFromSize,
  classifyAutoPhoto,
  clearAutoLayoutCache,
  createAutoLayoutCache,
  extractPlacedPhotoIdsFromSheet,
  formatRapidSheetName,
  materializeSheetFromPlan,
  preindexAutoLayoutsForPlans,
  summarizeSidePhotos,
} from '../utils/autoAlbumPlanner';
import {
  buildSystemAlbumPlan,
  EDITORIAL_THEMES,
  estimatePersonCountsForPhotos,
  indexSystemTemplates,
  reshuffleSingleSystemSheet,
  suggestOptimalSheetCount,
  SYSTEM_HEAD_SAFE_ANCHOR_Y,
  type EditorialThemePreset,
} from '../utils/systemAutoAlbumEngine';
import {
  buildSheetJpgBytes,
  buildSheetPsdBuffer,
  clearImageDecodeCache,
} from '../utils/psdEngine';
import { syncSharedThumbsForFolder } from '../utils/sharedThumbCache';
import { appendWorkRecord } from '../utils/workRecords';

export interface SystemAlbumCompletionInfo {
  usedIds: string[];
  usedFilenames: string[];
  savedDir: string | null;
  sheetCount: number;
  recordPath?: string | null;
  cancelled?: boolean;
}

export interface ManualAlbumStartConfig {
  photos: PhotoItem[];
  photoFolderName: string | null;
  photoFolderPath: string | null;
  outputDir: string;
  jpgsDir: string;
  spec: SheetSpec;
  totalSheetsTarget: number;
  editorialTheme: EditorialThemePreset;
  backgroundAssets: StudioAsset[];
  loadedLayouts: PsdTemplateItem[];
  curatedLayoutNames?: string[];
  clipAsSmartObject: boolean;
}

export interface LazySheetEntry {
  fileBase: string;
  psdPath: string;
  spec: SheetSpec;
}

interface SystemAutoAlbumModalProps {
  open: boolean;
  photos: PhotoItem[];
  photoFolderName: string | null;
  photoFolderPath?: string | null;
  loadedLayouts: PsdTemplateItem[];
  hasSettingsAutoLayoutsPath?: boolean;
  backgroundAssets: StudioAsset[];
  hasSettingsBgPath: boolean;
  clipAsSmartObject: boolean;
  curatedLayoutNames?: string[];
  onLoadPhotosFolder: () => void;
  onLoadAutoLayoutsFolder?: (saveToSettings: boolean) => void;
  onLoadBackgroundsFolder: (saveToSettings: boolean) => void;
  onGeneratedSheets?: (sheets: AlbumSheet[], usedIds: string[], savedDir?: string | null) => void;
  onCompletedAlbum?: (info: SystemAlbumCompletionInfo) => void;
  onStartManualSession?: (cfg: ManualAlbumStartConfig) => void;
  onOpenLazySheets?: (sheets: LazySheetEntry[]) => void;
  onUpdateThumbUrl?: (name: string, thumbUrl: string) => void;
  onMovePlacedPhotosToUsed?: (photoIds: string[]) => Promise<void> | void;
  onClose: () => void;
}

interface AlbumRecordSheetEntry {
  sheetName: string;
  sheetNumber: number;
  leftLayout: string;
  rightLayout: string;
  backgroundName: string;
  leftPhotos: Array<{ name: string; filePath?: string; orientation: string }>;
  rightPhotos: Array<{ name: string; filePath?: string; orientation: string }>;
  totalPhotos: number;
}

interface DragPhotoPayload {
  photoId: string;
  fromPlanId: string;
  fromSide: 'left' | 'right';
}

const OUTPUT_DIR_KEY = 'rapidalbum_system_auto_output_dir';

function joinPath(base: string, ...parts: string[]): string {
  const sep = base.includes('\\') ? '\\' : '/';
  const cleanBase = base.replace(/[\\/]+$/, '');
  return [cleanBase, ...parts.map((p) => p.replace(/^[\\/]+|[\\/]+$/g, ''))].join(sep);
}

function formatEta(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '00:00';
  const total = Math.max(0, Math.round(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function matchSideLayoutForPhotos(
  sidePhotos: PhotoItem[],
  currentLayout: AutoSideLayoutOption,
  loadedLayouts: PsdTemplateItem[],
  curatedLayoutNames?: string[]
): AutoSideLayoutOption {
  const index = indexSystemTemplates(loadedLayouts, curatedLayoutNames);
  let p = 0;
  let l = 0;
  let big = 0;
  for (const ph of sidePhotos) {
    const t = classifyAutoPhoto(ph);
    if (t === 'portrait') p++;
    else if (t === 'big') big++;
    else l++;
  }
  const effL = l + big;
  if (
    currentLayout.portraitCount === p &&
    currentLayout.landscapeCount === effL &&
    currentLayout.slotCount === sidePhotos.length
  ) {
    return currentLayout;
  }
  const exact = index.all.filter((tpl) => {
    if (tpl.portraitCount !== p || tpl.landscapeCount !== effL) return false;
    if (tpl.isHeroSingle && !(sidePhotos.length === 1 && big === 1)) return false;
    return true;
  });
  if (exact.length > 0) {
    const chosen = exact[0];
    if (chosen.kind === 'loaded' && chosen.template) {
      return {
        id: chosen.key,
        kind: 'loaded',
        label: chosen.label,
        slotCount: chosen.totalSlots,
        portraitCount: chosen.portraitCount,
        landscapeCount: chosen.landscapeCount,
        templateId: chosen.template.id,
      };
    }
    if (chosen.builderCount) {
      return {
        id: chosen.key,
        kind: 'builder',
        label: chosen.label,
        slotCount: chosen.totalSlots,
        portraitCount: 0,
        landscapeCount: chosen.landscapeCount,
        builderCount: chosen.builderCount,
        rounded: currentLayout.rounded,
        cornerRadius: currentLayout.cornerRadius,
        stroke: currentLayout.stroke,
      };
    }
  }
  return {
    ...currentLayout,
    slotCount: sidePhotos.length,
    portraitCount: p,
    landscapeCount: effL,
  };
}

export const SystemAutoAlbumModal: React.FC<SystemAutoAlbumModalProps> = ({
  open,
  photos,
  photoFolderName,
  photoFolderPath,
  loadedLayouts,
  hasSettingsAutoLayoutsPath = false,
  backgroundAssets,
  hasSettingsBgPath,
  clipAsSmartObject,
  curatedLayoutNames,
  onLoadPhotosFolder,
  onLoadAutoLayoutsFolder,
  onLoadBackgroundsFolder,
  onCompletedAlbum,
  onStartManualSession,
  onOpenLazySheets,
  onUpdateThumbUrl,
  onMovePlacedPhotosToUsed,
  onClose,
}) => {
  const [step, setStep] = useState<'setup' | 'preview' | 'generating' | 'done'>('setup');
  const [widthInches, setWidthInches] = useState<number>(36);
  const [heightInches, setHeightInches] = useState<number>(12);
  const FIXED_AUTO_DPI = 250;
  const [selectedThemeId, setSelectedThemeId] = useState<string>(EDITORIAL_THEMES[0].id);
  const [useUserBgPool, setUseUserBgPool] = useState<boolean>(
    () => Boolean(hasSettingsBgPath || backgroundAssets.some((a) => a.isLocal))
  );
  const [manualSaveMode, setManualSaveMode] = useState<boolean>(false);
  const [movePlacedToUsed, setMovePlacedToUsed] = useState<boolean>(false);
  const [saveBgToSettings, setSaveBgToSettings] = useState<boolean>(true);
  const [saveAutoLayoutsToSettings, setSaveAutoLayoutsToSettings] = useState<boolean>(true);
  const [downloadZipInWeb, setDownloadZipInWeb] = useState<boolean>(false);
  const [sheetCount, setSheetCount] = useState<number>(15);
  const [hasEditedSheetCount, setHasEditedSheetCount] = useState<boolean>(false);

  const [plans, setPlans] = useState<AutoSheetPlan[]>([]);
  const [planMeta, setPlanMeta] = useState<{ unplacedCount: number; skippedTemplates: number }>({
    unplacedCount: 0,
    skippedTemplates: 0,
  });
  const [customOutputDir, setCustomOutputDir] = useState<string>(() => {
    try {
      return localStorage.getItem(OUTPUT_DIR_KEY) || '';
    } catch {
      return '';
    }
  });
  const [sharedThumbs, setSharedThumbs] = useState<Record<string, string>>({});
  const [isThumbsLoading, setIsThumbsLoading] = useState(false);
  const [thumbsProgress, setThumbsProgress] = useState<{ done: number; total: number } | null>(null);
  const [dragState, setDragState] = useState<DragPhotoPayload | null>(null);
  const [dropTargetKey, setDropTargetKey] = useState<string | null>(null);

  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [genProgress, setGenProgress] = useState<{
    done: number;
    total: number;
    currentSheet: string;
    label: string;
    etaText: string;
  }>({
    done: 0,
    total: 0,
    currentSheet: '',
    label: '',
    etaText: '',
  });
  const [completionInfo, setCompletionInfo] = useState<{
    savedDir: string | null;
    sheetCount: number;
    placedCount: number;
    recordPath: string | null;
    cancelled: boolean;
  } | null>(null);

  const cancelGenRef = useRef<boolean>(false);
  const genStartMsRef = useRef<number>(0);
  const hasAutoEnabledBgRef = useRef<boolean>(false);
  const bgTouchedByUserRef = useRef<boolean>(false);

  const localBgAssets = useMemo(
    () => backgroundAssets.filter((a) => a.isLocal),
    [backgroundAssets]
  );

  // Default "USE BG FOLDER" to checked (true) whenever a BG folder is loaded or configured
  useEffect(() => {
    if (!open) {
      hasAutoEnabledBgRef.current = false;
      bgTouchedByUserRef.current = false;
      return;
    }
    if (!bgTouchedByUserRef.current && (localBgAssets.length > 0 || hasSettingsBgPath)) {
      if (!hasAutoEnabledBgRef.current) {
        hasAutoEnabledBgRef.current = true;
        setUseUserBgPool(true);
      }
    }
  }, [open, localBgAssets.length, hasSettingsBgPath]);

  // Reset modal step safely when reopened
  useEffect(() => {
    if (open && !isGenerating && step === 'generating') {
      setStep('setup');
    }
  }, [open, isGenerating, step]);

  // Live shared ~140px JPEG thumbnail cache sync (<ImagesFolder>/.rapid_thumbs/)
  useEffect(() => {
    if (!open || !photoFolderPath || photos.length === 0) {
      setIsThumbsLoading(false);
      setThumbsProgress(null);
      return;
    }
    let cancelled = false;
    setIsThumbsLoading(true);
    setThumbsProgress({ done: 0, total: photos.length });
    void syncSharedThumbsForFolder(
      photoFolderPath,
      photos,
      (name, thumbUrl) => {
        if (cancelled) return;
        setSharedThumbs((prev) => (prev[name] === thumbUrl ? prev : { ...prev, [name]: thumbUrl }));
        onUpdateThumbUrl?.(name, thumbUrl);
      },
      (done, total) => {
        if (cancelled) return;
        setThumbsProgress({ done, total });
      }
    ).finally(() => {
      if (!cancelled) {
        setIsThumbsLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open, photoFolderPath, photos, onUpdateThumbUrl]);

  const templateIndex = useMemo(
    () => indexSystemTemplates(loadedLayouts, curatedLayoutNames),
    [loadedLayouts, curatedLayoutNames]
  );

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

  const optimalSheetCount = useMemo(
    () => suggestOptimalSheetCount(photos, templateIndex),
    [photos, templateIndex]
  );

  const effectiveSheetCount = hasEditedSheetCount ? sheetCount : optimalSheetCount;

  const selectedTheme: EditorialThemePreset = useMemo(
    () => EDITORIAL_THEMES.find((t) => t.id === selectedThemeId) || EDITORIAL_THEMES[0],
    [selectedThemeId]
  );

  const activeBgPool = useMemo(
    () => (useUserBgPool && localBgAssets.length > 0 ? localBgAssets : []),
    [useUserBgPool, localBgAssets]
  );

  const handleOpenOriginalPhoto = useCallback(
    async (photo: PhotoItem) => {
      const baseDir = photo.serverDir || photoFolderPath || '';
      const rawPath = baseDir && photo.name ? joinPath(baseDir, photo.name) : '';
      if (rawPath && window.rapidElectron?.openPath) {
        try {
          await window.rapidElectron.openPath(rawPath);
        } catch {
          // ignore
        }
      }
    },
    [photoFolderPath]
  );

  const handleDropPhotoOntoSide = useCallback(
    (payload: DragPhotoPayload, toPlanId: string, toSide: 'left' | 'right') => {
      if (payload.fromPlanId === toPlanId && payload.fromSide === toSide) return;
      setPlans((prev) => {
        const srcPlan = prev.find((p) => p.id === payload.fromPlanId);
        const dstPlan = prev.find((p) => p.id === toPlanId);
        if (!srcPlan || !dstPlan) return prev;
        const movingPhoto = srcPlan[payload.fromSide].photos.find(
          (ph) => ph.id === payload.photoId
        );
        if (!movingPhoto) return prev;
        // Prevent emptying a side completely
        if (srcPlan[payload.fromSide].photos.length <= 1) return prev;
        // Prevent duplicate in destination side
        if (dstPlan[toSide].photos.some((ph) => ph.id === movingPhoto.id)) return prev;

        return prev.map((plan) => {
          let nextLeft = plan.left;
          let nextRight = plan.right;

          if (plan.id === payload.fromPlanId) {
            const filtered = plan[payload.fromSide].photos.filter(
              (ph) => ph.id !== movingPhoto.id
            );
            const nextLayout = matchSideLayoutForPhotos(
              filtered,
              plan[payload.fromSide].layout,
              loadedLayouts,
              curatedLayoutNames
            );
            const updatedSide = { ...plan[payload.fromSide], photos: filtered, layout: nextLayout };
            if (payload.fromSide === 'left') nextLeft = updatedSide;
            else nextRight = updatedSide;
          }

          if (plan.id === toPlanId) {
            const basePhotos =
              plan.id === payload.fromPlanId
                ? toSide === 'left'
                  ? nextLeft.photos
                  : nextRight.photos
                : plan[toSide].photos;
            const added = [...basePhotos, movingPhoto];
            const baseLayout =
              plan.id === payload.fromPlanId
                ? toSide === 'left'
                  ? nextLeft.layout
                  : nextRight.layout
                : plan[toSide].layout;
            const nextLayout = matchSideLayoutForPhotos(
              added,
              baseLayout,
              loadedLayouts,
              curatedLayoutNames
            );
            const updatedSide = { ...plan[toSide], photos: added, layout: nextLayout };
            if (toSide === 'left') nextLeft = updatedSide;
            else nextRight = updatedSide;
          }

          return { ...plan, left: nextLeft, right: nextRight };
        });
      });
    },
    [loadedLayouts, curatedLayoutNames]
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
        title: 'Choose Output Folder for System Auto Album',
        memoryKey: 'system-auto-album-output',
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
          title: 'Choose Output Folder for System Auto Album',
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

  const buildFreshSystemPlan = (personCountCache?: Map<string, number>) => {
    const safeSheets = Math.max(1, Math.min(200, Math.round(effectiveSheetCount) || 1));
    return buildSystemAlbumPlan({
      photos,
      sheetCount: safeSheets,
      loadedLayouts,
      backgroundAssets: activeBgPool,
      editorialTheme: selectedTheme,
      personCountCache,
      curatedLayoutNames,
    });
  };

  const handleStartManualSession = () => {
    if (photos.length === 0 || !onStartManualSession) return;
    const safeSheets = Math.max(1, Math.min(200, Math.round(effectiveSheetCount) || 1));
    const spec = buildSpecFromSize(widthInches, heightInches, FIXED_AUTO_DPI);
    const outDir = effectiveOutputDir || (photoFolderPath ? joinPath(photoFolderPath, 'Rapid Work') : '');
    const jpgDir = effectiveJpgsDir || (outDir ? joinPath(outDir, 'Jpgs') : '');
    setStep('setup');
    onClose();
    onStartManualSession({
      photos: [...photos],
      photoFolderName: photoFolderName || null,
      photoFolderPath: photoFolderPath || null,
      outputDir: outDir,
      jpgsDir: jpgDir,
      spec,
      totalSheetsTarget: safeSheets,
      editorialTheme: selectedTheme,
      backgroundAssets: activeBgPool,
      loadedLayouts,
      curatedLayoutNames,
      clipAsSmartObject,
    });
  };

  const handleOpenPreview = () => {
    if (photos.length === 0) return;
    const result = buildFreshSystemPlan();
    setPlans(result.plans);
    setPlanMeta({
      unplacedCount: result.unplacedCount,
      skippedTemplates: result.skippedTemplates,
    });
    setCompletionInfo(null);
    setStep('preview');
    // Optional async person-count scan to strictly guard 18-photo (9+9) sheets
    void estimatePersonCountsForPhotos(photos).then((counts) => {
      if (counts.size === 0) return;
      const refined = buildFreshSystemPlan(counts);
      if (refined.plans.length > 0) {
        setPlans(refined.plans);
        setPlanMeta({
          unplacedCount: refined.unplacedCount,
          skippedTemplates: refined.skippedTemplates,
        });
      }
    });
  };

  const handleReshuffleSheet = (sheetId: string) => {
    setPlans((prev) =>
      prev.map((sh) =>
        sh.id === sheetId
          ? reshuffleSingleSystemSheet(
              sh,
              loadedLayouts,
              selectedTheme,
              activeBgPool,
              curatedLayoutNames
            )
          : sh
      )
    );
  };

  const handleCancelGeneration = () => {
    cancelGenRef.current = true;
    setGenProgress((prev) => ({
      ...prev,
      label: 'Cancelling after current sheet finishes…',
    }));
  };

  const runGenerate = async (targetPlans: AutoSheetPlan[]) => {
    if (targetPlans.length === 0) return;
    cancelGenRef.current = false;
    genStartMsRef.current = Date.now();
    setCompletionInfo(null);
    setIsGenerating(true);
    // Immediately switch to full-modal progress screen (hides Spread Plan Preview!)
    setStep('generating');
    setGenProgress({
      done: 0,
      total: targetPlans.length,
      currentSheet: formatRapidSheetName(targetPlans[0].sheetNumber),
      label: 'Indexing wedding templates…',
      etaText: 'Estimating…',
    });

    const spec = buildSpecFromSize(widthInches, heightInches, FIXED_AUTO_DPI);
    const usedIds = new Set<string>();
    const usedFilenameSet = new Set<string>();
    const recordSheets: AlbumRecordSheetEntry[] = [];
    const builtSheetsForRecord: Array<{ fileBase: string; psdPath?: string; sheet: AlbumSheet }> = [];
    const totalSteps = targetPlans.length * 2;
    let phaseStepsDone = 0;
    let completedCount = 0;

    const shouldElectronWrite = isElectronSave && Boolean(effectiveOutputDir);
    const shouldWebZip = !shouldElectronWrite && downloadZipInWeb;
    const zip = shouldWebZip ? new JSZip() : null;
    const autoLayoutCache = createAutoLayoutCache();

    const computeEta = (doneCount: number, totalCount: number) => {
      if (doneCount <= 0) return 'Estimating…';
      const elapsedSec = Math.max(0.2, (Date.now() - genStartMsRef.current) / 1000);
      const avgSec = elapsedSec / doneCount;
      const remainSec = Math.max(0, (totalCount - doneCount) * avgSec);
      return `~${formatEta(remainSec)}`;
    };

    try {
      if (loadedLayouts.length > 0 && !cancelGenRef.current) {
        setGenProgress({
          done: 0,
          total: totalSteps,
          currentSheet: formatRapidSheetName(targetPlans[0].sheetNumber),
          label: 'Pre-caching Auto Layout PSDs (Convert to Layers)…',
          etaText: 'Estimating…',
        });
        await preindexAutoLayoutsForPlans(targetPlans, loadedLayouts, spec, autoLayoutCache);
      }

      // ────────────────────────────────────────────────────────────────────────
      // PHASE 1 / 2: Generate & Save ALL PSDs First (headless offscreen engine)
      // Uses exact Workspace "Convert to Layers" parser preserving 100% of
      // original PSD borders, curves, strokes, vector/alpha masks & shadows.
      // ────────────────────────────────────────────────────────────────────────
      const phase1Succeeded: Array<{ plan: AutoSheetPlan; fileBase: string; psdPath?: string }> = [];

      for (let i = 0; i < targetPlans.length; i++) {
        if (cancelGenRef.current) break;

        const plan = targetPlans[i];
        const fileBase = formatRapidSheetName(plan.sheetNumber);
        const totalLabel = formatRapidSheetName(targetPlans.length);
        setGenProgress({
          done: phaseStepsDone,
          total: totalSteps,
          currentSheet: `${fileBase} / ${totalLabel}`,
          label: `Phase 1/2: Saving PSDs (${fileBase} / ${totalLabel})…`,
          etaText: computeEta(phaseStepsDone, totalSteps),
        });

        try {
          const built = await materializeSheetFromPlan(
            plan,
            spec,
            loadedLayouts,
            activeBgPool,
            clipAsSmartObject,
            autoLayoutCache,
            {
              anchorY: SYSTEM_HEAD_SAFE_ANCHOR_Y,
              sizeHierarchy: false,
            }
          );

          let psdPath: string | undefined;
          if (shouldElectronWrite || zip) {
            const psdBuffer = await buildSheetPsdBuffer(built);
            if (shouldElectronWrite && window.rapidElectron?.saveBinary) {
              psdPath = joinPath(effectiveOutputDir, `${fileBase}.psd`);
              await window.rapidElectron.saveBinary(psdPath, psdBuffer);
            } else if (zip) {
              zip.file(`Rapid Work/${fileBase}.psd`, psdBuffer);
            }
          }

          for (const pid of extractPlacedPhotoIdsFromSheet(built)) usedIds.add(pid);
          for (const ph of [...plan.left.photos, ...plan.right.photos]) {
            if (ph.name) usedFilenameSet.add(ph.name);
          }

          phase1Succeeded.push({ plan, fileBase, psdPath });
          builtSheetsForRecord.push({ fileBase, psdPath, sheet: built });

          recordSheets.push({
            sheetName: fileBase,
            sheetNumber: plan.sheetNumber,
            leftLayout: plan.left.layout.label,
            rightLayout: plan.right.layout.label,
            backgroundName: plan.backgroundName || selectedTheme.name,
            leftPhotos: plan.left.photos.map((ph) => ({
              name: ph.name,
              filePath:
                ph.serverDir || photoFolderPath
                  ? joinPath(ph.serverDir || photoFolderPath || '', ph.name)
                  : undefined,
              orientation: classifyAutoPhoto(ph),
            })),
            rightPhotos: plan.right.photos.map((ph) => ({
              name: ph.name,
              filePath:
                ph.serverDir || photoFolderPath
                  ? joinPath(ph.serverDir || photoFolderPath || '', ph.name)
                  : undefined,
              orientation: classifyAutoPhoto(ph),
            })),
            totalPhotos: plan.left.photos.length + plan.right.photos.length,
          });
        } catch (err) {
          console.error(`[SystemAutoAlbum] Phase 1 PSD failed for ${fileBase}:`, err);
        }

        phaseStepsDone++;
        setGenProgress({
          done: phaseStepsDone,
          total: totalSteps,
          currentSheet: `${fileBase} / ${totalLabel}`,
          label: `Phase 1/2: Saved ${fileBase}.psd (${i + 1} / ${targetPlans.length})`,
          etaText: computeEta(phaseStepsDone, totalSteps),
        });
        await new Promise<void>((r) => setTimeout(r, 0));
      }

      // ────────────────────────────────────────────────────────────────────────
      // PHASE 2 / 2: Render & Save ALL Full-Detail 250/300 DPI JPGs
      // ────────────────────────────────────────────────────────────────────────
      for (let i = 0; i < phase1Succeeded.length; i++) {
        if (cancelGenRef.current) break;

        const { plan, fileBase } = phase1Succeeded[i];
        const totalLabel = formatRapidSheetName(phase1Succeeded.length);
        setGenProgress({
          done: phaseStepsDone,
          total: totalSteps,
          currentSheet: `${fileBase} / ${totalLabel}`,
          label: `Phase 2/2: Rendering Full-Detail JPGs (${fileBase} / ${totalLabel})…`,
          etaText: computeEta(phaseStepsDone, totalSteps),
        });

        try {
          const built = await materializeSheetFromPlan(
            plan,
            spec,
            loadedLayouts,
            activeBgPool,
            clipAsSmartObject,
            autoLayoutCache,
            {
              anchorY: SYSTEM_HEAD_SAFE_ANCHOR_Y,
              sizeHierarchy: false,
            }
          );

          if (shouldElectronWrite || zip) {
            const jpgBytes = await buildSheetJpgBytes(built, spec.dpi, 0.94);
            if (shouldElectronWrite && window.rapidElectron?.saveBinary) {
              const jpgPath = joinPath(effectiveJpgsDir, `${fileBase}.jpg`);
              await window.rapidElectron.saveBinary(jpgPath, jpgBytes);
            } else if (zip) {
              zip.file(`Rapid Work/Jpgs/${fileBase}.jpg`, jpgBytes);
            }
          }
          completedCount++;
        } catch (err) {
          console.error(`[SystemAutoAlbum] Phase 2 JPG failed for ${fileBase}:`, err);
        }

        phaseStepsDone++;
        setGenProgress({
          done: phaseStepsDone,
          total: totalSteps,
          currentSheet: `${fileBase} / ${totalLabel}`,
          label: `Phase 2/2: Rendered ${fileBase}.jpg (${i + 1} / ${phase1Succeeded.length})`,
          etaText: computeEta(phaseStepsDone, totalSteps),
        });
        await new Promise<void>((r) => setTimeout(r, 0));
      }

      // Persist each sheet directly into AppData userData rapid_records_YYYY-MM.json
      // so Top Toolbar Search immediately finds any photo filename/path -> RS_XX sheet!
      for (const entry of builtSheetsForRecord) {
        try {
          await appendWorkRecord({
            sheet: entry.sheet,
            loadedFolderName: photoFolderName || 'System Auto Album',
            action: 'export-psd',
            savedSheetName: `${entry.fileBase}.psd`,
            filePath: entry.psdPath || effectiveOutputDir || undefined,
          });
        } catch {
          // non-fatal
        }
      }

      const wasCancelled = cancelGenRef.current;

      if (zip && completedCount > 0 && !wasCancelled) {
        setGenProgress((prev) => ({
          ...prev,
          label: 'Packaging RapidAlbum_System_Sheets.zip…',
          etaText: 'Finishing…',
        }));
      }

      const placedIdList = Array.from(usedIds);
      const usedFilenames = Array.from(usedFilenameSet);
      let recordPath: string | null = null;

      // Build and save rapid_album_record.json for Workspace Bottom Images live sync
      if (completedCount > 0) {
        const recordPayload = {
          version: 1,
          createdAt: new Date().toISOString(),
          photoFolderName: photoFolderName || '',
          photoFolderPath: photoFolderPath || '',
          outputDir: effectiveOutputDir || '',
          sheetSize: { widthInches, heightInches, dpi: FIXED_AUTO_DPI },
          theme: selectedTheme.name,
          cancelled: wasCancelled,
          sheetCount: completedCount,
          usedFilenames,
          sheets: recordSheets,
        };

        if (zip && !wasCancelled) {
          zip.file('Rapid Work/rapid_album_record.json', JSON.stringify(recordPayload, null, 2));
        }

        if (shouldElectronWrite && window.rapidElectron?.saveBinary && effectiveOutputDir) {
          try {
            recordPath = joinPath(effectiveOutputDir, 'rapid_album_record.json');
            const encoded = new TextEncoder().encode(JSON.stringify(recordPayload, null, 2));
            await window.rapidElectron.saveBinary(recordPath, encoded);
          } catch {
            // fallback to server endpoint below
          }
        }

        if (photoFolderPath) {
          try {
            const recRes = await fetch('/api/fs/album-record', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                dir: photoFolderPath,
                outputDir: effectiveOutputDir || undefined,
                record: recordPayload,
              }),
            });
            if (recRes.ok) {
              const recData = (await recRes.json()) as { ok?: boolean; filePath?: string };
              if (recData.ok && recData.filePath) recordPath = recData.filePath;
            }
          } catch {
            // ignore network errors
          }
        }
      }

      if (zip && completedCount > 0 && !wasCancelled) {
        const zipBlob = await zip.generateAsync({ type: 'blob' });
        const url = URL.createObjectURL(zipBlob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'RapidAlbum_System_Sheets.zip';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      }

      const savedDir = shouldElectronWrite
        ? effectiveOutputDir
        : zip && !wasCancelled
        ? 'RapidAlbum_System_Sheets.zip'
        : effectiveOutputDir || null;

      if (completedCount > 0) {
        if (movePlacedToUsed && onMovePlacedPhotosToUsed && placedIdList.length > 0 && !wasCancelled) {
          await onMovePlacedPhotosToUsed(placedIdList);
        }
        onCompletedAlbum?.({
          usedIds: placedIdList,
          usedFilenames,
          savedDir,
          sheetCount: completedCount,
          recordPath,
          cancelled: wasCancelled,
        });
      }

      setCompletionInfo({
        savedDir,
        sheetCount: completedCount,
        placedCount: usedFilenames.length,
        recordPath,
        cancelled: wasCancelled,
      });

      // Open all created PSDs smoothly in workspace tabs using the lazy lightweight 100-tab loader
      if (onOpenLazySheets && phase1Succeeded.length > 0 && !wasCancelled) {
        const lazyEntries: LazySheetEntry[] = phase1Succeeded
          .filter((x): x is { plan: AutoSheetPlan; fileBase: string; psdPath: string } => Boolean(x.psdPath))
          .map((x) => ({
            fileBase: x.fileBase,
            psdPath: x.psdPath,
            spec,
          }));
        if (lazyEntries.length > 0) {
          onOpenLazySheets(lazyEntries);
        }
      }

      setStep('done');
    } finally {
      clearAutoLayoutCache(autoLayoutCache);
      clearImageDecodeCache();
      setIsGenerating(false);
    }
  };

  const handleOpenSavedFolder = async () => {
    const target = completionInfo?.savedDir;
    if (!target || target.endsWith('.zip')) return;
    if (window.rapidElectron?.openPath) {
      try {
        await window.rapidElectron.openPath(target);
      } catch {
        // ignore
      }
    }
  };

  const displayOutputText = effectiveOutputDir
    ? effectiveOutputDir
    : photoFolderName
    ? `${photoFolderName}\\Rapid Work`
    : downloadZipInWeb
    ? 'RapidAlbum_System_Sheets.zip'
    : 'Auto-created inside loaded Images folder (Rapid Work)';

  const renderSpreadSide = (plan: AutoSheetPlan, side: 'left' | 'right') => {
    const sidePlan = plan[side];
    const targetKey = `${plan.id}::${side}`;
    const isDropOver = dropTargetKey === targetKey;

    return (
      <div
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          if (dropTargetKey !== targetKey) setDropTargetKey(targetKey);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setDropTargetKey((prev) => (prev === targetKey ? null : prev));
          }
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDropTargetKey(null);
          let payload: DragPhotoPayload | null = dragState;
          try {
            const raw = e.dataTransfer.getData('application/x-rapid-photo');
            if (raw) payload = JSON.parse(raw) as DragPhotoPayload;
          } catch {
            // ignore
          }
          if (payload) {
            handleDropPhotoOntoSide(payload, plan.id, side);
          }
          setDragState(null);
        }}
        className={`flex-1 min-w-0 rounded-lg border p-2.5 transition-colors ${
          isDropOver
            ? 'border-[#C9A96E] bg-[#C9A96E]/12'
            : 'border-white/10 bg-[#141418]'
        }`}
      >
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[10px] uppercase tracking-wider font-semibold px-1.5 py-0.5 rounded bg-white/8 text-zinc-200">
              {side === 'left' ? 'Left' : 'Right'}
            </span>
            <span className="text-[11px] font-medium text-zinc-300 truncate">
              {summarizeSidePhotos(sidePlan.photos)}
            </span>
          </div>
          <span
            className="text-[10px] px-2 py-0.5 rounded bg-[#1e1e26] border border-white/12 text-[#E5C585] truncate max-w-[215px]"
            title={sidePlan.layout.label}
          >
            {sidePlan.layout.label}
          </span>
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-1.5">
          {sidePlan.photos.map((photo) => {
            const tag = classifyAutoPhoto(photo);
            const borderClass =
              tag === 'big'
                ? 'border-red-500/80 bg-red-500/12'
                : tag === 'portrait'
                ? 'border-amber-400/75 bg-amber-400/10'
                : 'border-white/15 bg-white/5';
            const thumbSrc = sharedThumbs[photo.name] || photo.thumbnailSrc || photo.src;
            const isDragging =
              dragState?.photoId === photo.id &&
              dragState?.fromPlanId === plan.id &&
              dragState?.fromSide === side;

            return (
              <div
                key={photo.id}
                draggable
                onDragStart={(e) => {
                  const p: DragPhotoPayload = {
                    photoId: photo.id,
                    fromPlanId: plan.id,
                    fromSide: side,
                  };
                  setDragState(p);
                  try {
                    e.dataTransfer.setData('application/x-rapid-photo', JSON.stringify(p));
                    e.dataTransfer.effectAllowed = 'move';
                  } catch {
                    // ignore
                  }
                }}
                onDragEnd={() => {
                  setDragState(null);
                  setDropTargetKey(null);
                }}
                onDoubleClick={() => void handleOpenOriginalPhoto(photo)}
                title={`${photo.name} (${photo.width}×${photo.height}) — Drag between sheets or double-click to open original`}
                className={`group relative rounded border p-1 flex flex-col gap-1 cursor-grab active:cursor-grabbing select-none transition-opacity ${borderClass} ${
                  isDragging ? 'opacity-40' : 'opacity-100'
                }`}
              >
                <GripVertical className="w-2.5 h-2.5 text-white/50 opacity-0 group-hover:opacity-100 absolute top-1.5 right-1.5 pointer-events-none drop-shadow" />
                <div className="aspect-[4/3] w-full rounded-sm overflow-hidden bg-black/50">
                  <img
                    src={thumbSrc}
                    alt={photo.name}
                    draggable={false}
                    className="w-full h-full object-cover pointer-events-none"
                    style={{ objectPosition: 'center 25%' }}
                    loading="lazy"
                    decoding="async"
                  />
                </div>
                <div className="text-[8.5px] leading-tight truncate text-zinc-200">
                  {photo.name}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const progressPct =
    genProgress.total > 0 ? Math.min(100, Math.round((genProgress.done / genProgress.total) * 100)) : 0;

  return (
    <div className="fixed inset-0 z-[925] flex items-center justify-center bg-black/75 backdrop-blur-[2px] p-4">
      <div
        className={`w-full ${
          step === 'preview' ? 'max-w-6xl h-[88vh]' : 'max-w-2xl'
        } rounded-xl bg-[#1b1b20] border border-white/15 shadow-2xl flex flex-col overflow-hidden text-zinc-100`}
      >
        {/* Header */}
        <div className="px-5 py-3.5 bg-[#141418] border-b border-white/10 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#C9A96E]/20 border border-[#C9A96E]/50 flex items-center justify-center">
              <Wand2 className="w-4 h-4 text-[#DFBF82]" />
            </div>
            <div>
              <h2 className="text-[14px] font-semibold leading-tight">
                {step === 'setup'
                  ? 'System Auto Album'
                  : step === 'preview'
                  ? `Spread Plan Preview — ${plans.length} Rapid Sheets`
                  : step === 'generating'
                  ? 'Generating Rapid Album Sheets'
                  : completionInfo?.cancelled
                  ? 'Album Generation Cancelled'
                  : 'Album Completed'}
              </h2>
              <p className="text-[10.5px] text-zinc-400">
                {step === 'setup'
                  ? 'Exact sheet count engine with minimal-repeat layout queue & shared thumb cache'
                  : step === 'preview'
                  ? 'Drag photos across any sheet, double-click to inspect original, or re-shuffle individual spreads'
                  : step === 'generating'
                  ? 'Exporting layered PSDs + 250 DPI JPGs without loading tabs into memory'
                  : 'Records Of This Album is stored'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isGenerating}
            onClick={() => {
              if (!isGenerating) {
                setStep('setup');
                onClose();
              }
            }}
            className="p-1.5 rounded text-zinc-400 hover:text-white hover:bg-white/10 disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        {step === 'setup' ? (
          <div className="p-5 space-y-3.5 overflow-y-auto">
            {/* Step 1A: Images Folder */}
            <div className="rounded-lg border border-white/10 bg-[#141418] p-3.5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-[12px] font-semibold text-white">Images Folder</div>
                  <div className="text-[10.5px] text-zinc-400 mt-0.5">
                    {photoFolderName ? `Folder: ${photoFolderName}` : 'Load your wedding photo folder'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onLoadPhotosFolder}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#C9A96E] hover:bg-[#d8ba82] text-[#0D0D0F] text-[11.5px] font-semibold transition-colors"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  Load Images Folder
                </button>
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[10.5px] font-mono-tabular">
                <span className="px-2 py-0.5 rounded bg-white/8 text-zinc-200 flex items-center gap-1">
                  <ImageIcon className="w-3 h-3 text-[#DFBF82]" />
                  Loaded: {stats.total}
                </span>
                {stats.big > 0 && (
                  <span className="px-2 py-0.5 rounded border border-red-500/50 bg-red-500/15 text-red-200">
                    {stats.big} Hero / Big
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

            {/* Step 1B: Indexed Auto Layouts Folder */}
            <div className="rounded-lg border border-white/10 bg-[#141418] p-3.5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-[12px] font-semibold text-white flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-[#DFBF82]" />
                    Auto Layouts Template Index
                  </div>
                  <div className="text-[10.5px] text-zinc-400 mt-0.5">
                    {templateIndex.curatedLoaded.length > 0
                      ? `${templateIndex.curatedLoaded.length} curated + ${templateIndex.loadedValid.length} valid PSD templates indexed (${templateIndex.portraitCapable.length} portrait-capable)`
                      : hasSettingsAutoLayoutsPath && loadedLayouts.length > 0
                      ? `${templateIndex.loadedValid.length} valid PSD templates indexed (${templateIndex.portraitCapable.length} portrait-capable)`
                      : loadedLayouts.length > 0
                      ? `${templateIndex.loadedValid.length} valid PSD templates ready`
                      : 'Optional — required for Portrait (RAPID_CLIP_BOX_V) slots'}
                    {templateIndex.skippedCount > 0 && (
                      <span className="ml-1 text-zinc-500">
                        · {templateIndex.skippedCount} skipped (P=1 or 2/3L)
                      </span>
                    )}
                  </div>
                </div>
                {onLoadAutoLayoutsFolder && (
                  <button
                    type="button"
                    onClick={() => onLoadAutoLayoutsFolder(saveAutoLayoutsToSettings)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-white/10 hover:bg-white/15 border border-white/15 text-zinc-100 text-[11px] font-medium transition-colors"
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-[#DFBF82]" />
                    {loadedLayouts.length > 0 ? 'Change' : 'Load Folder'}
                  </button>
                )}
              </div>
              {!(hasSettingsAutoLayoutsPath && loadedLayouts.length > 0) && (
                <label className="mt-2 flex items-center gap-2 text-[10.5px] text-zinc-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveAutoLayoutsToSettings}
                    onChange={(e) => setSaveAutoLayoutsToSettings(e.target.checked)}
                    className="accent-[#C9A96E]"
                  />
                  Save Auto Layouts path to Settings
                </label>
              )}
              {stats.portrait > 0 && templateIndex.portraitCapable.length === 0 && (
                <div className="mt-2 text-[10.5px] text-amber-300 bg-amber-500/10 border border-amber-400/30 rounded px-2.5 py-1.5">
                  Portrait photos detected ({stats.portrait}), but no PSD template with 2+ RAPID_CLIP_BOX_V slots is loaded. Portraits will be skipped instead of placed into landscape boxes.
                </div>
              )}
            </div>

            {/* Step 1C: Editorial Theme OR User Background Pool */}
            <div className="rounded-lg border border-white/10 bg-[#141418] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="text-[12px] font-semibold text-white">
                  Editorial Background &amp; Border Style
                </div>
                <div className="flex items-center gap-2">
                  {(localBgAssets.length > 0 || hasSettingsBgPath) && (
                    <label className="flex items-center gap-1.5 text-[10.5px] text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={useUserBgPool}
                        onChange={(e) => {
                          bgTouchedByUserRef.current = true;
                          setUseUserBgPool(e.target.checked);
                        }}
                        className="accent-[#C9A96E]"
                      />
                      Use BG Folder ({localBgAssets.length})
                    </label>
                  )}
                  <button
                    type="button"
                    onClick={() => onLoadBackgroundsFolder(saveBgToSettings)}
                    className="text-[10.5px] px-2.5 py-1 rounded bg-white/8 hover:bg-white/15 border border-white/12 text-zinc-200"
                  >
                    {hasSettingsBgPath && localBgAssets.length > 0 ? 'Change BG Folder' : 'Load BG Folder'}
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {EDITORIAL_THEMES.map((theme) => {
                  const active = selectedThemeId === theme.id;
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      onClick={() => setSelectedThemeId(theme.id)}
                      className={`text-left rounded-lg border p-2 transition-all cursor-pointer ${
                        active
                          ? 'border-[#C9A96E] bg-[#C9A96E]/12'
                          : 'border-white/10 bg-[#1b1b22] hover:border-white/25'
                      }`}
                    >
                      <div
                        className="h-7 rounded border mb-1.5 flex items-center justify-center"
                        style={{
                          backgroundColor: theme.bgColor,
                          borderColor: theme.strokeColor,
                          borderWidth: `${theme.strokeWidth}px`,
                        }}
                      >
                        <span className="text-[8px] font-semibold uppercase tracking-wider px-1 rounded-sm bg-black/35 text-white">
                          {theme.strokeWidth}px
                        </span>
                      </div>
                      <div className="text-[10.5px] font-medium text-zinc-100 leading-tight">
                        {theme.name}
                      </div>
                      <div className="text-[9px] text-zinc-400">{theme.swatchText}</div>
                    </button>
                  );
                })}
              </div>
              {!(hasSettingsBgPath && localBgAssets.length > 0) && (
                <label className="flex items-center gap-2 text-[10.5px] text-zinc-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveBgToSettings}
                    onChange={(e) => setSaveBgToSettings(e.target.checked)}
                    className="accent-[#C9A96E]"
                  />
                  Save Backgrounds path to Settings
                </label>
              )}
            </div>

            {/* Step 1D: Sheet Count + Optimal Badge + Size/DPI */}
            <div className="grid grid-cols-4 gap-3">
              <label className="col-span-1 block">
                <span className="text-[10.5px] text-zinc-400 flex items-center justify-between mb-1">
                  <span>Sheets</span>
                  <button
                    type="button"
                    onClick={() => {
                      setSheetCount(optimalSheetCount);
                      setHasEditedSheetCount(false);
                    }}
                    title="Click to apply optimal sheet count"
                    className="text-[9px] font-mono-tabular px-1.5 py-0.5 rounded bg-[#C9A96E]/20 text-[#DFBF82] hover:bg-[#C9A96E]/30 border border-[#C9A96E]/40"
                  >
                    Opt: {optimalSheetCount}
                  </button>
                </span>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={effectiveSheetCount}
                  onChange={(e) => {
                    setHasEditedSheetCount(true);
                    setSheetCount(Math.max(1, Math.min(200, Number(e.target.value) || 1)));
                  }}
                  className="w-full px-2.5 py-1.5 text-[12px] font-mono-tabular bg-[#121216] border border-white/15 rounded text-white focus:outline-none focus:border-[#C9A96E]"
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
                  className="w-full px-2.5 py-1.5 text-[12px] font-mono-tabular bg-[#121216] border border-white/15 rounded text-white focus:outline-none focus:border-[#C9A96E]"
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
                  className="w-full px-2.5 py-1.5 text-[12px] font-mono-tabular bg-[#121216] border border-white/15 rounded text-white focus:outline-none focus:border-[#C9A96E]"
                />
              </label>
              <label className="col-span-1 block">
                <span className="text-[10.5px] text-zinc-400 flex items-center gap-1 mb-1">
                  DPI
                  <Lock className="w-2.5 h-2.5 text-[#DFBF82]" />
                </span>
                <input
                  type="number"
                  value={FIXED_AUTO_DPI}
                  readOnly
                  disabled
                  className="w-full px-2.5 py-1.5 text-[12px] font-mono-tabular bg-[#0e0e12] border border-white/10 rounded text-zinc-400 cursor-not-allowed"
                />
              </label>
            </div>

            {/* Output Save Folder & Move Used Subfolder Option */}
            <div className="rounded-lg border border-white/10 bg-[#141418] p-3.5 space-y-2">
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
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/8 hover:bg-white/15 border border-white/12 text-zinc-300 text-[10.5px] font-medium"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Auto
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handlePickCustomOutputDir()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-[10.5px] font-semibold"
                  >
                    <FolderOutput className="w-3 h-3" />
                    Change
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/8">
                <label className="flex items-center gap-2 text-[11px] text-zinc-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={movePlacedToUsed}
                    onChange={(e) => setMovePlacedToUsed(e.target.checked)}
                    className="accent-[#C9A96E]"
                  />
                  Move placed photos to &apos;used&apos; subfolder
                </label>
                {!isElectronSave && (
                  <label className="flex items-center gap-2 text-[10.5px] text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={downloadZipInWeb}
                      onChange={(e) => setDownloadZipInWeb(e.target.checked)}
                      className="accent-[#C9A96E]"
                    />
                    Download as ZIP (Web)
                  </label>
                )}
              </div>
            </div>

            {/* Prominent Manual Save Mode Toggle Card */}
            <button
              type="button"
              onClick={() => setManualSaveMode((v) => !v)}
              className={`w-full text-left rounded-xl border-2 p-3.5 transition-all cursor-pointer flex items-center justify-between gap-4 ${
                manualSaveMode
                  ? 'border-[#C9A96E] bg-[#C9A96E]/15 shadow-[0_0_0_1px_rgba(201,169,110,0.35)]'
                  : 'border-white/15 bg-[#141418] hover:border-white/30'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[13px] font-bold text-white tracking-wide">
                    Manual Save
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[9.5px] font-bold uppercase tracking-wider ${
                      manualSaveMode
                        ? 'bg-[#C9A96E] text-[#0D0D0F]'
                        : 'bg-white/10 text-zinc-400'
                    }`}
                  >
                    {manualSaveMode ? 'ON — Interactive 1-by-1' : 'OFF — Batch Export'}
                  </span>
                </div>
                <p className="text-[10.5px] text-zinc-300 mt-1 leading-snug">
                  Build 1 sheet at a time directly in Workspace, edit, save to Rapid Work, and close tab to auto-create the next sheet
                </p>
              </div>
              <div
                className={`w-12 h-7 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
                  manualSaveMode ? 'bg-[#C9A96E] justify-end' : 'bg-white/15 justify-start'
                }`}
              >
                <div className="w-6 h-6 rounded-full bg-white shadow" />
              </div>
            </button>
          </div>
        ) : step === 'preview' ? (
          <div className="flex-1 min-h-0 flex flex-col">
            <div className="px-4 py-2 bg-[#16161b] border-b border-white/10 flex flex-wrap items-center justify-between gap-3 text-[11px]">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="text-zinc-300 truncate">
                  Output:{' '}
                  <strong className="text-emerald-300 font-mono-tabular">
                    {displayOutputText}
                  </strong>
                </span>
                <span className="px-2 py-0.5 rounded bg-white/8 text-zinc-300 font-mono-tabular text-[10px]">
                  RS_01–{formatRapidSheetName(plans.length)} ({plans.length} sheets)
                </span>
                {(() => {
                  const seen = new Set<string>();
                  let dups = 0;
                  for (const pl of plans) {
                    for (const ph of [...pl.left.photos, ...pl.right.photos]) {
                      if (seen.has(ph.id)) dups++;
                      else seen.add(ph.id);
                    }
                  }
                  return (
                    <span
                      className={`px-2 py-0.5 rounded font-mono-tabular text-[10px] border ${
                        dups === 0
                          ? 'bg-emerald-500/12 text-emerald-300 border-emerald-500/30'
                          : 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                      }`}
                    >
                      {dups} duplicates
                    </span>
                  );
                })()}
                {planMeta.unplacedCount > 0 && (
                  <span className="text-[10px] text-amber-300">
                    ({planMeta.unplacedCount} photo(s) unplaced)
                  </span>
                )}
              </div>
              <span className="text-[10px] text-zinc-400">
                Tip: Drag photos across sheets · Double-click to open full-res file
              </span>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3 bg-[#111114]">
              {plans.length === 0 ? (
                <div className="h-48 flex items-center justify-center text-[12px] text-zinc-400">
                  No valid spreads could be matched. Check that your Auto Layouts folder includes portrait templates (2+ RAPID_CLIP_BOX_V slots) or try more landscape photos.
                </div>
              ) : (
                plans.map((plan) => (
                  <div
                    key={plan.id}
                    style={{ contentVisibility: 'auto', containIntrinsicSize: '185px' }}
                    className="rounded-lg border border-white/12 bg-[#1a1a20] p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                      <div className="flex items-center gap-2">
                        <span className="text-[12.5px] font-semibold font-mono-tabular text-white">
                          {plan.title}
                        </span>
                        <span className="text-[10px] font-mono-tabular px-1.5 py-0.5 rounded bg-white/8 text-zinc-300">
                          {plan.left.photos.length + plan.right.photos.length} Photos
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-[10px] text-zinc-300 px-2 py-0.5 rounded bg-black/30 border border-white/10">
                          <span
                            className="w-2.5 h-2.5 rounded-full border shrink-0"
                            style={{
                              backgroundColor: plan.backgroundColor || selectedTheme.bgColor,
                              borderColor: plan.strokeColor || selectedTheme.strokeColor,
                            }}
                          />
                          {plan.backgroundName || selectedTheme.name}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={isGenerating}
                        onClick={() => handleReshuffleSheet(plan.id)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[10.5px] font-medium bg-white/8 hover:bg-white/15 border border-white/12 text-[#DFBF82] disabled:opacity-40 cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Re-Shuffle Sheet
                      </button>
                    </div>
                    <div className="flex flex-col lg:flex-row gap-2.5">
                      {renderSpreadSide(plan, 'left')}
                      {renderSpreadSide(plan, 'right')}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        ) : step === 'generating' ? (
          /* FULL-MODAL GENERATION PROGRESS SCREEN */
          <div className="p-8 flex flex-col items-center justify-center text-center space-y-5 bg-[#141418]">
            <div className="w-14 h-14 rounded-2xl bg-[#C9A96E]/15 border border-[#C9A96E]/45 flex items-center justify-center">
              <Sparkles className="w-7 h-7 text-[#DFBF82] animate-pulse" />
            </div>
            <div className="space-y-1">
              <div className="text-[22px] font-semibold font-mono-tabular text-white tracking-tight">
                {genProgress.currentSheet || `RS_01 / ${formatRapidSheetName(genProgress.total)}`}
              </div>
              <div className="text-[12px] text-zinc-300">
                {genProgress.label || 'Preparing sheets…'}
              </div>
            </div>

            <div className="w-full max-w-md space-y-2">
              <div className="h-3 rounded-full bg-black/50 border border-white/10 overflow-hidden">
                <div
                  className="h-full bg-[#C9A96E] transition-all duration-200"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11.5px] font-mono-tabular text-zinc-400">
                <span>
                  {genProgress.done} / {genProgress.total} ({progressPct}%)
                </span>
                <span className="text-[#DFBF82]">
                  ETA: {genProgress.etaText || 'Estimating…'}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleCancelGeneration}
              disabled={genProgress.label.startsWith('Cancelling')}
              className="px-4 py-2 rounded-lg border border-rose-500/45 bg-rose-500/12 hover:bg-rose-500/22 text-rose-200 text-[12px] font-semibold disabled:opacity-50"
            >
              {genProgress.label.startsWith('Cancelling') ? 'Cancelling…' : 'Cancel'}
            </button>
          </div>
        ) : (
          /* COMPLETION SUMMARY CARD */
          <div className="p-8 flex flex-col items-center justify-center text-center space-y-5 bg-[#141418]">
            <div
              className={`w-14 h-14 rounded-2xl flex items-center justify-center border ${
                completionInfo?.cancelled
                  ? 'bg-amber-500/15 border-amber-400/45 text-amber-300'
                  : 'bg-emerald-500/15 border-emerald-400/45 text-emerald-300'
              }`}
            >
              <CheckCircle2 className="w-7 h-7" />
            </div>

            <div className="space-y-1.5">
              <h3 className="text-[20px] font-semibold text-white">
                {completionInfo?.cancelled ? 'Generation Stopped' : 'Album Completed'}
              </h3>
              <p className="text-[12px] text-zinc-300">
                {completionInfo?.sheetCount || 0} Rapid Sheet(s) processed ·{' '}
                {completionInfo?.placedCount || 0} photos placed
              </p>
              <p className="text-[11.5px] text-emerald-300 font-medium">
                Records Of This Album is stored
              </p>
            </div>

            <div className="w-full max-w-lg rounded-lg border border-white/12 bg-[#1c1c23] p-3.5 text-left space-y-2">
              <div className="text-[10.5px] uppercase tracking-wider text-zinc-400 font-semibold">
                Saved Path
              </div>
              <div
                className="text-[12px] font-mono-tabular text-emerald-200 break-all"
                title={completionInfo?.savedDir || ''}
              >
                {completionInfo?.savedDir || displayOutputText}
              </div>
              {completionInfo?.recordPath && (
                <div className="text-[10px] font-mono-tabular text-zinc-400 break-all pt-1 border-t border-white/8">
                  Record: {completionInfo.recordPath}
                </div>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              {completionInfo?.savedDir &&
                !completionInfo.savedDir.endsWith('.zip') &&
                Boolean(window.rapidElectron?.openPath) && (
                  <button
                    type="button"
                    onClick={() => void handleOpenSavedFolder()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-emerald-200 text-[12px] font-semibold"
                  >
                    <FolderOpen className="w-4 h-4" />
                    Open Folder
                  </button>
                )}
              <button
                type="button"
                onClick={() => {
                  setStep('setup');
                  onClose();
                }}
                className="px-4 py-2 rounded-lg bg-[#C9A96E] hover:bg-[#d8ba82] text-[#0D0D0F] text-[12px] font-semibold"
              >
                Done
              </button>
            </div>
          </div>
        )}

        {/* Footer */}
        {(step === 'setup' || step === 'preview') && (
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
                <div className="flex items-center gap-3">
                  {isThumbsLoading && (
                    <span className="inline-flex items-center gap-1.5 text-[11px] text-[#E5A93C] font-medium">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      Loading images...
                      {thumbsProgress && thumbsProgress.total > 0
                        ? ` (${thumbsProgress.done}/${thumbsProgress.total})`
                        : ''}
                    </span>
                  )}
                  {manualSaveMode && onStartManualSession ? (
                    <button
                      type="button"
                      disabled={photos.length === 0 || isGenerating || isThumbsLoading}
                      onClick={handleStartManualSession}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 text-[12px] font-semibold rounded bg-[#C9A96E] hover:bg-[#d8ba82] text-[#0D0D0F] disabled:opacity-40"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      Start Manual Save Mode (RS_01)
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={photos.length === 0 || isGenerating || isThumbsLoading}
                      onClick={handleOpenPreview}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 text-[12px] font-semibold rounded bg-[#C9A96E] hover:bg-[#d8ba82] text-[#0D0D0F] disabled:opacity-40"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Next: Preview Spread Plan
                    </button>
                  )}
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
                    onClick={handleOpenPreview}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-[12px] rounded border border-white/15 text-zinc-300 hover:bg-white/10 disabled:opacity-40"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Re-Plan All
                  </button>
                </div>
                {manualSaveMode && onStartManualSession ? (
                  <button
                    type="button"
                    disabled={isGenerating || photos.length === 0 || isThumbsLoading}
                    onClick={handleStartManualSession}
                    className="flex items-center gap-1.5 px-4 py-1.5 text-[12px] font-semibold rounded bg-[#C9A96E] hover:bg-[#d8ba82] text-[#0D0D0F] disabled:opacity-40"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Start Manual Save Mode (RS_01)
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isGenerating || plans.length === 0}
                    onClick={() => void runGenerate(plans)}
                    className="flex items-center gap-1.5 px-4 py-1.5 text-[12px] font-semibold rounded bg-[#C9A96E] hover:bg-[#d8ba82] text-[#0D0D0F] disabled:opacity-40"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Generate {plans.length} Rapid Sheet{plans.length === 1 ? '' : 's'}
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
