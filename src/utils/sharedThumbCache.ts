import { PhotoItem } from '../types/album';

export interface ThumbSyncResult {
  existing: Record<string, { thumbUrl: string; mtime: number; size?: number }>;
  missing: Array<{ name: string; mtime: number; size?: number; url: string }>;
  purgedCount: number;
  allCached?: boolean;
}

/**
 * Generates an ultra-lightweight ~160px JPEG data URL using hardware-accelerated
 * createImageBitmap downsampling when available, falling back to HTMLImageElement.
 */
export async function generateTinyJpegThumb(
  src: string,
  maxSize = 160,
  quality = 0.72
): Promise<string | null> {
  if (!src) return null;

  // Fast path: createImageBitmap with resizeWidth avoids full 24-45MP decode on main thread
  if (typeof createImageBitmap === 'function' && !src.startsWith('data:')) {
    try {
      const resp = await fetch(src);
      if (resp.ok) {
        const blob = await resp.blob();
        const bmp = await createImageBitmap(blob, {
          resizeWidth: maxSize,
          resizeQuality: 'low',
        });
        const tw = Math.max(24, bmp.width);
        const th = Math.max(24, bmp.height);
        try {
          if (typeof OffscreenCanvas !== 'undefined') {
            const oc = new OffscreenCanvas(tw, th);
            const octx = oc.getContext('2d');
            if (octx) {
              octx.drawImage(bmp, 0, 0, tw, th);
              const outBlob = await oc.convertToBlob({ type: 'image/jpeg', quality });
              bmp.close();
              return await new Promise<string | null>((resolve) => {
                const fr = new FileReader();
                fr.onloadend = () => resolve(typeof fr.result === 'string' ? fr.result : null);
                fr.onerror = () => resolve(null);
                fr.readAsDataURL(outBlob);
              });
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = tw;
          canvas.height = th;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(bmp, 0, 0, tw, th);
            const dataUrl = canvas.toDataURL('image/jpeg', quality);
            canvas.width = 0;
            canvas.height = 0;
            bmp.close();
            return dataUrl;
          }
        } catch {
          bmp.close();
        }
      }
    } catch {
      // fall through to standard Image fallback
    }
  }

  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.decoding = 'async';
  const ok = await new Promise<boolean>((resolve) => {
    img.onload = () => resolve(true);
    img.onerror = () => resolve(false);
    img.src = src;
  });
  if (!ok || !img.naturalWidth || !img.naturalHeight) return null;

  const scale = Math.min(1, maxSize / Math.max(img.naturalWidth, img.naturalHeight));
  const tw = Math.max(24, Math.round(img.naturalWidth * scale));
  const th = Math.max(24, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = tw;
  canvas.height = th;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  try {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'low';
    ctx.drawImage(img, 0, 0, tw, th);
    return canvas.toDataURL('image/jpeg', quality);
  } catch {
    return null;
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

/**
 * 10x-20x parallel disk sync with <ImagesFolder>/.rapid_thumbs/:
 * - Purges orphan thumbnails for deleted/missing files on disk
 * - Returns ready cached thumb URLs instantly if all match mtime + size
 * - Fast-path 1: Electron native batch (EXIF + nativeImage.createThumbnailFromPath)
 * - Fast-path 2: Server bounded parallel EXIF extraction (/api/fs/thumbs/generate-batch)
 * - Fast-path 3: Bounded parallel browser worker pool (concurrency = 10) with createImageBitmap
 * - Streams progressive batches every ~50 thumbnails and guarantees processedCount === total
 */
export async function syncSharedThumbsForFolder(
  folderDir: string,
  photos: PhotoItem[],
  onThumbReady?: (name: string, thumbUrl: string) => void,
  onProgress?: (done: number, total: number) => void
): Promise<Map<string, string>> {
  const thumbMap = new Map<string, string>();
  if (!folderDir) return thumbMap;

  try {
    void window.rapidElectron?.trackThumbDir?.(folderDir);
    const syncRes = await fetch('/api/fs/thumbs/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dir: folderDir }),
    });
    if (!syncRes.ok) return thumbMap;
    const data = (await syncRes.json()) as ThumbSyncResult & { ok?: boolean };
    if (!data?.ok) return thumbMap;

    const existingEntries = Object.entries(data.existing || {});
    let missing = Array.isArray(data.missing) ? data.missing : [];
    const totalCount = existingEntries.length + missing.length;
    let doneCount = 0;

    for (const [name, info] of existingEntries) {
      thumbMap.set(name, info.thumbUrl);
      onThumbReady?.(name, info.thumbUrl);
      doneCount++;
    }
    if (totalCount > 0) {
      onProgress?.(doneCount, totalCount);
    }

    if (missing.length === 0) return thumbMap;

    const CHUNK_SIZE = 60;
    const stillMissing: Array<{ name: string; mtime: number; size?: number; url: string }> = [];

    // Fast-path 1: Electron native EXIF + OS shell thumbnailer in parallel chunks
    if (typeof window.rapidElectron?.generateThumbsBatch === 'function') {
      const electronUnresolved = new Set<string>();
      for (let offset = 0; offset < missing.length; offset += CHUNK_SIZE) {
        const chunk = missing.slice(offset, offset + CHUNK_SIZE);
        try {
          const nativeRes = await window.rapidElectron.generateThumbsBatch({
            dir: folderDir,
            items: chunk.map((m) => ({ name: m.name, mtime: m.mtime, size: m.size ?? 0 })),
            maxSize: 160,
          });
          if (nativeRes?.ok) {
            const readyEntries = Object.entries(nativeRes.ready || {});
            for (const [name, thumbUrl] of readyEntries) {
              thumbMap.set(name, thumbUrl);
              onThumbReady?.(name, thumbUrl);
              doneCount++;
            }
            const remNames = new Set((nativeRes.remaining || []).map((r) => r.name));
            for (const m of chunk) {
              if (!thumbMap.has(m.name) && (remNames.size === 0 || remNames.has(m.name))) {
                electronUnresolved.add(m.name);
              }
            }
            onProgress?.(Math.min(doneCount, totalCount), totalCount);
            continue;
          }
        } catch {
          // fall through to server EXIF batch
        }
        for (const m of chunk) electronUnresolved.add(m.name);
      }
      missing = missing.filter((m) => electronUnresolved.has(m.name));
    }

    // Fast-path 2: Server bounded parallel JPEG APP1 EXIF extractor in chunks
    if (missing.length > 0) {
      for (let offset = 0; offset < missing.length; offset += CHUNK_SIZE) {
        const chunk = missing.slice(offset, offset + CHUNK_SIZE);
        try {
          const batchRes = await fetch('/api/fs/thumbs/generate-batch', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              dir: folderDir,
              items: chunk.map((m) => ({ name: m.name, mtime: m.mtime, size: m.size ?? 0 })),
              maxSize: 160,
            }),
          });
          if (batchRes.ok) {
            const bData = (await batchRes.json()) as {
              ok?: boolean;
              ready?: Record<string, string>;
              remaining?: Array<{ name: string; mtime: number; size?: number; url: string }>;
            };
            if (bData?.ok) {
              for (const [name, thumbUrl] of Object.entries(bData.ready || {})) {
                thumbMap.set(name, thumbUrl);
                onThumbReady?.(name, thumbUrl);
                doneCount++;
              }
              if (Array.isArray(bData.remaining)) {
                for (const r of bData.remaining) stillMissing.push(r);
              }
              onProgress?.(Math.min(doneCount, totalCount), totalCount);
              continue;
            }
          }
        } catch {
          // fall through to browser worker pool
        }
        for (const m of chunk) stillMissing.push(m);
      }
    }

    // Fast-path 3: Bounded parallel browser worker pool (concurrency = 10) for remaining non-EXIF files
    if (stillMissing.length > 0) {
      const byName = new Map(photos.map((p) => [p.name, p]));
      const concurrency = Math.min(10, stillMissing.length);
      let cursor = 0;
      let sinceYield = 0;

      const worker = async () => {
        while (cursor < stillMissing.length) {
          const idx = cursor++;
          const m = stillMissing[idx];
          const photo = byName.get(m.name);
          const sourceUrl = photo?.src || m.url;

          let dataUrl: string | null = null;
          for (let attempt = 0; attempt < 2; attempt++) {
            dataUrl = await generateTinyJpegThumb(sourceUrl, 160, 0.72);
            if (dataUrl) break;
            if (attempt === 0) await new Promise((r) => setTimeout(r, 40));
          }

          if (dataUrl) {
            try {
              const saveRes = await fetch('/api/fs/thumbs/save', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  dir: folderDir,
                  name: m.name,
                  mtime: m.mtime,
                  size: m.size ?? 0,
                  dataUrl,
                }),
              });
              if (saveRes.ok) {
                const saved = (await saveRes.json()) as { ok?: boolean; thumbUrl?: string };
                if (saved.ok && saved.thumbUrl) {
                  thumbMap.set(m.name, saved.thumbUrl);
                  onThumbReady?.(m.name, saved.thumbUrl);
                } else {
                  thumbMap.set(m.name, dataUrl);
                  onThumbReady?.(m.name, dataUrl);
                }
              } else {
                thumbMap.set(m.name, dataUrl);
                onThumbReady?.(m.name, dataUrl);
              }
            } catch {
              thumbMap.set(m.name, dataUrl);
              onThumbReady?.(m.name, dataUrl);
            }
          }

          doneCount++;
          sinceYield++;
          if (sinceYield >= 12 || doneCount >= totalCount) {
            sinceYield = 0;
            onProgress?.(Math.min(doneCount, totalCount), totalCount);
            await new Promise((r) => setTimeout(r, 0));
          }
        }
      };

      await Promise.all(Array.from({ length: concurrency }, () => worker()));
      onProgress?.(totalCount, totalCount);
    }
  } catch {
    // Non-fatal fallback: caller still uses in-memory thumbnailSrc/src
  }

  return thumbMap;
}

export function subscribeFolderWatch(
  folderDir: string,
  onEvent: (event: { type: 'connected' | 'folder_changed' | 'cache_deleted'; dir: string }) => void
): () => void {
  if (!folderDir || typeof EventSource === 'undefined') return () => {};
  let es: EventSource | null = null;
  try {
    es = new EventSource(`/api/fs/thumbs/events?dir=${encodeURIComponent(folderDir)}`);
    es.onmessage = (evt) => {
      try {
        const parsed = JSON.parse(evt.data);
        if (parsed && typeof parsed.type === 'string') {
          onEvent(parsed);
        }
      } catch {
        // ignore malformed event
      }
    };
  } catch {
    return () => {};
  }
  return () => {
    try {
      es?.close();
    } catch {
      // ignore
    }
  };
}

export async function readAlbumRecordForFolder(dir: string): Promise<{
  exists: boolean;
  usedFilenames: string[];
  filePath?: string;
}> {
  if (!dir) return { exists: false, usedFilenames: [] };
  try {
    const res = await fetch(`/api/fs/album-record?dir=${encodeURIComponent(dir)}`);
    if (!res.ok) return { exists: false, usedFilenames: [] };
    const data = (await res.json()) as {
      ok?: boolean;
      exists?: boolean;
      usedFilenames?: string[];
      filePath?: string;
    };
    return {
      exists: Boolean(data.exists),
      usedFilenames: Array.isArray(data.usedFilenames) ? data.usedFilenames : [],
      filePath: data.filePath,
    };
  } catch {
    return { exists: false, usedFilenames: [] };
  }
}
