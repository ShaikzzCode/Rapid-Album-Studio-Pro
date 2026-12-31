/**
 * Exact 3×3 projective homography solver for Photoshop 2025
 * Free Distort (Ctrl+Drag), Skew (Ctrl+Edge), Symmetrical Distort (Ctrl+Alt),
 * Axis-Constrained Distort/Skew (Ctrl+Shift), and 3D Perspective Taper (Ctrl+Shift+Alt).
 * Also provides bilinear inverse-homography baking to HTMLCanvasElement on Enter commit.
 */

export interface Point2D {
  x: number;
  y: number;
}

export interface QuadCorners {
  nw: Point2D;
  ne: Point2D;
  se: Point2D;
  sw: Point2D;
}

export function defaultQuadCorners(w: number, h: number): QuadCorners {
  return {
    nw: { x: 0, y: 0 },
    ne: { x: w, y: 0 },
    se: { x: w, y: h },
    sw: { x: 0, y: h },
  };
}

function solveLinear8(A: number[][], b: number[]): number[] | null {
  const n = 8;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let maxRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(M[r][col]);
      if (v > maxVal) {
        maxVal = v;
        maxRow = r;
      }
    }
    if (maxVal < 1e-10) return null;
    if (maxRow !== col) {
      const tmp = M[col];
      M[col] = M[maxRow];
      M[maxRow] = tmp;
    }

    const pivot = M[col][col];
    for (let j = col; j <= n; j++) M[col][j] /= pivot;

    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      if (factor === 0) continue;
      for (let j = col; j <= n; j++) {
        M[r][j] -= factor * M[col][j];
      }
    }
  }
  return M.map((row) => row[n]);
}

/**
 * Solves 3×3 projective homography [h0..h7, 1] mapping 4 source points -> 4 destination points.
 */
export function computeHomography3x3(src: Point2D[], dst: Point2D[]): number[] | null {
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const sx = src[i].x;
    const sy = src[i].y;
    const dx = dst[i].x;
    const dy = dst[i].y;
    A.push([sx, sy, 1, 0, 0, 0, -dx * sx, -dx * sy]);
    b.push(dx);
    A.push([0, 0, 0, sx, sy, 1, -dy * sx, -dy * sy]);
    b.push(dy);
  }
  const sol = solveLinear8(A, b);
  if (!sol || sol.some((v) => !Number.isFinite(v))) return null;
  return sol;
}

/**
 * Computes CSS `matrix3d(...)` mapping source rectangle (0,0), (w,0), (w,h), (0,h)
 * to destination quadrilateral [nw, ne, se, sw] in local layer space (origin 0 0).
 */
export function computePerspectiveMatrix3d(
  w: number,
  h: number,
  nw: Point2D,
  ne: Point2D,
  se: Point2D,
  sw: Point2D
): string | null {
  if (w < 1 || h < 1) return null;
  const src: Point2D[] = [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: h },
    { x: 0, y: h },
  ];
  const sol = computeHomography3x3(src, [nw, ne, se, sw]);
  if (!sol) return null;
  const [h0, h1, h2, h3, h4, h5, h6, h7] = sol;

  const fmt = (n: number) => (Number.isFinite(n) ? n.toFixed(7) : '0');
  return `matrix3d(${fmt(h0)}, ${fmt(h3)}, 0, ${fmt(h6)}, ${fmt(h1)}, ${fmt(h4)}, 0, ${fmt(h7)}, 0, 0, 1, 0, ${fmt(h2)}, ${fmt(h5)}, 0, 1)`;
}

export function isPerspectiveIdentity(
  w: number,
  h: number,
  corners?: QuadCorners | null
): boolean {
  if (!corners) return true;
  const eps = 0.5;
  return (
    Math.abs(corners.nw.x) < eps &&
    Math.abs(corners.nw.y) < eps &&
    Math.abs(corners.ne.x - w) < eps &&
    Math.abs(corners.ne.y) < eps &&
    Math.abs(corners.se.x - w) < eps &&
    Math.abs(corners.se.y - h) < eps &&
    Math.abs(corners.sw.x) < eps &&
    Math.abs(corners.sw.y - h) < eps
  );
}

export interface BakedWarpResult {
  canvas: HTMLCanvasElement;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
}

/**
 * Bakes an arbitrary 4-corner projective homography warp into a tight-bounded
 * HTMLCanvasElement using inverse projective mapping + bilinear interpolation.
 */
export function bakePerspectiveWarpToCanvas(
  source: HTMLImageElement | HTMLCanvasElement,
  origW: number,
  origH: number,
  corners: QuadCorners,
  maxOutputSide = 4096
): BakedWarpResult | null {
  const srcW =
    source instanceof HTMLImageElement ? source.naturalWidth || origW : source.width || origW;
  const srcH =
    source instanceof HTMLImageElement ? source.naturalHeight || origH : source.height || origH;
  if (srcW < 1 || srcH < 1 || origW < 1 || origH < 1) return null;

  const minX = Math.floor(Math.min(corners.nw.x, corners.ne.x, corners.se.x, corners.sw.x));
  const minY = Math.floor(Math.min(corners.nw.y, corners.ne.y, corners.se.y, corners.sw.y));
  const maxX = Math.ceil(Math.max(corners.nw.x, corners.ne.x, corners.se.x, corners.sw.x));
  const maxY = Math.ceil(Math.max(corners.nw.y, corners.ne.y, corners.se.y, corners.sw.y));

  const outLogicalW = Math.max(4, maxX - minX);
  const outLogicalH = Math.max(4, maxY - minY);
  const scaleDown = Math.min(1, maxOutputSide / Math.max(outLogicalW, outLogicalH));
  const dstW = Math.max(4, Math.round(outLogicalW * scaleDown));
  const dstH = Math.max(4, Math.round(outLogicalH * scaleDown));

  // Read source pixels at reasonable working resolution (capped at 4096)
  const srcScale = Math.min(1, maxOutputSide / Math.max(srcW, srcH));
  const workSrcW = Math.max(1, Math.round(srcW * srcScale));
  const workSrcH = Math.max(1, Math.round(srcH * srcScale));
  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = workSrcW;
  srcCanvas.height = workSrcH;
  const sCtx = srcCanvas.getContext('2d');
  if (!sCtx) return null;
  sCtx.imageSmoothingEnabled = true;
  sCtx.imageSmoothingQuality = 'high';
  sCtx.drawImage(source, 0, 0, workSrcW, workSrcH);
  const srcData = sCtx.getImageData(0, 0, workSrcW, workSrcH).data;

  // Map destination canvas pixel coords -> source pixel coords (inverse homography)
  const dstQuad: Point2D[] = [
    { x: (corners.nw.x - minX) * scaleDown, y: (corners.nw.y - minY) * scaleDown },
    { x: (corners.ne.x - minX) * scaleDown, y: (corners.ne.y - minY) * scaleDown },
    { x: (corners.se.x - minX) * scaleDown, y: (corners.se.y - minY) * scaleDown },
    { x: (corners.sw.x - minX) * scaleDown, y: (corners.sw.y - minY) * scaleDown },
  ];
  const srcQuad: Point2D[] = [
    { x: 0, y: 0 },
    { x: workSrcW - 1, y: 0 },
    { x: workSrcW - 1, y: workSrcH - 1 },
    { x: 0, y: workSrcH - 1 },
  ];
  const inv = computeHomography3x3(dstQuad, srcQuad);
  if (!inv) return null;
  const [h0, h1, h2, h3, h4, h5, h6, h7] = inv;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = dstW;
  outCanvas.height = dstH;
  const oCtx = outCanvas.getContext('2d');
  if (!oCtx) return null;
  const outImg = oCtx.createImageData(dstW, dstH);
  const dst = outImg.data;

  const maxSx = workSrcW - 1;
  const maxSy = workSrcH - 1;

  for (let y = 0; y < dstH; y++) {
    for (let x = 0; x < dstW; x++) {
      const denom = h6 * x + h7 * y + 1;
      if (Math.abs(denom) < 1e-6) continue;
      const sx = (h0 * x + h1 * y + h2) / denom;
      const sy = (h3 * x + h4 * y + h5) / denom;
      if (sx < -0.5 || sy < -0.5 || sx > maxSx + 0.5 || sy > maxSy + 0.5) continue;

      const csx = Math.max(0, Math.min(maxSx, sx));
      const csy = Math.max(0, Math.min(maxSy, sy));
      const x0 = Math.floor(csx);
      const y0 = Math.floor(csy);
      const x1 = Math.min(maxSx, x0 + 1);
      const y1 = Math.min(maxSy, y0 + 1);
      const fx = csx - x0;
      const fy = csy - y0;

      const i00 = (y0 * workSrcW + x0) * 4;
      const i10 = (y0 * workSrcW + x1) * 4;
      const i01 = (y1 * workSrcW + x0) * 4;
      const i11 = (y1 * workSrcW + x1) * 4;

      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const outIdx = (y * dstW + x) * 4;
      const a00 = srcData[i00 + 3];
      const a10 = srcData[i10 + 3];
      const a01 = srcData[i01 + 3];
      const a11 = srcData[i11 + 3];
      const outA = a00 * w00 + a10 * w10 + a01 * w01 + a11 * w11;
      if (outA < 0.5) continue;

      // Premultiplied alpha bilinear filtering prevents dark fringes along transparent edges
      const invA = 1 / outA;
      dst[outIdx] = Math.round(
        (srcData[i00] * a00 * w00 +
          srcData[i10] * a10 * w10 +
          srcData[i01] * a01 * w01 +
          srcData[i11] * a11 * w11) *
          invA
      );
      dst[outIdx + 1] = Math.round(
        (srcData[i00 + 1] * a00 * w00 +
          srcData[i10 + 1] * a10 * w10 +
          srcData[i01 + 1] * a01 * w01 +
          srcData[i11 + 1] * a11 * w11) *
          invA
      );
      dst[outIdx + 2] = Math.round(
        (srcData[i00 + 2] * a00 * w00 +
          srcData[i10 + 2] * a10 * w10 +
          srcData[i01 + 2] * a01 * w01 +
          srcData[i11 + 2] * a11 * w11) *
          invA
      );
      dst[outIdx + 3] = Math.round(outA);
    }
  }

  oCtx.putImageData(outImg, 0, 0);
  return {
    canvas: outCanvas,
    offsetX: minX,
    offsetY: minY,
    width: outLogicalW,
    height: outLogicalH,
  };
}
