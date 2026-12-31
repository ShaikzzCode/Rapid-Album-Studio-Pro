import { ActiveSelectionMask, SelectionCombineOp, SelectionPoint, SelectionShapeKind, SelectionSubPath } from '../types/album';

/** Generates closed polygon vertices for a rectangle */
export function buildRectPoints(x: number, y: number, w: number, h: number): SelectionPoint[] {
  return [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
  ];
}

/** Generates smooth closed polygon vertices for an ellipse */
export function buildEllipsePoints(
  x: number,
  y: number,
  w: number,
  h: number,
  segments = 64
): SelectionPoint[] {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const rx = Math.abs(w) / 2;
  const ry = Math.abs(h) / 2;
  const pts: SelectionPoint[] = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push({ x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry });
  }
  return pts;
}

/** Applies Photoshop boolean modifier (replace / add / subtract / intersect) to active selection mask */
export function combineSelection(
  prev: ActiveSelectionMask | null,
  newPoints: SelectionPoint[],
  kind: SelectionShapeKind,
  op: SelectionCombineOp
): ActiveSelectionMask | null {
  if (newPoints.length < 3) return prev;
  if (op === 'replace' || !prev || prev.paths.length === 0) {
    return {
      paths: [{ op: 'add', kind, points: newPoints }],
      inverted: false,
      feather: prev?.feather || 0,
    };
  }
  const nextSub: SelectionSubPath = { op, kind, points: newPoints };
  return {
    ...prev,
    paths: [...prev.paths, nextSub],
  };
}

export function selectionPointsToSvgD(pts: SelectionPoint[], dx = 0, dy = 0): string {
  if (pts.length === 0) return '';
  let d = `M ${(pts[0].x + dx).toFixed(1)} ${(pts[0].y + dy).toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    d += ` L ${(pts[i].x + dx).toFixed(1)} ${(pts[i].y + dy).toFixed(1)}`;
  }
  return pts.length >= 3 ? `${d} Z` : d;
}

/**
 * Renders the exact boolean ActiveSelectionMask (union, subtract, intersect, invert, feather)
 * onto an offscreen canvas alpha mask (white = selected, transparent = unselected).
 */
export function renderSelectionAlphaMask(
  mask: ActiveSelectionMask,
  width: number,
  height: number,
  toX: (lx: number) => number,
  toY: (ly: number) => number,
  featherPx = 0
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(width));
  c.height = Math.max(1, Math.round(height));
  const ctx = c.getContext('2d')!;

  const trace = (targetCtx: CanvasRenderingContext2D, pts: SelectionPoint[]) => {
    targetCtx.beginPath();
    pts.forEach((p, i) => {
      const x = toX(p.x);
      const y = toY(p.y);
      if (i === 0) targetCtx.moveTo(x, y);
      else targetCtx.lineTo(x, y);
    });
    targetCtx.closePath();
  };

  for (const sp of mask.paths) {
    if (sp.points.length < 3) continue;
    if (sp.op === 'add') {
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#ffffff';
      trace(ctx, sp.points);
      ctx.fill();
    } else if (sp.op === 'subtract') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = '#ffffff';
      trace(ctx, sp.points);
      ctx.fill();
    } else if (sp.op === 'intersect') {
      const tmp = document.createElement('canvas');
      tmp.width = c.width;
      tmp.height = c.height;
      const tctx = tmp.getContext('2d')!;
      tctx.fillStyle = '#ffffff';
      trace(tctx, sp.points);
      tctx.fill();
      ctx.globalCompositeOperation = 'destination-in';
      ctx.drawImage(tmp, 0, 0);
    }
  }
  ctx.globalCompositeOperation = 'source-over';

  if (mask.inverted) {
    const inv = document.createElement('canvas');
    inv.width = c.width;
    inv.height = c.height;
    const ictx = inv.getContext('2d')!;
    ictx.fillStyle = '#ffffff';
    ictx.fillRect(0, 0, inv.width, inv.height);
    ictx.globalCompositeOperation = 'destination-out';
    ictx.drawImage(c, 0, 0);
    ictx.globalCompositeOperation = 'source-over';
    c.width = inv.width;
    ctx.drawImage(inv, 0, 0);
  }

  if (featherPx > 0.25) {
    const blurred = document.createElement('canvas');
    blurred.width = c.width;
    blurred.height = c.height;
    const bctx = blurred.getContext('2d')!;
    bctx.filter = `blur(${Math.min(180, featherPx).toFixed(1)}px)`;
    bctx.drawImage(c, 0, 0);
    bctx.filter = 'none';
    return blurred;
  }
  return c;
}

/** Tests if a logical point lies inside the active boolean selection mask */
export function pointInSelectionMask(
  x: number,
  y: number,
  mask: ActiveSelectionMask | null,
  fallbackPts?: SelectionPoint[] | null
): boolean {
  const polyHit = (px: number, py: number, pts: SelectionPoint[]) => {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i].x;
      const yi = pts[i].y;
      const xj = pts[j].x;
      const yj = pts[j].y;
      const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi || 1e-6) + xi;
      if (intersect) inside = !inside;
    }
    return inside;
  };

  if (mask && mask.paths.length > 0) {
    let hit = false;
    for (const sp of mask.paths) {
      if (sp.points.length < 3) continue;
      const inside = polyHit(x, y, sp.points);
      if (sp.op === 'add') hit = hit || inside;
      else if (sp.op === 'subtract') hit = hit && !inside;
      else if (sp.op === 'intersect') hit = hit && inside;
    }
    return mask.inverted ? !hit : hit;
  }

  if (fallbackPts && fallbackPts.length >= 3) {
    return polyHit(x, y, fallbackPts);
  }
  return false;
}

export function getSelectionBounds(
  mask: ActiveSelectionMask | null,
  fallbackPts?: SelectionPoint[] | null
): { x: number; y: number; width: number; height: number } | null {
  const allPts: SelectionPoint[] = [];
  if (mask && mask.paths.length > 0) {
    for (const sp of mask.paths) {
      if (sp.op === 'add' || sp.op === 'intersect') {
        for (const p of sp.points) allPts.push(p);
      }
    }
  } else if (fallbackPts && fallbackPts.length >= 3) {
    allPts.push(...fallbackPts);
  }
  if (allPts.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of allPts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { x: minX, y: minY, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY) };
}
