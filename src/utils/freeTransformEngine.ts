import { AlbumLayer, BrushStrokePath } from '../types/album';
import { defaultQuadCorners, isPerspectiveIdentity, QuadCorners } from './homography';

export type TransformHandleDir = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
export type TransformDragMode = 'resize' | 'rotate' | 'move';

export interface TransformBox {
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  /** Optional warped quad corners in local un-rotated box space (0,0)-(w,h) */
  corners?: QuadCorners;
}

export interface OrigLayerTransformState {
  id: string;
  type: AlbumLayer['type'];
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  fontSize: number;
  textScaleX: number;
  textScaleY: number;
  lockedRect?: { x: number; y: number; width: number; height: number };
  clippedPhoto?: NonNullable<AlbumLayer['clippedPhoto']>;
  perspectiveCorners?: QuadCorners;
  brushStrokes?: BrushStrokePath[];
  brushOrigBox?: { x: number; y: number; w: number; h: number };
}

export interface ActiveTransformDrag {
  mode: TransformDragMode;
  handle?: TransformHandleDir;
  startMouseDocX: number;
  startMouseDocY: number;
  startAngle: number;
  startBox: TransformBox;
  startCorners: QuadCorners;
  startLayerStates: Map<string, OrigLayerTransformState>;
}

export interface TransformSession {
  targetIds: string[];
  isMulti: boolean;
  photoOnly?: boolean;
  origBox: TransformBox;
  curBox: TransformBox;
  origLayerStates: Map<string, OrigLayerTransformState>;
  activeDrag: ActiveTransformDrag | null;
}

export interface TransformHitResult {
  mode: TransformDragMode;
  handle?: TransformHandleDir;
}

export interface TransformSolveResult {
  nextBox: TransformBox;
  layerUpdates: Array<{ id: string; patch: Partial<AlbumLayer> }>;
  hudText: string;
}

function cloneStrokes(strokes?: BrushStrokePath[]): BrushStrokePath[] | undefined {
  if (!strokes || strokes.length === 0) return undefined;
  return strokes.map((s) => ({
    ...s,
    points: s.points.map((p) => ({ x: p.x, y: p.y })),
  }));
}

function computeFastBrushBox(strokes?: BrushStrokePath[]): { x: number; y: number; w: number; h: number } | null {
  if (!strokes || strokes.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of strokes) {
    if (s.isEraser || !s.points.length) continue;
    const r = Math.max(2, (s.size || 8) / 2);
    for (const p of s.points) {
      if (p.x - r < minX) minX = p.x - r;
      if (p.y - r < minY) minY = p.y - r;
      if (p.x + r > maxX) maxX = p.x + r;
      if (p.y + r > maxY) maxY = p.y + r;
    }
  }
  if (!isFinite(minX) || !isFinite(minY)) return null;
  return {
    x: minX,
    y: minY,
    w: Math.max(4, maxX - minX),
    h: Math.max(4, maxY - minY),
  };
}

function getEffectiveLayerRect(l: AlbumLayer): { x: number; y: number; w: number; h: number } {
  if (l.type === 'brush' && l.brushStrokes?.length) {
    const bb = computeFastBrushBox(l.brushStrokes);
    if (bb) return bb;
  }
  return {
    x: l.x,
    y: l.y,
    w: Math.max(1, l.width),
    h: Math.max(1, l.height),
  };
}

function cloneQuad(q: QuadCorners): QuadCorners {
  return {
    nw: { x: q.nw.x, y: q.nw.y },
    ne: { x: q.ne.x, y: q.ne.y },
    se: { x: q.se.x, y: q.se.y },
    sw: { x: q.sw.x, y: q.sw.y },
  };
}

function getClippedPhotoSheetBox(l: AlbumLayer): { x: number; y: number; w: number; h: number } | null {
  const cp = l.clippedPhoto;
  if (!cp) return null;
  if (cp.lockedRect) {
    return {
      x: cp.lockedRect.x,
      y: cp.lockedRect.y,
      w: Math.max(4, cp.lockedRect.width),
      h: Math.max(4, cp.lockedRect.height),
    };
  }
  const natW = Math.max(1, cp.naturalWidth || l.width);
  const natH = Math.max(1, cp.naturalHeight || l.height);
  const natRatio = natW / natH;
  const boxRatio = l.width / Math.max(1, l.height);
  let baseW = l.width;
  let baseH = l.height;
  if (cp.fitMode === 'cover') {
    if (natRatio > boxRatio) {
      baseH = l.height;
      baseW = l.height * natRatio;
    } else {
      baseW = l.width;
      baseH = l.width / natRatio;
    }
  } else {
    if (natRatio > boxRatio) {
      baseW = l.width;
      baseH = l.width / natRatio;
    } else {
      baseH = l.height;
      baseW = l.height * natRatio;
    }
  }
  const drawW = Math.max(4, baseW * (cp.scale || 1));
  const drawH = Math.max(4, baseH * (cp.scale || 1));
  const offsetX = (l.width - drawW) / 2 + (cp.panX || 0) * l.width * 0.5;
  const offsetY = (l.height - drawH) / 2 + (cp.panY || 0) * l.height * 0.5;
  return { x: l.x + offsetX, y: l.y + offsetY, w: drawW, h: drawH };
}

export function snapshotLayerState(l: AlbumLayer): OrigLayerTransformState {
  const brushOrigBox =
    l.type === 'brush' && l.brushStrokes?.length
      ? computeFastBrushBox(l.brushStrokes) || { x: l.x, y: l.y, w: Math.max(1, l.width), h: Math.max(1, l.height) }
      : undefined;
  return {
    id: l.id,
    type: l.type,
    x: brushOrigBox ? brushOrigBox.x : l.x,
    y: brushOrigBox ? brushOrigBox.y : l.y,
    width: brushOrigBox ? brushOrigBox.w : Math.max(1, l.width),
    height: brushOrigBox ? brushOrigBox.h : Math.max(1, l.height),
    rotation: l.rotation || 0,
    fontSize: l.fontSize || 44,
    textScaleX: l.textScaleX ?? 1,
    textScaleY: l.textScaleY ?? 1,
    ...(l.clippedPhoto?.lockedRect ? { lockedRect: { ...l.clippedPhoto.lockedRect } } : {}),
    ...(l.clippedPhoto ? { clippedPhoto: { ...l.clippedPhoto } } : {}),
    ...(l.perspectiveCorners ? { perspectiveCorners: cloneQuad(l.perspectiveCorners) } : {}),
    ...(l.brushStrokes?.length ? { brushStrokes: cloneStrokes(l.brushStrokes) } : {}),
    ...(brushOrigBox ? { brushOrigBox } : {}),
  };
}

/** Compute tight union box for one or more layers (including brush stroke bounds) */
export function computeLayersTightBox(layers: AlbumLayer[]): TransformBox | null {
  if (layers.length === 0) return null;
  if (layers.length === 1) {
    const l = layers[0];
    const er = getEffectiveLayerRect(l);
    const hasCustomQuad =
      l.perspectiveCorners && !isPerspectiveIdentity(er.w, er.h, l.perspectiveCorners);
    return {
      x: er.x,
      y: er.y,
      w: er.w,
      h: er.h,
      rotation: l.type === 'brush' ? 0 : l.rotation || 0,
      ...(hasCustomQuad && l.perspectiveCorners
        ? { corners: cloneQuad(l.perspectiveCorners) }
        : {}),
    };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const l of layers) {
    const er = getEffectiveLayerRect(l);
    const rot = l.type === 'brush' ? 0 : ((l.rotation || 0) * Math.PI) / 180;
    if (Math.abs(rot) < 1e-4) {
      minX = Math.min(minX, er.x);
      minY = Math.min(minY, er.y);
      maxX = Math.max(maxX, er.x + er.w);
      maxY = Math.max(maxY, er.y + er.h);
    } else {
      const cx = er.x + er.w / 2;
      const cy = er.y + er.h / 2;
      const hw = er.w / 2;
      const hh = er.h / 2;
      const cosR = Math.cos(rot);
      const sinR = Math.sin(rot);
      for (const [lx, ly] of [
        [-hw, -hh],
        [hw, -hh],
        [hw, hh],
        [-hw, hh],
      ]) {
        const wx = cx + lx * cosR - ly * sinR;
        const wy = cy + lx * sinR + ly * cosR;
        if (wx < minX) minX = wx;
        if (wx > maxX) maxX = wx;
        if (wy < minY) minY = wy;
        if (wy > maxY) maxY = wy;
      }
    }
  }
  if (!isFinite(minX)) return null;
  return {
    x: minX,
    y: minY,
    w: Math.max(4, maxX - minX),
    h: Math.max(4, maxY - minY),
    rotation: 0,
  };
}

/** Initialize a brand-new Free Transform session for selected unlocked non-background layers (including brush layers & isolated clipped photos!) */
export function createTransformSession(
  allLayers: AlbumLayer[],
  selectedLayerIds: string[],
  clipTarget: 'slot' | 'photo' = 'slot'
): TransformSession | null {
  const selSet = new Set(selectedLayerIds);
  const targets = allLayers.filter(
    (l) => selSet.has(l.id) && l.visible && !l.locked && l.type !== 'background'
  );
  if (targets.length === 0) return null;

  // When a clip_box's embedded clippedPhoto is specifically selected, transform ONLY the photo — NEVER the base shape box!
  if (
    clipTarget === 'photo' &&
    targets.length === 1 &&
    targets[0].type === 'clip_box' &&
    targets[0].clippedPhoto
  ) {
    const t = targets[0];
    const pBox = getClippedPhotoSheetBox(t);
    if (pBox) {
      const box: TransformBox = { x: pBox.x, y: pBox.y, w: pBox.w, h: pBox.h, rotation: 0 };
      const origLayerStates = new Map<string, OrigLayerTransformState>();
      origLayerStates.set(t.id, snapshotLayerState(t));
      return {
        targetIds: [t.id],
        isMulti: false,
        photoOnly: true,
        origBox: { ...box },
        curBox: { ...box },
        origLayerStates,
        activeDrag: null,
      };
    }
  }

  const box = computeLayersTightBox(targets);
  if (!box) return null;

  const origLayerStates = new Map<string, OrigLayerTransformState>();
  for (const t of targets) {
    origLayerStates.set(t.id, snapshotLayerState(t));
  }

  return {
    targetIds: targets.map((t) => t.id),
    isMulti: targets.length > 1,
    photoOnly: false,
    origBox: { ...box, ...(box.corners ? { corners: cloneQuad(box.corners) } : {}) },
    curBox: { ...box, ...(box.corners ? { corners: cloneQuad(box.corners) } : {}) },
    origLayerStates,
    activeDrag: null,
  };
}

function toLocalPoint(
  px: number,
  py: number,
  cx: number,
  cy: number,
  rotationDeg: number
): { x: number; y: number } {
  const dx = px - cx;
  const dy = py - cy;
  const r = (-rotationDeg * Math.PI) / 180;
  if (Math.abs(r) < 1e-6) return { x: dx, y: dy };
  const c = Math.cos(r);
  const s = Math.sin(r);
  return { x: dx * c - dy * s, y: dx * s + dy * c };
}

function toWorldDelta(
  lx: number,
  ly: number,
  rotationDeg: number
): { x: number; y: number } {
  const r = (rotationDeg * Math.PI) / 180;
  if (Math.abs(r) < 1e-6) return { x: lx, y: ly };
  const c = Math.cos(r);
  const s = Math.sin(r);
  return { x: lx * c - ly * s, y: lx * s + ly * c };
}

/** Return the 8 handle positions in box-relative coordinates (0,0)-(w,h) */
export function getTransformHandlePoints(box: TransformBox): Array<[TransformHandleDir, number, number]> {
  const q = box.corners ?? defaultQuadCorners(box.w, box.h);
  return [
    ['nw', q.nw.x, q.nw.y],
    ['n', (q.nw.x + q.ne.x) / 2, (q.nw.y + q.ne.y) / 2],
    ['ne', q.ne.x, q.ne.y],
    ['e', (q.ne.x + q.se.x) / 2, (q.ne.y + q.se.y) / 2],
    ['se', q.se.x, q.se.y],
    ['s', (q.sw.x + q.se.x) / 2, (q.sw.y + q.se.y) / 2],
    ['sw', q.sw.x, q.sw.y],
    ['w', (q.nw.x + q.sw.x) / 2, (q.nw.y + q.sw.y) / 2],
  ];
}

/**
 * Hit-test the 8 handles (11px screen-space radius), top rotation stem & outside-corner
 * rotation zones, and inside-box move area against the live TransformBox (including warped quads!).
 */
export function hitTestTransformSession(
  box: TransformBox,
  mouseDocX: number,
  mouseDocY: number,
  viewScale: number
): TransformHitResult | null {
  const safeScale = Math.max(0.05, viewScale);
  const hitR = 11 / safeScale;
  const rotInner = 8 / safeScale;
  const rotOuter = 36 / safeScale;
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const hw = box.w / 2;
  const hh = box.h / 2;

  // Convert doc point to box origin-relative un-rotated frame (0..w, 0..h)
  const lpCenter = toLocalPoint(mouseDocX, mouseDocY, cx, cy, box.rotation);
  const bx = lpCenter.x + hw;
  const by = lpCenter.y + hh;

  // 1. Check 8 handles (respecting warped corner/edge positions!)
  const handles = getTransformHandlePoints(box);
  for (const [dir, hx, hy] of handles) {
    if (Math.abs(bx - hx) <= hitR && Math.abs(by - hy) <= hitR) {
      return { mode: 'resize', handle: dir };
    }
  }

  // 2. Check top rotation knob stem (above N handle)
  const nPt = handles[1];
  const knobX = nPt[1];
  const knobY = nPt[2] - 22 / safeScale;
  if (Math.hypot(bx - knobX, by - knobY) <= 13 / safeScale) {
    return { mode: 'rotate' };
  }

  // 3. Check outside-corner rotation zones
  const corners: Array<[number, number, number, number]> = [
    [handles[0][1], handles[0][2], -1, -1],
    [handles[2][1], handles[2][2], 1, -1],
    [handles[4][1], handles[4][2], 1, 1],
    [handles[6][1], handles[6][2], -1, 1],
  ];
  for (const [kx, ky, sx, sy] of corners) {
    const ox = (bx - kx) * sx;
    const oy = (by - ky) * sy;
    if (ox >= -rotInner && oy >= -rotInner && ox <= rotOuter && oy <= rotOuter) {
      if (Math.hypot(Math.max(0, ox), Math.max(0, oy)) > 0) {
        return { mode: 'rotate' };
      }
    }
  }

  // 4. Inside box = translate / move
  const q = box.corners ?? defaultQuadCorners(box.w, box.h);
  const minQx = Math.min(q.nw.x, q.ne.x, q.se.x, q.sw.x);
  const maxQx = Math.max(q.nw.x, q.ne.x, q.se.x, q.sw.x);
  const minQy = Math.min(q.nw.y, q.ne.y, q.se.y, q.sw.y);
  const maxQy = Math.max(q.nw.y, q.ne.y, q.se.y, q.sw.y);
  if (bx >= minQx && bx <= maxQx && by >= minQy && by <= maxQy) {
    return { mode: 'move' };
  }

  return null;
}

export function getHandleCursorForDir(dir: TransformHandleDir, rotationDeg = 0): string {
  const baseAngles: Record<TransformHandleDir, number> = {
    e: 0,
    se: 45,
    s: 90,
    sw: 135,
    w: 180,
    nw: 225,
    n: 270,
    ne: 315,
  };
  const a = (((baseAngles[dir] + rotationDeg) % 360) + 360) % 360;
  if (a >= 337.5 || a < 22.5 || (a >= 157.5 && a < 202.5)) return 'ew-resize';
  if ((a >= 22.5 && a < 67.5) || (a >= 202.5 && a < 247.5)) return 'nwse-resize';
  if ((a >= 67.5 && a < 112.5) || (a >= 247.5 && a < 292.5)) return 'ns-resize';
  return 'nesw-resize';
}

export function startTransformDrag(
  session: TransformSession,
  hit: TransformHitResult,
  mouseDocX: number,
  mouseDocY: number,
  currentLayers: AlbumLayer[]
): ActiveTransformDrag {
  const cx = session.curBox.x + session.curBox.w / 2;
  const cy = session.curBox.y + session.curBox.h / 2;
  const startAngle = Math.atan2(mouseDocY - cy, mouseDocX - cx);
  const startLayerStates = new Map<string, OrigLayerTransformState>();
  const byId = new Map(currentLayers.map((l) => [l.id, l]));
  for (const id of session.targetIds) {
    const l = byId.get(id);
    if (l) startLayerStates.set(id, snapshotLayerState(l));
  }
  const startCorners = session.curBox.corners
    ? cloneQuad(session.curBox.corners)
    : defaultQuadCorners(session.curBox.w, session.curBox.h);

  const drag: ActiveTransformDrag = {
    mode: hit.mode,
    handle: hit.handle,
    startMouseDocX: mouseDocX,
    startMouseDocY: mouseDocY,
    startAngle,
    startBox: {
      ...session.curBox,
      ...(session.curBox.corners ? { corners: cloneQuad(session.curBox.corners) } : {}),
    },
    startCorners,
    startLayerStates,
  };
  session.activeDrag = drag;
  return drag;
}

/**
 * COMPLETE Adobe Photoshop 2025 Free Transform 2D Affine + Projective Quad Solver
 * Evaluates e.shiftKey, e.altKey, e.ctrlKey/e.metaKey LIVE on EVERY frame:
 *
 *  1. Normal (!ctrl && !shift && !alt):       Lock aspect ratio, pin opposite handle
 *  2. Alt    (!ctrl && !shift && alt):        Lock aspect ratio, scale from center pivot
 *  3. Shift  (!ctrl && shift && !alt):        Free stretch (unlock aspect), pin opposite
 *  4. Shift+Alt (!ctrl && shift && alt):      Symmetrical free stretch from center
 *  5. Ctrl   (ctrl && !shift && !alt):        Corner Distort / Edge Skew
 *  6. Ctrl+Alt (ctrl && !shift && alt):       Symmetrical Corner Distort / Edge Skew
 *  7. Ctrl+Shift (ctrl && shift && !alt):     Axis-Constrained Distort / Skew
 *  8. Ctrl+Shift+Alt (ctrl && shift && alt):  3D Perspective Taper
 */
export function solveTransformDrag(
  session: TransformSession,
  mouseDocX: number,
  mouseDocY: number,
  mods: { shift: boolean; alt: boolean; ctrl: boolean },
  minSize = 12
): TransformSolveResult | null {
  const drag = session.activeDrag;
  if (!drag) return null;

  const sb = drag.startBox;
  const origW = Math.max(1, sb.w);
  const origH = Math.max(1, sb.h);
  const origCx = sb.x + origW / 2;
  const origCy = sb.y + origH / 2;
  const origRot = sb.rotation || 0;
  const hasStartQuad = !isPerspectiveIdentity(origW, origH, drag.startCorners);

  let nextBox: TransformBox = {
    ...sb,
    ...(hasStartQuad ? { corners: cloneQuad(drag.startCorners) } : {}),
  };
  let nextCorners: QuadCorners | undefined = hasStartQuad ? cloneQuad(drag.startCorners) : undefined;
  let hudText = '';
  let isQuadMode = false;

  if (drag.mode === 'move') {
    const dx = mouseDocX - drag.startMouseDocX;
    const dy = mouseDocY - drag.startMouseDocY;
    nextBox = {
      x: sb.x + dx,
      y: sb.y + dy,
      w: origW,
      h: origH,
      rotation: origRot,
      ...(hasStartQuad ? { corners: cloneQuad(drag.startCorners) } : {}),
    };
    hudText = `X: ${Math.round(nextBox.x)} px  Y: ${Math.round(nextBox.y)} px`;
  } else if (drag.mode === 'rotate') {
    const angle = Math.atan2(mouseDocY - origCy, mouseDocX - origCx);
    const deltaDeg = ((angle - drag.startAngle) * 180) / Math.PI;
    let nextRot = origRot + deltaDeg;
    if (mods.shift) {
      nextRot = Math.round(nextRot / 15) * 15;
    } else {
      nextRot = Math.round(nextRot);
    }
    nextBox = {
      x: sb.x,
      y: sb.y,
      w: origW,
      h: origH,
      rotation: nextRot,
      ...(hasStartQuad ? { corners: cloneQuad(drag.startCorners) } : {}),
    };
    hudText = `∠ ${nextRot}°${mods.shift ? ' · 15° Snap' : ''}`;
  } else if (drag.mode === 'resize' && drag.handle) {
    const h = drag.handle;
    const hasE = h.includes('e');
    const hasW = h.includes('w');
    const hasS = h.includes('s');
    const hasN = h.includes('n');
    const isCorner = (hasE || hasW) && (hasN || hasS);

    const localMouse = toLocalPoint(mouseDocX, mouseDocY, origCx, origCy, origRot);
    const localStart = toLocalPoint(drag.startMouseDocX, drag.startMouseDocY, origCx, origCy, origRot);

    if (mods.ctrl) {
      // ============================================================
      // MODES 5, 6, 7, 8 — PROJECTIVE DISTORT / SKEW / PERSPECTIVE
      // ============================================================
      isQuadMode = true;
      let dx = localMouse.x - localStart.x;
      let dy = localMouse.y - localStart.y;

      // Mode 7 (Ctrl+Shift) — Axis-Constrained Distort / Skew
      if (mods.shift && !mods.alt) {
        if (Math.abs(dx) >= Math.abs(dy)) dy = 0;
        else dx = 0;
      }

      const q = cloneQuad(drag.startCorners);

      if (isCorner) {
        const key = h as 'nw' | 'ne' | 'se' | 'sw';
        if (mods.shift && mods.alt) {
          // MODE 8 — Ctrl + Shift + Alt: 3D PERSPECTIVE TAPER
          const horizDominant = Math.abs(dx) >= Math.abs(dy);
          if (horizDominant) {
            if (key === 'nw') {
              q.nw.x += dx;
              q.ne.x -= dx;
            } else if (key === 'ne') {
              q.ne.x += dx;
              q.nw.x -= dx;
            } else if (key === 'sw') {
              q.sw.x += dx;
              q.se.x -= dx;
            } else {
              q.se.x += dx;
              q.sw.x -= dx;
            }
          } else {
            if (key === 'nw') {
              q.nw.y += dy;
              q.sw.y -= dy;
            } else if (key === 'sw') {
              q.sw.y += dy;
              q.nw.y -= dy;
            } else if (key === 'ne') {
              q.ne.y += dy;
              q.se.y -= dy;
            } else {
              q.se.y += dy;
              q.ne.y -= dy;
            }
          }
          hudText = `Perspective · ${horizDominant ? `ΔX ${Math.round(dx)}` : `ΔY ${Math.round(dy)}`} px`;
        } else if (mods.alt) {
          // MODE 6 — Ctrl + Alt: SYMMETRICAL CORNER DISTORT
          const opp: Record<'nw' | 'ne' | 'se' | 'sw', 'nw' | 'ne' | 'se' | 'sw'> = {
            nw: 'se',
            ne: 'sw',
            se: 'nw',
            sw: 'ne',
          };
          q[key].x += dx;
          q[key].y += dy;
          q[opp[key]].x -= dx;
          q[opp[key]].y -= dy;
          hudText = `Sym Distort · Δ ${Math.round(dx)}, ${Math.round(dy)} px`;
        } else if (mods.shift) {
          // MODE 7 — Ctrl + Shift: AXIS-CONSTRAINED DISTORT
          q[key].x += dx;
          q[key].y += dy;
          hudText = `Axis Distort · Δ ${Math.round(dx)}, ${Math.round(dy)} px`;
        } else {
          // MODE 5 — Ctrl: FREE CORNER DISTORT
          q[key].x += dx;
          q[key].y += dy;
          hudText = `Distort ${key.toUpperCase()} · Δ ${Math.round(dx)}, ${Math.round(dy)} px`;
        }
      } else {
        // EDGE HANDLE (N, S, E, W) -> SKEW
        if (h === 'n' || h === 's') {
          const sx = dx;
          const sy = mods.shift && !mods.alt ? 0 : 0; // Keep edge strictly parallel to X axis
          if (h === 'n') {
            q.nw.x += sx;
            q.ne.x += sx;
            q.nw.y += sy;
            q.ne.y += sy;
            if (mods.alt) {
              q.sw.x -= sx;
              q.se.x -= sx;
            }
          } else {
            q.sw.x += sx;
            q.se.x += sx;
            q.sw.y += sy;
            q.se.y += sy;
            if (mods.alt) {
              q.nw.x -= sx;
              q.ne.x -= sx;
            }
          }
          const skewDeg = Math.round((Math.atan2(sx, origH) * 180) / Math.PI);
          hudText = `${mods.alt ? 'Sym Skew' : 'Skew'} H: ${skewDeg}°`;
        } else {
          const sy = dy;
          if (h === 'e') {
            q.ne.y += sy;
            q.se.y += sy;
            if (mods.alt) {
              q.nw.y -= sy;
              q.sw.y -= sy;
            }
          } else {
            q.nw.y += sy;
            q.sw.y += sy;
            if (mods.alt) {
              q.ne.y -= sy;
              q.se.y -= sy;
            }
          }
          const skewDeg = Math.round((Math.atan2(sy, origW) * 180) / Math.PI);
          hudText = `${mods.alt ? 'Sym Skew' : 'Skew'} V: ${skewDeg}°`;
        }
      }

      nextCorners = q;
      nextBox = {
        x: sb.x,
        y: sb.y,
        w: origW,
        h: origH,
        rotation: origRot,
        corners: q,
      };
    } else {
      // ============================================================
      // MODES 1, 2, 3, 4 — EXACT AFFINE SCALING
      // ============================================================
      const localMouseX = localMouse.x;
      const localMouseY = localMouse.y;
      const localAnchorX = hasE ? -origW / 2 : hasW ? origW / 2 : 0;
      const localAnchorY = hasS ? -origH / 2 : hasN ? origH / 2 : 0;

      let newW = origW;
      let newH = origH;
      let newCx = origCx;
      let newCy = origCy;

      const minScale = Math.max(minSize / origW, minSize / origH);

      if (!mods.shift && !mods.alt) {
        // MODE 1 — Normal Drag: LOCK Aspect Ratio + Opposite Handle Pinned
        const dx = Math.abs(localMouseX - localAnchorX);
        const dy = Math.abs(localMouseY - localAnchorY);
        const sRaw = isCorner
          ? Math.max(dx / origW, dy / origH)
          : hasE || hasW
          ? dx / origW
          : dy / origH;
        const s = Math.max(minScale, sRaw);
        newW = origW * s;
        newH = origH * s;
        const dcxLocal = hasE ? (newW - origW) / 2 : hasW ? -(newW - origW) / 2 : 0;
        const dcyLocal = hasS ? (newH - origH) / 2 : hasN ? -(newH - origH) / 2 : 0;
        const wc = toWorldDelta(dcxLocal, dcyLocal, origRot);
        newCx = origCx + wc.x;
        newCy = origCy + wc.y;
        hudText = `W: ${Math.round(newW)} px  H: ${Math.round(newH)} px · Locked`;
      } else if (!mods.shift && mods.alt) {
        // MODE 2 — Alt + Drag: LOCK Aspect Ratio + Center Pivot
        const sRaw = isCorner
          ? Math.max(Math.abs(localMouseX) / (origW / 2), Math.abs(localMouseY) / (origH / 2))
          : hasE || hasW
          ? Math.abs(localMouseX) / (origW / 2)
          : Math.abs(localMouseY) / (origH / 2);
        const s = Math.max(minScale, sRaw);
        newW = origW * s;
        newH = origH * s;
        newCx = origCx;
        newCy = origCy;
        hudText = `W: ${Math.round(newW)} px  H: ${Math.round(newH)} px · Center Locked`;
      } else if (mods.shift && !mods.alt) {
        // MODE 3 — Shift + Drag: UNLOCK Aspect Ratio (Free Stretch) + Opposite Handle Pinned
        newW = hasE || hasW ? Math.max(minSize, Math.abs(localMouseX - localAnchorX)) : origW;
        newH = hasN || hasS ? Math.max(minSize, Math.abs(localMouseY - localAnchorY)) : origH;
        const dcxLocal = hasE ? (newW - origW) / 2 : hasW ? -(newW - origW) / 2 : 0;
        const dcyLocal = hasS ? (newH - origH) / 2 : hasN ? -(newH - origH) / 2 : 0;
        const wc = toWorldDelta(dcxLocal, dcyLocal, origRot);
        newCx = origCx + wc.x;
        newCy = origCy + wc.y;
        hudText = `W: ${Math.round(newW)} px  H: ${Math.round(newH)} px · Free Stretch`;
      } else {
        // MODE 4 — Shift + Alt + Drag: UNLOCK Aspect Ratio + Symmetrical Center Stretch
        newW = hasE || hasW ? Math.max(minSize, 2 * Math.abs(localMouseX)) : origW;
        newH = hasN || hasS ? Math.max(minSize, 2 * Math.abs(localMouseY)) : origH;
        newCx = origCx;
        newCy = origCy;
        hudText = `W: ${Math.round(newW)} px  H: ${Math.round(newH)} px · Center Free`;
      }

      if (hasStartQuad) {
        const sxq = newW / origW;
        const syq = newH / origH;
        nextCorners = {
          nw: { x: drag.startCorners.nw.x * sxq, y: drag.startCorners.nw.y * syq },
          ne: { x: drag.startCorners.ne.x * sxq, y: drag.startCorners.ne.y * syq },
          se: { x: drag.startCorners.se.x * sxq, y: drag.startCorners.se.y * syq },
          sw: { x: drag.startCorners.sw.x * sxq, y: drag.startCorners.sw.y * syq },
        };
      }

      nextBox = {
        x: newCx - newW / 2,
        y: newCy - newH / 2,
        w: newW,
        h: newH,
        rotation: origRot,
        ...(nextCorners ? { corners: nextCorners } : {}),
      };
    }
  }

  session.curBox = nextBox;

  const sx = nextBox.w / Math.max(1, origW);
  const sy = nextBox.h / Math.max(1, origH);
  const nextCx = nextBox.x + nextBox.w / 2;
  const nextCy = nextBox.y + nextBox.h / 2;
  const dRotDeg = nextBox.rotation - origRot;
  const dRotRad = (dRotDeg * Math.PI) / 180;
  const cosD = Math.cos(dRotRad);
  const sinD = Math.sin(dRotRad);

  const layerUpdates: Array<{ id: string; patch: Partial<AlbumLayer> }> = [];

  const transformStrokes = (
    orig: OrigLayerTransformState,
    qForBrush: QuadCorners | undefined
  ): BrushStrokePath[] | undefined => {
    if (!orig.brushStrokes?.length) return undefined;
    const sizeScale = Math.max(0.05, (Math.abs(sx) + Math.abs(sy)) / 2);
    const mapPoint = (px: number, py: number) => {
      if (isQuadMode && qForBrush) {
        const u = Math.max(-2, Math.min(3, (px - origCx + origW / 2) / origW));
        const v = Math.max(-2, Math.min(3, (py - origCy + origH / 2) / origH));
        const tx =
          (1 - u) * (1 - v) * qForBrush.nw.x +
          u * (1 - v) * qForBrush.ne.x +
          u * v * qForBrush.se.x +
          (1 - u) * v * qForBrush.sw.x;
        const ty =
          (1 - u) * (1 - v) * qForBrush.nw.y +
          u * (1 - v) * qForBrush.ne.y +
          u * v * qForBrush.se.y +
          (1 - u) * v * qForBrush.sw.y;
        const wd = toWorldDelta(tx - origW / 2, ty - origH / 2, origRot);
        return { x: origCx + wd.x, y: origCy + wd.y };
      }
      const lp = toLocalPoint(px, py, origCx, origCy, origRot);
      const scaledX = lp.x * sx;
      const scaledY = lp.y * sy;
      const wd = toWorldDelta(scaledX, scaledY, origRot + dRotDeg);
      return { x: nextCx + wd.x, y: nextCy + wd.y };
    };
    return orig.brushStrokes.map((st) => ({
      ...st,
      size: Math.max(1, Math.min(2000, Number((st.size * sizeScale).toFixed(2)))),
      points: st.points.map((p) => mapPoint(p.x, p.y)),
    }));
  };

  drag.startLayerStates.forEach((orig, id) => {
    if (session.photoOnly && orig.clippedPhoto) {
      // Strictly transform ONLY the clipped photo inside its shape box — base RAPID_CLIP_BOX stays untouched!
      layerUpdates.push({
        id,
        patch: {
          clippedPhoto: {
            ...orig.clippedPhoto,
            lockedRect: {
              x: Math.round(nextBox.x),
              y: Math.round(nextBox.y),
              width: Math.max(4, Math.round(nextBox.w)),
              height: Math.max(4, Math.round(nextBox.h)),
            },
          },
        },
      });
      return;
    }
    if (!session.isMulti) {
      const transformedStrokes = transformStrokes(orig, nextCorners);
      const patch: Partial<AlbumLayer> = {
        x: Math.round(nextBox.x),
        y: Math.round(nextBox.y),
        width: Math.max(4, Math.round(nextBox.w)),
        height: Math.max(4, Math.round(nextBox.h)),
        rotation: orig.type === 'brush' ? 0 : Math.round(nextBox.rotation * 10) / 10,
      };
      if (transformedStrokes) {
        patch.brushStrokes = transformedStrokes;
      }

      if (orig.type !== 'brush') {
        if (isQuadMode && nextCorners) {
          patch.perspectiveCorners = cloneQuad(nextCorners);
        } else if (orig.perspectiveCorners && drag.mode === 'resize') {
          const pc = orig.perspectiveCorners;
          patch.perspectiveCorners = {
            nw: { x: pc.nw.x * sx, y: pc.nw.y * sy },
            ne: { x: pc.ne.x * sx, y: pc.ne.y * sy },
            se: { x: pc.se.x * sx, y: pc.se.y * sy },
            sw: { x: pc.sw.x * sx, y: pc.sw.y * sy },
          };
        }
      }

      if (orig.type === 'text' && drag.mode === 'resize' && !isQuadMode) {
        if (!mods.shift) {
          patch.fontSize = Math.max(6, Math.min(800, Number((orig.fontSize * sx).toFixed(1))));
          patch.textScaleX = orig.textScaleX;
          patch.textScaleY = orig.textScaleY;
        } else {
          patch.fontSize = orig.fontSize;
          patch.textScaleX = Math.max(0.15, Math.min(8, Number((orig.textScaleX * sx).toFixed(3))));
          patch.textScaleY = Math.max(0.15, Math.min(8, Number((orig.textScaleY * sy).toFixed(3))));
        }
      }

      layerUpdates.push({ id, patch });
    } else {
      // Multi-layer union transform: affine scale/rotate around center + proportional quad warp on Ctrl!
      const olCx = orig.x + orig.width / 2;
      const olCy = orig.y + orig.height / 2;
      const relX = (olCx - origCx) * sx;
      const relY = (olCy - origCy) * sy;
      const rotRelX = Math.abs(dRotRad) > 1e-6 ? relX * cosD - relY * sinD : relX;
      const rotRelY = Math.abs(dRotRad) > 1e-6 ? relX * sinD + relY * cosD : relY;
      const nw = Math.max(4, Math.round(orig.width * sx));
      const nh = Math.max(4, Math.round(orig.height * sy));
      const nlCx = nextCx + rotRelX;
      const nlCy = nextCy + rotRelY;
      const transformedStrokes = transformStrokes(orig, nextCorners);
      const patch: Partial<AlbumLayer> = {
        x: Math.round(nlCx - nw / 2),
        y: Math.round(nlCy - nh / 2),
        width: nw,
        height: nh,
        rotation: orig.type === 'brush' ? 0 : Math.round((orig.rotation + dRotDeg) * 10) / 10,
      };
      if (transformedStrokes) {
        patch.brushStrokes = transformedStrokes;
      }
      if (isQuadMode && nextCorners && orig.type !== 'brush') {
        const dNwX = nextCorners.nw.x - drag.startCorners.nw.x;
        const dNwY = nextCorners.nw.y - drag.startCorners.nw.y;
        const dNeX = nextCorners.ne.x - drag.startCorners.ne.x;
        const dNeY = nextCorners.ne.y - drag.startCorners.ne.y;
        const dSeX = nextCorners.se.x - drag.startCorners.se.x;
        const dSeY = nextCorners.se.y - drag.startCorners.se.y;
        const dSwX = nextCorners.sw.x - drag.startCorners.sw.x;
        const dSwY = nextCorners.sw.y - drag.startCorners.sw.y;
        const baseQ = orig.perspectiveCorners
          ? cloneQuad(orig.perspectiveCorners)
          : defaultQuadCorners(orig.width, orig.height);
        const rx = orig.width / origW;
        const ry = orig.height / origH;
        patch.perspectiveCorners = {
          nw: { x: baseQ.nw.x + dNwX * rx, y: baseQ.nw.y + dNwY * ry },
          ne: { x: baseQ.ne.x + dNeX * rx, y: baseQ.ne.y + dNeY * ry },
          se: { x: baseQ.se.x + dSeX * rx, y: baseQ.se.y + dSeY * ry },
          sw: { x: baseQ.sw.x + dSwX * rx, y: baseQ.sw.y + dSwY * ry },
        };
      }
      if (orig.type === 'text' && drag.mode === 'resize' && !isQuadMode) {
        if (!mods.shift) {
          patch.fontSize = Math.max(6, Math.min(800, Number((orig.fontSize * sx).toFixed(1))));
          patch.textScaleX = orig.textScaleX;
          patch.textScaleY = orig.textScaleY;
        } else {
          patch.fontSize = orig.fontSize;
          patch.textScaleX = Math.max(0.15, Math.min(8, Number((orig.textScaleX * sx).toFixed(3))));
          patch.textScaleY = Math.max(0.15, Math.min(8, Number((orig.textScaleY * sy).toFixed(3))));
        }
      }
      layerUpdates.push({ id, patch });
    }
  });

  return { nextBox, layerUpdates, hudText };
}
