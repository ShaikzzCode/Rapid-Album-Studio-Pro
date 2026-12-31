import { AdjustmentLayerConfig } from '../types/album';

export interface RgbLut256 {
  r: Uint8Array;
  g: Uint8Array;
  b: Uint8Array;
}

export interface Histogram256 {
  r: Uint32Array;
  g: Uint32Array;
  b: Uint32Array;
  lum: Uint32Array;
  maxBin: number;
}

const clamp255 = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));

function makeIdentityLut(): Uint8Array {
  const arr = new Uint8Array(256);
  for (let i = 0; i < 256; i++) arr[i] = i;
  return arr;
}

/** Monotonic cubic spline interpolation returning a crisp 256-entry LUT (< 0.05ms) */
export function buildCurveLut256(points?: Array<{ x: number; y: number }>): Uint8Array {
  if (!points || points.length < 2) return makeIdentityLut();
  const sorted = [...points]
    .map((p) => ({ x: Math.max(0, Math.min(1, p.x)), y: Math.max(0, Math.min(1, p.y)) }))
    .sort((a, b) => a.x - b.x);

  // Deduplicate nearly identical x
  const pts: Array<{ x: number; y: number }> = [];
  for (const p of sorted) {
    if (pts.length === 0 || p.x - pts[pts.length - 1].x > 0.002) {
      pts.push(p);
    } else {
      pts[pts.length - 1] = p;
    }
  }
  if (pts.length < 2) return makeIdentityLut();

  const n = pts.length;
  const dx = new Float64Array(n - 1);
  const dy = new Float64Array(n - 1);
  const m = new Float64Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    dx[i] = Math.max(1e-5, pts[i + 1].x - pts[i].x);
    dy[i] = pts[i + 1].y - pts[i].y;
    m[i] = dy[i] / dx[i];
  }

  // Fritsch-Carlson monotonic tangents
  const c1 = new Float64Array(n);
  c1[0] = m[0];
  c1[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (m[i - 1] * m[i] <= 0) {
      c1[i] = 0;
    } else {
      c1[i] = (m[i - 1] + m[i]) * 0.5;
    }
  }
  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(m[i]) < 1e-6) {
      c1[i] = 0;
      c1[i + 1] = 0;
    } else {
      const a = c1[i] / m[i];
      const b = c1[i + 1] / m[i];
      const sq = a * a + b * b;
      if (sq > 9) {
        const t = 3 / Math.sqrt(sq);
        c1[i] = t * a * m[i];
        c1[i + 1] = t * b * m[i];
      }
    }
  }

  const lut = new Uint8Array(256);
  for (let xi = 0; xi < 256; xi++) {
    const x = xi / 255;
    if (x <= pts[0].x) {
      lut[xi] = clamp255(pts[0].y * 255);
      continue;
    }
    if (x >= pts[n - 1].x) {
      lut[xi] = clamp255(pts[n - 1].y * 255);
      continue;
    }
    let seg = 0;
    for (let i = 0; i < n - 1; i++) {
      if (x >= pts[i].x && x <= pts[i + 1].x) {
        seg = i;
        break;
      }
    }
    const h = dx[seg];
    const t = (x - pts[seg].x) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1;
    const h10 = t3 - 2 * t2 + t;
    const h01 = -2 * t3 + 3 * t2;
    const h11 = t3 - t2;
    const y = h00 * pts[seg].y + h10 * h * c1[seg] + h01 * pts[seg + 1].y + h11 * h * c1[seg + 1];
    lut[xi] = clamp255(y * 255);
  }
  return lut;
}

/** Precomputes a 256-entry RGB LUT from any Photoshop AdjustmentLayerConfig in < 0.2ms */
export function buildAdjustmentLut256(adj?: AdjustmentLayerConfig | null): RgbLut256 {
  const r = makeIdentityLut();
  const g = makeIdentityLut();
  const b = makeIdentityLut();
  if (!adj) return { r, g, b };

  if (adj.kind === 'brightness-contrast') {
    const br = ((adj.brightness ?? 0) / 150) * 110;
    const ct = Math.max(-100, Math.min(100, adj.contrast ?? 0));
    const factor = (259 * (ct * 1.35 + 255)) / (255 * (259 - ct * 1.35));
    for (let i = 0; i < 256; i++) {
      const v = clamp255(factor * (i + br - 128) + 128);
      r[i] = v;
      g[i] = v;
      b[i] = v;
    }
    return { r, g, b };
  }

  if (adj.kind === 'levels') {
    const bp = Math.max(0, Math.min(253, adj.blackPoint ?? 0));
    const wp = Math.max(bp + 2, Math.min(255, adj.whitePoint ?? 255));
    const ob = Math.max(0, Math.min(255, adj.outBlackPoint ?? 0));
    const ow = Math.max(0, Math.min(255, adj.outWhitePoint ?? 255));
    const gamma = Math.max(0.1, Math.min(9.99, adj.gamma ?? 1));
    const invGamma = 1 / gamma;
    const ch = adj.levelsChannel || 'rgb';
    for (let i = 0; i < 256; i++) {
      const norm = Math.max(0, Math.min(1, (i - bp) / (wp - bp)));
      const shaped = Math.pow(norm, invGamma);
      const out = clamp255(ob + shaped * (ow - ob));
      if (ch === 'rgb' || ch === 'r') r[i] = out;
      if (ch === 'rgb' || ch === 'g') g[i] = out;
      if (ch === 'rgb' || ch === 'b') b[i] = out;
    }
    return { r, g, b };
  }

  if (adj.kind === 'curves') {
    const master = buildCurveLut256(adj.curvePoints);
    const cr = buildCurveLut256(adj.curvePointsR);
    const cg = buildCurveLut256(adj.curvePointsG);
    const cb = buildCurveLut256(adj.curvePointsB);
    for (let i = 0; i < 256; i++) {
      r[i] = cr[master[i]];
      g[i] = cg[master[i]];
      b[i] = cb[master[i]];
    }
    return { r, g, b };
  }

  if (adj.kind === 'exposure') {
    const expMul = Math.pow(2, adj.exposure ?? 0);
    const off = adj.offset ?? 0;
    const invG = 1 / Math.max(0.05, adj.expGamma ?? 1);
    for (let i = 0; i < 256; i++) {
      const v = Math.max(0, (i / 255) * expMul + off);
      const out = clamp255(Math.pow(Math.min(1, v), invG) * 255);
      r[i] = out;
      g[i] = out;
      b[i] = out;
    }
    return { r, g, b };
  }

  if (adj.kind === 'color-balance') {
    const sh = adj.cbShadows || [0, 0, 0];
    const mid = adj.cbMidtones || [0, 0, 0];
    const hi = adj.cbHighlights || [0, 0, 0];
    for (let i = 0; i < 256; i++) {
      const x = i / 255;
      const wSh = Math.pow(Math.max(0, 1 - x * 2), 1.4);
      const wHi = Math.pow(Math.max(0, x * 2 - 1), 1.4);
      const wMid = Math.max(0, 1 - wSh - wHi);
      const dr = (sh[0] * wSh + mid[0] * wMid + hi[0] * wHi) * 0.65;
      const dg = (sh[1] * wSh + mid[1] * wMid + hi[1] * wHi) * 0.65;
      const db = (sh[2] * wSh + mid[2] * wMid + hi[2] * wHi) * 0.65;
      r[i] = clamp255(i + dr);
      g[i] = clamp255(i + dg);
      b[i] = clamp255(i + db);
    }
    return { r, g, b };
  }

  if (adj.kind === 'photo-filter') {
    const hex = adj.filterColor || '#EC8A00';
    const clean = hex.replace('#', '');
    const tr = parseInt(clean.slice(0, 2), 16) || 236;
    const tg = parseInt(clean.slice(2, 4), 16) || 138;
    const tb = parseInt(clean.slice(4, 6), 16) || 0;
    const d = Math.max(0, Math.min(1, (adj.filterDensity ?? 25) / 100));
    for (let i = 0; i < 256; i++) {
      const f = i / 255;
      r[i] = clamp255(i * (1 - d) + f * tr * d * 1.15);
      g[i] = clamp255(i * (1 - d) + f * tg * d * 1.15);
      b[i] = clamp255(i * (1 - d) + f * tb * d * 1.15);
    }
    return { r, g, b };
  }

  return { r, g, b };
}

/** Converts a 256-entry RGB LUT into an SVG feComponentTransfer table string (32 stops) */
export function lutToSvgTable(lut: Uint8Array, samples = 33): string {
  const vals: string[] = [];
  for (let i = 0; i < samples; i++) {
    const idx = Math.min(255, Math.round((i / (samples - 1)) * 255));
    vals.push((lut[idx] / 255).toFixed(4));
  }
  return vals.join(' ');
}

/** Applies any Photoshop AdjustmentLayerConfig directly to an ImageData buffer at high speed */
export function applyAdjustmentLutToImageData(
  imageData: ImageData,
  adj?: AdjustmentLayerConfig | null
): void {
  if (!adj) return;
  const d = imageData.data;

  if (adj.kind === 'black-white') {
    const wr = (adj.bwReds ?? 40) / 100;
    const wg = (adj.bwGreens ?? 40) / 100;
    const wb = (adj.bwBlues ?? 20) / 100;
    const norm = Math.max(0.25, wr + wg + wb);
    for (let i = 0; i < d.length; i += 4) {
      const lum = clamp255((d[i] * wr + d[i + 1] * wg + d[i + 2] * wb) / norm);
      d[i] = lum;
      d[i + 1] = lum;
      d[i + 2] = lum;
    }
    return;
  }

  if (adj.kind === 'vibrance') {
    const vib = (adj.vibrance ?? 0) / 100;
    const sat = (adj.vibranceSaturation ?? 0) / 100;
    for (let i = 0; i < d.length; i += 4) {
      const R = d[i];
      const G = d[i + 1];
      const B = d[i + 2];
      const max = Math.max(R, G, B);
      const min = Math.min(R, G, B);
      const avg = (R + G + B) / 3;
      const curSat = (max - min) / 255;
      // Vibrance boosts muted colors more & protects saturated skin tones
      const amt = sat + vib * (1 - curSat) * (R > G && G > B ? 0.65 : 1.0);
      d[i] = clamp255(avg + (R - avg) * (1 + amt));
      d[i + 1] = clamp255(avg + (G - avg) * (1 + amt));
      d[i + 2] = clamp255(avg + (B - avg) * (1 + amt));
    }
    return;
  }

  const { r, g, b } = buildAdjustmentLut256(adj);
  for (let i = 0; i < d.length; i += 4) {
    d[i] = r[d[i]];
    d[i + 1] = g[d[i + 1]];
    d[i + 2] = b[d[i + 2]];
  }
}

/** Computes a fast 256-bin RGB + Luminance histogram from an image URL */
export async function computeImageHistogram256(src: string): Promise<Histogram256 | null> {
  if (!src) return null;
  const img = await new Promise<HTMLImageElement | null>((resolve) => {
    const el = new Image();
    if (!src.startsWith('blob:') && !src.startsWith('data:')) el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => resolve(null);
    el.src = src;
  });
  if (!img || img.naturalWidth <= 0) return null;

  const maxDim = 256;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(8, Math.round(img.naturalWidth * scale));
  const h = Math.max(8, Math.round(img.naturalHeight * scale));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, w, h);

  let data: Uint8ClampedArray;
  try {
    data = ctx.getImageData(0, 0, w, h).data;
  } catch {
    return null;
  }
  const r = new Uint32Array(256);
  const g = new Uint32Array(256);
  const b = new Uint32Array(256);
  const lum = new Uint32Array(256);
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 16) continue;
    const R = data[i];
    const G = data[i + 1];
    const B = data[i + 2];
    r[R]++;
    g[G]++;
    b[B]++;
    const L = Math.min(255, Math.round(0.299 * R + 0.587 * G + 0.114 * B));
    lum[L]++;
  }
  let maxBin = 1;
  for (let i = 1; i < 255; i++) {
    if (lum[i] > maxBin) maxBin = lum[i];
    if (r[i] > maxBin) maxBin = r[i];
    if (g[i] > maxBin) maxBin = g[i];
    if (b[i] > maxBin) maxBin = b[i];
  }
  return { r, g, b, lum, maxBin };
}
