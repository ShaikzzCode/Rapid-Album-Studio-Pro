/**
 * Dedicated Web Worker for high-speed tight-bbox Poisson-Jacobi seamless Patch / Spot Healing (< 60ms).
 * Operates exclusively on pre-allocated Float32Array buffers inside the padded selection bounding box.
 */

export interface PatchWorkerRequest {
  id: number;
  bw: number;
  bh: number;
  dstPixels: Uint8ClampedArray;
  srcPixels: Uint8ClampedArray;
  maskSharpA: Uint8Array;
  featherPx: number;
}

export interface PatchWorkerResponse {
  id: number;
  outPixels: Uint8ClampedArray;
}

function fastBoxBlurRGB(
  src: Float32Array,
  dst: Float32Array,
  tmp: Float32Array,
  w: number,
  h: number,
  radius: number
): void {
  const r = Math.max(1, Math.min(36, Math.round(radius)));
  const inv = 1 / (r * 2 + 1);

  for (let y = 0; y < h; y++) {
    const row = y * w * 3;
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    for (let k = -r; k <= r; k++) {
      const cx = k < 0 ? 0 : k >= w ? w - 1 : k;
      const idx = row + cx * 3;
      sumR += src[idx];
      sumG += src[idx + 1];
      sumB += src[idx + 2];
    }
    for (let x = 0; x < w; x++) {
      const outIdx = row + x * 3;
      tmp[outIdx] = sumR * inv;
      tmp[outIdx + 1] = sumG * inv;
      tmp[outIdx + 2] = sumB * inv;
      const xSub = x - r < 0 ? 0 : x - r;
      const xAdd = x + r + 1 >= w ? w - 1 : x + r + 1;
      const iSub = row + xSub * 3;
      const iAdd = row + xAdd * 3;
      sumR += src[iAdd] - src[iSub];
      sumG += src[iAdd + 1] - src[iSub + 1];
      sumB += src[iAdd + 2] - src[iSub + 2];
    }
  }

  for (let x = 0; x < w; x++) {
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    for (let k = -r; k <= r; k++) {
      const cy = k < 0 ? 0 : k >= h ? h - 1 : k;
      const idx = (cy * w + x) * 3;
      sumR += tmp[idx];
      sumG += tmp[idx + 1];
      sumB += tmp[idx + 2];
    }
    for (let y = 0; y < h; y++) {
      const outIdx = (y * w + x) * 3;
      dst[outIdx] = sumR * inv;
      dst[outIdx + 1] = sumG * inv;
      dst[outIdx + 2] = sumB * inv;
      const ySub = y - r < 0 ? 0 : y - r;
      const yAdd = y + r + 1 >= h ? h - 1 : y + r + 1;
      const iSub = (ySub * w + x) * 3;
      const iAdd = (yAdd * w + x) * 3;
      sumR += tmp[iAdd] - tmp[iSub];
      sumG += tmp[iAdd + 1] - tmp[iSub + 1];
      sumB += tmp[iAdd + 2] - tmp[iSub + 2];
    }
  }
}

function lowFreqBand(rgb: Float32Array, w: number, h: number, sigma: number): Float32Array {
  const ds = Math.max(1, Math.min(8, Math.floor(sigma / 4) || 1));
  if (ds === 1) {
    const out = new Float32Array(w * h * 3);
    const tmp = new Float32Array(w * h * 3);
    fastBoxBlurRGB(rgb, out, tmp, w, h, Math.max(2, Math.round(sigma)));
    return out;
  }
  const cw = Math.max(2, Math.ceil(w / ds));
  const ch = Math.max(2, Math.ceil(h / ds));
  const small = new Float32Array(cw * ch * 3);
  const count = new Uint16Array(cw * ch);
  for (let y = 0; y < h; y++) {
    const sy = Math.min(ch - 1, (y / ds) | 0);
    for (let x = 0; x < w; x++) {
      const sx = Math.min(cw - 1, (x / ds) | 0);
      const sIdx = (y * w + x) * 3;
      const dCell = sy * cw + sx;
      const dIdx = dCell * 3;
      small[dIdx] += rgb[sIdx];
      small[dIdx + 1] += rgb[sIdx + 1];
      small[dIdx + 2] += rgb[sIdx + 2];
      count[dCell]++;
    }
  }
  for (let i = 0; i < cw * ch; i++) {
    const c = count[i] || 1;
    const idx = i * 3;
    small[idx] /= c;
    small[idx + 1] /= c;
    small[idx + 2] /= c;
  }
  const blurred = new Float32Array(cw * ch * 3);
  const tmp = new Float32Array(cw * ch * 3);
  const br = Math.max(1, Math.min(10, Math.round(sigma / ds)));
  fastBoxBlurRGB(small, blurred, tmp, cw, ch, br);
  fastBoxBlurRGB(blurred, small, tmp, cw, ch, br);

  const out = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    const fy = (y + 0.5) / ds - 0.5;
    const y0 = Math.max(0, Math.min(ch - 1, Math.floor(fy)));
    const y1 = Math.max(0, Math.min(ch - 1, y0 + 1));
    const ty = Math.max(0, Math.min(1, fy - y0));
    const ity = 1 - ty;
    for (let x = 0; x < w; x++) {
      const fx = (x + 0.5) / ds - 0.5;
      const x0 = Math.max(0, Math.min(cw - 1, Math.floor(fx)));
      const x1 = Math.max(0, Math.min(cw - 1, x0 + 1));
      const tx = Math.max(0, Math.min(1, fx - x0));
      const itx = 1 - tx;
      const i00 = (y0 * cw + x0) * 3;
      const i10 = (y0 * cw + x1) * 3;
      const i01 = (y1 * cw + x0) * 3;
      const i11 = (y1 * cw + x1) * 3;
      const o = (y * w + x) * 3;
      const w00 = itx * ity;
      const w10 = tx * ity;
      const w01 = itx * ty;
      const w11 = tx * ty;
      out[o] = small[i00] * w00 + small[i10] * w10 + small[i01] * w01 + small[i11] * w11;
      out[o + 1] =
        small[i00 + 1] * w00 + small[i10 + 1] * w10 + small[i01 + 1] * w01 + small[i11 + 1] * w11;
      out[o + 2] =
        small[i00 + 2] * w00 + small[i10 + 2] * w10 + small[i01 + 2] * w01 + small[i11 + 2] * w11;
    }
  }
  return out;
}

self.onmessage = (ev: MessageEvent<PatchWorkerRequest>) => {
  const { id, bw, bh, dstPixels, srcPixels, maskSharpA, featherPx } = ev.data;
  const count = bw * bh;
  const dstRGB = new Float32Array(count * 3);
  const srcRGB = new Float32Array(count * 3);
  const maskF = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const o4 = i * 4;
    const o3 = i * 3;
    dstRGB[o3] = dstPixels[o4];
    dstRGB[o3 + 1] = dstPixels[o4 + 1];
    dstRGB[o3 + 2] = dstPixels[o4 + 2];
    srcRGB[o3] = srcPixels[o4];
    srcRGB[o3 + 1] = srcPixels[o4 + 1];
    srcRGB[o3 + 2] = srcPixels[o4 + 2];
    const mf = maskSharpA[i] / 255;
    maskF[o3] = mf;
    maskF[o3 + 1] = mf;
    maskF[o3 + 2] = mf;
  }

  const maskFeatherF = lowFreqBand(maskF, bw, bh, Math.max(1.5, featherPx));

  // Fast coarse harmonic Jacobi solver (max 80px grid, 36 iterations)
  const scale = Math.min(1, 80 / Math.max(bw, bh, 1));
  const gw = Math.max(4, Math.round(bw * scale));
  const gh = Math.max(4, Math.round(bh * scale));
  const inside = new Uint8Array(gw * gh);
  const delta = new Float32Array(gw * gh * 3);
  const next = new Float32Array(gw * gh * 3);
  for (let gy = 0; gy < gh; gy++) {
    const sy = Math.min(bh - 1, Math.floor((gy + 0.5) / scale));
    for (let gx = 0; gx < gw; gx++) {
      const sx = Math.min(bw - 1, Math.floor((gx + 0.5) / scale));
      const p = sy * bw + sx;
      const gp = gy * gw + gx;
      inside[gp] = maskSharpA[p] > 180 ? 1 : 0;
      const p3 = p * 3;
      const g3 = gp * 3;
      delta[g3] = dstRGB[p3] - srcRGB[p3];
      delta[g3 + 1] = dstRGB[p3 + 1] - srcRGB[p3 + 1];
      delta[g3 + 2] = dstRGB[p3 + 2] - srcRGB[p3 + 2];
    }
  }
  for (let it = 0; it < 36; it++) {
    next.set(delta);
    for (let gy = 1; gy < gh - 1; gy++) {
      for (let gx = 1; gx < gw - 1; gx++) {
        const gp = gy * gw + gx;
        if (!inside[gp]) continue;
        const l = (gp - 1) * 3;
        const r = (gp + 1) * 3;
        const u = (gp - gw) * 3;
        const d = (gp + gw) * 3;
        const o = gp * 3;
        next[o] = 0.25 * (delta[l] + delta[r] + delta[u] + delta[d]);
        next[o + 1] = 0.25 * (delta[l + 1] + delta[r + 1] + delta[u + 1] + delta[d + 1]);
        next[o + 2] = 0.25 * (delta[l + 2] + delta[r + 2] + delta[u + 2] + delta[d + 2]);
      }
    }
    delta.set(next);
  }

  const sigma = Math.max(4, Math.min(22, Math.min(bw, bh) * 0.1));
  const dstLow = lowFreqBand(dstRGB, bw, bh, sigma);
  const srcLow = lowFreqBand(srcRGB, bw, bh, sigma);

  const outPixels = new Uint8ClampedArray(dstPixels);
  for (let y = 0; y < bh; y++) {
    const fy = (y + 0.5) * scale - 0.5;
    const y0 = Math.max(0, Math.min(gh - 1, Math.floor(fy)));
    const y1 = Math.max(0, Math.min(gh - 1, y0 + 1));
    const ty = Math.max(0, Math.min(1, fy - y0));
    const ity = 1 - ty;
    for (let x = 0; x < bw; x++) {
      const i = y * bw + x;
      const o3 = i * 3;
      const mRaw = Math.max(0, Math.min(1, maskFeatherF[o3]));
      const m = Math.min(1, Math.max(mRaw, (maskSharpA[i] / 255) * 0.92));
      if (m <= 0.002) continue;

      const fx = (x + 0.5) * scale - 0.5;
      const x0 = Math.max(0, Math.min(gw - 1, Math.floor(fx)));
      const x1 = Math.max(0, Math.min(gw - 1, x0 + 1));
      const tx = Math.max(0, Math.min(1, fx - x0));
      const itx = 1 - tx;
      const i00 = (y0 * gw + x0) * 3;
      const i10 = (y0 * gw + x1) * 3;
      const i01 = (y1 * gw + x0) * 3;
      const i11 = (y1 * gw + x1) * 3;
      const w00 = itx * ity;
      const w10 = tx * ity;
      const w01 = itx * ty;
      const w11 = tx * ty;

      const dR = delta[i00] * w00 + delta[i10] * w10 + delta[i01] * w01 + delta[i11] * w11;
      const dG = delta[i00 + 1] * w00 + delta[i10 + 1] * w10 + delta[i01 + 1] * w01 + delta[i11 + 1] * w11;
      const dB = delta[i00 + 2] * w00 + delta[i10 + 2] * w10 + delta[i01 + 2] * w01 + delta[i11 + 2] * w11;

      const hfR = srcRGB[o3] - srcLow[o3];
      const hfG = srcRGB[o3 + 1] - srcLow[o3 + 1];
      const hfB = srcRGB[o3 + 2] - srcLow[o3 + 2];

      const pR = Math.max(0, Math.min(255, (srcLow[o3] + dR) * 0.78 + dstLow[o3] * 0.22 + hfR));
      const pG = Math.max(0, Math.min(255, (srcLow[o3 + 1] + dG) * 0.78 + dstLow[o3 + 1] * 0.22 + hfG));
      const pB = Math.max(0, Math.min(255, (srcLow[o3 + 2] + dB) * 0.78 + dstLow[o3 + 2] * 0.22 + hfB));

      const o4 = i * 4;
      outPixels[o4] = Math.round(dstPixels[o4] * (1 - m) + pR * m);
      outPixels[o4 + 1] = Math.round(dstPixels[o4 + 1] * (1 - m) + pG * m);
      outPixels[o4 + 2] = Math.round(dstPixels[o4 + 2] * (1 - m) + pB * m);
    }
  }

  (self as unknown as Worker).postMessage(
    { id, outPixels } satisfies PatchWorkerResponse,
    [outPixels.buffer]
  );
};
