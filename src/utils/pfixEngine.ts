/**
 * High-speed non-destructive HTML5 Canvas pixel engine for P-Fix retouching,
 * color correction, .cube 3D LUTs, spot/patch healing, and subject BG removal.
 */

export type PFixPhotoEffect =
  | 'none'
  | 'soft_glow'
  | 'vivid_wedding'
  | 'matte_film'
  | 'classic_bw'
  | 'sepia_gold';

export type PFixColorGrading =
  | 'none'
  | 'warm_peach'
  | 'teal_orange'
  | 'royal_gold'
  | 'pastel_pink'
  | 'moody_contrast';

export interface PFixHealPatch {
  /** Normalized 0..1 coordinates on the source photo */
  x: number;
  y: number;
  /** Normalized radius relative to max(width, height) */
  radius: number;
  /** Feather 0..1 */
  feather: number;
  /** Optional sampled offset (normalized) */
  srcDx?: number;
  srcDy?: number;
}

export interface PFixBgBrushStroke {
  mode: 'erase' | 'restore';
  /** Normalized 0..1 points */
  points: Array<{ x: number; y: number }>;
  /** Normalized radius relative to max(width, height) */
  radius: number;
  feather: number;
}

export interface CubeLutData {
  name: string;
  size: number;
  data: Float32Array;
}

export interface PFixSettings {
  // Quick auto flags (cumulative levels)
  oneClickFinish: number; // 0..3
  autoLight: number; // 0..3
  autoColor: number; // 0..3
  underLightFix: number; // 0..3
  overLightFix: number; // 0..3
  photoBoost: number; // 0..3
  noiseReduce: number; // 0..3
  faceLight: number; // -3..5 (each +1 lifts skin tones ~12%)

  // Core adjustments
  exposure: number; // stops (-4..+4)
  brightness: number; // -100..+100
  contrast: number; // -100..+100
  saturation: number; // -100..+100
  shadows: number; // -100..+100
  highlights: number; // -100..+100
  temperature: number; // -100 (cool) .. +100 (warm)

  // RGB & CMY channel balance (-60..+60)
  red: number;
  green: number;
  blue: number;
  cyan: number;
  magenta: number;
  yellow: number;

  // Color Cast Remove cumulative counters
  castRed: number;
  castYellow: number;
  castGreen: number;
  castBlue: number;

  // Effects & grading
  photoEffect: PFixPhotoEffect;
  colorGrading: PFixColorGrading;
  lutName: string | null;
  lutIntensity: number; // 0..100

  // Retouching
  smooth: number; // 0..100
  skinEvenness: number; // 0..100
  teethWhiten: number; // 0..100
  sharpen: number; // 0..100
  healPatches: PFixHealPatch[];

  // BG Removal
  bgRemoved: boolean;
  bgTolerance: number; // 5..95
  bgFeather: number; // 0..40
  bgStrokes: PFixBgBrushStroke[];
}

export const DEFAULT_PFIX_SETTINGS: PFixSettings = {
  oneClickFinish: 0,
  autoLight: 0,
  autoColor: 0,
  underLightFix: 0,
  overLightFix: 0,
  photoBoost: 0,
  noiseReduce: 0,
  faceLight: 0,
  exposure: 0,
  brightness: 0,
  contrast: 0,
  saturation: 0,
  shadows: 0,
  highlights: 0,
  temperature: 0,
  red: 0,
  green: 0,
  blue: 0,
  cyan: 0,
  magenta: 0,
  yellow: 0,
  castRed: 0,
  castYellow: 0,
  castGreen: 0,
  castBlue: 0,
  photoEffect: 'none',
  colorGrading: 'none',
  lutName: null,
  lutIntensity: 100,
  smooth: 0,
  skinEvenness: 0,
  teethWhiten: 0,
  sharpen: 0,
  healPatches: [],
  bgRemoved: false,
  bgTolerance: 32,
  bgFeather: 4,
  bgStrokes: [],
};

export const PFIX_PHOTO_EFFECTS: Array<{ id: PFixPhotoEffect; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'soft_glow', label: 'Soft Glow' },
  { id: 'vivid_wedding', label: 'Vivid Wedding' },
  { id: 'matte_film', label: 'Matte Film' },
  { id: 'classic_bw', label: 'Classic B&W' },
  { id: 'sepia_gold', label: 'Sepia Gold' },
];

export const PFIX_COLOR_GRADINGS: Array<{ id: PFixColorGrading; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'warm_peach', label: 'Warm Peach Skin' },
  { id: 'teal_orange', label: 'Teal & Orange' },
  { id: 'royal_gold', label: 'Royal Gold' },
  { id: 'pastel_pink', label: 'Pastel Pink' },
  { id: 'moody_contrast', label: 'Moody Contrast' },
];

// Session-level registry of loaded .cube 3D LUTs keyed by filename
const lutCache = new Map<string, CubeLutData>();

export function registerCubeLut(lut: CubeLutData): void {
  lutCache.set(lut.name, lut);
}

export function getCubeLut(name: string | null): CubeLutData | null {
  if (!name) return null;
  return lutCache.get(name) || null;
}

export function parseCubeLut(name: string, text: string): CubeLutData {
  let size = 0;
  const values: number[] = [];
  const lines = text.split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (/^TITLE\b/i.test(line) || /^DOMAIN_/i.test(line) || /^LUT_1D_SIZE\b/i.test(line)) continue;
    if (/^LUT_3D_SIZE\b/i.test(line)) {
      const m = line.match(/(\d+)/);
      if (m) size = parseInt(m[1], 10);
      continue;
    }
    const parts = line.split(/\s+/);
    if (parts.length >= 3) {
      const r = parseFloat(parts[0]);
      const g = parseFloat(parts[1]);
      const b = parseFloat(parts[2]);
      if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
        values.push(r, g, b);
      }
    }
  }
  if (size <= 1) {
    const approx = Math.round(Math.cbrt(values.length / 3));
    if (approx > 1) size = approx;
  }
  if (size <= 1 || values.length < size * size * size * 3) {
    throw new Error('Invalid .cube 3D LUT file.');
  }
  return {
    name,
    size,
    data: new Float32Array(values.slice(0, size * size * size * 3)),
  };
}

export function clonePFixSettings(s: PFixSettings): PFixSettings {
  return {
    ...s,
    healPatches: s.healPatches.map((p) => ({ ...p })),
    bgStrokes: s.bgStrokes.map((st) => ({
      ...st,
      points: st.points.map((pt) => ({ ...pt })),
    })),
  };
}

export function isPFixModified(s?: PFixSettings | null): boolean {
  if (!s) return false;
  return (
    s.oneClickFinish > 0 ||
    s.autoLight > 0 ||
    s.autoColor > 0 ||
    s.underLightFix > 0 ||
    s.overLightFix > 0 ||
    s.photoBoost > 0 ||
    s.noiseReduce > 0 ||
    s.faceLight !== 0 ||
    s.exposure !== 0 ||
    s.brightness !== 0 ||
    s.contrast !== 0 ||
    s.saturation !== 0 ||
    s.shadows !== 0 ||
    s.highlights !== 0 ||
    s.temperature !== 0 ||
    s.red !== 0 ||
    s.green !== 0 ||
    s.blue !== 0 ||
    s.cyan !== 0 ||
    s.magenta !== 0 ||
    s.yellow !== 0 ||
    s.castRed > 0 ||
    s.castYellow > 0 ||
    s.castGreen > 0 ||
    s.castBlue > 0 ||
    s.photoEffect !== 'none' ||
    s.colorGrading !== 'none' ||
    Boolean(s.lutName) ||
    s.smooth > 0 ||
    s.skinEvenness > 0 ||
    s.teethWhiten > 0 ||
    s.sharpen > 0 ||
    s.healPatches.length > 0 ||
    s.bgRemoved ||
    s.bgStrokes.length > 0
  );
}

const clamp255 = (v: number): number => (v < 0 ? 0 : v > 255 ? 255 : v);

function loadImgCached(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    if (!src.startsWith('data:') && !src.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function skinProbability(r: number, g: number, b: number): number {
  // Fast YCbCr skin-tone likelihood (works reliably across Indian/South Asian & diverse skin tones)
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  if (cb < 72 || cb > 132 || cr < 128 || cr > 180) return 0;
  const dCb = (cb - 102) / 28;
  const dCr = (cr - 150) / 24;
  const d2 = dCb * dCb + dCr * dCr;
  if (d2 >= 1) return 0;
  return 1 - d2;
}

function sampleLut(lut: CubeLutData, r: number, g: number, b: number): [number, number, number] {
  const s = lut.size;
  const max = s - 1;
  const fr = Math.max(0, Math.min(1, r / 255)) * max;
  const fg = Math.max(0, Math.min(1, g / 255)) * max;
  const fb = Math.max(0, Math.min(1, b / 255)) * max;
  const r0 = Math.floor(fr);
  const g0 = Math.floor(fg);
  const b0 = Math.floor(fb);
  const r1 = Math.min(max, r0 + 1);
  const g1 = Math.min(max, g0 + 1);
  const b1 = Math.min(max, b0 + 1);
  const dr = fr - r0;
  const dg = fg - g0;
  const db = fb - b0;

  const idx = (ri: number, gi: number, bi: number) => (bi * s * s + gi * s + ri) * 3;
  const d = lut.data;

  const i000 = idx(r0, g0, b0);
  const i100 = idx(r1, g0, b0);
  const i010 = idx(r0, g1, b0);
  const i110 = idx(r1, g1, b0);
  const i001 = idx(r0, g0, b1);
  const i101 = idx(r1, g0, b1);
  const i011 = idx(r0, g1, b1);
  const i111 = idx(r1, g1, b1);

  const out: [number, number, number] = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const c00 = d[i000 + c] * (1 - dr) + d[i100 + c] * dr;
    const c10 = d[i010 + c] * (1 - dr) + d[i110 + c] * dr;
    const c01 = d[i001 + c] * (1 - dr) + d[i101 + c] * dr;
    const c11 = d[i011 + c] * (1 - dr) + d[i111 + c] * dr;
    const c0 = c00 * (1 - dg) + c10 * dg;
    const c1 = c01 * (1 - dg) + c11 * dg;
    out[c] = (c0 * (1 - db) + c1 * db) * 255;
  }
  return out;
}

/** Fast separable 2-pass blur buffer for skin smoothing, noise reduction, and sharpening */
function createBlurredCopy(
  src: Uint8ClampedArray,
  w: number,
  h: number,
  radius: number
): Uint8ClampedArray {
  const r = Math.max(1, Math.min(8, Math.round(radius)));
  const tmp = new Uint8ClampedArray(src.length);
  const out = new Uint8ClampedArray(src.length);
  const stride = w * 4;

  // Horizontal pass
  for (let y = 0; y < h; y++) {
    const row = y * stride;
    for (let x = 0; x < w; x++) {
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let count = 0;
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w - 1, x + r);
      for (let kx = x0; kx <= x1; kx++) {
        const i = row + kx * 4;
        sr += src[i];
        sg += src[i + 1];
        sb += src[i + 2];
        count++;
      }
      const o = row + x * 4;
      tmp[o] = sr / count;
      tmp[o + 1] = sg / count;
      tmp[o + 2] = sb / count;
      tmp[o + 3] = src[o + 3];
    }
  }

  // Vertical pass
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(h - 1, y + r);
    for (let x = 0; x < w; x++) {
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let count = 0;
      for (let ky = y0; ky <= y1; ky++) {
        const i = ky * stride + x * 4;
        sr += tmp[i];
        sg += tmp[i + 1];
        sb += tmp[i + 2];
        count++;
      }
      const o = y * stride + x * 4;
      out[o] = sr / count;
      out[o + 1] = sg / count;
      out[o + 2] = sb / count;
      out[o + 3] = src[o + 3];
    }
  }

  return out;
}

/**
 * High-accuracy multi-cluster edge-seeded background removal with interior hole detection,
 * halo decontamination, and smooth soft-feathered alpha edge.
 */
function applyAutoBgRemoval(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  tolerance: number,
  feather: number
): void {
  const total = w * h;
  const visited = new Uint8Array(total);
  const bgMask = new Uint8Array(total);

  // Perceptual weighted RGB distance (redmean-inspired, handles skin vs studio/sky cleanly)
  const colorDistSq = (
    r1: number,
    g1: number,
    b1: number,
    r2: number,
    g2: number,
    b2: number
  ) => {
    const rMean = (r1 + r2) * 0.5;
    const dr = r1 - r2;
    const dg = g1 - g2;
    const db = b1 - b2;
    return (2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db;
  };

  // Build quantized color palette clusters from all 4 borders + 4% outer margin
  const bucketMap = new Map<number, { r: number; g: number; b: number; count: number }>();
  const samplePx = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    if (data[i + 3] < 40) return;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const cur = bucketMap.get(key);
    if (cur) {
      cur.r += r;
      cur.g += g;
      cur.b += b;
      cur.count++;
    } else {
      bucketMap.set(key, { r, g, b, count: 1 });
    }
  };
  const stepX = Math.max(1, Math.floor(w / 48));
  const stepY = Math.max(1, Math.floor(h / 48));
  const marginX = Math.max(1, Math.floor(w * 0.03));
  const marginY = Math.max(1, Math.floor(h * 0.03));
  for (let x = 0; x < w; x += stepX) {
    samplePx(x, 0);
    samplePx(x, Math.min(h - 1, marginY));
    samplePx(x, h - 1);
    samplePx(x, Math.max(0, h - 1 - marginY));
  }
  for (let y = 0; y < h; y += stepY) {
    samplePx(0, y);
    samplePx(Math.min(w - 1, marginX), y);
    samplePx(w - 1, y);
    samplePx(Math.max(0, w - 1 - marginX), y);
  }

  // Keep up to 14 dominant edge color clusters
  const seeds = Array.from(bucketMap.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 14)
    .map((c) => [c.r / c.count, c.g / c.count, c.b / c.count] as [number, number, number]);

  if (seeds.length === 0) return;

  // Thresholds tuned so tolerance 28..45 cleanly separates portraits from studio/outdoor BG
  const tolNorm = Math.max(8, Math.min(95, tolerance));
  const seedTolSq = Math.pow(tolNorm * 4.4, 2); // perceptual weighted distance
  const strictSeedTolSq = Math.pow(tolNorm * 2.5, 2);
  const localTolSq = Math.pow(Math.max(16, tolNorm * 1.9), 2);

  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const minDistToSeeds = (r: number, g: number, b: number) => {
    let best = Infinity;
    for (let s = 0; s < seeds.length; s++) {
      const d2 = colorDistSq(r, g, b, seeds[s][0], seeds[s][1], seeds[s][2]);
      if (d2 < best) best = d2;
    }
    return best;
  };

  const enqueue = (px: number) => {
    if (visited[px]) return;
    visited[px] = 1;
    queue[tail++] = px;
  };

  // Seed flood-fill from entire border frame (every pixel matching BG cluster or already transparent)
  for (let x = 0; x < w; x++) {
    const t = x;
    const ti = t * 4;
    if (data[ti + 3] < 40 || minDistToSeeds(data[ti], data[ti + 1], data[ti + 2]) <= seedTolSq) {
      enqueue(t);
    }
    const bt = (h - 1) * w + x;
    const bi = bt * 4;
    if (data[bi + 3] < 40 || minDistToSeeds(data[bi], data[bi + 1], data[bi + 2]) <= seedTolSq) {
      enqueue(bt);
    }
  }
  for (let y = 0; y < h; y++) {
    const l = y * w;
    const li = l * 4;
    if (data[li + 3] < 40 || minDistToSeeds(data[li], data[li + 1], data[li + 2]) <= seedTolSq) {
      enqueue(l);
    }
    const rr = y * w + (w - 1);
    const ri = rr * 4;
    if (data[ri + 3] < 40 || minDistToSeeds(data[ri], data[ri + 1], data[ri + 2]) <= seedTolSq) {
      enqueue(rr);
    }
  }

  // BFS flood fill from borders inward
  while (head < tail) {
    const p = queue[head++];
    bgMask[p] = 1;
    const pi = p * 4;
    const pr = data[pi];
    const pg = data[pi + 1];
    const pb = data[pi + 2];
    const x = p % w;
    const y = (p - x) / w;

    const tryNext = (np: number) => {
      if (visited[np]) return;
      const ni = np * 4;
      const nr = data[ni];
      const ng = data[ni + 1];
      const nb = data[ni + 2];
      if (
        data[ni + 3] < 40 ||
        (colorDistSq(nr, ng, nb, pr, pg, pb) <= localTolSq &&
          minDistToSeeds(nr, ng, nb) <= seedTolSq * 1.45) ||
        minDistToSeeds(nr, ng, nb) <= strictSeedTolSq
      ) {
        visited[np] = 1;
        queue[tail++] = np;
      }
    };

    if (x > 0) tryNext(p - 1);
    if (x < w - 1) tryNext(p + 1);
    if (y > 0) tryNext(p - w);
    if (y < h - 1) tryNext(p + w);
  }

  // Remove obvious disconnected background pockets (e.g. gaps between arm & waist) matching strict seed colors,
  // while protecting skin tones in the center frame so faces/hands never punch out!
  const cxMin = w * 0.16;
  const cxMax = w * 0.84;
  const cyMin = h * 0.08;
  const cyMax = h * 0.92;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      if (bgMask[p]) continue;
      const i = p * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const inCenter = x > cxMin && x < cxMax && y > cyMin && y < cyMax;
      if (inCenter && skinProbability(r, g, b) > 0.18) continue;
      const dSeed = minDistToSeeds(r, g, b);
      if (dSeed <= strictSeedTolSq * 0.65) {
        bgMask[p] = 1;
      }
    }
  }

  // Fallback: if border flood removed almost nothing (< 4% of image), widen distance cleanly so BG Remove always responds visibly!
  let removedCount = 0;
  for (let p = 0; p < total; p++) if (bgMask[p]) removedCount++;
  if (removedCount < total * 0.04) {
    const looseTolSq = seedTolSq * 2.2;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        const i = p * 4;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const distFromCenter = Math.hypot((x - w * 0.5) / (w * 0.5), (y - h * 0.5) / (h * 0.5));
        if (distFromCenter < 0.58 && skinProbability(r, g, b) > 0.12) continue;
        if (minDistToSeeds(r, g, b) <= looseTolSq * (0.75 + distFromCenter * 0.55)) {
          bgMask[p] = 1;
        }
      }
    }
  }

  // Hard cutout
  if (feather <= 0) {
    for (let p = 0; p < total; p++) {
      if (bgMask[p]) data[p * 4 + 3] = 0;
    }
    return;
  }

  // Smooth feathered alpha edge using separable box blur on inverse BG mask
  const rBlur = Math.max(1, Math.min(10, Math.round(feather / 2)));
  const alphaMask = new Float32Array(total);
  for (let p = 0; p < total; p++) alphaMask[p] = bgMask[p] ? 0 : 1;

  const tmp = new Float32Array(total);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - rBlur);
      const x1 = Math.min(w - 1, x + rBlur);
      let s = 0;
      for (let kx = x0; kx <= x1; kx++) s += alphaMask[row + kx];
      tmp[row + x] = s / (x1 - x0 + 1);
    }
  }
  const avgSeedR = seeds[0][0];
  const avgSeedG = seeds[0][1];
  const avgSeedB = seeds[0][2];
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - rBlur);
    const y1 = Math.min(h - 1, y + rBlur);
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let ky = y0; ky <= y1; ky++) s += tmp[ky * w + x];
      const p = y * w + x;
      const i = p * 4;
      const a = bgMask[p] ? 0 : s / (y1 - y0 + 1);
      const outA = Math.round(data[i + 3] * Math.max(0, Math.min(1, (a - 0.12) * 1.25)));
      data[i + 3] = outA;
      // Gentle edge color decontamination to kill bright/green halo on semi-transparent edge pixels
      if (outA > 0 && outA < 235) {
        const pull = (1 - outA / 255) * 0.35;
        data[i] = clamp255(data[i] - (avgSeedR - data[i]) * pull);
        data[i + 1] = clamp255(data[i + 1] - (avgSeedG - data[i + 1]) * pull);
        data[i + 2] = clamp255(data[i + 2] - (avgSeedB - data[i + 2]) * pull);
      }
    }
  }
}

function applyHealPatches(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  patches: PFixHealPatch[]
): void {
  if (!patches.length) return;
  const maxDim = Math.max(w, h);
  for (const patch of patches) {
    const cx = patch.x * w;
    const cy = patch.y * h;
    const r = Math.max(4, patch.radius * maxDim);
    // Sample surrounding clean ring shifted slightly to avoid copying the blemish itself
    const dx = (patch.srcDx ?? 0) !== 0 ? (patch.srcDx! * w) : r * 1.35;
    const dy = (patch.srcDy ?? 0) !== 0 ? (patch.srcDy! * h) : -r * 0.45;
    const sx = Math.max(r, Math.min(w - r, cx + dx));
    const sy = Math.max(r, Math.min(h - r, cy + dy));

    const size = Math.ceil(r * 2);
    const stamp = document.createElement('canvas');
    stamp.width = size;
    stamp.height = size;
    const sCtx = stamp.getContext('2d')!;
    sCtx.drawImage(ctx.canvas, sx - r, sy - r, size, size, 0, 0, size, size);

    // Feathered circular radial mask
    const featherInner = Math.max(0.15, 1 - Math.max(0.2, patch.feather));
    sCtx.globalCompositeOperation = 'destination-in';
    const grad = sCtx.createRadialGradient(r, r, r * featherInner, r, r, r);
    grad.addColorStop(0, 'rgba(0,0,0,0.95)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    sCtx.fillStyle = grad;
    sCtx.fillRect(0, 0, size, size);

    ctx.save();
    ctx.drawImage(stamp, cx - r, cy - r);
    ctx.restore();
  }
}

function applyBgBrushStrokes(
  ctx: CanvasRenderingContext2D,
  origCanvas: HTMLCanvasElement,
  w: number,
  h: number,
  strokes: PFixBgBrushStroke[]
): void {
  if (!strokes.length) return;
  const maxDim = Math.max(w, h);
  for (const st of strokes) {
    if (!st.points.length) continue;
    const r = Math.max(4, st.radius * maxDim);
    const feather = Math.max(0, Math.min(1, st.feather));

    if (st.mode === 'erase') {
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      for (const pt of st.points) {
        const px = pt.x * w;
        const py = pt.y * h;
        const g = ctx.createRadialGradient(px, py, r * Math.max(0.1, 1 - feather), px, py, r);
        g.addColorStop(0, 'rgba(0,0,0,1)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else {
      // Restore original RGB+A pixels in brushed mask
      const mask = document.createElement('canvas');
      mask.width = w;
      mask.height = h;
      const mCtx = mask.getContext('2d')!;
      mCtx.drawImage(origCanvas, 0, 0, w, h);
      mCtx.globalCompositeOperation = 'destination-in';
      const brushLayer = document.createElement('canvas');
      brushLayer.width = w;
      brushLayer.height = h;
      const bCtx = brushLayer.getContext('2d')!;
      for (const pt of st.points) {
        const px = pt.x * w;
        const py = pt.y * h;
        const g = bCtx.createRadialGradient(px, py, r * Math.max(0.1, 1 - feather), px, py, r);
        g.addColorStop(0, 'rgba(255,255,255,1)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        bCtx.fillStyle = g;
        bCtx.beginPath();
        bCtx.arc(px, py, r, 0, Math.PI * 2);
        bCtx.fill();
      }
      mCtx.drawImage(brushLayer, 0, 0);
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(mask, 0, 0);
      ctx.restore();
    }
  }
}

export async function renderPFixToCanvas(
  src: string | HTMLImageElement | HTMLCanvasElement,
  settings: PFixSettings,
  maxDim = 960
): Promise<HTMLCanvasElement | null> {
  let w = 0;
  let h = 0;
  let drawable: CanvasImageSource | null = null;

  if (typeof src === 'string') {
    const img = await loadImgCached(src);
    if (!img) return null;
    w = img.naturalWidth || img.width;
    h = img.naturalHeight || img.height;
    drawable = img;
  } else if (src instanceof HTMLImageElement) {
    w = src.naturalWidth || src.width;
    h = src.naturalHeight || src.height;
    drawable = src;
  } else {
    w = src.width;
    h = src.height;
    drawable = src;
  }

  if (w < 2 || h < 2 || !drawable) return null;

  if (maxDim > 0 && Math.max(w, h) > maxDim) {
    const s = maxDim / Math.max(w, h);
    w = Math.max(2, Math.round(w * s));
    h = Math.max(2, Math.round(h * s));
  }

  const origCanvas = document.createElement('canvas');
  origCanvas.width = w;
  origCanvas.height = h;
  origCanvas.getContext('2d')!.drawImage(drawable, 0, 0, w, h);

  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d')!;
  ctx.drawImage(origCanvas, 0, 0);

  if (!isPFixModified(settings)) {
    return out;
  }

  // 1. Spot/patch healing directly before global grading so color edits blend naturally
  if (settings.healPatches.length > 0) {
    applyHealPatches(ctx, w, h, settings.healPatches);
  }

  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;
  const totalPx = w * h;

  // Analyze luminance histogram & average RGB for auto adjustments (fast sampling stride)
  let minL = 255;
  let maxL = 0;
  let sumL = 0;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let count = 0;
  const stride = Math.max(1, Math.floor(totalPx / 8000));
  for (let p = 0; p < totalPx; p += stride) {
    const i = p * 4;
    if (d[i + 3] < 20) continue;
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    const l = 0.299 * r + 0.587 * g + 0.114 * b;
    if (l < minL) minL = l;
    if (l > maxL) maxL = l;
    sumL += l;
    sumR += r;
    sumG += g;
    sumB += b;
    count++;
  }
  const avgL = count ? sumL / count : 128;
  const avgR = count ? sumR / count : 128;
  const avgG = count ? sumG / count : 128;
  const avgB = count ? sumB / count : 128;
  const avgGray = (avgR + avgG + avgB) / 3;

  // Derived auto corrections
  const oc = settings.oneClickFinish;
  const autoLightAmt = settings.autoLight + oc * 0.7;
  const autoColorAmt = settings.autoColor + oc * 0.6;
  const levelLo = oc > 0 ? Math.min(28, minL * 0.65 * Math.min(1, oc)) : 0;
  const levelHi = oc > 0 ? Math.max(225, maxL + (255 - maxL) * 0.35) : 255;
  const levelScale = levelHi > levelLo + 10 ? 255 / (levelHi - levelLo) : 1;

  const expMul = Math.pow(
    2,
    settings.exposure * 0.35 + settings.underLightFix * 0.38 - settings.overLightFix * 0.25
  );
  const brightShift =
    settings.brightness * 1.15 +
    settings.underLightFix * 14 +
    (autoLightAmt > 0 ? (132 - avgL) * 0.42 * Math.min(1.8, autoLightAmt) : 0);
  const contrastFactor = (() => {
    const c =
      settings.contrast +
      oc * 11 +
      settings.photoBoost * 14 +
      (settings.photoEffect === 'vivid_wedding' ? 14 : 0) +
      (settings.photoEffect === 'matte_film' ? -12 : 0) +
      (settings.colorGrading === 'moody_contrast' ? 20 : 0);
    return (259 * (c + 255)) / (255 * (259 - Math.min(240, c)));
  })();

  const satMul = Math.max(
    0,
    1 +
      (settings.saturation +
        oc * 8 +
        settings.photoBoost * 18 +
        (settings.photoEffect === 'vivid_wedding' ? 22 : 0) +
        (settings.photoEffect === 'matte_film' ? -12 : 0) +
        (settings.colorGrading === 'moody_contrast' ? -8 : 0)) /
        100
  );

  const shadowLift =
    settings.shadows * 0.8 + settings.underLightFix * 44 + oc * 6;
  const highlightPull =
    settings.highlights * 0.8 - settings.overLightFix * 34;

  // Combined RGB & CMY + color temp + color cast neutralization
  let dr =
    settings.red * 1.6 -
    settings.cyan * 1.6 +
    settings.temperature * 0.65 -
    settings.castRed * 14 +
    settings.castBlue * 5 +
    oc * 4;
  let dg =
    settings.green * 1.6 -
    settings.magenta * 1.6 +
    settings.temperature * 0.1 -
    settings.castGreen * 14 -
    settings.castRed * 2;
  let db =
    settings.blue * 1.6 -
    settings.yellow * 1.6 -
    settings.temperature * 0.72 -
    settings.castBlue * 14 +
    settings.castYellow * 14 -
    oc * 3;

  // Auto gray-world white balance shift
  if (autoColorAmt > 0) {
    const strength = Math.min(0.65, autoColorAmt * 0.32);
    dr += (avgGray - avgR) * strength;
    dg += (avgGray - avgG) * strength;
    db += (avgGray - avgB) * strength;
  }

  const lut = getCubeLut(settings.lutName);
  const lutMix = Math.max(0, Math.min(1, settings.lutIntensity / 100));

  // Optional edge-preserving blur copy for smoothing / noise reduce / sharpen
  const needBlur =
    settings.smooth > 0 || settings.skinEvenness > 0 || settings.noiseReduce > 0 || settings.sharpen > 0 || oc > 0;
  const blurCopy = needBlur
    ? createBlurredCopy(
        d,
        w,
        h,
        settings.smooth > 45 ? 4 : settings.noiseReduce > 0 ? 2 : 2
      )
    : null;

  const smoothAmt = Math.min(0.85, (settings.smooth + settings.skinEvenness * 0.5) / 100);
  const noiseAmt = Math.min(0.6, settings.noiseReduce * 0.28);
  const sharpAmt = Math.min(1.6, settings.sharpen / 55 + oc * 0.18 + settings.photoBoost * 0.2);

  for (let p = 0; p < totalPx; p++) {
    const i = p * 4;
    if (d[i + 3] === 0) continue;

    let r = d[i];
    let g = d[i + 1];
    let b = d[i + 2];

    // Skin smooth / noise reduce / sharpen blending
    if (blurCopy) {
      const br = blurCopy[i];
      const bg = blurCopy[i + 1];
      const bb = blurCopy[i + 2];
      const diff = (Math.abs(r - br) + Math.abs(g - bg) + Math.abs(b - bb)) / 3;

      if (noiseAmt > 0 && diff < 24) {
        const wNoise = noiseAmt * (1 - diff / 24);
        r += (br - r) * wNoise;
        g += (bg - g) * wNoise;
        b += (bb - b) * wNoise;
      }

      if (smoothAmt > 0) {
        const sp = skinProbability(r, g, b);
        if (sp > 0.05 && diff < 34) {
          const wSm = smoothAmt * sp * (1 - diff / 34);
          r += (br - r) * wSm;
          g += (bg - g) * wSm;
          b += (bb - b) * wSm;
        }
      }

      if (sharpAmt > 0 && diff > 4) {
        r = r + (r - br) * sharpAmt;
        g = g + (g - bg) * sharpAmt;
        b = b + (b - bb) * sharpAmt;
      }
    }

    // One-click gentle levels stretch
    if (oc > 0) {
      r = (r - levelLo) * levelScale;
      g = (g - levelLo) * levelScale;
      b = (b - levelLo) * levelScale;
    }

    // Exposure & brightness
    r = r * expMul + brightShift;
    g = g * expMul + brightShift;
    b = b * expMul + brightShift;

    // Shadow lift / highlight recovery
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const tLum = Math.max(0, Math.min(1, lum / 255));
    if (shadowLift !== 0) {
      const sw = Math.pow(1 - tLum, 1.8);
      r += shadowLift * sw;
      g += shadowLift * sw;
      b += shadowLift * sw;
    }
    if (highlightPull !== 0) {
      const hw = Math.pow(tLum, 1.8);
      r += highlightPull * hw;
      g += highlightPull * hw;
      b += highlightPull * hw;
    }

    // Face Light: target skin tones & brighten smoothly without washing background
    if (settings.faceLight !== 0) {
      const sp = skinProbability(clamp255(r), clamp255(g), clamp255(b));
      if (sp > 0) {
        const lift = 1 + settings.faceLight * 0.12 * sp;
        r *= lift;
        g *= lift;
        b *= lift;
      }
    }

    // Teeth & Eye Whiten: lift bright slightly yellow/neutral regions gently
    if (settings.teethWhiten > 0) {
      const curL = 0.299 * r + 0.587 * g + 0.114 * b;
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const sat = maxC > 1 ? (maxC - minC) / maxC : 0;
      if (curL > 140 && sat < 0.34) {
        const wAmt = (settings.teethWhiten / 100) * ((curL - 140) / 115) * (1 - sat / 0.34);
        const shift = wAmt * 28;
        r += shift * 0.7;
        g += shift * 0.85;
        b += shift * 1.25;
      }
    }

    // Channel RGB/CMY + Temp + Cast
    r += dr;
    g += dg;
    b += db;

    // Contrast
    r = contrastFactor * (r - 128) + 128;
    g = contrastFactor * (g - 128) + 128;
    b = contrastFactor * (b - 128) + 128;

    // Saturation
    if (settings.photoEffect === 'classic_bw') {
      const gray = 0.299 * r + 0.587 * g + 0.114 * b;
      r = gray;
      g = gray;
      b = gray;
    } else if (settings.photoEffect === 'sepia_gold') {
      const sr = r * 0.393 + g * 0.769 + b * 0.189;
      const sg = r * 0.349 + g * 0.686 + b * 0.168;
      const sb = r * 0.272 + g * 0.534 + b * 0.131;
      r = sr;
      g = sg;
      b = sb;
    } else {
      const gray = 0.299 * r + 0.587 * g + 0.114 * b;
      r = gray + (r - gray) * satMul;
      g = gray + (g - gray) * satMul;
      b = gray + (b - gray) * satMul;
    }

    // Matte film faded blacks
    if (settings.photoEffect === 'matte_film') {
      r = r * 0.9 + 18;
      g = g * 0.9 + 17;
      b = b * 0.88 + 20;
    } else if (settings.photoEffect === 'soft_glow') {
      r = r * 0.94 + 14;
      g = g * 0.94 + 12;
      b = b * 0.94 + 10;
    }

    // Color Grading presets (split-toned shadows vs highlights)
    if (settings.colorGrading === 'warm_peach') {
      r += 10 * tLum + 4;
      g += 3 * tLum;
      b -= 6 * tLum;
    } else if (settings.colorGrading === 'teal_orange') {
      const sh = 1 - tLum;
      r += 16 * tLum - 12 * sh;
      g += 2 * sh;
      b += 14 * sh - 12 * tLum;
    } else if (settings.colorGrading === 'royal_gold') {
      r += 14 * tLum + 5;
      g += 8 * tLum + 2;
      b -= 14 * tLum;
    } else if (settings.colorGrading === 'pastel_pink') {
      r += 14;
      g += 4;
      b += 10;
    } else if (settings.colorGrading === 'moody_contrast') {
      const sh = 1 - tLum;
      r -= 8 * sh;
      g -= 4 * sh;
      b += 6 * sh;
    }

    // 3D .cube LUT
    if (lut && lutMix > 0) {
      const [lr, lg, lb] = sampleLut(lut, r, g, b);
      r = r * (1 - lutMix) + lr * lutMix;
      g = g * (1 - lutMix) + lg * lutMix;
      b = b * (1 - lutMix) + lb * lutMix;
    }

    d[i] = clamp255(r);
    d[i + 1] = clamp255(g);
    d[i + 2] = clamp255(b);
  }

  // Optional auto BG removal
  if (settings.bgRemoved) {
    applyAutoBgRemoval(d, w, h, settings.bgTolerance, settings.bgFeather);
  }

  ctx.putImageData(imgData, 0, 0);

  // Manual BG refine brush strokes (erase / restore)
  if (settings.bgStrokes.length > 0) {
    applyBgBrushStrokes(ctx, origCanvas, w, h, settings.bgStrokes);
  }

  return out;
}

export async function renderPFixToDataUrl(
  src: string,
  settings: PFixSettings,
  maxDim = 960
): Promise<string | null> {
  const canvas = await renderPFixToCanvas(src, settings, maxDim);
  if (!canvas) return null;
  const hasAlpha = settings.bgRemoved || settings.bgStrokes.length > 0;
  return hasAlpha ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.92);
}
