import React, { useState } from 'react';
import { readPsd } from 'ag-psd';
import { PDFDocument } from 'pdf-lib';
import JSZip from 'jszip';
import {
  CheckCircle2,
  FileImage,
  FileText,
  FolderOpen,
  FolderOutput,
  Layers,
  Loader2,
  X,
} from 'lucide-react';
import {
  canvasToJpegWithDpi,
  naturalSortNames,
  readJpegDpi,
  resizeImageBytesToDpi,
} from '../utils/jpegDpi';

interface PdfConverterModalProps {
  open: boolean;
  onClose: () => void;
}

type SourceMode = 'psds' | 'jpgs';

interface ConversionSummary {
  mode: SourceMode;
  totalProcessed: number;
  jpgCount: number;
  resizedCount: number;
  pdfPages: number;
  pdfSizeBytes: number;
  outputDir: string | null;
  pdfFilePath: string | null;
  pdfFileName: string;
  isWebZip: boolean;
}

function sanitizePdfBaseName(raw: string): string {
  const stripped = (raw || '')
    .trim()
    .replace(/\.pdf$/i, '')
    .replace(/[<>:"/\\|?*\u0000-\u001F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return stripped || 'Album Work';
}

function joinPath(base: string, ...parts: string[]): string {
  const sep = base.includes('\\') ? '\\' : '/';
  const cleanBase = base.replace(/[\\/]+$/, '');
  return [cleanBase, ...parts.map((p) => p.replace(/^[\\/]+|[\\/]+$/g, ''))].join(sep);
}

function stripExt(name: string): string {
  return name.replace(/\.[^.]+$/, '');
}

async function renderPsdBytesToJpg(
  psdBytes: Uint8Array
): Promise<{ jpeg: Uint8Array; dpi: number; width: number; height: number }> {
  const plainCopy = new Uint8Array(psdBytes.byteLength);
  plainCopy.set(psdBytes);
  const psd = readPsd(plainCopy.buffer, {
    skipLayerImageData: false,
    skipCompositeImageData: false,
  });
  const dpiRaw = psd.imageResources?.resolutionInfo?.horizontalResolution;
  const dpi =
    typeof dpiRaw === 'number' && Number.isFinite(dpiRaw) && dpiRaw >= 36 && dpiRaw <= 2400
      ? Math.round(dpiRaw)
      : 300;
  const width = Math.max(1, psd.width || 1200);
  const height = Math.max(1, psd.height || 800);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  if (psd.canvas) {
    ctx.drawImage(psd.canvas as HTMLCanvasElement, 0, 0, width, height);
  } else if (Array.isArray(psd.children)) {
    // Fallback: composite top-level visible layers if composite canvas was omitted
    const drawLayers = (layers: typeof psd.children) => {
      if (!layers) return;
      for (const layer of layers) {
        if (layer.hidden) continue;
        if (layer.children?.length) {
          drawLayers(layer.children);
        } else if (layer.canvas) {
          ctx.save();
          ctx.globalAlpha = typeof layer.opacity === 'number' ? layer.opacity : 1;
          ctx.drawImage(
            layer.canvas as HTMLCanvasElement,
            layer.left || 0,
            layer.top || 0
          );
          ctx.restore();
        }
      }
    };
    drawLayers(psd.children);
  }

  const jpeg = await canvasToJpegWithDpi(canvas, dpi, 0.94);
  canvas.width = 0;
  canvas.height = 0;
  return { jpeg, dpi, width, height };
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const PdfConverterModal: React.FC<PdfConverterModalProps> = ({ open, onClose }) => {
  const [sourceMode, setSourceMode] = useState<SourceMode>('psds');
  const [selectedFolderPath, setSelectedFolderPath] = useState<string>('');
  const [pdfFileName, setPdfFileName] = useState<string>('Album Work');
  const [webFiles, setWebFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [activeStage, setActiveStage] = useState<1 | 2 | 3>(1);
  const [progressText, setProgressText] = useState('');
  const [progressDone, setProgressDone] = useState(0);
  const [progressTotal, setProgressTotal] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [summary, setSummary] = useState<ConversionSummary | null>(null);

  if (!open) return null;

  const isElectron = Boolean(window.rapidElectron?.openFolderDialog && window.rapidElectron?.saveBinary && window.rapidElectron?.listFiles && window.rapidElectron?.readFile);

  const handlePickSourceFolder = async () => {
    setErrorMsg(null);
    setSummary(null);

    if (isElectron && window.rapidElectron?.openFolderDialog) {
      const picked = await window.rapidElectron.openFolderDialog({
        title:
          sourceMode === 'psds'
            ? 'Select PSDs Folder for PDF Conversion'
            : 'Select JPGs Folder for PDF Conversion',
        memoryKey: `pdf-converter-${sourceMode}`,
      });
      if (!picked) return;
      setSelectedFolderPath(picked);
      setWebFiles([]);

      // Auto-detect PSD vs JPG folder cleanly
      if (window.rapidElectron.listFiles) {
        const psds = await window.rapidElectron.listFiles(picked, ['.psd']);
        const jpgs = await window.rapidElectron.listFiles(picked, ['.jpg', '.jpeg']);
        if (psds.length > 0 && jpgs.length === 0) setSourceMode('psds');
        else if (jpgs.length > 0 && psds.length === 0) setSourceMode('jpgs');
      }
      return;
    }

    // Web preview fallback: pick files from a folder via showDirectoryPicker or input
    const w = window as Window & {
      showDirectoryPicker?: (opts?: { mode?: string }) => Promise<FileSystemDirectoryHandle>;
    };
    if (typeof w.showDirectoryPicker === 'function') {
      try {
        const handle = await w.showDirectoryPicker({ mode: 'readwrite' });
        const picked: File[] = [];
        for await (const [, entry] of (handle as unknown as {
          entries: () => AsyncIterable<[string, FileSystemHandle]>;
        }).entries()) {
          if (entry.kind === 'file') {
            const f = await (entry as FileSystemFileHandle).getFile();
            if (/\.(psd|jpe?g)$/i.test(f.name)) picked.push(f);
          }
        }
        picked.sort((a, b) => naturalSortNames(a.name, b.name));
        setSelectedFolderPath(handle.name);
        setWebFiles(picked);
        const hasPsd = picked.some((f) => /\.psd$/i.test(f.name));
        const hasJpg = picked.some((f) => /\.jpe?g$/i.test(f.name));
        if (hasPsd && !hasJpg) setSourceMode('psds');
        else if (hasJpg && !hasPsd) setSourceMode('jpgs');
        return;
      } catch {
        // user canceled
        return;
      }
    }

    // Final fallback file selector
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = '.psd,.jpg,.jpeg';
    input.onchange = () => {
      const files = Array.from(input.files || []).sort((a, b) => naturalSortNames(a.name, b.name));
      if (files.length === 0) return;
      setSelectedFolderPath(`${files.length} selected file(s)`);
      setWebFiles(files);
      const hasPsd = files.some((f) => /\.psd$/i.test(f.name));
      const hasJpg = files.some((f) => /\.jpe?g$/i.test(f.name));
      if (hasPsd && !hasJpg) setSourceMode('psds');
      else if (hasJpg && !hasPsd) setSourceMode('jpgs');
    };
    input.click();
  };

  const handleRunConversion = async () => {
    setErrorMsg(null);
    setSummary(null);

    if (!selectedFolderPath) {
      setErrorMsg('Please select a source PSDs or JPGs folder first.');
      return;
    }

    setBusy(true);
    setActiveStage(sourceMode === 'psds' ? 1 : 2);
    setProgressDone(0);
    setProgressTotal(1);

    const yieldUi = () => new Promise<void>((r) => setTimeout(r, 0));

    try {
      let jpgCount = 0;
      let resizedCount = 0;
      let pdfPages = 0;

      if (
        isElectron &&
        window.rapidElectron?.listFiles &&
        window.rapidElectron?.readFile &&
        window.rapidElectron?.saveBinary
      ) {
        const safeBase = sanitizePdfBaseName(pdfFileName);
        const outPdfName = `${safeBase}.pdf`;
        const jpgsDir =
          sourceMode === 'psds' ? joinPath(selectedFolderPath, 'Jpgs') : selectedFolderPath;
        const resizedDir = joinPath(jpgsDir, 'Resized');
        const pdfPath = joinPath(resizedDir, outPdfName);

        // ─── STAGE 1: PSDs → Full-Res Original-DPI JPGs (one by one, free memory after each) ───
        const dpiByBase = new Map<string, number>();
        if (sourceMode === 'psds') {
          const psdEntries = await window.rapidElectron.listFiles(selectedFolderPath, ['.psd']);
          if (psdEntries.length === 0) {
            throw new Error('No .psd files found in the selected folder.');
          }
          setActiveStage(1);
          setProgressTotal(psdEntries.length);

          for (let i = 0; i < psdEntries.length; i++) {
            const item = psdEntries[i];
            const base = stripExt(item.name);
            setProgressText(`Stage 1/3 · Converting ${item.name} → Full-Res JPG…`);
            setProgressDone(i);
            const readRes = await window.rapidElectron.readFile(item.path);
            if (!readRes.ok || !readRes.data) {
              throw new Error(`Could not read "${item.name}": ${readRes.error || 'unknown error'}`);
            }
            const converted = await renderPsdBytesToJpg(readRes.data);
            dpiByBase.set(base.toLowerCase(), converted.dpi);
            const jpgOutPath = joinPath(jpgsDir, `${base}.jpg`);
            const savedFull = await window.rapidElectron.saveBinary(jpgOutPath, converted.jpeg);
            if (!savedFull.ok) {
              throw new Error(`Failed to save "${base}.jpg": ${savedFull.error || ''}`);
            }
            jpgCount++;
            setProgressDone(i + 1);
            await yieldUi();
          }
        }

        // ─── STAGE 2: Full-Res JPGs → 120 DPI Resized (strictly AFTER Stage 1 completes) ───
        const jpgEntries = await window.rapidElectron.listFiles(jpgsDir, ['.jpg', '.jpeg']);
        if (jpgEntries.length === 0) {
          throw new Error('No .jpg/.jpeg files found to resize.');
        }
        setActiveStage(2);
        setProgressTotal(jpgEntries.length);
        const resizedFiles: Array<{ name: string; path: string }> = [];

        for (let i = 0; i < jpgEntries.length; i++) {
          const item = jpgEntries[i];
          const base = stripExt(item.name);
          setProgressText(`Stage 2/3 · Resizing ${item.name} → 120 DPI…`);
          setProgressDone(i);
          const readRes = await window.rapidElectron.readFile(item.path);
          if (!readRes.ok || !readRes.data) {
            throw new Error(`Could not read "${item.name}": ${readRes.error || 'unknown error'}`);
          }
          const origDpi = dpiByBase.get(base.toLowerCase()) ?? readJpegDpi(readRes.data, 300);
          const resized = await resizeImageBytesToDpi(readRes.data, 'image/jpeg', origDpi, 120, 0.84);
          const resizedOutPath = joinPath(resizedDir, `${base}.jpg`);
          const savedResized = await window.rapidElectron.saveBinary(resizedOutPath, resized.jpeg);
          if (!savedResized.ok) {
            throw new Error(`Failed to save resized "${base}.jpg": ${savedResized.error || ''}`);
          }
          resizedFiles.push({ name: `${base}.jpg`, path: resizedOutPath });
          resizedCount++;
          setProgressDone(i + 1);
          await yieldUi();
        }

        // ─── STAGE 3: 120 DPI Resized JPGs → Album_Proof.pdf (strictly AFTER Stage 2 completes) ───
        setActiveStage(3);
        setProgressTotal(resizedFiles.length + 1);
        const pdfDoc = await PDFDocument.create();

        for (let i = 0; i < resizedFiles.length; i++) {
          const rf = resizedFiles[i];
          setProgressText(`Stage 3/3 · Adding ${rf.name} to ${outPdfName}…`);
          setProgressDone(i);
          const readRes = await window.rapidElectron.readFile(rf.path);
          if (!readRes.ok || !readRes.data) {
            throw new Error(`Could not read resized "${rf.name}"`);
          }
          const embeddedImg = await pdfDoc.embedJpg(readRes.data);
          const pageW = (embeddedImg.width / 120) * 72;
          const pageH = (embeddedImg.height / 120) * 72;
          const page = pdfDoc.addPage([pageW, pageH]);
          page.drawImage(embeddedImg, { x: 0, y: 0, width: pageW, height: pageH });
          pdfPages++;
          await yieldUi();
        }

        setProgressText(`Stage 3/3 · Saving ${outPdfName}…`);
        setProgressDone(resizedFiles.length);
        const pdfBytes = await pdfDoc.save();
        const savedPdf = await window.rapidElectron.saveBinary(pdfPath, pdfBytes);
        if (!savedPdf.ok) {
          throw new Error(`Failed to save ${outPdfName}: ${savedPdf.error || ''}`);
        }
        setProgressDone(resizedFiles.length + 1);

        setSummary({
          mode: sourceMode,
          totalProcessed: resizedFiles.length,
          jpgCount,
          resizedCount,
          pdfPages,
          pdfSizeBytes: pdfBytes.byteLength,
          outputDir: resizedDir,
          pdfFilePath: pdfPath,
          pdfFileName: outPdfName,
          isWebZip: false,
        });
      } else {
        // Web preview fallback: strict 3 sequential stages into structured ZIP
        const filtered = webFiles
          .filter((f) =>
            sourceMode === 'psds' ? /\.psd$/i.test(f.name) : /\.jpe?g$/i.test(f.name)
          )
          .sort((a, b) => naturalSortNames(a.name, b.name));

        if (filtered.length === 0) {
          throw new Error(
            sourceMode === 'psds'
              ? 'No .psd files selected.'
              : 'No .jpg/.jpeg files selected.'
          );
        }

        const zip = new JSZip();
        const stage1Items: Array<{ base: string; bytes: Uint8Array; dpi: number }> = [];

        // STAGE 1: PSDs → Full-Res JPGs
        if (sourceMode === 'psds') {
          setActiveStage(1);
          setProgressTotal(filtered.length);
          for (let i = 0; i < filtered.length; i++) {
            const f = filtered[i];
            const base = stripExt(f.name);
            setProgressText(`Stage 1/3 · Converting ${f.name} → Full-Res JPG…`);
            setProgressDone(i);
            const raw = new Uint8Array(await f.arrayBuffer());
            const converted = await renderPsdBytesToJpg(raw);
            zip.file(`Jpgs/${base}.jpg`, converted.jpeg);
            stage1Items.push({ base, bytes: converted.jpeg, dpi: converted.dpi });
            jpgCount++;
            setProgressDone(i + 1);
            await yieldUi();
          }
        } else {
          for (const f of filtered) {
            const base = stripExt(f.name);
            const raw = new Uint8Array(await f.arrayBuffer());
            stage1Items.push({ base, bytes: raw, dpi: readJpegDpi(raw, 300) });
          }
        }

        // STAGE 2: Full-Res JPGs → 120 DPI Resized
        setActiveStage(2);
        setProgressTotal(stage1Items.length);
        const stage2Items: Array<{ base: string; jpeg: Uint8Array; width: number; height: number }> = [];

        for (let i = 0; i < stage1Items.length; i++) {
          const item = stage1Items[i];
          setProgressText(`Stage 2/3 · Resizing ${item.base}.jpg → 120 DPI…`);
          setProgressDone(i);
          const resized = await resizeImageBytesToDpi(item.bytes, 'image/jpeg', item.dpi, 120, 0.84);
          const resizedPath =
            sourceMode === 'psds' ? `Jpgs/Resized/${item.base}.jpg` : `Resized/${item.base}.jpg`;
          zip.file(resizedPath, resized.jpeg);
          stage2Items.push({ base: item.base, ...resized });
          // Release full-res bytes reference immediately
          item.bytes = new Uint8Array(0);
          resizedCount++;
          setProgressDone(i + 1);
          await yieldUi();
        }

        // STAGE 3: 120 DPI Resized JPGs → Custom Named PDF
        const safeBase = sanitizePdfBaseName(pdfFileName);
        const outPdfName = `${safeBase}.pdf`;
        setActiveStage(3);
        setProgressTotal(stage2Items.length + 1);
        const pdfDoc = await PDFDocument.create();

        for (let i = 0; i < stage2Items.length; i++) {
          const item = stage2Items[i];
          setProgressText(`Stage 3/3 · Adding ${item.base}.jpg to ${outPdfName}…`);
          setProgressDone(i);
          const embeddedImg = await pdfDoc.embedJpg(item.jpeg);
          const pageW = (item.width / 120) * 72;
          const pageH = (item.height / 120) * 72;
          const page = pdfDoc.addPage([pageW, pageH]);
          page.drawImage(embeddedImg, { x: 0, y: 0, width: pageW, height: pageH });
          pdfPages++;
          await yieldUi();
        }

        setProgressText(`Stage 3/3 · Saving ${outPdfName}…`);
        setProgressDone(stage2Items.length);
        const pdfBytes = await pdfDoc.save();
        const pdfZipPath =
          sourceMode === 'psds' ? `Jpgs/Resized/${outPdfName}` : `Resized/${outPdfName}`;
        zip.file(pdfZipPath, pdfBytes);

        const zipBlob = await zip.generateAsync({ type: 'blob' });
        const url = URL.createObjectURL(zipBlob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${safeBase.replace(/\s+/g, '_')}_Package.zip`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        setProgressDone(stage2Items.length + 1);

        setSummary({
          mode: sourceMode,
          totalProcessed: stage2Items.length,
          jpgCount,
          resizedCount,
          pdfPages,
          pdfSizeBytes: pdfBytes.byteLength,
          outputDir: null,
          pdfFilePath: null,
          pdfFileName: outPdfName,
          isWebZip: true,
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      setProgressText('');
    }
  };

  return (
    <div className="fixed inset-0 z-[940] flex items-center justify-center bg-black/72 backdrop-blur-[2px] p-4">
      <div className="w-full max-w-xl rounded-xl bg-[#1b1b20] border border-white/15 shadow-2xl overflow-hidden text-zinc-100">
        {/* Header */}
        <div className="px-5 py-3.5 bg-[#141418] border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#E5A93C]/15 border border-[#E5A93C]/40 flex items-center justify-center">
              <FileText className="w-4 h-4 text-[#E5A93C]" />
            </div>
            <div>
              <h2 className="text-[14px] font-semibold leading-tight">PDF Converter</h2>
              <p className="text-[10.5px] text-zinc-400">
                Batch PSD / JPG → 120 DPI Resized → Multi-Page Album Proof PDF
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="p-1.5 rounded text-zinc-400 hover:text-white hover:bg-white/10 disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {/* Source Type Toggle */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => setSourceMode('psds')}
              className={`p-3 rounded-lg border text-left transition-colors ${
                sourceMode === 'psds'
                  ? 'border-[#E5A93C] bg-[#E5A93C]/12 text-white'
                  : 'border-white/10 bg-[#141418] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <div className="flex items-center gap-2 font-semibold text-[12px]">
                <Layers className="w-4 h-4 text-[#E5A93C]" />
                PSDs Folder
              </div>
              <p className="text-[10px] mt-1 opacity-80">
                PSDs → <code className="font-mono-tabular">Jpgs\</code> →{' '}
                <code className="font-mono-tabular">Resized\</code> (120 DPI) →{' '}
                <code className="font-mono-tabular">{sanitizePdfBaseName(pdfFileName)}.pdf</code>
              </p>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setSourceMode('jpgs')}
              className={`p-3 rounded-lg border text-left transition-colors ${
                sourceMode === 'jpgs'
                  ? 'border-[#E5A93C] bg-[#E5A93C]/12 text-white'
                  : 'border-white/10 bg-[#141418] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <div className="flex items-center gap-2 font-semibold text-[12px]">
                <FileImage className="w-4 h-4 text-[#E5A93C]" />
                JPGs Folder
              </div>
              <p className="text-[10px] mt-1 opacity-80">
                JPGs → <code className="font-mono-tabular">Resized\</code> (120 DPI) →{' '}
                <code className="font-mono-tabular">{sanitizePdfBaseName(pdfFileName)}.pdf</code>
              </p>
            </button>
          </div>

          {/* Folder Picker */}
          <div className="rounded-lg border border-white/10 bg-[#141418] p-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[12px] font-semibold text-white">Source Folder</div>
                <div
                  className="text-[10.5px] text-zinc-400 mt-0.5 truncate"
                  title={selectedFolderPath}
                >
                  {selectedFolderPath || 'No folder selected yet'}
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handlePickSourceFolder()}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-white/10 hover:bg-white/15 border border-white/15 text-zinc-100 text-[11.5px] font-medium shrink-0 disabled:opacity-40"
              >
                <FolderOpen className="w-3.5 h-3.5 text-[#E5A93C]" />
                Browse Folder
              </button>
            </div>
          </div>

          {/* Custom PDF Filename Input */}
          <div className="rounded-lg border border-white/10 bg-[#141418] p-3.5">
            <label className="block text-[12px] font-semibold text-white mb-1.5">
              PDF File Name
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <input
                  type="text"
                  disabled={busy}
                  value={pdfFileName}
                  onChange={(e) => setPdfFileName(e.target.value)}
                  placeholder="Album Work"
                  className="w-full h-9 px-3 pr-12 rounded bg-[#0e0e12] border border-white/15 text-[12.5px] text-white placeholder:text-zinc-500 outline-none focus:border-[#E5A93C] disabled:opacity-50"
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-mono-tabular text-zinc-400">
                  .pdf
                </span>
              </div>
            </div>
            <p className="text-[10px] text-zinc-400 mt-1.5">
              Saved inside <code className="font-mono-tabular">Resized\</code> as{' '}
              <code className="font-mono-tabular text-[#E5A93C]">
                {sanitizePdfBaseName(pdfFileName)}.pdf
              </code>
            </p>
          </div>

          {/* 3-Stage Sequential Progress Bar */}
          {busy && (
            <div className="rounded-lg border border-[#E5A93C]/35 bg-[#E5A93C]/10 p-3 space-y-2">
              <div className="grid grid-cols-3 gap-1.5 text-[10px] font-medium">
                {(
                  [
                    [1, '1. PSD → JPG'],
                    [2, '2. Resize 120 DPI'],
                    [3, '3. Build PDF'],
                  ] as const
                ).map(([st, lbl]) => {
                  const skipped = st === 1 && sourceMode === 'jpgs';
                  const done = st < activeStage || skipped;
                  const current = st === activeStage;
                  return (
                    <div
                      key={st}
                      className={`px-2 py-1 rounded text-center truncate border ${
                        current
                          ? 'border-[#E5A93C] bg-[#E5A93C]/20 text-[#E5A93C]'
                          : done
                          ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-300'
                          : 'border-white/10 bg-black/25 text-zinc-500'
                      }`}
                    >
                      {skipped ? '1. Skipped' : lbl}
                    </div>
                  );
                })}
              </div>
              <div className="flex items-center justify-between text-[11.5px] text-[#E5A93C]">
                <span className="flex items-center gap-2 truncate">
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  {progressText || 'Processing…'}
                </span>
                <span className="font-mono-tabular shrink-0">
                  {Math.min(progressDone, progressTotal)} / {progressTotal}
                </span>
              </div>
              <div className="h-2 rounded-full bg-black/40 overflow-hidden">
                <div
                  className="h-full bg-[#E5A93C] transition-all duration-150"
                  style={{
                    width: `${
                      progressTotal > 0
                        ? Math.round((progressDone / progressTotal) * 100)
                        : 0
                    }%`,
                  }}
                />
              </div>
            </div>
          )}

          {/* Error Notice */}
          {errorMsg && (
            <div className="rounded-lg border border-red-500/40 bg-red-500/12 px-3.5 py-2.5 text-[11.5px] text-red-200">
              {errorMsg}
            </div>
          )}

          {/* Completion Summary */}
          {summary && (
            <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-3.5 space-y-2.5">
              <div className="flex items-center gap-2 text-emerald-300 font-semibold text-[12.5px]">
                <CheckCircle2 className="w-4 h-4" />
                Conversion Complete!
              </div>
              <div className="text-[11px] text-zinc-200 space-y-1 font-mono-tabular">
                {summary.mode === 'psds' && (
                  <div>Full-DPI JPGs saved: {summary.jpgCount}</div>
                )}
                <div>120-DPI Resized images: {summary.resizedCount}</div>
                <div>
                  {summary.pdfFileName}: {summary.pdfPages} pages ({formatSize(summary.pdfSizeBytes)})
                </div>
                {summary.isWebZip && (
                  <div className="text-emerald-200/90 font-sans pt-0.5">
                    Downloaded structured package:{' '}
                    <strong>{summary.pdfFileName.replace(/\.pdf$/i, '').replace(/\s+/g, '_')}_Package.zip</strong>
                  </div>
                )}
              </div>
              {summary.outputDir && window.rapidElectron?.openPath && (
                <button
                  type="button"
                  onClick={() => void window.rapidElectron?.openPath?.(summary.outputDir!)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-[11.5px] font-semibold transition-colors"
                >
                  <FolderOutput className="w-3.5 h-3.5" />
                  Open Output Folder
                </button>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-[#141418] border-t border-white/10 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="px-3.5 py-1.5 text-[12px] rounded border border-white/15 text-zinc-300 hover:bg-white/10 disabled:opacity-40"
          >
            Close
          </button>
          <button
            type="button"
            disabled={busy || !selectedFolderPath}
            onClick={() => void handleRunConversion()}
            className="flex items-center gap-1.5 px-4 py-1.5 text-[12px] font-semibold rounded bg-[#E5A93C] hover:bg-[#f0b951] text-[#0D0D0F] disabled:opacity-40"
          >
            <FileText className="w-3.5 h-3.5" />
            {busy ? 'Converting…' : 'Convert & Create PDF'}
          </button>
        </div>
      </div>
    </div>
  );
};
