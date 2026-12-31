import { PhotoItem, PsdTemplateItem } from '../types/album';
import { isHighlightFilename } from '../data/demoLibrary';

const IMAGE_EXTENSIONS = /\.(jpe?g|png|webp|avif)$/i;

export function supportsDirectoryPicker(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as Window & { showDirectoryPicker?: unknown }).showDirectoryPicker ===
      'function'
  );
}

export async function pickLocalDirectory(
  mode: 'read' | 'readwrite' = 'readwrite'
): Promise<FileSystemDirectoryHandle | null> {
  const win = window as Window & {
    showDirectoryPicker?: (opts?: {
      mode?: 'read' | 'readwrite';
    }) => Promise<FileSystemDirectoryHandle>;
  };
  if (!win.showDirectoryPicker) return null;
  return win.showDirectoryPicker({ mode });
}

/**
 * Generates an ultra-fast lightweight thumbnail (<= 240px wide) using createImageBitmap
 * so loading hundreds of 15MB wedding photos uses ~2% of the memory and renders at 60fps.
 */
export async function generateFastThumbnail(
  fileOrBlob: Blob,
  maxWidth = 220
): Promise<{ thumbnailSrc: string; width: number; height: number }> {
  try {
    if (typeof createImageBitmap === 'function') {
      const fullBitmap = await createImageBitmap(fileOrBlob);
      const width = fullBitmap.width || 1200;
      const height = fullBitmap.height || 800;
      const scale = Math.min(1, maxWidth / Math.max(width, height));
      const tw = Math.max(16, Math.round(width * scale));
      const th = Math.max(16, Math.round(height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = tw;
      canvas.height = th;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(fullBitmap, 0, 0, tw, th);
      }
      fullBitmap.close();
      const thumbBlob = await new Promise<Blob | null>((res) =>
        canvas.toBlob(res, 'image/jpeg', 0.7)
      );
      canvas.width = 0;
      canvas.height = 0;
      if (thumbBlob) {
        return {
          thumbnailSrc: URL.createObjectURL(thumbBlob),
          width,
          height,
        };
      }
    }
  } catch {
    // Fallback below
  }

  const fallbackUrl = URL.createObjectURL(fileOrBlob);
  return { thumbnailSrc: fallbackUrl, width: 1200, height: 800 };
}

/**
 * Reads image dimensions from binary header bytes (JPEG + EXIF Orientation / PNG / WebP).
 * Swaps width/height when camera EXIF Orientation is 5, 6, 7, or 8!
 */
export async function readDimensionsFastFromFile(
  file: File
): Promise<{ width: number; height: number }> {
  try {
    const slice = await file.slice(0, 131072).arrayBuffer();
    const view = new DataView(slice);
    const len = view.byteLength;
    if (len < 24) return { width: 1200, height: 800 };

    // PNG
    if (view.getUint32(0) === 0x89504e47) {
      return { width: view.getUint32(16), height: view.getUint32(20) };
    }

    // JPEG (SOF0/1/2 + APP1 EXIF Orientation)
    if (view.getUint16(0) === 0xffd8) {
      let width = 0;
      let height = 0;
      let orientation = 1;
      let off = 2;
      while (off + 4 < len) {
        if (view.getUint8(off) !== 0xff) {
          off++;
          continue;
        }
        const marker = view.getUint8(off + 1);
        if (marker === 0xd8 || marker === 0xd9) {
          off += 2;
          continue;
        }
        const seg = view.getUint16(off + 2);
        if (seg < 2) break;

        // APP1 EXIF Orientation
        if (
          marker === 0xe1 &&
          off + 14 < len &&
          view.getUint32(off + 4) === 0x45786966 && // "Exif"
          view.getUint16(off + 8) === 0x0000
        ) {
          const tiffStart = off + 10;
          const le = view.getUint16(tiffStart) === 0x4949;
          if (tiffStart + 8 <= len) {
            const ifdOff = view.getUint32(tiffStart + 4, le);
            const ifdStart = tiffStart + ifdOff;
            if (ifdStart + 2 <= len) {
              const count = view.getUint16(ifdStart, le);
              for (let i = 0; i < count; i++) {
                const entry = ifdStart + 2 + i * 12;
                if (entry + 12 > len) break;
                if (view.getUint16(entry, le) === 0x0112) {
                  orientation = view.getUint16(entry + 8, le);
                  break;
                }
              }
            }
          }
        }

        if ((marker === 0xc0 || marker === 0xc1 || marker === 0xc2) && off + 9 < len) {
          height = view.getUint16(off + 5);
          width = view.getUint16(off + 7);
          break;
        }
        off += 2 + seg;
      }

      if (width > 0 && height > 0) {
        if (orientation >= 5 && orientation <= 8) {
          return { width: height, height: width };
        }
        return { width, height };
      }
    }

    // WebP
    if (view.getUint32(0) === 0x52494646 && view.getUint32(8) === 0x57454250 && len >= 30) {
      const chunk = view.getUint32(12);
      if (chunk === 0x56503858) {
        const w = 1 + view.getUint8(24) + (view.getUint8(25) << 8) + (view.getUint8(26) << 16);
        const h = 1 + view.getUint8(27) + (view.getUint8(28) << 8) + (view.getUint8(29) << 16);
        return { width: w, height: h };
      }
    }
  } catch {
    // ignore
  }
  return { width: 1200, height: 800 };
}

/**
 * Converts a loaded mask image (PNG/JPG) into a true alpha-channel mask DataURL.
 * If the image already has meaningful transparency, keeps its alpha directly;
 * if it is an opaque B&W luminance mask, converts luminance -> alpha (white visible, black hidden)!
 */
export async function normalizeMaskImageToAlpha(src: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = img.naturalWidth || 300;
        const h = img.naturalHeight || 300;
        const sampleScale = Math.min(1, 128 / Math.max(w, h));
        const sw = Math.max(16, Math.round(w * sampleScale));
        const sh = Math.max(16, Math.round(h * sampleScale));
        const probe = document.createElement('canvas');
        probe.width = sw;
        probe.height = sh;
        const pCtx = probe.getContext('2d');
        if (!pCtx) return resolve(src);
        pCtx.drawImage(img, 0, 0, sw, sh);
        const pd = pCtx.getImageData(0, 0, sw, sh).data;
        probe.width = 0;
        probe.height = 0;

        let transparentCount = 0;
        let totalSamples = 0;
        let darkCount = 0;
        for (let i = 0; i < pd.length; i += 8) {
          totalSamples++;
          if (pd[i + 3] < 240) transparentCount++;
          const lum = pd[i] * 0.299 + pd[i + 1] * 0.587 + pd[i + 2] * 0.114;
          if (lum < 90) darkCount++;
        }

        const transparentRatio = totalSamples > 0 ? transparentCount / totalSamples : 0;
        const darkRatio = totalSamples > 0 ? darkCount / totalSamples : 0;

        // Already has real alpha shape (>2% transparent) -> return EXACT original untouched!
        if (transparentRatio > 0.02 || darkRatio < 0.01) {
          resolve(src);
          return;
        }

        // Opaque B&W luminance mask -> convert luminance to alpha (preserve resolution up to 2000px)
        const scale = Math.min(1, 2000 / Math.max(w, h));
        const cw = Math.max(16, Math.round(w * scale));
        const ch = Math.max(16, Math.round(h * scale));
        const c = document.createElement('canvas');
        c.width = cw;
        c.height = ch;
        const ctx = c.getContext('2d');
        if (!ctx) return resolve(src);
        ctx.drawImage(img, 0, 0, cw, ch);
        const imgData = ctx.getImageData(0, 0, cw, ch);
        const d = imgData.data;
        for (let i = 0; i < d.length; i += 4) {
          const lum = Math.round(d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114);
          d[i] = 255;
          d[i + 1] = 255;
          d[i + 2] = 255;
          d[i + 3] = lum;
        }
        ctx.putImageData(imgData, 0, 0);
        c.toBlob((blob) => {
          c.width = 0;
          c.height = 0;
          resolve(blob ? URL.createObjectURL(blob) : src);
        }, 'image/png');
      } catch {
        resolve(src);
      }
    };
    img.onerror = () => resolve(src);
    img.src = src;
  });
}

export async function readPhotosFromDirectory(
  dirHandle: FileSystemDirectoryHandle,
  existingMap: Map<string, PhotoItem>
): Promise<{ photos: PhotoItem[]; addedCount: number; removedCount: number }> {
  const nextPhotos: PhotoItem[] = [];
  const seenKeys = new Set<string>();
  let addedCount = 0;

  for await (const [name, handle] of dirHandle as unknown as AsyncIterable<
    [string, FileSystemHandle]
  >) {
    if (handle.kind !== 'file' || !IMAGE_EXTENSIONS.test(name)) continue;

    const fileHandle = handle as FileSystemFileHandle;
    const file = await fileHandle.getFile();
    const cacheKey = `${name}::${file.size}::${file.lastModified}`;
    seenKeys.add(cacheKey);

    const existing = existingMap.get(cacheKey);
    if (existing) {
      nextPhotos.push({ ...existing, handle: fileHandle, file });
      continue;
    }

    const src = URL.createObjectURL(file);
    const dims = await readDimensionsFastFromFile(file);
    addedCount++;

    nextPhotos.push({
      id: `local-${cacheKey}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      src,
      thumbnailSrc: src, // upgraded lazily in background queue!
      width: dims.width,
      height: dims.height,
      isPortrait: dims.height > dims.width,
      isHighlight: isHighlightFilename(name),
      size: file.size,
      lastModified: file.lastModified,
      handle: fileHandle,
      file,
    });
  }

  let removedCount = 0;
  for (const key of existingMap.keys()) {
    if (!seenKeys.has(key)) removedCount++;
  }

  nextPhotos.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  return { photos: nextPhotos, addedCount, removedCount };
}

export async function readPhotosFromFileList(files: FileList): Promise<PhotoItem[]> {
  const items: PhotoItem[] = [];
  for (const file of Array.from(files)) {
    if (!IMAGE_EXTENSIONS.test(file.name)) continue;
    const src = URL.createObjectURL(file);
    const dims = await readDimensionsFastFromFile(file);
    items.push({
      id: `file-${file.name}-${file.size}-${file.lastModified}`,
      name: file.name,
      src,
      thumbnailSrc: src,
      width: dims.width,
      height: dims.height,
      isPortrait: dims.height > dims.width,
      isHighlight: isHighlightFilename(file.name),
      size: file.size,
      lastModified: file.lastModified,
      file,
    });
  }
  items.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  return items;
}

export async function moveFilesToSubfolder(
  dirHandle: FileSystemDirectoryHandle,
  subfolderName: string,
  photosToMove: PhotoItem[]
): Promise<{ movedIds: string[]; errors: string[] }> {
  const movedIds: string[] = [];
  const errors: string[] = [];
  let targetDir: FileSystemDirectoryHandle;

  try {
    targetDir = await dirHandle.getDirectoryHandle(subfolderName, { create: true });
  } catch (err) {
    return {
      movedIds,
      errors: [`Could not create "${subfolderName}" folder: ${String(err)}`],
    };
  }

  for (const photo of photosToMove) {
    if (!photo.handle) {
      movedIds.push(photo.id);
      continue;
    }
    try {
      const movable = photo.handle as FileSystemFileHandle & {
        move?: (dir: FileSystemDirectoryHandle, name?: string) => Promise<void>;
      };
      if (typeof movable.move === 'function') {
        await movable.move(targetDir, photo.name);
      } else {
        const file = await photo.handle.getFile();
        const destHandle = await targetDir.getFileHandle(photo.name, { create: true });
        const writable = await destHandle.createWritable();
        await writable.write(file);
        await writable.close();
        await dirHandle.removeEntry(photo.name);
      }
      movedIds.push(photo.id);
    } catch (err) {
      errors.push(`${photo.name}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return { movedIds, errors };
}

// --- Express Local Filesystem Backend API (no browser File System API blocks!) ---

export async function apiPickFolder(
  title: string,
  memoryKey?: string,
  defaultPath?: string
): Promise<{ path: string | null; native: boolean }> {
  if (window.rapidElectron?.openFolderDialog) {
    try {
      const picked = await window.rapidElectron.openFolderDialog({
        title,
        memoryKey: memoryKey || title.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        defaultPath,
      });
      return { path: picked || null, native: true };
    } catch {
      // fall through to server API
    }
  }
  const res = await fetch('/api/fs/pick-folder', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title }),
  });
  const data = await res.json();
  return { path: data.path || null, native: Boolean(data.native) };
}

export async function apiSavePsdDialog(
  defaultName: string,
  defaultDir?: string
): Promise<{ path: string | null; native: boolean }> {
  if (window.rapidElectron?.saveFileDialog) {
    try {
      const safeName = defaultName.replace(/(\.psd)+$/i, '').trim() || 'spread';
      const picked = await window.rapidElectron.saveFileDialog({
        title: 'Save PSD As',
        memoryKey: 'save-psd',
        defaultDir,
        defaultName: `${safeName}.psd`,
        filters: [{ name: 'Adobe Photoshop Document', extensions: ['psd'] }],
      });
      return { path: picked || null, native: true };
    } catch {
      // fall through
    }
  }
  return { path: null, native: false };
}

export async function apiWritePsdFile(
  filePath: string,
  buffer: ArrayBuffer
): Promise<{ ok: boolean; filePath?: string; error?: string }> {
  if (window.rapidElectron?.writeFile) {
    return window.rapidElectron.writeFile(filePath, new Uint8Array(buffer));
  }
  return { ok: false, error: 'Direct disk write unavailable outside desktop app.' };
}

export async function apiListDirs(targetPath?: string): Promise<{
  current: string;
  parent: string | null;
  dirs: Array<{ name: string; path: string }>;
  imageCount: number;
  psdCount: number;
}> {
  const res = await fetch('/api/fs/list-dirs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: targetPath }),
  });
  if (!res.ok) throw new Error('Could not browse folder');
  return res.json();
}

export async function apiScanImages(dir: string): Promise<{ dir: string; name: string; photos: PhotoItem[] }> {
  const res = await fetch('/api/fs/scan-images', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dir }),
  });
  if (!res.ok) throw new Error('Could not scan photos folder');
  const data = await res.json();
  const photos: PhotoItem[] = (data.items || []).map(
    (item: {
      name: string;
      size: number;
      lastModified: number;
      width: number;
      height: number;
      isPortrait: boolean;
      isHighlight: boolean;
      url: string;
    }) => ({
      id: `srv-${dir}-${item.name}-${item.lastModified}`,
      name: item.name,
      src: item.url,
      thumbnailSrc: item.url,
      width: item.width,
      height: item.height,
      isPortrait: item.isPortrait,
      isHighlight: item.isHighlight,
      size: item.size,
      lastModified: item.lastModified,
      serverDir: dir,
    })
  );
  return { dir: data.dir, name: data.name, photos };
}

export async function apiScanPsds(dir: string): Promise<{ dir: string; name: string; templates: PsdTemplateItem[] }> {
  const res = await fetch('/api/fs/scan-psds', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dir }),
  });
  if (!res.ok) throw new Error('Could not scan PSD folder');
  const data = await res.json();
  const templates: PsdTemplateItem[] = (data.items || []).map(
    (item: {
      id: string;
      name: string;
      portraitCount: number;
      landscapeCount: number;
      totalSlots: number;
      width: number;
      height: number;
      slots: PsdTemplateItem['slots'];
      thumbnailUrl?: string;
      fileUrl: string;
      dir: string;
    }) => ({
      id: item.id,
      name: item.name,
      portraitCount: item.portraitCount,
      landscapeCount: item.landscapeCount,
      totalSlots: item.totalSlots,
      width: item.width,
      height: item.height,
      slots: item.slots,
      thumbnailUrl: item.thumbnailUrl,
      source: 'server',
      fileUrl: item.fileUrl,
      serverDir: item.dir,
      categoryLabel: 'Local PSD',
    })
  );
  return { dir: data.dir, name: data.name, templates };
}

export async function apiMoveFiles(
  dir: string,
  subfolder: string,
  filenames: string[]
): Promise<{ moved: string[]; errors: string[] }> {
  const res = await fetch('/api/fs/move-files', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dir, subfolder, filenames }),
  });
  if (!res.ok) throw new Error('Failed to move files');
  return res.json();
}
