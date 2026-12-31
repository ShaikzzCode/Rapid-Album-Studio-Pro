/**
 * Full-resolution native pixel buffer registry for lossless instant Smart Object editing.
 * Keeps original image dimensions (e.g., 3000×4500 px) completely independent of viewport zoom
 * or downscaled React state previews, eliminating progressive blur & JPEG loss on save!
 */

interface SmartObjectBufferEntry {
  key: string;
  objectUrl: string;
  width: number;
  height: number;
  bitmap?: ImageBitmap | null;
  canvas?: HTMLCanvasElement | null;
}

const registry = new Map<string, SmartObjectBufferEntry>();

export function registerSmartObjectBuffer(
  key: string,
  objectUrl: string,
  width: number,
  height: number,
  canvas?: HTMLCanvasElement | null,
  bitmap?: ImageBitmap | null
): SmartObjectBufferEntry {
  const existing = registry.get(key);
  const entry: SmartObjectBufferEntry = {
    key,
    objectUrl,
    width: Math.max(1, Math.round(width)),
    height: Math.max(1, Math.round(height)),
    canvas: canvas ?? existing?.canvas ?? null,
    bitmap: bitmap ?? existing?.bitmap ?? null,
  };
  registry.set(key, entry);
  return entry;
}

export function getSmartObjectBuffer(key?: string | null): SmartObjectBufferEntry | null {
  if (!key) return null;
  return registry.get(key) || null;
}

export async function ensureFullResSmartObjectUrl(
  src: string,
  key: string
): Promise<{ url: string; width: number; height: number }> {
  const existing = registry.get(key);
  if (existing && existing.objectUrl) {
    return { url: existing.objectUrl, width: existing.width, height: existing.height };
  }

  // Decode full native image once into lossless objectURL + ImageBitmap cache
  const img = await new Promise<HTMLImageElement | null>((resolve) => {
    const el = new Image();
    if (!src.startsWith('blob:') && !src.startsWith('data:')) {
      el.crossOrigin = 'anonymous';
    }
    el.onload = () => resolve(el);
    el.onerror = () => resolve(null);
    el.src = src;
  });

  if (!img || img.naturalWidth <= 0 || img.naturalHeight <= 0) {
    return { url: src, width: 1200, height: 1200 };
  }

  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(img);
  } catch {
    bitmap = null;
  }

  registerSmartObjectBuffer(key, src, img.naturalWidth, img.naturalHeight, null, bitmap);
  return { url: src, width: img.naturalWidth, height: img.naturalHeight };
}

export async function commitCanvasToSmartObjectBuffer(
  key: string,
  canvas: HTMLCanvasElement
): Promise<{ url: string; width: number; height: number }> {
  const width = canvas.width;
  const height = canvas.height;
  // Lossless PNG blob (zero JPEG compression loss!)
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png')
  );
  let url = '';
  if (blob) {
    url = URL.createObjectURL(blob);
  } else {
    url = canvas.toDataURL('image/png');
  }
  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(canvas);
  } catch {
    bitmap = null;
  }
  registerSmartObjectBuffer(key, url, width, height, canvas, bitmap);
  return { url, width, height };
}
