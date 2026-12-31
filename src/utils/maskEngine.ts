import { AlbumLayer, BrushStrokePath } from '../types/album';
import { renderBrushStrokesToContext } from './psdEngine';
import { commitCanvasToSmartObjectBuffer, getSmartObjectBuffer } from './smartObjectStore';

const maskImgCache = new Map<string, HTMLImageElement>();

function loadCachedMaskImage(src: string): Promise<HTMLImageElement | null> {
  const hit = maskImgCache.get(src);
  if (hit && hit.complete && hit.naturalWidth > 0) {
    return Promise.resolve(hit);
  }
  return new Promise((resolve) => {
    const img = new Image();
    if (!src.startsWith('blob:') && !src.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      if (maskImgCache.size > 48) {
        const firstKey = maskImgCache.keys().next().value;
        if (firstKey) maskImgCache.delete(firstKey);
      }
      maskImgCache.set(src, img);
      resolve(img);
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Builds a unified 8-bit grayscale mask canvas combining:
 *   1. Base fill (white 255 = Reveal All, or black 0 = Hide All when inverted)
 *   2. Optional AI / loaded grayscale mask image (layer.layerMaskSrc)
 *   3. Painted maskBrushStrokes (white = reveal 255, black = hide 0)
 * Converts luminance -> alpha so CSS mask-image works 100% identically in every browser/Electron!
 */
export async function buildUnifiedAlphaMaskDataUrl(
  width: number,
  height: number,
  inverted: boolean,
  layerMaskSrc: string | undefined,
  strokes: BrushStrokePath[],
  maxPreviewDim = 1024
): Promise<string | null> {
  if (width <= 0 || height <= 0) return null;
  if (!layerMaskSrc && !inverted && strokes.length === 0) return null;

  const scale = Math.min(1, maxPreviewDim / Math.max(width, height));
  const cw = Math.max(2, Math.round(width * scale));
  const ch = Math.max(2, Math.round(height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = inverted ? '#000000' : '#ffffff';
  ctx.fillRect(0, 0, cw, ch);

  if (layerMaskSrc) {
    const baseImg = await loadCachedMaskImage(layerMaskSrc);
    if (baseImg) {
      ctx.drawImage(baseImg, 0, 0, cw, ch);
    }
  }

  if (strokes.length > 0) {
    renderBrushStrokesToContext(ctx, strokes, scale, scale);
  }

  const imgData = ctx.getImageData(0, 0, cw, ch);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    const lum = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
    const effA = Math.round((lum * d[i + 3]) / 255);
    d[i] = 255;
    d[i + 1] = 255;
    d[i + 2] = 255;
    d[i + 3] = effA;
  }
  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL('image/png');
}

/**
 * Permanently bakes a layer's unified grayscale Layer Mask into its RGB pixel alpha channel
 * at 100% FULL native resolution ("Apply Layer Mask" in Adobe Photoshop!).
 */
export async function bakeLayerMaskIntoPixels(layer: AlbumLayer): Promise<{
  bakedUrl: string;
  smartObjectKey: string;
  width: number;
  height: number;
} | null> {
  const soEntry = getSmartObjectBuffer(layer.smartObjectKey);
  const srcUrl = soEntry?.objectUrl || layer.nativeSrc || layer.pfixOriginalSrc || layer.imageSrc;
  if (!srcUrl) return null;

  const img = await loadCachedMaskImage(srcUrl);
  if (!img || img.naturalWidth <= 0 || img.naturalHeight <= 0) return null;

  const natW = img.naturalWidth;
  const natH = img.naturalHeight;
  const out = document.createElement('canvas');
  out.width = natW;
  out.height = natH;
  const octx = out.getContext('2d');
  if (!octx) return null;

  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = 'high';
  octx.drawImage(img, 0, 0, natW, natH);

  // Build matching full-resolution unified mask (layerMaskSrc + brush strokes)
  const mc = document.createElement('canvas');
  mc.width = natW;
  mc.height = natH;
  const mctx = mc.getContext('2d')!;
  mctx.imageSmoothingEnabled = true;
  mctx.imageSmoothingQuality = 'high';
  mctx.fillStyle = layer.layerMaskInverted ? '#000000' : '#ffffff';
  mctx.fillRect(0, 0, natW, natH);

  if (layer.layerMaskSrc) {
    const mImg = await loadCachedMaskImage(layer.layerMaskSrc);
    if (mImg) mctx.drawImage(mImg, 0, 0, natW, natH);
  }
  if (layer.maskBrushStrokes?.length) {
    const sx = natW / Math.max(1, layer.width);
    const sy = natH / Math.max(1, layer.height);
    renderBrushStrokesToContext(mctx, layer.maskBrushStrokes, sx, sy);
  }

  const md = mctx.getImageData(0, 0, natW, natH);
  const mArr = md.data;
  for (let i = 0; i < mArr.length; i += 4) {
    const lum = Math.round(0.299 * mArr[i] + 0.587 * mArr[i + 1] + 0.114 * mArr[i + 2]);
    mArr[i] = 255;
    mArr[i + 1] = 255;
    mArr[i + 2] = 255;
    mArr[i + 3] = Math.round((lum * mArr[i + 3]) / 255);
  }
  mctx.putImageData(md, 0, 0);

  octx.save();
  octx.globalCompositeOperation = 'destination-in';
  octx.drawImage(mc, 0, 0, natW, natH);
  octx.restore();
  mc.width = 0;
  mc.height = 0;

  const targetKey = layer.smartObjectKey || `baked:${layer.id}:${Date.now()}`;
  const committed = await commitCanvasToSmartObjectBuffer(targetKey, out);
  return {
    bakedUrl: committed.url,
    smartObjectKey: targetKey,
    width: committed.width,
    height: committed.height,
  };
}
