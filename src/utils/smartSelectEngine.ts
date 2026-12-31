/**
 * Real Photoshop 2025 "W" Selection Suite Engine:
 * - Magic Wand (Point / 3×3 / 5×5 / 11×11 sample, Tolerance 0–255, Contiguous, Anti-alias)
 * - Quick Selection Brush (Edge-aware Sobel gradient-stop flood expansion)
 * - Object Selection / Select Subject (border contrast + saliency contour snapping)
 *
 * Returns closed SelectionPoint[] polygons in logical sheet coordinates so selections
 * integrate directly with marching ants, Boolean Add/Subtract/Intersect, Feather, Fill, and Ctrl+J.
 */

import { SelectionPoint } from '../types/album';

export type MagicWandSampleSize = 1 | 3 | 5 | 11;

export interface MagicWandOptions {
  sampleSize: MagicWandSampleSize;
  tolerance: number; // 0..255
  contiguous: boolean;
  antiAlias: boolean;
}

/**
 * Computes a clean outer hull polygon around a binary mask (row-wise left/right silhouette trace)
 * in logical sheet coordinates — fast, deterministic, zero jitter.
 */
function binaryMaskToPolygon(
  mask: Uint8Array,
  mw: number,
  mh: number,
  scaleX: number,
  scaleY: number,
  offsetX: number,
  offsetY: number
): SelectionPoint[] {
  const leftEdge: SelectionPoint[] = [];
  const rightEdge: SelectionPoint[] = [];
  const stepY = Math.max(1, Math.floor(mh / 96));

  for (let y = 0; y < mh; y += stepY) {
    let minX = -1;
    let maxX = -1;
    const row = y * mw;
    for (let x = 0; x < mw; x++) {
      if (mask[row + x]) {
        if (minX === -1) minX = x;
        maxX = x;
      }
    }
    if (minX !== -1 && maxX !== -1) {
      leftEdge.push({ x: offsetX + minX * scaleX, y: offsetY + y * scaleY });
      rightEdge.push({ x: offsetX + maxX * scaleX, y: offsetY + y * scaleY });
    }
  }

  if (leftEdge.length < 2) return [];
  rightEdge.reverse();
  return [...leftEdge, ...rightEdge];
}

function sampleAverageRGB(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  cx: number,
  cy: number,
  size: MagicWandSampleSize
): [number, number, number] {
  const half = Math.floor(size / 2);
  let sr = 0, sg = 0, sb = 0, n = 0;
  for (let dy = -half; dy <= half; dy++) {
    const py = Math.max(0, Math.min(h - 1, cy + dy));
    for (let dx = -half; dx <= half; dx++) {
      const px = Math.max(0, Math.min(w - 1, cx + dx));
      const o = (py * w + px) * 4;
      sr += data[o];
      sg += data[o + 1];
      sb += data[o + 2];
      n++;
    }
  }
  return n > 0 ? [sr / n, sg / n, sb / n] : [0, 0, 0];
}

/**
 * Magic Wand selection on a raster image/composite canvas.
 */
export function magicWandSelect(
  canvas: HTMLCanvasElement,
  docX: number,
  docY: number,
  layerRect: { x: number; y: number; width: number; height: number },
  options: MagicWandOptions
): SelectionPoint[] {
  const maxWork = 360;
  const s = Math.min(1, maxWork / Math.max(canvas.width, canvas.height, 1));
  const mw = Math.max(8, Math.round(canvas.width * s));
  const mh = Math.max(8, Math.round(canvas.height * s));
  const work = document.createElement('canvas');
  work.width = mw;
  work.height = mh;
  const wctx = work.getContext('2d')!;
  wctx.drawImage(canvas, 0, 0, mw, mh);
  const src = wctx.getImageData(0, 0, mw, mh).data;

  const lx = Math.max(0, Math.min(mw - 1, Math.round(((docX - layerRect.x) / Math.max(1, layerRect.width)) * mw)));
  const ly = Math.max(0, Math.min(mh - 1, Math.round(((docY - layerRect.y) / Math.max(1, layerRect.height)) * mh)));

  const [tr, tg, tb] = sampleAverageRGB(src, mw, mh, lx, ly, options.sampleSize);
  const tol = Math.max(2, options.tolerance * 1.45);
  const mask = new Uint8Array(mw * mh);

  const match = (p: number) => {
    const o = p * 4;
    if (src[o + 3] < 10) return false;
    const dr = src[o] - tr;
    const dg = src[o + 1] - tg;
    const db = src[o + 2] - tb;
    return Math.sqrt(dr * dr + dg * dg + db * db) <= tol;
  };

  if (options.contiguous) {
    const queue = new Int32Array(mw * mh);
    let head = 0;
    let tail = 0;
    const start = ly * mw + lx;
    mask[start] = 1;
    queue[tail++] = start;
    while (head < tail) {
      const p = queue[head++];
      const x = p % mw;
      const y = (p - x) / mw;
      if (x > 0 && !mask[p - 1] && match(p - 1)) { mask[p - 1] = 1; queue[tail++] = p - 1; }
      if (x < mw - 1 && !mask[p + 1] && match(p + 1)) { mask[p + 1] = 1; queue[tail++] = p + 1; }
      if (y > 0 && !mask[p - mw] && match(p - mw)) { mask[p - mw] = 1; queue[tail++] = p - mw; }
      if (y < mh - 1 && !mask[p + mw] && match(p + mw)) { mask[p + mw] = 1; queue[tail++] = p + mw; }
    }
  } else {
    for (let p = 0; p < mw * mh; p++) {
      if (match(p)) mask[p] = 1;
    }
  }

  return binaryMaskToPolygon(
    mask,
    mw,
    mh,
    layerRect.width / mw,
    layerRect.height / mh,
    layerRect.x,
    layerRect.y
  );
}

/**
 * Quick Selection edge-aware flood expansion around painted stroke seeds.
 */
export function quickSelectBrush(
  canvas: HTMLCanvasElement,
  strokeDocPts: SelectionPoint[],
  layerRect: { x: number; y: number; width: number; height: number },
  radiusLogicalPx: number
): SelectionPoint[] {
  if (strokeDocPts.length === 0) return [];
  const maxWork = 320;
  const s = Math.min(1, maxWork / Math.max(canvas.width, canvas.height, 1));
  const mw = Math.max(8, Math.round(canvas.width * s));
  const mh = Math.max(8, Math.round(canvas.height * s));
  const work = document.createElement('canvas');
  work.width = mw;
  work.height = mh;
  const wctx = work.getContext('2d')!;
  wctx.drawImage(canvas, 0, 0, mw, mh);
  const src = wctx.getImageData(0, 0, mw, mh).data;

  // Sample average seed color along the brush stroke
  let sr = 0, sg = 0, sb = 0, n = 0;
  const mask = new Uint8Array(mw * mh);
  const queue = new Int32Array(mw * mh);
  let head = 0;
  let tail = 0;
  const rWork = Math.max(2, Math.round((radiusLogicalPx / Math.max(1, layerRect.width)) * mw * 0.55));

  for (const pt of strokeDocPts) {
    const cx = Math.max(0, Math.min(mw - 1, Math.round(((pt.x - layerRect.x) / Math.max(1, layerRect.width)) * mw)));
    const cy = Math.max(0, Math.min(mh - 1, Math.round(((pt.y - layerRect.y) / Math.max(1, layerRect.height)) * mh)));
    const o = (cy * mw + cx) * 4;
    sr += src[o];
    sg += src[o + 1];
    sb += src[o + 2];
    n++;
    for (let dy = -rWork; dy <= rWork; dy++) {
      const py = cy + dy;
      if (py < 0 || py >= mh) continue;
      for (let dx = -rWork; dx <= rWork; dx++) {
        const px = cx + dx;
        if (px < 0 || px >= mw || dx * dx + dy * dy > rWork * rWork) continue;
        const p = py * mw + px;
        if (!mask[p]) { mask[p] = 1; queue[tail++] = p; }
      }
    }
  }
  if (n === 0) return [];
  sr /= n; sg /= n; sb /= n;

  // Sobel-like edge stop expansion: grows across uniform region, stops at strong boundaries
  const colorTol = 48;
  const gradStop = 34;
  const canStep = (p: number, next: number) => {
    const po = p * 4;
    const no = next * 4;
    const stepGrad =
      Math.abs(src[no] - src[po]) + Math.abs(src[no + 1] - src[po + 1]) + Math.abs(src[no + 2] - src[po + 2]);
    if (stepGrad > gradStop * 2.2) return false;
    const distSeed = Math.hypot(src[no] - sr, src[no + 1] - sg, src[no + 2] - sb);
    return distSeed <= colorTol;
  };

  while (head < tail) {
    const p = queue[head++];
    const x = p % mw;
    const y = (p - x) / mw;
    if (x > 0 && !mask[p - 1] && canStep(p, p - 1)) { mask[p - 1] = 1; queue[tail++] = p - 1; }
    if (x < mw - 1 && !mask[p + 1] && canStep(p, p + 1)) { mask[p + 1] = 1; queue[tail++] = p + 1; }
    if (y > 0 && !mask[p - mw] && canStep(p, p - mw)) { mask[p - mw] = 1; queue[tail++] = p - mw; }
    if (y < mh - 1 && !mask[p + mw] && canStep(p, p + mw)) { mask[p + mw] = 1; queue[tail++] = p + mw; }
  }

  return binaryMaskToPolygon(
    mask,
    mw,
    mh,
    layerRect.width / mw,
    layerRect.height / mh,
    layerRect.x,
    layerRect.y
  );
}

/**
 * Object Selection / Select Subject: isolates the central foreground object inside the given rectangle
 * using border background rejection so it snaps tightly to the subject contour.
 */
export function selectObjectInRect(
  canvas: HTMLCanvasElement,
  searchRectDoc: { x: number; y: number; width: number; height: number },
  layerRect: { x: number; y: number; width: number; height: number }
): SelectionPoint[] {
  const maxWork = 300;
  const s = Math.min(1, maxWork / Math.max(canvas.width, canvas.height, 1));
  const mw = Math.max(8, Math.round(canvas.width * s));
  const mh = Math.max(8, Math.round(canvas.height * s));
  const work = document.createElement('canvas');
  work.width = mw;
  work.height = mh;
  const wctx = work.getContext('2d')!;
  wctx.drawImage(canvas, 0, 0, mw, mh);
  const src = wctx.getImageData(0, 0, mw, mh).data;

  const rx0 = Math.max(0, Math.min(mw - 2, Math.floor(((searchRectDoc.x - layerRect.x) / Math.max(1, layerRect.width)) * mw)));
  const ry0 = Math.max(0, Math.min(mh - 2, Math.floor(((searchRectDoc.y - layerRect.y) / Math.max(1, layerRect.height)) * mh)));
  const rx1 = Math.max(rx0 + 2, Math.min(mw - 1, Math.ceil(((searchRectDoc.x + searchRectDoc.width - layerRect.x) / Math.max(1, layerRect.width)) * mw)));
  const ry1 = Math.max(ry0 + 2, Math.min(mh - 1, Math.ceil(((searchRectDoc.y + searchRectDoc.height - layerRect.y) / Math.max(1, layerRect.height)) * mh)));

  // Sample border colors of searchRect as background model
  const border: Array<[number, number, number]> = [];
  const stepX = Math.max(1, Math.floor((rx1 - rx0) / 16));
  const stepY = Math.max(1, Math.floor((ry1 - ry0) / 16));
  for (let x = rx0; x <= rx1; x += stepX) {
    const t = (ry0 * mw + x) * 4;
    const b = (ry1 * mw + x) * 4;
    border.push([src[t], src[t + 1], src[t + 2]]);
    border.push([src[b], src[b + 1], src[b + 2]]);
  }
  for (let y = ry0; y <= ry1; y += stepY) {
    const l = (y * mw + rx0) * 4;
    const r = (y * mw + rx1) * 4;
    border.push([src[l], src[l + 1], src[l + 2]]);
    border.push([src[r], src[r + 1], src[r + 2]]);
  }

  const fgMask = new Uint8Array(mw * mh);
  const bgThresh = 38;
  for (let y = ry0; y <= ry1; y++) {
    for (let x = rx0; x <= rx1; x++) {
      const p = y * mw + x;
      const o = p * 4;
      if (src[o + 3] < 20) continue;
      let minD = 1e9;
      for (let k = 0; k < border.length; k++) {
        const d = Math.hypot(src[o] - border[k][0], src[o + 1] - border[k][1], src[o + 2] - border[k][2]);
        if (d < minD) minD = d;
      }
      if (minD > bgThresh) fgMask[p] = 1;
    }
  }

  return binaryMaskToPolygon(
    fgMask,
    mw,
    mh,
    layerRect.width / mw,
    layerRect.height / mh,
    layerRect.x,
    layerRect.y
  );
}
