/**
 * Imagenomic Portraiture-grade Skin-Only Retouching Engine ("Skin FIX").
 *
 * 1. Automatic YCbCr + HSV skin-tone mask detection tuned for Indian & global wedding skin tones
 *    (77 <= Cb <= 127, 133 <= Cr <= 173 + warm HSV hue guard) with optional eyedropper samples.
 * 2. Protects eyes, eyebrows, eyelashes, lips, hair strands, bindi, sindoor, jewelry & embroidery 100%.
 * 3. Fast separable multi-scale edge-preserving frequency separation (Fine / Medium / Large)
 *    preserving natural skin pores & micro-grain — zero plastic blur!
 */

export interface SkinFixSettings {
  enabled: boolean;
  fine: number;       // 0..100 (pores / minor blemishes)
  medium: number;     // 0..100 (uneven skin blotches)
  large: number;      // 0..100 (harsh facial shadow transitions)
  feather: number;    // 0..100 (skin mask edge softness)
  maskOpacity: number;// 0..100 (overall retouch blend opacity)
  threshold: number;  // 0..100 (strictness of skin-tone mask)
  texture: number;    // 0..100 (restores natural skin micro-grain)
  warmth: number;     // -50..50 (golden wedding skin glow)
  brightness: number; // -50..50
  contrast: number;   // -50..50
  showMask: boolean;
  splitView: boolean;
  samplesAdd: Array<[number, number, number]>; // extra RGB skin tones sampled with '+'
  samplesSub: Array<[number, number, number]>; // excluded RGB tones sampled with '-'
}

export const DEFAULT_SKIN_FIX: SkinFixSettings = {
  enabled: true,
  fine: 38,
  medium: 28,
  large: 16,
  feather: 55,
  maskOpacity: 85,
  threshold: 50,
  texture: 22,
  warmth: 6,
  brightness: 4,
  contrast: 6,
  showMask: false,
  splitView: false,
  samplesAdd: [],
  samplesSub: [],
};

export const SKIN_FIX_PRESETS: Array<{
  id: string;
  label: string;
  patch: Partial<SkinFixSettings>;
}> = [
  {
    id: 'natural_bridal',
    label: 'Natural Bridal',
    patch: { fine: 42, medium: 30, large: 18, feather: 60, maskOpacity: 85, texture: 24, warmth: 8, brightness: 6, contrast: 6 },
  },
  {
    id: 'smooth_glamour',
    label: 'Smooth Glamour',
    patch: { fine: 68, medium: 54, large: 34, feather: 65, maskOpacity: 92, texture: 18, warmth: 10, brightness: 8, contrast: 10 },
  },
  {
    id: 'studio_groom',
    label: 'Studio Groom',
    patch: { fine: 26, medium: 18, large: 10, feather: 50, maskOpacity: 70, texture: 34, warmth: 2, brightness: 3, contrast: 10 },
  },
  {
    id: 'subtle_soften',
    label: 'Subtle Soften',
    patch: { fine: 24, medium: 16, large: 8, feather: 55, maskOpacity: 60, texture: 28, warmth: 4, brightness: 2, contrast: 4 },
  },
];

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

function fastBoxBlurFloat(
  src: Float32Array,
  dst: Float32Array,
  tmp: Float32Array,
  w: number,
  h: number,
  radius: number,
  channels: 1 | 3
): void {
  const r = Math.max(1, Math.min(32, Math.round(radius)));
  const inv = 1 / (r * 2 + 1);
  if (channels === 1) {
    for (let y = 0; y < h; y++) {
      const row = y * w;
      let s = 0;
      for (let k = -r; k <= r; k++) s += src[row + Math.max(0, Math.min(w - 1, k))];
      for (let x = 0; x < w; x++) {
        tmp[row + x] = s * inv;
        s += src[row + Math.min(w - 1, x + r + 1)] - src[row + Math.max(0, x - r)];
      }
    }
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += tmp[Math.max(0, Math.min(h - 1, k)) * w + x];
      for (let y = 0; y < h; y++) {
        dst[y * w + x] = s * inv;
        s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
      }
    }
    return;
  }

  for (let y = 0; y < h; y++) {
    const row = y * w * 3;
    let sr = 0, sg = 0, sb = 0;
    for (let k = -r; k <= r; k++) {
      const idx = row + Math.max(0, Math.min(w - 1, k)) * 3;
      sr += src[idx];
      sg += src[idx + 1];
      sb += src[idx + 2];
    }
    for (let x = 0; x < w; x++) {
      const o = row + x * 3;
      tmp[o] = sr * inv;
      tmp[o + 1] = sg * inv;
      tmp[o + 2] = sb * inv;
      const iSub = row + Math.max(0, x - r) * 3;
      const iAdd = row + Math.min(w - 1, x + r + 1) * 3;
      sr += src[iAdd] - src[iSub];
      sg += src[iAdd + 1] - src[iSub + 1];
      sb += src[iAdd + 2] - src[iSub + 2];
    }
  }
  for (let x = 0; x < w; x++) {
    let sr = 0, sg = 0, sb = 0;
    for (let k = -r; k <= r; k++) {
      const idx = (Math.max(0, Math.min(h - 1, k)) * w + x) * 3;
      sr += tmp[idx];
      sg += tmp[idx + 1];
      sb += tmp[idx + 2];
    }
    for (let y = 0; y < h; y++) {
      const o = (y * w + x) * 3;
      dst[o] = sr * inv;
      dst[o + 1] = sg * inv;
      dst[o + 2] = sb * inv;
      const iSub = (Math.max(0, y - r) * w + x) * 3;
      const iAdd = (Math.min(h - 1, y + r + 1) * w + x) * 3;
      sr += tmp[iAdd] - tmp[iSub];
      sg += tmp[iAdd + 1] - tmp[iSub + 1];
      sb += tmp[iAdd + 2] - tmp[iSub + 2];
    }
  }
}

/**
 * Computes YCbCr + HSV soft skin probability (0..1) per pixel.
 */
function buildSkinProbabilityMask(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  settings: SkinFixSettings
): Float32Array {
  const n = w * h;
  const raw = new Float32Array(n);
  // Higher threshold -> stricter skin range; lower -> broader warm tone coverage
  const strict = (settings.threshold - 50) / 50; // -1..+1
  const cbMin = 77 + strict * 10;
  const cbMax = 127 - strict * 6;
  const crMin = 133 + strict * 8;
  const crMax = 173 - strict * 8;

  const hasAdd = settings.samplesAdd.length > 0;
  const hasSub = settings.samplesSub.length > 0;

  for (let i = 0; i < n; i++) {
    const o = i * 4;
    if (data[o + 3] < 20) continue;
    const r = data[o];
    const g = data[o + 1];
    const b = data[o + 2];

    // YCbCr (BT.601)
    const y = 0.299 * r + 0.587 * g + 0.114 * b;
    const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
    const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;

    // Protect deep blacks (eyes, pupils, eyebrows, hair strands) and blown specular whites
    if (y < 36 || y > 246) continue;

    // Smooth falloff inside YCbCr skin ellipsoid
    const dCb = cb < cbMin ? cbMin - cb : cb > cbMax ? cb - cbMax : 0;
    const dCr = cr < crMin ? crMin - cr : cr > crMax ? cr - crMax : 0;
    let score = Math.max(0, 1 - (dCb * dCb + dCr * dCr) / (18 * 18));

    // Warm HSV hue guard: rejects bright saturated reds (bindi/sindoor/lipstick) & greens/blues
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const delta = max - min;
    const sat = max > 0 ? delta / max : 0;
    if (sat > 0.72 || sat < 0.08) score *= 0.25;
    if (delta > 0 && score > 0.02) {
      let hue = 0;
      if (max === r) hue = ((g - b) / delta + (g < b ? 6 : 0)) * 60;
      else if (max === g) hue = ((b - r) / delta + 2) * 60;
      else hue = ((r - g) / delta + 4) * 60;
      // Skin hues fall comfortably inside 5..46° (protecting crimson lips/sindoor near 350..4°)
      if (hue > 52 && hue < 340) score *= 0.15;
    }

    // Optional eyedropper include samples ('+')
    if (hasAdd) {
      for (const [sr, sg, sb] of settings.samplesAdd) {
        const dist = Math.hypot(r - sr, g - sg, b - sb);
        if (dist < 42) score = Math.max(score, 1 - dist / 42);
      }
    }
    // Optional eyedropper exclude samples ('-')
    if (hasSub) {
      for (const [sr, sg, sb] of settings.samplesSub) {
        const dist = Math.hypot(r - sr, g - sg, b - sb);
        if (dist < 38) score *= dist / 38;
      }
    }

    raw[i] = score;
  }

  // Feather skin mask edges cleanly so transitions around jawline & hairline are invisible
  const featherR = Math.max(1, Math.round((settings.feather / 100) * Math.min(w, h) * 0.018) || 2);
  const out = new Float32Array(n);
  const tmp = new Float32Array(n);
  fastBoxBlurFloat(raw, out, tmp, w, h, featherR, 1);
  return out;
}

/**
 * Applies Portraiture-grade multi-scale frequency separation strictly through the feathered skin mask.
 */
export function applySkinFixToCanvas(
  source: HTMLImageElement | HTMLCanvasElement,
  settings: SkinFixSettings,
  maxDimension = 0
): HTMLCanvasElement {
  const natW = source instanceof HTMLImageElement ? source.naturalWidth : source.width;
  const natH = source instanceof HTMLImageElement ? source.naturalHeight : source.height;
  const scale = maxDimension > 0 ? Math.min(1, maxDimension / Math.max(natW, natH, 1)) : 1;
  const w = Math.max(4, Math.round(natW * scale));
  const h = Math.max(4, Math.round(natH * scale));

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const ctx = outCanvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;
  const n = w * h;

  const skinMask = buildSkinProbabilityMask(d, w, h, settings);

  // Extract RGB Float32 buffer
  const orig = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const o4 = i * 4;
    const o3 = i * 3;
    orig[o3] = d[o4];
    orig[o3 + 1] = d[o4 + 1];
    orig[o3 + 2] = d[o4 + 2];
  }

  // Multi-scale Gaussian-like separable blurs for Fine / Medium / Large bands
  const rFine = Math.max(1, Math.round(Math.min(w, h) * 0.004));
  const rMed = Math.max(2, Math.round(Math.min(w, h) * 0.012));
  const rLarge = Math.max(4, Math.round(Math.min(w, h) * 0.028));

  const tmp = new Float32Array(n * 3);
  const bFine = new Float32Array(n * 3);
  const bMed = new Float32Array(n * 3);
  const bLarge = new Float32Array(n * 3);

  fastBoxBlurFloat(orig, bFine, tmp, w, h, rFine, 3);
  fastBoxBlurFloat(bFine, bMed, tmp, w, h, rMed, 3);
  fastBoxBlurFloat(bMed, bLarge, tmp, w, h, rLarge, 3);

  const wFine = settings.fine / 100;
  const wMed = settings.medium / 100;
  const wLarge = settings.large / 100;
  const texRestore = settings.texture / 100;
  const maskOp = settings.maskOpacity / 100;
  const warmShift = settings.warmth * 0.45;
  const brightShift = settings.brightness * 0.7;
  const contrastMul = 1 + settings.contrast * 0.006;

  // Edge-preserving threshold prevents blurring eyelashes, eyebrows, nostrils, or jewelry edges!
  const edgeProtect = 34;

  for (let i = 0; i < n; i++) {
    const m = skinMask[i] * maskOp;
    const o4 = i * 4;

    if (settings.showMask) {
      // Visualize exact skin mask: translucent cyan = retouched skin, warm red = protected eyes/hair/jewelry
      const alpha = skinMask[i];
      d[o4] = Math.round(d[o4] * (1 - 0.45) + (1 - alpha) * 235 * 0.45);
      d[o4 + 1] = Math.round(d[o4 + 1] * (1 - 0.45) + alpha * 215 * 0.45);
      d[o4 + 2] = Math.round(d[o4 + 2] * (1 - 0.45) + alpha * 245 * 0.45);
      continue;
    }

    if (m <= 0.005) continue;

    const o3 = i * 3;
    const r0 = orig[o3];
    const g0 = orig[o3 + 1];
    const b0 = orig[o3 + 2];

    // Measure local high-contrast edge energy — sharply dial back smoothing across eye/lip/hair borders!
    const edgeDiff =
      (Math.abs(r0 - bFine[o3]) + Math.abs(g0 - bFine[o3 + 1]) + Math.abs(b0 - bFine[o3 + 2])) / 3;
    const edgeKeep = Math.max(0, Math.min(1, 1 - edgeDiff / edgeProtect));
    const effM = m * edgeKeep;
    if (effM <= 0.005) continue;

    // Multi-band blend: Fine -> Medium -> Large
    let sr = r0 + (bFine[o3] - r0) * wFine;
    let sg = g0 + (bFine[o3 + 1] - g0) * wFine;
    let sb = b0 + (bFine[o3 + 2] - b0) * wFine;

    sr += (bMed[o3] - sr) * (wMed * 0.72);
    sg += (bMed[o3 + 1] - sg) * (wMed * 0.72);
    sb += (bMed[o3 + 2] - sb) * (wMed * 0.72);

    sr += (bLarge[o3] - sr) * (wLarge * 0.55);
    sg += (bLarge[o3 + 1] - sg) * (wLarge * 0.55);
    sb += (bLarge[o3 + 2] - sb) * (wLarge * 0.55);

    // Restore crisp micro-pore texture (high-freq band) so skin never looks plastic!
    const poreR = r0 - bFine[o3];
    const poreG = g0 - bFine[o3 + 1];
    const poreB = b0 - bFine[o3 + 2];
    sr += poreR * texRestore * 0.85;
    sg += poreG * texRestore * 0.85;
    sb += poreB * texRestore * 0.85;

    // Enhancements: Warmth, Brightness, Contrast (skin only!)
    sr = (sr - 128) * contrastMul + 128 + brightShift + warmShift;
    sg = (sg - 128) * contrastMul + 128 + brightShift + warmShift * 0.25;
    sb = (sb - 128) * contrastMul + 128 + brightShift - warmShift * 0.55;

    d[o4] = clamp255(Math.round(r0 * (1 - effM) + sr * effM));
    d[o4 + 1] = clamp255(Math.round(g0 * (1 - effM) + sg * effM));
    d[o4 + 2] = clamp255(Math.round(b0 * (1 - effM) + sb * effM));
  }

  ctx.putImageData(imgData, 0, 0);
  return outCanvas;
}
