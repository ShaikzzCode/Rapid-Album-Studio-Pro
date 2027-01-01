import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowLeftRight,
  Check,
  Download,
  Grid,
  Image as ImageIcon,
  Layers,
  Loader2,
  Maximize2,
  RotateCcw,
  Scissors,
  Sliders,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { AlbumLayer, AlbumSheet, SheetSpec } from '../types/album';
import { createBaseBackgroundLayer, DEFAULT_LAYER_STYLE } from '../data/demoLibrary';
import {
  DEFAULT_PFIX_SETTINGS,
  isPFixModified,
  renderPFixToCanvas,
} from '../utils/pfixEngine';
import { applySkinFixToCanvas, DEFAULT_SKIN_FIX } from '../utils/skinFixEngine';
import {
  buildRefinedAlphaMaskCanvas,
  preloadPassportBgEngine,
  runAutoRemoveBgMask,
} from '../utils/bgRemoval';
import { canvasToJpegWithDpi } from '../utils/jpegDpi';

interface PassportPhotoModalProps {
  open: boolean;
  onClose: () => void;
  onOpenInStudio?: (sheet: AlbumSheet) => void;
}

type Step = 'upload' | 'crop' | 'sheet';
type SizeUnit = 'mm' | 'in';

interface PassportSizePreset {
  id: string;
  label: string;
  sublabel: string;
  widthMm: number;
  heightMm: number;
}

interface PaperPreset {
  id: string;
  label: string;
  widthIn: number;
  heightIn: number;
  quickGrids: Array<{ label: string; cols: number; rows: number; total: number }>;
}

const MM_PER_INCH = 25.4;
const PRINT_DPI = 300;

type SheetAlign = 'center' | 'top-left';

const PASSPORT_PRESETS: PassportSizePreset[] = [
  { id: 'in-passport', label: 'Indian Passport / Visa', sublabel: '35 × 45 mm · 413×531 px', widthMm: 35, heightMm: 45 },
  { id: 'in-stamp', label: 'Indian Stamp Size', sublabel: '20 × 25 mm · 236×295 px', widthMm: 20, heightMm: 25 },
  { id: 'in-pan', label: 'PAN Card / Govt Form', sublabel: '25 × 35 mm · 295×413 px', widthMm: 25, heightMm: 35 },
  { id: 'oci-us', label: 'OCI / US Visa', sublabel: '2 × 2 in · 600×600 px', widthMm: 50.8, heightMm: 50.8 },
  { id: 'uk-schengen', label: 'UK / Schengen / UAE', sublabel: '35 × 45 mm · 413×531 px', widthMm: 35, heightMm: 45 },
  { id: 'custom', label: 'Custom Crop Size', sublabel: 'mm / inches', widthMm: 35, heightMm: 45 },
];

const PAPER_PRESETS: PaperPreset[] = [
  { id: '4r', label: '4 × 6 in (4R)', widthIn: 6, heightIn: 4, quickGrids: [] },
  { id: '5r', label: '5 × 7 in (5R)', widthIn: 5, heightIn: 7, quickGrids: [] },
  { id: '6r', label: '6 × 8 in (6R)', widthIn: 8, heightIn: 6, quickGrids: [] },
  { id: 'a4', label: 'A4 (210 × 297 mm)', widthIn: 8.27, heightIn: 11.69, quickGrids: [] },
  { id: '12x18', label: '12 × 18 in (Studio)', widthIn: 18, heightIn: 12, quickGrids: [] },
];

const BG_COLOR_SWATCHES: Array<{ id: string; label: string; color: string | null }> = [
  { id: 'original', label: 'Original', color: null },
  { id: 'white', label: 'White', color: '#FFFFFF' },
  { id: 'light-blue', label: 'Light Blue', color: '#CFE6FF' },
  { id: 'sky-blue', label: 'Studio Blue', color: '#2E78D2' },
  { id: 'navy', label: 'Navy', color: '#1B3B6F' },
  { id: 'off-white', label: 'Off-White', color: '#F2F2EF' },
  { id: 'light-gray', label: 'Light Gray', color: '#E2E5E9' },
  { id: 'red', label: 'Red', color: '#C82333' },
];

const BORDER_OPTIONS: Array<{ id: string; label: string; px: number; color: string }> = [
  { id: 'none', label: 'None', px: 0, color: '#000000' },
  { id: 'thin-black', label: '1px Black', px: 1, color: '#111111' },
  { id: 'thin-gray', label: '1px Gray', px: 1, color: '#71717a' },
  { id: 'med-black', label: '2px Black', px: 2, color: '#000000' },
];

function computeMaxGrid(
  sheetWIn: number,
  sheetHIn: number,
  photoWMm: number,
  photoHMm: number,
  marginMm: number,
  gapMm: number
): { cols: number; rows: number; total: number } {
  const sheetWMm = Math.max(20, sheetWIn * MM_PER_INCH);
  const sheetHMm = Math.max(20, sheetHIn * MM_PER_INCH);
  const usableW = Math.max(photoWMm, sheetWMm - Math.max(0, marginMm) * 2);
  const usableH = Math.max(photoHMm, sheetHMm - Math.max(0, marginMm) * 2);
  const g = Math.max(0, gapMm);
  const cols = Math.max(1, Math.floor((usableW + g + 0.01) / (photoWMm + g)));
  const rows = Math.max(1, Math.floor((usableH + g + 0.01) / (photoHMm + g)));
  return { cols, rows, total: cols * rows };
}

function computeOptimalGrid(
  sheetWIn: number,
  sheetHIn: number,
  photoWMm: number,
  photoHMm: number,
  marginMm: number,
  gapMm: number,
  totalNeeded: number
): { cols: number; rows: number } {
  const max = computeMaxGrid(sheetWIn, sheetHIn, photoWMm, photoHMm, marginMm, gapMm);
  const target = Math.max(1, Math.round(totalNeeded) || 1);

  let bestCols = Math.min(max.cols, target);
  let bestRows = Math.ceil(target / bestCols);
  if (bestRows > max.rows) {
    bestCols = max.cols;
    bestRows = max.rows;
  } else {
    let bestWaste = Infinity;
    for (let c = 1; c <= max.cols; c++) {
      const r = Math.ceil(target / c);
      if (r <= max.rows) {
        const waste = c * r - target;
        if (waste < bestWaste) {
          bestWaste = waste;
          bestCols = c;
          bestRows = r;
        }
      }
    }
  }
  return { cols: Math.max(1, bestCols), rows: Math.max(1, bestRows) };
}

/**
 * Exact millimeter layout math shared by live preview, 300 DPI export, and PSD Studio export.
 * Never shrinks passport photos — if margin increases past free space, smoothly tightens gap first.
 */
function computeGridLayoutMm(
  sheetWIn: number,
  sheetHIn: number,
  photoWMm: number,
  photoHMm: number,
  cols: number,
  rows: number,
  marginMm: number,
  gapMm: number,
  align: SheetAlign
): {
  startXMm: number;
  startYMm: number;
  effGapXMm: number;
  effGapYMm: number;
  marginLeftMm: number;
  marginRightMm: number;
  marginTopMm: number;
  marginBottomMm: number;
  overflowsMargin: boolean;
  overflowsSheet: boolean;
} {
  const sheetWMm = Math.max(20, sheetWIn * MM_PER_INCH);
  const sheetHMm = Math.max(20, sheetHIn * MM_PER_INCH);
  const safeCols = Math.max(1, cols);
  const safeRows = Math.max(1, rows);
  const safeMargin = Math.max(0, marginMm);
  const safeGap = Math.max(0, gapMm);

  const availW = Math.max(0, sheetWMm - safeMargin * 2);
  const availH = Math.max(0, sheetHMm - safeMargin * 2);
  const photosW = safeCols * photoWMm;
  const photosH = safeRows * photoHMm;

  const effGapXMm =
    safeCols > 1
      ? Math.max(0, Math.min(safeGap, (availW - photosW) / (safeCols - 1)))
      : 0;
  const effGapYMm =
    safeRows > 1
      ? Math.max(0, Math.min(safeGap, (availH - photosH) / (safeRows - 1)))
      : 0;

  const gridWMm = photosW + (safeCols - 1) * effGapXMm;
  const gridHMm = photosH + (safeRows - 1) * effGapYMm;

  const startXMm =
    align === 'top-left'
      ? Math.min(safeMargin, Math.max(0, (sheetWMm - gridWMm) / 2))
      : (sheetWMm - gridWMm) / 2;
  const startYMm =
    align === 'top-left'
      ? Math.min(safeMargin, Math.max(0, (sheetHMm - gridHMm) / 2))
      : (sheetHMm - gridHMm) / 2;

  const marginLeftMm = startXMm;
  const marginTopMm = startYMm;
  const marginRightMm = sheetWMm - (startXMm + gridWMm);
  const marginBottomMm = sheetHMm - (startYMm + gridHMm);

  return {
    startXMm,
    startYMm,
    effGapXMm,
    effGapYMm,
    marginLeftMm,
    marginRightMm,
    marginTopMm,
    marginBottomMm,
    overflowsMargin:
      gridWMm > availW + 0.1 || gridHMm > availH + 0.1,
    overflowsSheet: gridWMm > sheetWMm + 0.1 || gridHMm > sheetHMm + 0.1,
  };
}

function loadHtmlImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    if (!src.startsWith('blob:') && !src.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

async function saveJpgWithElectronOrWeb(
  jpegBytes: Uint8Array,
  defaultName: string,
  title: string
): Promise<string | null> {
  if (window.rapidElectron?.saveFileDialog && window.rapidElectron?.saveBinary) {
    const picked = await window.rapidElectron.saveFileDialog({
      title,
      memoryKey: 'passport-photo-export',
      defaultName,
      filters: [{ name: 'JPEG Image (300 DPI)', extensions: ['jpg', 'jpeg'] }],
    });
    if (!picked) return null;
    await window.rapidElectron.saveBinary(picked, jpegBytes);
    return picked;
  }
  const safeCopy = new Uint8Array(jpegBytes);
  downloadBlob(new Blob([safeCopy], { type: 'image/jpeg' }), defaultName);
  return defaultName;
}

export const PassportPhotoModal: React.FC<PassportPhotoModalProps> = ({
  open,
  onClose,
  onOpenInStudio,
}) => {
  const [step, setStep] = useState<Step>('upload');
  const [dragOver, setDragOver] = useState(false);

  // Source photo state
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [sourceName, setSourceName] = useState<string>('passport_photo');
  const [sourceImg, setSourceImg] = useState<HTMLImageElement | null>(null);

  // Cached AI BG removal mask (grayscale PNG data URL, white = keep subject, black = background)
  const [bgMaskUrl, setBgMaskUrl] = useState<string | null>(null);
  const [bgMaskImg, setBgMaskImg] = useState<HTMLImageElement | null>(null);
  const [bgRemoving, setBgRemoving] = useState(false);
  const [bgProgressMsg, setBgProgressMsg] = useState('');
  const [bgProgressPct, setBgProgressPct] = useState(0);
  const [bgElapsedSec, setBgElapsedSec] = useState(0);
  const [bgEngineDetail, setBgEngineDetail] = useState<string>('');
  const [edgeFeather, setEdgeFeather] = useState<number>(0.6);
  const [edgeShift, setEdgeShift] = useState<number>(0);
  const [selectedBgColor, setSelectedBgColor] = useState<string | null>(null);
  const [customBgHex, setCustomBgHex] = useState<string>('#2B6CB0');

  // Step 2: Crop size & transforms
  const [sizePresetId, setSizePresetId] = useState<string>('in-passport');
  const [customUnit, setCustomUnit] = useState<SizeUnit>('mm');
  const [customWidthVal, setCustomWidthVal] = useState<number>(35);
  const [customHeightVal, setCustomHeightVal] = useState<number>(45);
  const [zoom, setZoom] = useState<number>(1.0);
  const [rotateDeg, setRotateDeg] = useState<number>(0);
  const [panX, setPanX] = useState<number>(0);
  const [panY, setPanY] = useState<number>(0);
  const [showGuides, setShowGuides] = useState<boolean>(true);
  const [borderId, setBorderId] = useState<string>('thin-black');

  // Integrated P-Fix retouch sliders
  const [exposure, setExposure] = useState<number>(0);
  const [contrast, setContrast] = useState<number>(0);
  const [warmth, setWarmth] = useState<number>(0);
  const [skinSmooth, setSkinSmooth] = useState<number>(0);
  const [sharpen, setSharpen] = useState<number>(0);

  // Cached retouched source (base photo with BG replacement + P-Fix + Skin-Fix applied)
  const [retouchedPreviewUrl, setRetouchedPreviewUrl] = useState<string | null>(null);
  const [isProcessingRetouch, setIsProcessingRetouch] = useState<boolean>(false);

  // Step 3: Sheet & grid setup (tight professional studio defaults!)
  const [paperPresetId, setPaperPresetId] = useState<string>('4r');
  const [sheetUnit, setSheetUnit] = useState<SizeUnit>('in');
  const [sheetWVal, setSheetWVal] = useState<number>(6);
  const [sheetHVal, setSheetHVal] = useState<number>(4);
  const [cols, setCols] = useState<number>(4);
  const [rows, setRows] = useState<number>(2);
  const [totalCopiesInput, setTotalCopiesInput] = useState<number>(8);
  const [marginMm, setMarginMm] = useState<number>(2.0);
  const [gapMm, setGapMm] = useState<number>(1.5);
  const [sheetAlign, setSheetAlign] = useState<SheetAlign>('center');
  const [showMarginGuide, setShowMarginGuide] = useState<boolean>(true);
  const [showCutMarks, setShowCutMarks] = useState<boolean>(true);
  const [sheetPreviewUrl, setSheetPreviewUrl] = useState<string | null>(null);
  const [croppedSingleUrl, setCroppedSingleUrl] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cropDragRef = useRef<{ startX: number; startY: number; origPanX: number; origPanY: number } | null>(null);
  const cachedAlphaMaskRef = useRef<{
    key: string;
    canvas: HTMLCanvasElement;
  } | null>(null);

  // Cleanup object URL on unmount / change
  const prevSourceUrlRef = useRef<string | null>(null);
  useEffect(() => {
    const prev = prevSourceUrlRef.current;
    prevSourceUrlRef.current = sourceUrl;
    if (prev && prev !== sourceUrl && prev.startsWith('blob:')) {
      URL.revokeObjectURL(prev);
    }
  }, [sourceUrl]);

  useEffect(() => {
    return () => {
      if (prevSourceUrlRef.current && prevSourceUrlRef.current.startsWith('blob:')) {
        URL.revokeObjectURL(prevSourceUrlRef.current);
      }
      if (cachedAlphaMaskRef.current) {
        cachedAlphaMaskRef.current.canvas.width = 0;
        cachedAlphaMaskRef.current.canvas.height = 0;
        cachedAlphaMaskRef.current = null;
      }
    };
  }, []);

  // Warm up backend BG status check & JS chunk when entering Step 2
  useEffect(() => {
    if (open && step === 'crop') {
      preloadPassportBgEngine();
    }
  }, [open, step]);

  // Live elapsed timer during BG removal
  useEffect(() => {
    if (!bgRemoving) return;
    const t0 = performance.now();
    setBgElapsedSec(0);
    const id = window.setInterval(() => {
      setBgElapsedSec((performance.now() - t0) / 1000);
    }, 150);
    return () => window.clearInterval(id);
  }, [bgRemoving]);

  // Compute active crop dimensions in mm
  const cropDimsMm = useMemo(() => {
    if (sizePresetId === 'custom') {
      const w = customUnit === 'in' ? customWidthVal * MM_PER_INCH : customWidthVal;
      const h = customUnit === 'in' ? customHeightVal * MM_PER_INCH : customHeightVal;
      return {
        widthMm: Math.max(10, Math.min(200, Number(w) || 35)),
        heightMm: Math.max(10, Math.min(250, Number(h) || 45)),
      };
    }
    const found = PASSPORT_PRESETS.find((p) => p.id === sizePresetId) || PASSPORT_PRESETS[0];
    return { widthMm: found.widthMm, heightMm: found.heightMm };
  }, [customHeightVal, customUnit, customWidthVal, sizePresetId]);

  const sheetDimsIn = useMemo(() => {
    const w = sheetUnit === 'mm' ? sheetWVal / MM_PER_INCH : sheetWVal;
    const h = sheetUnit === 'mm' ? sheetHVal / MM_PER_INCH : sheetHVal;
    return {
      widthIn: Math.max(2, Math.min(36, Number(w) || 6)),
      heightIn: Math.max(2, Math.min(36, Number(h) || 4)),
    };
  }, [sheetHVal, sheetUnit, sheetWVal]);

  const activeBorder = useMemo(
    () => BORDER_OPTIONS.find((b) => b.id === borderId) || BORDER_OPTIONS[0],
    [borderId]
  );

  // Load uploaded File into Image element and reset crop/retouch cleanly
  const acceptPhotoFile = useCallback(async (file: File) => {
    if (!file || (!file.type.startsWith('image/') && !/\.(jpe?g|png|webp)$/i.test(file.name))) {
      return;
    }
    const url = URL.createObjectURL(file);
    const img = await loadHtmlImage(url);
    if (!img) {
      URL.revokeObjectURL(url);
      return;
    }
    setSourceUrl(url);
    setSourceName(file.name.replace(/\.[^.]+$/, '') || 'passport_photo');
    setSourceImg(img);
    setBgMaskUrl(null);
    setBgMaskImg(null);
    setBgEngineDetail('');
    setEdgeFeather(0.6);
    setEdgeShift(0);
    if (cachedAlphaMaskRef.current) {
      cachedAlphaMaskRef.current.canvas.width = 0;
      cachedAlphaMaskRef.current.canvas.height = 0;
      cachedAlphaMaskRef.current = null;
    }
    setSelectedBgColor(null);
    setZoom(1.0);
    setRotateDeg(0);
    setPanX(0);
    setPanY(0);
    setExposure(0);
    setContrast(0);
    setWarmth(0);
    setSkinSmooth(0);
    setSharpen(0);
    setStatusNotice(null);
    setStep('crop');
  }, []);

  // Build retouched full-quality (preview or print-res) canvas with BG replace + P-Fix + Skin-Fix
  const renderProcessedSourceCanvas = useCallback(
    async (maxDim: number): Promise<HTMLCanvasElement | null> => {
      if (!sourceImg) return null;
      const natW = Math.max(1, sourceImg.naturalWidth);
      const natH = Math.max(1, sourceImg.naturalHeight);
      const scale = maxDim > 0 ? Math.min(1, maxDim / Math.max(natW, natH)) : 1;
      const w = Math.max(2, Math.round(natW * scale));
      const h = Math.max(2, Math.round(natH * scale));

      const base = document.createElement('canvas');
      base.width = w;
      base.height = h;
      const ctx = base.getContext('2d')!;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      if (selectedBgColor && bgMaskImg) {
        // Fill chosen solid studio backdrop color, then composite cached refined alpha mask (instant 60fps!)
        ctx.fillStyle = selectedBgColor;
        ctx.fillRect(0, 0, w, h);

        const maskKey = `${bgMaskUrl || ''}|${w}x${h}|${edgeFeather.toFixed(2)}|${edgeShift}`;
        let alphaCanvas: HTMLCanvasElement;
        if (cachedAlphaMaskRef.current && cachedAlphaMaskRef.current.key === maskKey) {
          alphaCanvas = cachedAlphaMaskRef.current.canvas;
        } else {
          if (cachedAlphaMaskRef.current) {
            cachedAlphaMaskRef.current.canvas.width = 0;
            cachedAlphaMaskRef.current.canvas.height = 0;
          }
          alphaCanvas = buildRefinedAlphaMaskCanvas(bgMaskImg, w, h, edgeFeather, edgeShift);
          cachedAlphaMaskRef.current = { key: maskKey, canvas: alphaCanvas };
        }

        const fg = document.createElement('canvas');
        fg.width = w;
        fg.height = h;
        const fCtx = fg.getContext('2d')!;
        fCtx.imageSmoothingEnabled = true;
        fCtx.imageSmoothingQuality = 'high';
        fCtx.drawImage(sourceImg, 0, 0, w, h);
        fCtx.globalCompositeOperation = 'destination-in';
        fCtx.drawImage(alphaCanvas, 0, 0);
        fCtx.globalCompositeOperation = 'source-over';
        ctx.drawImage(fg, 0, 0);

        fg.width = 0;
        fg.height = 0;
      } else {
        ctx.drawImage(sourceImg, 0, 0, w, h);
      }

      // Apply integrated Skin-Fix engine (only when slider > 0)
      let current: HTMLCanvasElement = base;
      if (skinSmooth > 0) {
        const skinCanvas = applySkinFixToCanvas(
          current,
          {
            ...DEFAULT_SKIN_FIX,
            enabled: true,
            fine: Math.round(skinSmooth * 0.78),
            medium: Math.round(skinSmooth * 0.58),
            large: Math.round(skinSmooth * 0.34),
            maskOpacity: Math.min(95, Math.round(45 + skinSmooth * 0.5)),
            texture: Math.max(12, Math.round(36 - skinSmooth * 0.2)),
            warmth: 0,
            brightness: 0,
            contrast: 0,
            showMask: false,
            splitView: false,
          },
          0
        );
        if (current !== base) {
          current.width = 0;
          current.height = 0;
        }
        base.width = 0;
        base.height = 0;
        current = skinCanvas;
      }

      // Apply P-Fix engine (Exposure / Contrast / Warmth / Sharpen)
      const pfixSettings = {
        ...DEFAULT_PFIX_SETTINGS,
        exposure,
        contrast,
        temperature: warmth,
        sharpen,
      };
      if (isPFixModified(pfixSettings)) {
        const srcUrlForPfix = current.toDataURL('image/jpeg', 0.94);
        const tempImg = await loadHtmlImage(srcUrlForPfix);
        if (tempImg) {
          const pfixOut = await renderPFixToCanvas(tempImg, pfixSettings, 0);
          if (pfixOut) {
            current.width = 0;
            current.height = 0;
            current = pfixOut;
          }
        }
      }

      return current;
    },
    [
      bgMaskImg,
      bgMaskUrl,
      contrast,
      edgeFeather,
      edgeShift,
      exposure,
      selectedBgColor,
      sharpen,
      skinSmooth,
      sourceImg,
      warmth,
    ]
  );

  // Debounced live retouched preview for Step 2
  useEffect(() => {
    if (!open || step !== 'crop' || !sourceImg) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      setIsProcessingRetouch(true);
      renderProcessedSourceCanvas(960)
        .then((canvas) => {
          if (cancelled || !canvas) return;
          const url = canvas.toDataURL('image/jpeg', 0.9);
          canvas.width = 0;
          canvas.height = 0;
          setRetouchedPreviewUrl(url);
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setIsProcessingRetouch(false);
        });
    }, 90);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, renderProcessedSourceCanvas, sourceImg, step]);

  // Fast neural BG removal (cached once; optional HD re-cut at higher inference res)
  const runBgRemovalPass = useCallback(
    async (maxInferenceDim: number, fallbackColor?: string | null) => {
      if (!sourceUrl) return;
      const t0 = performance.now();
      setBgRemoving(true);
      setBgProgressPct(8);
      setBgProgressMsg(
        maxInferenceDim <= 768
          ? 'Fast AI removing background…'
          : 'HD AI refining hairline & edges…'
      );
      try {
        const res = await runAutoRemoveBgMask(sourceUrl, {
          tolerance: 26,
          feather: 1.5,
          fastMode: maxInferenceDim <= 768,
          maxInferenceDim,
          onProgress: (msg, pct) => {
            setBgProgressMsg(msg);
            if (typeof pct === 'number') setBgProgressPct(pct);
          },
        });
        const img = await loadHtmlImage(res.maskDataUrl);
        if (img) {
          if (cachedAlphaMaskRef.current) {
            cachedAlphaMaskRef.current.canvas.width = 0;
            cachedAlphaMaskRef.current.canvas.height = 0;
            cachedAlphaMaskRef.current = null;
          }
          setBgMaskUrl(res.maskDataUrl);
          setBgMaskImg(img);
          const secs = ((performance.now() - t0) / 1000).toFixed(1);
          const engineLabel = res.detail || res.engine;
          setBgEngineDetail(`${engineLabel} · ${secs}s`);
          setStatusNotice(`Background removed cleanly in ${secs}s (${engineLabel})`);
        }
      } catch (err) {
        setStatusNotice(err instanceof Error ? err.message : 'Background removal failed.');
        if (fallbackColor !== undefined) setSelectedBgColor(fallbackColor);
      } finally {
        setBgRemoving(false);
        setBgProgressMsg('');
        setBgProgressPct(0);
      }
    },
    [sourceUrl]
  );

  const handleSelectBgColor = useCallback(
    async (color: string | null) => {
      if (!color) {
        setSelectedBgColor(null);
        return;
      }
      if (!sourceUrl) return;
      const prevColor = selectedBgColor;
      setSelectedBgColor(color);
      if (bgMaskImg) return;
      await runBgRemovalPass(768, prevColor);
    },
    [bgMaskImg, runBgRemovalPass, selectedBgColor, sourceUrl]
  );

  // Render exact cropped single passport photo at given pixel dimensions (300 DPI for export!)
  const renderCroppedPassportCanvas = useCallback(
    async (targetW: number, targetH: number, maxProcDim = 0): Promise<HTMLCanvasElement | null> => {
      const processed = await renderProcessedSourceCanvas(maxProcDim);
      if (!processed) return null;

      const out = document.createElement('canvas');
      out.width = Math.max(10, Math.round(targetW));
      out.height = Math.max(10, Math.round(targetH));
      const ctx = out.getContext('2d')!;
      ctx.fillStyle = selectedBgColor || '#FFFFFF';
      ctx.fillRect(0, 0, out.width, out.height);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      // Cover scale inside crop box, multiplied by user zoom & translated by panX/panY
      const coverScale = Math.max(out.width / processed.width, out.height / processed.height);
      const drawW = processed.width * coverScale * zoom;
      const drawH = processed.height * coverScale * zoom;

      ctx.save();
      ctx.translate(out.width / 2 + panX * out.width, out.height / 2 + panY * out.height);
      ctx.rotate((rotateDeg * Math.PI) / 180);
      ctx.drawImage(processed, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();

      // Optional cutting border stroke
      if (activeBorder.px > 0) {
        const strokePx = Math.max(1, Math.round(activeBorder.px * (out.width / 413)));
        ctx.strokeStyle = activeBorder.color;
        ctx.lineWidth = strokePx;
        ctx.strokeRect(
          strokePx / 2,
          strokePx / 2,
          out.width - strokePx,
          out.height - strokePx
        );
      }

      processed.width = 0;
      processed.height = 0;
      return out;
    },
    [activeBorder.color, activeBorder.px, panX, panY, renderProcessedSourceCanvas, rotateDeg, selectedBgColor, zoom]
  );

  // Build exact 300 DPI print sheet canvas (or scaled preview canvas with optional margin guide)
  const renderPrintSheetCanvas = useCallback(
    async (
      singleImgCanvas: HTMLCanvasElement,
      dpi: number,
      forPreview = false
    ): Promise<HTMLCanvasElement> => {
      const sheetW = Math.round(sheetDimsIn.widthIn * dpi);
      const sheetH = Math.round(sheetDimsIn.heightIn * dpi);
      const photoW = Math.round((cropDimsMm.widthMm / MM_PER_INCH) * dpi);
      const photoH = Math.round((cropDimsMm.heightMm / MM_PER_INCH) * dpi);

      const layout = computeGridLayoutMm(
        sheetDimsIn.widthIn,
        sheetDimsIn.heightIn,
        cropDimsMm.widthMm,
        cropDimsMm.heightMm,
        cols,
        rows,
        marginMm,
        gapMm,
        sheetAlign
      );
      const gapXPx = (layout.effGapXMm / MM_PER_INCH) * dpi;
      const gapYPx = (layout.effGapYMm / MM_PER_INCH) * dpi;
      const startX = (layout.startXMm / MM_PER_INCH) * dpi;
      const startY = (layout.startYMm / MM_PER_INCH) * dpi;

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(100, sheetW);
      canvas.height = Math.max(100, sheetH);
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      // Preview-only printable margin safe-zone guide (never written to exported 300 DPI JPG)
      if (forPreview && showMarginGuide && marginMm > 0) {
        const mPx = (marginMm / MM_PER_INCH) * dpi;
        ctx.save();
        ctx.strokeStyle = layout.overflowsMargin
          ? 'rgba(245, 158, 11, 0.85)'
          : 'rgba(14, 165, 233, 0.55)';
        ctx.lineWidth = Math.max(1, Math.round(dpi / 90));
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(
          mPx,
          mPx,
          Math.max(0, canvas.width - mPx * 2),
          Math.max(0, canvas.height - mPx * 2)
        );
        ctx.restore();
      }

      const safeCols = Math.max(1, cols);
      const safeRows = Math.max(1, rows);
      const maxCopies = Math.min(
        totalCopiesInput > 0 ? totalCopiesInput : safeCols * safeRows,
        safeCols * safeRows
      );
      const cutLen = Math.max(5, Math.round((1.6 / MM_PER_INCH) * dpi));
      const cutOffset = Math.max(1.5, Math.round((0.5 / MM_PER_INCH) * dpi));

      let placed = 0;
      for (let r = 0; r < safeRows; r++) {
        for (let c = 0; c < safeCols; c++) {
          if (placed >= maxCopies) break;
          const x = Math.round(startX + c * (photoW + gapXPx));
          const y = Math.round(startY + r * (photoH + gapYPx));
          ctx.drawImage(singleImgCanvas, x, y, photoW, photoH);

          if (showCutMarks) {
            ctx.save();
            ctx.strokeStyle = 'rgba(70, 70, 78, 0.55)';
            ctx.lineWidth = Math.max(1, Math.round(dpi / 240));
            ctx.beginPath();
            // Top-left
            ctx.moveTo(x - cutOffset - cutLen, y);
            ctx.lineTo(x - cutOffset, y);
            ctx.moveTo(x, y - cutOffset - cutLen);
            ctx.lineTo(x, y - cutOffset);
            // Top-right
            ctx.moveTo(x + photoW + cutOffset, y);
            ctx.lineTo(x + photoW + cutOffset + cutLen, y);
            ctx.moveTo(x + photoW, y - cutOffset - cutLen);
            ctx.lineTo(x + photoW, y - cutOffset);
            // Bottom-left
            ctx.moveTo(x - cutOffset - cutLen, y + photoH);
            ctx.lineTo(x - cutOffset, y + photoH);
            ctx.moveTo(x, y + photoH + cutOffset);
            ctx.lineTo(x, y + photoH + cutOffset + cutLen);
            // Bottom-right
            ctx.moveTo(x + photoW + cutOffset, y + photoH);
            ctx.lineTo(x + photoW + cutOffset + cutLen, y + photoH);
            ctx.moveTo(x + photoW, y + photoH + cutOffset);
            ctx.lineTo(x + photoW, y + photoH + cutOffset + cutLen);
            ctx.stroke();
            ctx.restore();
          }
          placed++;
        }
      }

      return canvas;
    },
    [
      cols,
      cropDimsMm.heightMm,
      cropDimsMm.widthMm,
      gapMm,
      marginMm,
      rows,
      sheetAlign,
      sheetDimsIn.heightIn,
      sheetDimsIn.widthIn,
      showCutMarks,
      showMarginGuide,
      totalCopiesInput,
    ]
  );

  // Proceed from Step 2 -> Step 3 (generates single cropped preview cleanly)
  const goToSheetStep = useCallback(async () => {
    if (!sourceImg) return;
    setIsProcessingRetouch(true);
    try {
      const pxW = Math.round((cropDimsMm.widthMm / MM_PER_INCH) * PRINT_DPI);
      const pxH = Math.round((cropDimsMm.heightMm / MM_PER_INCH) * PRINT_DPI);
      const single = await renderCroppedPassportCanvas(pxW, pxH, 1600);
      if (single) {
        setCroppedSingleUrl(single.toDataURL('image/png'));
        single.width = 0;
        single.height = 0;
      }
      setStep('sheet');
    } finally {
      setIsProcessingRetouch(false);
    }
  }, [cropDimsMm.heightMm, cropDimsMm.widthMm, renderCroppedPassportCanvas, sourceImg]);

  // Enter key on Step 2 proceeds immediately to Step 3
  useEffect(() => {
    if (!open || step !== 'crop') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !bgRemoving) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        e.preventDefault();
        void goToSheetStep();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [bgRemoving, goToSheetStep, open, step]);

  // Live print sheet preview in Step 3
  useEffect(() => {
    if (!open || step !== 'sheet' || !croppedSingleUrl) return;
    let cancelled = false;
    (async () => {
      const singleImg = await loadHtmlImage(croppedSingleUrl);
      if (!singleImg || cancelled) return;
      const tmpSingle = document.createElement('canvas');
      tmpSingle.width = singleImg.naturalWidth;
      tmpSingle.height = singleImg.naturalHeight;
      tmpSingle.getContext('2d')!.drawImage(singleImg, 0, 0);

      const previewDpi = Math.min(110, 950 / Math.max(sheetDimsIn.widthIn, sheetDimsIn.heightIn));
      const sheetCanvas = await renderPrintSheetCanvas(tmpSingle, previewDpi, true);
      tmpSingle.width = 0;
      tmpSingle.height = 0;
      if (cancelled) {
        sheetCanvas.width = 0;
        sheetCanvas.height = 0;
        return;
      }
      const dataUrl = sheetCanvas.toDataURL('image/jpeg', 0.9);
      sheetCanvas.width = 0;
      sheetCanvas.height = 0;
      setSheetPreviewUrl(dataUrl);
    })();
    return () => {
      cancelled = true;
    };
  }, [croppedSingleUrl, open, renderPrintSheetCanvas, sheetDimsIn.heightIn, sheetDimsIn.widthIn, step]);

  const handleAutoFitMax = (
    wIn = sheetDimsIn.widthIn,
    hIn = sheetDimsIn.heightIn,
    mMm = marginMm,
    gMm = gapMm
  ) => {
    const max = computeMaxGrid(wIn, hIn, cropDimsMm.widthMm, cropDimsMm.heightMm, mMm, gMm);
    setCols(max.cols);
    setRows(max.rows);
    setTotalCopiesInput(max.total);
  };

  const handleSelectPaperPreset = (preset: PaperPreset) => {
    setPaperPresetId(preset.id);
    setSheetUnit('in');
    setSheetWVal(preset.widthIn);
    setSheetHVal(preset.heightIn);
    handleAutoFitMax(preset.widthIn, preset.heightIn, marginMm, gapMm);
  };

  const handleFlipPaperOrientation = () => {
    const nextW = sheetHVal;
    const nextH = sheetWVal;
    setSheetWVal(nextW);
    setSheetHVal(nextH);
    const wIn = sheetUnit === 'mm' ? nextW / MM_PER_INCH : nextW;
    const hIn = sheetUnit === 'mm' ? nextH / MM_PER_INCH : nextH;
    handleAutoFitMax(wIn, hIn, marginMm, gapMm);
  };

  const handleTotalCopiesChange = (val: number) => {
    const safe = Math.max(1, Math.min(200, Math.round(val) || 1));
    setTotalCopiesInput(safe);
    const opt = computeOptimalGrid(
      sheetDimsIn.widthIn,
      sheetDimsIn.heightIn,
      cropDimsMm.widthMm,
      cropDimsMm.heightMm,
      marginMm,
      gapMm,
      safe
    );
    setCols(opt.cols);
    setRows(opt.rows);
  };

  const handleExportPrintSheet = async () => {
    if (!sourceImg) return;
    setIsExporting(true);
    setStatusNotice(null);
    try {
      const pxW = Math.round((cropDimsMm.widthMm / MM_PER_INCH) * PRINT_DPI);
      const pxH = Math.round((cropDimsMm.heightMm / MM_PER_INCH) * PRINT_DPI);
      const single = await renderCroppedPassportCanvas(pxW, pxH, 0);
      if (!single) return;
      const sheetCanvas = await renderPrintSheetCanvas(single, PRINT_DPI);
      const jpgBytes = await canvasToJpegWithDpi(sheetCanvas, PRINT_DPI, 0.95);
      single.width = 0;
      single.height = 0;
      sheetCanvas.width = 0;
      sheetCanvas.height = 0;

      const fileName = `${sourceName}_PassportSheet_${Math.round(sheetDimsIn.widthIn)}x${Math.round(sheetDimsIn.heightIn)}_300DPI.jpg`;
      const saved = await saveJpgWithElectronOrWeb(jpgBytes, fileName, 'Save Passport Print Sheet (300 DPI JPG)');
      if (saved) setStatusNotice(`Saved 300 DPI print sheet: ${saved}`);
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportSinglePassport = async () => {
    if (!sourceImg) return;
    setIsExporting(true);
    setStatusNotice(null);
    try {
      const pxW = Math.round((cropDimsMm.widthMm / MM_PER_INCH) * PRINT_DPI);
      const pxH = Math.round((cropDimsMm.heightMm / MM_PER_INCH) * PRINT_DPI);
      const single = await renderCroppedPassportCanvas(pxW, pxH, 0);
      if (!single) return;
      const jpgBytes = await canvasToJpegWithDpi(single, PRINT_DPI, 0.96);
      single.width = 0;
      single.height = 0;

      const fileName = `${sourceName}_${Math.round(cropDimsMm.widthMm)}x${Math.round(cropDimsMm.heightMm)}mm_300DPI.jpg`;
      const saved = await saveJpgWithElectronOrWeb(jpgBytes, fileName, 'Save Single Passport Photo (300 DPI JPG)');
      if (saved) setStatusNotice(`Saved single 300 DPI passport photo: ${saved}`);
    } finally {
      setIsExporting(false);
    }
  };

  const handleOpenInStudioWorkspace = async () => {
    if (!onOpenInStudio || !croppedSingleUrl) return;
    setIsExporting(true);
    try {
      const workWidth = 1200;
      const workHeight = Math.max(200, Math.round((workWidth * sheetDimsIn.heightIn) / sheetDimsIn.widthIn));
      const spec: SheetSpec = {
        id: `passport-${sheetDimsIn.widthIn}x${sheetDimsIn.heightIn}-${PRINT_DPI}`,
        label: `Passport ${sheetDimsIn.widthIn}×${sheetDimsIn.heightIn} in @ ${PRINT_DPI} DPI`,
        widthInches: Number(sheetDimsIn.widthIn.toFixed(2)),
        heightInches: Number(sheetDimsIn.heightIn.toFixed(2)),
        dpi: PRINT_DPI,
        workWidth,
        workHeight,
      };
      const base = createBaseBackgroundLayer(workWidth, workHeight, '#ffffff');
      const layout = computeGridLayoutMm(
        sheetDimsIn.widthIn,
        sheetDimsIn.heightIn,
        cropDimsMm.widthMm,
        cropDimsMm.heightMm,
        cols,
        rows,
        marginMm,
        gapMm,
        sheetAlign
      );
      const pxPerMm = workWidth / (sheetDimsIn.widthIn * MM_PER_INCH);
      const photoW = cropDimsMm.widthMm * pxPerMm;
      const photoH = cropDimsMm.heightMm * pxPerMm;
      const gapX = layout.effGapXMm * pxPerMm;
      const gapY = layout.effGapYMm * pxPerMm;
      const startX = layout.startXMm * pxPerMm;
      const startY = layout.startYMm * pxPerMm;
      const safeCols = Math.max(1, cols);
      const safeRows = Math.max(1, rows);
      const maxCopies = Math.min(
        totalCopiesInput > 0 ? totalCopiesInput : safeCols * safeRows,
        safeCols * safeRows
      );

      const layers: AlbumLayer[] = [base];
      let placed = 0;
      for (let r = 0; r < safeRows; r++) {
        for (let c = 0; c < safeCols; c++) {
          if (placed >= maxCopies) break;
          layers.push({
            id: `passport-copy-${placed + 1}-${Date.now()}`,
            name: `Passport Copy ${placed + 1}`,
            type: 'image',
            x: Math.round(startX + c * (photoW + gapX)),
            y: Math.round(startY + r * (photoH + gapY)),
            width: Math.max(10, Math.round(photoW)),
            height: Math.max(10, Math.round(photoH)),
            ...DEFAULT_LAYER_STYLE,
            imageSrc: croppedSingleUrl,
            imageCrop: { scale: 1, panX: 0, panY: 0, fitMode: 'cover' },
            psdGroupPath: ['Passport Grid'],
          });
          placed++;
        }
      }

      const newSheet: AlbumSheet = {
        id: `sheet-passport-${Date.now()}`,
        title: `Passport_${Math.round(sheetDimsIn.widthIn)}x${Math.round(sheetDimsIn.heightIn)}`,
        spec,
        layers,
        guides: [],
        isDirty: true,
      };
      onOpenInStudio(newSheet);
      onClose();
    } finally {
      setIsExporting(false);
    }
  };

  if (!open) return null;

  const cropAspect = cropDimsMm.widthMm / cropDimsMm.heightMm;
  const activePhotoPxW = Math.round((cropDimsMm.widthMm / MM_PER_INCH) * PRINT_DPI);
  const activePhotoPxH = Math.round((cropDimsMm.heightMm / MM_PER_INCH) * PRINT_DPI);
  const activeSheetLayout = computeGridLayoutMm(
    sheetDimsIn.widthIn,
    sheetDimsIn.heightIn,
    cropDimsMm.widthMm,
    cropDimsMm.heightMm,
    cols,
    rows,
    marginMm,
    gapMm,
    sheetAlign
  );
  const maxFitNow = computeMaxGrid(
    sheetDimsIn.widthIn,
    sheetDimsIn.heightIn,
    cropDimsMm.widthMm,
    cropDimsMm.heightMm,
    marginMm,
    gapMm
  );
  const actualCopies = Math.min(totalCopiesInput > 0 ? totalCopiesInput : cols * rows, cols * rows);

  return (
    <div className="fixed inset-0 z-[940] flex items-center justify-center bg-black/75 backdrop-blur-[2px] p-4">
      <div className="w-full max-w-6xl h-[90vh] rounded-xl bg-[#1b1b20] border border-white/15 shadow-2xl flex flex-col overflow-hidden text-zinc-100">
        {/* Header */}
        <div className="px-5 py-3.5 bg-[#141418] border-b border-white/10 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-[#E5A93C]/15 border border-[#E5A93C]/40 flex items-center justify-center">
              <ImageIcon className="w-4 h-4 text-[#E5A93C]" />
            </div>
            <div>
              <h2 className="text-[14px] font-semibold leading-tight">
                Passport Photo Generator
              </h2>
              <p className="text-[10.5px] text-zinc-400">
                100% Offline Studio Workflow · Crop, P-Fix Retouch, One-Click BG Color &amp; 300 DPI Print Sheet
              </p>
            </div>
          </div>

          {/* Step pills */}
          <div className="hidden sm:flex items-center gap-1.5 text-[11px]">
            {(
              [
                { id: 'upload', label: '1. Upload' },
                { id: 'crop', label: '2. Crop & P-Fix' },
                { id: 'sheet', label: '3. Sheet & Save' },
              ] as Array<{ id: Step; label: string }>
            ).map((s) => {
              const isActive = step === s.id;
              const canJump = s.id === 'upload' || Boolean(sourceImg);
              return (
                <button
                  key={s.id}
                  type="button"
                  disabled={!canJump}
                  onClick={() => {
                    if (s.id === 'sheet') void goToSheetStep();
                    else setStep(s.id);
                  }}
                  className={`px-3 py-1 rounded-full font-medium transition-colors border ${
                    isActive
                      ? 'bg-[#E5A93C] text-[#0D0D0F] border-[#E5A93C]'
                      : canJump
                      ? 'bg-white/5 text-zinc-300 border-white/12 hover:bg-white/10'
                      : 'bg-transparent text-zinc-600 border-white/5 cursor-not-allowed'
                  }`}
                >
                  {s.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded text-zinc-400 hover:text-white hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Status Bar */}
        {statusNotice && (
          <div className="px-5 py-2 bg-emerald-500/12 border-b border-emerald-500/30 text-[11.5px] text-emerald-200 flex items-center justify-between shrink-0">
            <span className="flex items-center gap-2 truncate">
              <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              {statusNotice}
            </span>
            <button
              type="button"
              onClick={() => setStatusNotice(null)}
              className="text-emerald-300 hover:text-white ml-2"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Body */}
        {step === 'upload' && (
          <div className="flex-1 min-h-0 flex flex-col items-center justify-center p-8 bg-[#121216]">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                if (!dragOver) setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                const f = e.dataTransfer.files?.[0];
                if (f) void acceptPhotoFile(f);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`w-full max-w-xl rounded-2xl border-2 border-dashed p-12 flex flex-col items-center text-center cursor-pointer transition-all ${
                dragOver
                  ? 'border-[#E5A93C] bg-[#E5A93C]/10 scale-[1.01]'
                  : 'border-white/20 bg-[#18181f] hover:border-[#E5A93C]/70 hover:bg-[#1e1e27]'
              }`}
            >
              <div className="w-16 h-16 rounded-2xl bg-[#E5A93C]/15 border border-[#E5A93C]/35 flex items-center justify-center mb-5">
                <Upload className="w-8 h-8 text-[#E5A93C]" />
              </div>
              <h3 className="text-[18px] font-semibold text-white mb-1.5">
                Upload Portrait Photo
              </h3>
              <p className="text-[12.5px] text-zinc-400 max-w-sm leading-relaxed mb-6">
                Drag and drop a photo here, or click to browse. Supports{' '}
                <strong className="text-zinc-200">JPG, PNG, and WebP</strong>. Runs 100% offline with zero API calls.
              </p>
              <span className="px-5 py-2.5 rounded-lg bg-[#E5A93C] hover:bg-[#f0b951] text-[#0D0D0F] text-[12.5px] font-semibold transition-colors">
                Choose Photo from Computer
              </span>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void acceptPhotoFile(f);
                  e.target.value = '';
                }}
              />
            </div>

            <div className="mt-8 grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-2xl w-full text-center">
              {PASSPORT_PRESETS.slice(0, 4).map((p) => (
                <div key={p.id} className="rounded-lg border border-white/10 bg-[#18181f] px-3 py-2.5">
                  <div className="text-[11px] font-semibold text-zinc-200">{p.label}</div>
                  <div className="text-[10px] font-mono-tabular text-[#E5A93C] mt-0.5">{p.sublabel}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {step === 'crop' && (
          <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
            {/* Left Interactive Crop Stage */}
            <div className="flex-1 min-w-0 min-h-0 flex flex-col bg-[#0f0f13] p-5 items-center justify-center relative select-none">
              <div className="absolute top-3 left-4 flex items-center gap-2 text-[11px] text-zinc-400">
                <span className="font-mono-tabular px-2 py-0.5 rounded bg-white/8 text-zinc-200">
                  {cropDimsMm.widthMm.toFixed(1).replace(/\.0$/, '')} × {cropDimsMm.heightMm.toFixed(1).replace(/\.0$/, '')} mm · {activePhotoPxW}×{activePhotoPxH} px @ 300 DPI
                </span>
                <span className="hidden sm:inline">Drag to position head</span>
              </div>

              <div className="absolute top-3 right-4 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowGuides((v) => !v)}
                  className={`px-2.5 py-1 rounded text-[10.5px] font-medium border ${
                    showGuides
                      ? 'bg-[#E5A93C]/20 border-[#E5A93C]/50 text-[#E5A93C]'
                      : 'bg-white/5 border-white/12 text-zinc-400'
                  }`}
                >
                  Head Guides
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1);
                    setRotateDeg(0);
                    setPanX(0);
                    setPanY(0);
                  }}
                  className="p-1.5 rounded bg-white/5 hover:bg-white/10 border border-white/12 text-zinc-300"
                  title="Reset Crop & Straighten"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Live Aspect-Ratio Crop Frame */}
              <div
                onPointerDown={(e) => {
                  (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                  cropDragRef.current = {
                    startX: e.clientX,
                    startY: e.clientY,
                    origPanX: panX,
                    origPanY: panY,
                  };
                }}
                onPointerMove={(e) => {
                  const d = cropDragRef.current;
                  if (!d) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const dx = (e.clientX - d.startX) / Math.max(1, rect.width);
                  const dy = (e.clientY - d.startY) / Math.max(1, rect.height);
                  setPanX(Math.max(-0.8, Math.min(0.8, d.origPanX + dx)));
                  setPanY(Math.max(-0.8, Math.min(0.8, d.origPanY + dy)));
                }}
                onPointerUp={() => {
                  cropDragRef.current = null;
                }}
                style={{
                  aspectRatio: `${cropAspect}`,
                  height: cropAspect <= 1 ? 'min(62vh, 460px)' : 'auto',
                  width: cropAspect > 1 ? 'min(58vw, 480px)' : 'auto',
                  backgroundColor: selectedBgColor || '#FFFFFF',
                  boxShadow: '0 0 0 2px rgba(229,169,60,0.85), 0 25px 60px rgba(0,0,0,0.65)',
                }}
                className="relative overflow-hidden cursor-grab active:cursor-grabbing rounded-[2px]"
              >
                {(retouchedPreviewUrl || sourceUrl) && (
                  <img
                    src={retouchedPreviewUrl || sourceUrl || ''}
                    alt="Passport preview"
                    draggable={false}
                    className="w-full h-full object-cover pointer-events-none"
                    style={{
                      transform: `translate(${panX * 100}%, ${panY * 100}%) rotate(${rotateDeg}deg) scale(${zoom})`,
                      transformOrigin: 'center center',
                    }}
                  />
                )}

                {/* Head alignment guide lines (crown & eye level) */}
                {showGuides && (
                  <div className="absolute inset-0 pointer-events-none">
                    {/* Center vertical axis */}
                    <div className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 border-l border-dashed border-cyan-300/60" />
                    {/* Crown top guide (~8%) */}
                    <div className="absolute left-0 right-0 top-[9%] border-t border-dashed border-[#E5A93C]/85" />
                    <span className="absolute right-1.5 top-[9.5%] text-[8.5px] font-mono-tabular text-[#E5A93C] bg-black/55 px-1 rounded">
                      CROWN
                    </span>
                    {/* Eye-level band (~38%-46%) */}
                    <div className="absolute left-0 right-0 top-[40%] border-t border-dashed border-cyan-300/80" />
                    <span className="absolute right-1.5 top-[40.5%] text-[8.5px] font-mono-tabular text-cyan-200 bg-black/55 px-1 rounded">
                      EYES
                    </span>
                    {/* Chin reference guide (~76%) */}
                    <div className="absolute left-0 right-0 top-[76%] border-t border-dashed border-[#E5A93C]/65" />
                    {/* Soft oval face guide */}
                    <div
                      className="absolute left-1/2 top-[43%] -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/45"
                      style={{ width: '58%', height: '66%' }}
                    />
                  </div>
                )}

                {/* Border preview */}
                {activeBorder.px > 0 && (
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{ border: `${activeBorder.px}px solid ${activeBorder.color}` }}
                  />
                )}

                {/* Processing overlay with real-time progress bar & elapsed timer */}
                {(bgRemoving || isProcessingRetouch) && (
                  <div className="absolute inset-0 bg-black/55 backdrop-blur-[1px] flex flex-col items-center justify-center gap-2.5 text-white text-[11px] font-medium px-4">
                    <Loader2 className="w-5 h-5 animate-spin text-[#E5A93C]" />
                    <span className="text-center leading-tight">
                      {bgRemoving ? bgProgressMsg || 'Removing background…' : 'Applying retouch…'}
                    </span>
                    {bgRemoving && (
                      <div className="w-full max-w-[180px] space-y-1">
                        <div className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
                          <div
                            className="h-full bg-[#E5A93C] transition-all duration-150"
                            style={{ width: `${Math.max(6, Math.min(100, bgProgressPct || 12))}%` }}
                          />
                        </div>
                        <div className="flex justify-between text-[9.5px] font-mono-tabular text-zinc-300">
                          <span>{Math.round(bgProgressPct || 0)}%</span>
                          <span>{bgElapsedSec.toFixed(1)}s</span>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Zoom & Straighten Bar */}
              <div className="mt-5 w-full max-w-md grid grid-cols-2 gap-4 bg-[#18181f] border border-white/10 rounded-lg px-4 py-2.5">
                <label className="block">
                  <div className="flex justify-between text-[10.5px] text-zinc-400 mb-1">
                    <span>Zoom</span>
                    <span className="font-mono-tabular text-zinc-200">{Math.round(zoom * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.7}
                    max={2.6}
                    step={0.02}
                    value={zoom}
                    onChange={(e) => setZoom(Number(e.target.value))}
                    className="w-full studio-slider"
                  />
                </label>
                <label className="block">
                  <div className="flex justify-between text-[10.5px] text-zinc-400 mb-1">
                    <span>Straighten</span>
                    <span className="font-mono-tabular text-zinc-200">{rotateDeg.toFixed(1)}°</span>
                  </div>
                  <input
                    type="range"
                    min={-15}
                    max={15}
                    step={0.5}
                    value={rotateDeg}
                    onChange={(e) => setRotateDeg(Number(e.target.value))}
                    className="w-full studio-slider"
                  />
                </label>
              </div>
            </div>

            {/* Right Controls Panel */}
            <div className="w-full lg:w-[360px] shrink-0 bg-[#17171c] border-t lg:border-t-0 lg:border-l border-white/10 overflow-y-auto p-4 space-y-4">
              {/* Size Presets */}
              <section className="rounded-lg border border-white/10 bg-[#121216] p-3">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-300 mb-2">
                  Passport Size Preset
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  {PASSPORT_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setSizePresetId(preset.id)}
                      className={`flex items-center justify-between px-2.5 py-1.5 rounded border text-left text-[11px] transition-colors ${
                        sizePresetId === preset.id
                          ? 'bg-[#E5A93C]/15 border-[#E5A93C] text-white'
                          : 'bg-white/5 border-white/10 text-zinc-300 hover:bg-white/10'
                      }`}
                    >
                      <span className="font-medium">{preset.label}</span>
                      <span className="font-mono-tabular text-[10px] text-[#E5A93C]">{preset.sublabel}</span>
                    </button>
                  ))}
                </div>
                {sizePresetId === 'custom' && (
                  <div className="mt-2.5 grid grid-cols-3 gap-2">
                    <label>
                      <span className="text-[10px] text-zinc-400 block mb-0.5">Width</span>
                      <input
                        type="number"
                        step="0.1"
                        value={customWidthVal}
                        onChange={(e) => setCustomWidthVal(Number(e.target.value) || 35)}
                        className="w-full px-2 py-1 text-[11px] font-mono-tabular bg-[#1a1a22] border border-white/15 rounded text-white"
                      />
                    </label>
                    <label>
                      <span className="text-[10px] text-zinc-400 block mb-0.5">Height</span>
                      <input
                        type="number"
                        step="0.1"
                        value={customHeightVal}
                        onChange={(e) => setCustomHeightVal(Number(e.target.value) || 45)}
                        className="w-full px-2 py-1 text-[11px] font-mono-tabular bg-[#1a1a22] border border-white/15 rounded text-white"
                      />
                    </label>
                    <label>
                      <span className="text-[10px] text-zinc-400 block mb-0.5">Unit</span>
                      <select
                        value={customUnit}
                        onChange={(e) => setCustomUnit(e.target.value as SizeUnit)}
                        className="w-full px-1.5 py-1 text-[11px] bg-[#1a1a22] border border-white/15 rounded text-white"
                      >
                        <option value="mm">mm</option>
                        <option value="in">in</option>
                      </select>
                    </label>
                  </div>
                )}
              </section>

              {/* One-Click Fast AI BG Color Change */}
              <section className="rounded-lg border border-white/10 bg-[#121216] p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
                    <Sparkles className="w-3.5 h-3.5 text-[#E5A93C]" />
                    Fast AI BG Color
                  </span>
                  {bgMaskUrl && (
                    <button
                      type="button"
                      disabled={bgRemoving}
                      onClick={() => void runBgRemovalPass(1280)}
                      title="Re-run background detection at higher resolution for difficult hair edges"
                      className="text-[9.5px] font-medium px-1.5 py-0.5 rounded bg-white/8 hover:bg-white/15 border border-white/12 text-[#E5A93C] disabled:opacity-40"
                    >
                      HD Re-Cut
                    </button>
                  )}
                </div>
                {bgEngineDetail && (
                  <div className="text-[9.5px] font-mono-tabular text-emerald-400">
                    Mask cached · {bgEngineDetail}
                  </div>
                )}
                <div className="grid grid-cols-3 gap-1.5">
                  {BG_COLOR_SWATCHES.map((sw) => {
                    const active = selectedBgColor === sw.color;
                    return (
                      <button
                        key={sw.id}
                        type="button"
                        disabled={bgRemoving}
                        onClick={() => void handleSelectBgColor(sw.color)}
                        className={`flex items-center gap-1.5 px-2 py-1.5 rounded border text-[10.5px] transition-colors ${
                          active
                            ? 'border-[#E5A93C] bg-[#E5A93C]/15 text-white'
                            : 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
                        }`}
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-sm border border-white/30 shrink-0"
                          style={{ backgroundColor: sw.color || 'transparent' }}
                        />
                        <span className="truncate">{sw.label}</span>
                      </button>
                    );
                  })}
                  <label className="flex items-center gap-1.5 px-2 py-1.5 rounded border border-white/10 bg-white/5 hover:bg-white/10 text-[10.5px] text-zinc-300 cursor-pointer">
                    <input
                      type="color"
                      value={customBgHex}
                      onChange={(e) => {
                        setCustomBgHex(e.target.value);
                        void handleSelectBgColor(e.target.value);
                      }}
                      className="w-4 h-4 p-0 border-0 bg-transparent cursor-pointer shrink-0"
                    />
                    <span className="truncate">Custom</span>
                  </label>
                </div>

                {/* Instant 0ms Edge Refinement Sliders when mask is cached */}
                {bgMaskImg && selectedBgColor && (
                  <div className="pt-2 border-t border-white/10 space-y-2">
                    <label className="block">
                      <div className="flex justify-between text-[10px] text-zinc-400 mb-0.5">
                        <span>Edge Smooth (Hair Feather)</span>
                        <span className="font-mono-tabular text-zinc-200">{edgeFeather.toFixed(1)} px</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={4}
                        step={0.2}
                        value={edgeFeather}
                        onChange={(e) => setEdgeFeather(Number(e.target.value))}
                        className="w-full studio-slider"
                      />
                    </label>
                    <label className="block">
                      <div className="flex justify-between text-[10px] text-zinc-400 mb-0.5">
                        <span>Edge Trim / Expand</span>
                        <span className="font-mono-tabular text-zinc-200">
                          {edgeShift > 0 ? `+${edgeShift}` : edgeShift}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-8}
                        max={8}
                        step={1}
                        value={edgeShift}
                        onChange={(e) => setEdgeShift(Number(e.target.value))}
                        className="w-full studio-slider"
                      />
                    </label>
                  </div>
                )}
              </section>

              {/* Built-in P-Fix Retouch */}
              <section className="rounded-lg border border-white/10 bg-[#121216] p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
                    <Sliders className="w-3.5 h-3.5 text-[#E5A93C]" />
                    Built-in P-Fix Retouch
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setExposure(0);
                      setContrast(0);
                      setWarmth(0);
                      setSkinSmooth(0);
                      setSharpen(0);
                    }}
                    className="text-[10px] text-zinc-400 hover:text-[#E5A93C]"
                  >
                    Reset
                  </button>
                </div>

                {[
                  { label: 'Exposure', val: exposure, set: setExposure, min: -2, max: 2, step: 0.05, fmt: (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}` },
                  { label: 'Contrast', val: contrast, set: setContrast, min: -50, max: 50, step: 1, fmt: (v: number) => `${v >= 0 ? '+' : ''}${v}` },
                  { label: 'Warmth / Temp', val: warmth, set: setWarmth, min: -50, max: 50, step: 1, fmt: (v: number) => `${v >= 0 ? '+' : ''}${v}` },
                  { label: 'Skin Smoothing', val: skinSmooth, set: setSkinSmooth, min: 0, max: 100, step: 1, fmt: (v: number) => `${v}%` },
                  { label: 'Sharpen', val: sharpen, set: setSharpen, min: 0, max: 100, step: 1, fmt: (v: number) => `${v}%` },
                ].map((s) => (
                  <label key={s.label} className="block">
                    <div className="flex justify-between text-[10.5px] text-zinc-400 mb-1">
                      <span>{s.label}</span>
                      <span className="font-mono-tabular text-zinc-200">{s.fmt(s.val)}</span>
                    </div>
                    <input
                      type="range"
                      min={s.min}
                      max={s.max}
                      step={s.step}
                      value={s.val}
                      onChange={(e) => s.set(Number(e.target.value))}
                      className="w-full studio-slider"
                    />
                  </label>
                ))}
              </section>

              {/* Cutting Border Stroke */}
              <section className="rounded-lg border border-white/10 bg-[#121216] p-3">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-300 mb-2">
                  Cutting Border Stroke
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {BORDER_OPTIONS.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setBorderId(b.id)}
                      className={`px-2 py-1.5 rounded border text-[10.5px] transition-colors ${
                        borderId === b.id
                          ? 'bg-[#E5A93C]/15 border-[#E5A93C] text-white'
                          : 'bg-white/5 border-white/10 text-zinc-300 hover:bg-white/10'
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
              </section>
            </div>
          </div>
        )}

        {step === 'sheet' && (
          <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
            {/* Live Print Sheet Preview */}
            <div className="flex-1 min-w-0 min-h-0 flex flex-col items-center justify-center bg-[#0f0f13] p-6 relative">
              <div className="absolute top-3 left-4 right-4 flex flex-wrap items-center gap-1.5 text-[10.5px] font-mono-tabular text-zinc-300">
                <span className="px-2 py-0.5 rounded bg-white/8">
                  Sheet: {sheetDimsIn.widthIn.toFixed(2).replace(/\.00$/, '')} × {sheetDimsIn.heightIn.toFixed(2).replace(/\.00$/, '')} in ({Math.round(sheetDimsIn.widthIn * MM_PER_INCH)}×{Math.round(sheetDimsIn.heightIn * MM_PER_INCH)} mm) @ {PRINT_DPI} DPI
                </span>
                <span className="px-2 py-0.5 rounded bg-[#E5A93C]/15 text-[#E5A93C]">
                  {actualCopies} Copies ({cols}×{rows})
                </span>
                <span className={`px-2 py-0.5 rounded ${activeSheetLayout.overflowsSheet ? 'bg-rose-500/20 text-rose-300' : activeSheetLayout.overflowsMargin ? 'bg-amber-500/20 text-amber-300' : 'bg-sky-500/15 text-sky-300'}`}>
                  Margin L/R {activeSheetLayout.marginLeftMm.toFixed(1)}/{activeSheetLayout.marginRightMm.toFixed(1)} · T/B {activeSheetLayout.marginTopMm.toFixed(1)}/{activeSheetLayout.marginBottomMm.toFixed(1)} mm
                </span>
              </div>

              {sheetPreviewUrl ? (
                <img
                  src={sheetPreviewUrl}
                  alt="Print sheet preview"
                  className="max-w-full max-h-[66vh] mt-6 object-contain rounded-[2px] shadow-2xl border border-white/15 bg-white"
                />
              ) : (
                <div className="flex items-center gap-2 text-zinc-400 text-[12px]">
                  <Loader2 className="w-4 h-4 animate-spin text-[#E5A93C]" />
                  Rendering live sheet preview…
                </div>
              )}

              {(activeSheetLayout.overflowsSheet || activeSheetLayout.overflowsMargin) && (
                <div className="mt-2.5 text-[10.5px] text-amber-300 bg-amber-500/10 border border-amber-500/30 px-3 py-1 rounded">
                  {activeSheetLayout.overflowsSheet
                    ? `Current ${cols}×${rows} grid exceeds paper size at exact ${cropDimsMm.widthMm.toFixed(0)}×${cropDimsMm.heightMm.toFixed(0)} mm. Click "Auto-Fit Max" (${maxFitNow.cols}×${maxFitNow.rows}).`
                    : `Grid is wider/taller than the ${marginMm.toFixed(1)} mm safe margin — gap tightened automatically to preserve exact photo size.`}
                </div>
              )}
            </div>

            {/* Right Paper & Grid Setup */}
            <div className="w-full lg:w-[390px] shrink-0 bg-[#17171c] border-t lg:border-t-0 lg:border-l border-white/10 overflow-y-auto p-4 space-y-3.5">
              {/* Studio Paper Presets */}
              <section className="rounded-lg border border-white/10 bg-[#121216] p-3">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
                    <Grid className="w-3.5 h-3.5 text-[#E5A93C]" />
                    Paper Presets (300 DPI)
                  </span>
                  <button
                    type="button"
                    onClick={handleFlipPaperOrientation}
                    title="Swap Portrait / Landscape sheet orientation"
                    className="flex items-center gap-1 px-2 py-0.5 rounded bg-white/8 hover:bg-white/15 border border-white/12 text-[10px] text-zinc-200"
                  >
                    <ArrowLeftRight className="w-3 h-3 text-[#E5A93C]" />
                    {sheetDimsIn.widthIn >= sheetDimsIn.heightIn ? 'Landscape' : 'Portrait'}
                  </button>
                </div>
                <div className="space-y-1.5">
                  {PAPER_PRESETS.map((paper) => {
                    const fit = computeMaxGrid(
                      paper.widthIn,
                      paper.heightIn,
                      cropDimsMm.widthMm,
                      cropDimsMm.heightMm,
                      marginMm,
                      gapMm
                    );
                    return (
                      <button
                        key={paper.id}
                        type="button"
                        onClick={() => handleSelectPaperPreset(paper)}
                        className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded border text-[11px] transition-colors ${
                          paperPresetId === paper.id
                            ? 'bg-[#E5A93C]/15 border-[#E5A93C] text-white'
                            : 'bg-white/5 border-white/10 text-zinc-300 hover:bg-white/10'
                        }`}
                      >
                        <span className="font-medium">{paper.label}</span>
                        <span className="text-[10px] font-mono-tabular text-[#E5A93C]">
                          Max {fit.total} ({fit.cols}×{fit.rows})
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Custom Sheet Size */}
              <section className="rounded-lg border border-white/10 bg-[#121216] p-3">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-300 mb-2">
                  Custom Sheet Size
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <label>
                    <span className="text-[10px] text-zinc-400 block mb-0.5">Width</span>
                    <input
                      type="number"
                      step="0.1"
                      min={2}
                      value={sheetWVal}
                      onChange={(e) => {
                        setPaperPresetId('custom');
                        setSheetWVal(Number(e.target.value) || 6);
                      }}
                      className="w-full px-2 py-1 text-[11.5px] font-mono-tabular bg-[#1a1a22] border border-white/15 rounded text-white"
                    />
                  </label>
                  <label>
                    <span className="text-[10px] text-zinc-400 block mb-0.5">Height</span>
                    <input
                      type="number"
                      step="0.1"
                      min={2}
                      value={sheetHVal}
                      onChange={(e) => {
                        setPaperPresetId('custom');
                        setSheetHVal(Number(e.target.value) || 4);
                      }}
                      className="w-full px-2 py-1 text-[11.5px] font-mono-tabular bg-[#1a1a22] border border-white/15 rounded text-white"
                    />
                  </label>
                  <label>
                    <span className="text-[10px] text-zinc-400 block mb-0.5">Unit</span>
                    <select
                      value={sheetUnit}
                      onChange={(e) => {
                        const next = e.target.value as SizeUnit;
                        if (next !== sheetUnit) {
                          if (next === 'mm') {
                            setSheetWVal(Number((sheetWVal * MM_PER_INCH).toFixed(1)));
                            setSheetHVal(Number((sheetHVal * MM_PER_INCH).toFixed(1)));
                          } else {
                            setSheetWVal(Number((sheetWVal / MM_PER_INCH).toFixed(2)));
                            setSheetHVal(Number((sheetHVal / MM_PER_INCH).toFixed(2)));
                          }
                          setSheetUnit(next);
                        }
                      }}
                      className="w-full px-1.5 py-1 text-[11.5px] bg-[#1a1a22] border border-white/15 rounded text-white"
                    >
                      <option value="in">inches</option>
                      <option value="mm">mm</option>
                    </select>
                  </label>
                </div>
              </section>

              {/* Grid, Margin & Cutting Controls */}
              <section className="rounded-lg border border-white/10 bg-[#121216] p-3 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
                    Margin, Grid &amp; Cutting
                  </span>
                  <button
                    type="button"
                    onClick={() => handleAutoFitMax()}
                    className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#E5A93C]/20 hover:bg-[#E5A93C]/30 border border-[#E5A93C]/50 text-[10px] font-semibold text-[#E5A93C]"
                  >
                    <Maximize2 className="w-3 h-3" />
                    Auto-Fit Max ({maxFitNow.total})
                  </button>
                </div>

                {/* Inner Sheet Margin Slider */}
                <label className="block">
                  <div className="flex justify-between text-[10.5px] text-zinc-300 mb-1">
                    <span>Inner Sheet Margin</span>
                    <span className="font-mono-tabular text-[#E5A93C]">{marginMm.toFixed(1)} mm</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={15}
                    step={0.5}
                    value={marginMm}
                    onChange={(e) => setMarginMm(Number(e.target.value))}
                    className="w-full studio-slider"
                  />
                </label>

                {/* Gap / Spacing Slider */}
                <label className="block">
                  <div className="flex justify-between text-[10.5px] text-zinc-300 mb-1">
                    <span>Gap Between Photos</span>
                    <span className="font-mono-tabular text-zinc-200">{gapMm.toFixed(1)} mm</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={8}
                    step={0.5}
                    value={gapMm}
                    onChange={(e) => setGapMm(Number(e.target.value))}
                    className="w-full studio-slider"
                  />
                </label>

                {/* Alignment Toggle */}
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSheetAlign('center')}
                    className={`px-2 py-1 rounded text-[10.5px] font-medium border ${
                      sheetAlign === 'center'
                        ? 'bg-[#E5A93C] text-[#0D0D0F] border-[#E5A93C]'
                        : 'bg-white/5 text-zinc-300 border-white/12 hover:bg-white/10'
                    }`}
                  >
                    Center Balanced
                  </button>
                  <button
                    type="button"
                    onClick={() => setSheetAlign('top-left')}
                    className={`px-2 py-1 rounded text-[10.5px] font-medium border ${
                      sheetAlign === 'top-left'
                        ? 'bg-[#E5A93C] text-[#0D0D0F] border-[#E5A93C]'
                        : 'bg-white/5 text-zinc-300 border-white/12 hover:bg-white/10'
                    }`}
                  >
                    Top-Left Margin
                  </button>
                </div>

                <label className="block">
                  <span className="text-[10.5px] text-zinc-400 block mb-1">
                    Total Photos Needed (Auto-calculates Grid)
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={totalCopiesInput}
                    onChange={(e) => handleTotalCopiesChange(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 text-[12px] font-mono-tabular bg-[#1a1a22] border border-white/15 rounded text-white"
                  />
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <label>
                    <span className="text-[10px] text-zinc-400 block mb-0.5">Columns</span>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={cols}
                      onChange={(e) => {
                        const c = Math.max(1, Math.min(30, Number(e.target.value) || 1));
                        setCols(c);
                        setTotalCopiesInput(c * rows);
                      }}
                      className="w-full px-2 py-1 text-[11.5px] font-mono-tabular bg-[#1a1a22] border border-white/15 rounded text-white"
                    />
                  </label>
                  <label>
                    <span className="text-[10px] text-zinc-400 block mb-0.5">Rows</span>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={rows}
                      onChange={(e) => {
                        const r = Math.max(1, Math.min(30, Number(e.target.value) || 1));
                        setRows(r);
                        setTotalCopiesInput(cols * r);
                      }}
                      className="w-full px-2 py-1 text-[11.5px] font-mono-tabular bg-[#1a1a22] border border-white/15 rounded text-white"
                    />
                  </label>
                </div>

                <div className="space-y-1.5 pt-0.5">
                  <label className="flex items-center gap-2 text-[11px] text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showCutMarks}
                      onChange={(e) => setShowCutMarks(e.target.checked)}
                      className="accent-[#E5A93C]"
                    />
                    <Scissors className="w-3.5 h-3.5 text-[#E5A93C]" />
                    Add subtle corner cut marks
                  </label>
                  <label className="flex items-center gap-2 text-[11px] text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showMarginGuide}
                      onChange={(e) => setShowMarginGuide(e.target.checked)}
                      className="accent-sky-400"
                    />
                    Show margin guide (preview only)
                  </label>
                </div>
              </section>

              {/* Save & Export Actions */}
              <section className="space-y-2 pt-1">
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() => void handleExportPrintSheet()}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#E5A93C] hover:bg-[#f0b951] text-[#0D0D0F] text-[12.5px] font-semibold transition-colors disabled:opacity-50"
                >
                  {isExporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                  Save Print Sheet (300 DPI JPG)
                </button>
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() => void handleExportSinglePassport()}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-white/15 bg-white/8 hover:bg-white/14 text-zinc-100 text-[12px] font-medium transition-colors disabled:opacity-50"
                >
                  <ImageIcon className="w-4 h-4 text-[#E5A93C]" />
                  Save Single Passport Photo (300 DPI JPG)
                </button>
                {onOpenInStudio && (
                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={() => void handleOpenInStudioWorkspace()}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-[#E5A93C]/45 bg-[#E5A93C]/12 hover:bg-[#E5A93C]/22 text-[#E5A93C] text-[12px] font-medium transition-colors disabled:opacity-50"
                  >
                    <Layers className="w-4 h-4" />
                    Open in Studio Workspace (PSD)
                  </button>
                )}
              </section>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="px-5 py-3 bg-[#141418] border-t border-white/10 flex items-center justify-between shrink-0">
          {step === 'upload' ? (
            <>
              <span className="text-[11px] text-zinc-400">
                Upload a clear front-facing portrait for best results
              </span>
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-1.5 text-[12px] rounded border border-white/15 text-zinc-300 hover:bg-white/10"
              >
                Close
              </button>
            </>
          ) : step === 'crop' ? (
            <>
              <button
                type="button"
                onClick={() => setStep('upload')}
                className="flex items-center gap-1.5 px-3 py-1.5 text-[12px] rounded border border-white/15 text-zinc-300 hover:bg-white/10"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Change Photo
              </button>
              <button
                type="button"
                disabled={bgRemoving || isProcessingRetouch}
                onClick={() => void goToSheetStep()}
                className="flex items-center gap-1.5 px-4 py-1.5 text-[12px] font-semibold rounded bg-[#E5A93C] hover:bg-[#f0b951] text-[#0D0D0F] disabled:opacity-45"
              >
                Next: Choose Sheet &amp; Grid
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setStep('crop')}
                className="flex items-center gap-1.5 px-3 py-1.5 text-[12px] rounded border border-white/15 text-zinc-300 hover:bg-white/10"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Crop &amp; P-Fix
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-1.5 text-[12px] font-medium rounded border border-white/15 text-zinc-200 hover:bg-white/10"
              >
                Done
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
